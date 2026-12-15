export interface RepoRef {
  owner: string;
  repo: string;
  /** Branch from a /tree/<branch> URL, if one was given. */
  branch?: string;
}

export interface RepoFile {
  path: string;
  content: string;
}

export interface FetchedRepo {
  ref: Required<RepoRef>;
  files: RepoFile[];
  skipped: number;
  truncated: boolean;
}

interface TreeNode {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  mode: string;
  size?: number;
  sha: string;
}

const IAC_PATTERNS = [/\.tf$/, /\.tfvars$/, /\.hcl$/, /(^|\/)dockerfile[^/]*$/, /\.dockerfile$/, /docker-compose[^/]*\.ya?ml$/, /\.bicep$/, /\.ya?ml$/];
const CONFIG_PATTERNS = [/\.json$/, /\.toml$/, /\.ini$/, /\.xml$/, /\.properties$/, /\.conf$/, /(^|\/)\.env(\.[\w-]+)?$/, /\.sh$/, /\.ps1$/];
const SOURCE_PATTERNS = [
  /\.[cm]?[jt]sx?$/, /\.py$/, /\.go$/, /\.java$/, /\.kts?$/, /\.rb$/, /\.php$/, /\.cs$/, /\.rs$/,
  /\.swift$/, /\.scala$/, /\.c$/, /\.cc$/, /\.cpp$/, /\.h$/, /\.hpp$/, /\.sql$/, /\.vue$/, /\.svelte$/,
];

const EXCLUDED_DIRS = ['node_modules', 'dist', 'build', 'out', 'vendor', '.git', '.vscode', '.idea', 'target', '.next', '__pycache__', 'coverage', '.venv', 'venv'];
const EXCLUDED_FILES = [/(^|\/)package-lock\.json$/, /(^|\/)yarn\.lock$/, /(^|\/)pnpm-lock\.yaml$/, /(^|\/)composer\.lock$/, /\.min\.[jc]ss?$/, /\.map$/, /(^|\/)tsconfig[^/]*\.json$/];

/** Per-file and total character budgets keep prompts inside model context windows and predictable in cost. */
const MAX_FILE_BYTES = 200_000;
const MAX_TOTAL_BYTES = 600_000;
const MAX_FILES = 300;
const FETCH_CONCURRENCY = 8;

export function parseRepoUrl(input: string): RepoRef {
  const raw = input.trim();
  const shorthand = /^([\w.-]+)\/([\w.-]+)$/.exec(raw);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2].replace(/\.git$/, '') };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error('Enter a GitHub URL like https://github.com/owner/repo or owner/repo.');
  }
  if (!/^(www\.)?github\.com$/i.test(url.hostname)) {
    throw new Error('Only github.com repositories are supported.');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw new Error('The URL must include both an owner and a repository name.');
  const [owner, repo, kind, ...rest] = parts;
  return {
    owner,
    repo: repo.replace(/\.git$/, ''),
    branch: kind === 'tree' && rest.length ? rest.join('/') : undefined,
  };
}

function tier(path: string): number | null {
  const p = path.toLowerCase();
  if (EXCLUDED_FILES.some((r) => r.test(p))) return null;
  if (EXCLUDED_DIRS.some((d) => p.startsWith(`${d}/`) || p.includes(`/${d}/`))) return null;
  if (IAC_PATTERNS.some((r) => r.test(p))) return 0;
  if (SOURCE_PATTERNS.some((r) => r.test(p))) return 1;
  if (CONFIG_PATTERNS.some((r) => r.test(p))) return 2;
  return null;
}

async function gh<T>(url: string, token: string | undefined, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers, signal });
  if (res.ok) return res.json() as Promise<T>;

  if (res.status === 404) {
    throw new Error(token
      ? 'Repository not found, or your GitHub token cannot access it.'
      : 'Repository not found. Private repositories need a GitHub token (see Settings).');
  }
  if (res.status === 401) throw new Error('GitHub rejected the token. Check it in Settings.');
  if (res.status === 403 || res.status === 429) {
    const reset = res.headers.get('x-ratelimit-reset');
    const when = reset ? new Date(Number(reset) * 1000).toLocaleTimeString() : 'later';
    throw new Error(`GitHub API rate limit reached. Try again after ${when}, or add a GitHub token in Settings.`);
  }
  throw new Error(`GitHub API error ${res.status}: ${res.statusText}`);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

async function fetchContent(ref: Required<RepoRef>, node: TreeNode, token: string | undefined, signal?: AbortSignal): Promise<string> {
  if (token) {
    // Blob API works for private repos and counts against the authenticated 5,000/hr limit.
    const blob = await gh<{ content: string }>(
      `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/blobs/${node.sha}`,
      token,
      signal,
    );
    return decodeBase64Utf8(blob.content);
  }
  // Raw host is not subject to the 60 req/hr unauthenticated REST API limit.
  const path = node.path.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${encodeURIComponent(ref.branch)}/${path}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function fetchRepository(
  input: string,
  opts: {
    token?: string;
    signal?: AbortSignal;
    /** Total content budget; smaller for local models with short context windows. */
    maxTotalBytes?: number;
    onStage?: (s: { stage: 'resolving' } | { stage: 'listing' } | { stage: 'fetching'; done: number; total: number }) => void;
  } = {},
): Promise<FetchedRepo> {
  const { token, signal, onStage, maxTotalBytes = MAX_TOTAL_BYTES } = opts;
  const parsed = parseRepoUrl(input);

  onStage?.({ stage: 'resolving' });
  const repoInfo = await gh<{ default_branch: string; full_name: string }>(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
    token,
    signal,
  );
  const [owner, repo] = repoInfo.full_name.split('/');
  const ref = { owner, repo, branch: parsed.branch ?? repoInfo.default_branch };

  onStage?.({ stage: 'listing' });
  const tree = await gh<{ tree: TreeNode[]; truncated: boolean }>(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref.branch)}?recursive=1`,
    token,
    signal,
  );

  const candidates = tree.tree
    .filter((n) => n.type === 'blob' && n.mode !== '120000' && (n.size ?? 0) > 0 && (n.size ?? 0) <= Math.min(MAX_FILE_BYTES, maxTotalBytes))
    .map((n) => ({ node: n, tier: tier(n.path) }))
    .filter((c): c is { node: TreeNode; tier: number } => c.tier !== null)
    // IaC first, then source, then config; smaller files first within a tier so more of the repo fits.
    .sort((a, b) => a.tier - b.tier || (a.node.size ?? 0) - (b.node.size ?? 0));

  const selected: TreeNode[] = [];
  let budget = maxTotalBytes;
  for (const { node } of candidates) {
    if (selected.length >= MAX_FILES) break;
    const size = node.size ?? 0;
    if (size > budget) continue;
    selected.push(node);
    budget -= size;
  }
  selected.sort((a, b) => a.path.localeCompare(b.path));

  let done = 0;
  onStage?.({ stage: 'fetching', done, total: selected.length });
  const results = await mapLimit(selected, FETCH_CONCURRENCY, async (node) => {
    try {
      const content = await fetchContent(ref, node, token, signal);
      return { path: node.path, content };
    } catch (err) {
      if (signal?.aborted) throw err;
      return null;
    } finally {
      onStage?.({ stage: 'fetching', done: ++done, total: selected.length });
    }
  });

  const files = results.filter((f): f is RepoFile => f !== null);
  return {
    ref,
    files,
    skipped: selected.length - files.length,
    truncated: tree.truncated || selected.length < candidates.length,
  };
}
