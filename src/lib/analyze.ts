import type { AnalysisResult, ScanStage } from '../types';
import { fetchRepository } from './github';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { PROVIDERS, type ProviderId } from './providers';
import { listModels, runAnalysis } from './llm';
import { cspAllows, CSP_BLOCKED_HELP, isLoopback, LOCAL_PRESETS, parseBaseUrl, scanBudgetBytes, type LocalConfig } from './local';
import { redactSecrets } from './redact';

const CACHE_TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { result: AnalysisResult; at: number }>();

export interface ScanOptions {
  repoUrl: string;
  provider: ProviderId;
  model: string;
  apiKey: string;
  /** Required when provider is 'local'. */
  local?: LocalConfig;
  githubToken?: string;
  signal?: AbortSignal;
  onStage?: (s: ScanStage) => void;
}

interface LocalTarget {
  config: LocalConfig;
  baseUrl: string;
}

function resolveLocal(config: LocalConfig | undefined): LocalTarget {
  if (!config) throw new Error('Set up your local model server in Settings to run a scan.');
  const parsed = parseBaseUrl(config.baseUrl);
  if ('error' in parsed) throw new Error(`Local server URL: ${parsed.error}`);
  if (!cspAllows(parsed.url)) throw new Error(CSP_BLOCKED_HELP);
  return { config, baseUrl: parsed.url };
}

export async function scanRepository(opts: ScanOptions): Promise<AnalysisResult> {
  const { repoUrl, provider, apiKey, githubToken, signal, onStage } = opts;
  let { model } = opts;
  const isLocal = provider === 'local';

  // Validate the model server before spending GitHub requests on the repository.
  const local = isLocal ? resolveLocal(opts.local) : undefined;
  if (!isLocal && !apiKey) throw new Error(`Add your ${PROVIDERS[provider].vendor} API key in Settings to run a scan.`);
  if (local && !model) {
    const models = await listModels('local', apiKey, local);
    if (models.length === 0) throw new Error('The local server has no models loaded. Pull or load a model, then try again.');
    model = models[0];
  }

  // Local models have far smaller context windows than hosted ones; size the scan to fit.
  const maxTotalBytes = local ? scanBudgetBytes(local.config.contextTokens) : undefined;
  const repo = await fetchRepository(repoUrl, { token: githubToken, signal, onStage, maxTotalBytes });
  const repoName = `${repo.ref.owner}/${repo.ref.repo}`;
  const key = `${repoName}@${repo.ref.branch}|${provider}|${local?.baseUrl ?? ''}|${model}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;

  // Redact secrets before code leaves this machine. A loopback model server never sees it leave, so it gets the code as is.
  const codeStayedLocal = local ? isLoopback(local.baseUrl) : false;
  let redactions = 0;
  const files = codeStayedLocal
    ? repo.files
    : repo.files.map((f) => {
        const r = redactSecrets(f.path, f.content);
        redactions += r.count;
        return { path: f.path, content: r.content };
      });

  const meta = {
    repo: repoName,
    branch: repo.ref.branch,
    provider: local ? LOCAL_PRESETS[local.config.preset].name : PROVIDERS[provider].vendor,
    model,
    filesScanned: repo.files.length,
    filesSkipped: repo.skipped,
    truncated: repo.truncated,
    redactions,
    codeStayedLocal,
    scannedAt: new Date().toISOString(),
  };

  if (repo.files.length === 0) {
    return {
      meta,
      vulnerabilities: [],
      holisticRecommendations: [],
      executiveSummary: { overview: '', prioritizedActions: [] },
    };
  }

  onStage?.({ stage: 'analyzing' });
  // Streaming servers report every token; update the progress line at most ten times a second.
  let lastProgress = 0;
  const onProgress = (received: number) => {
    const now = Date.now();
    if (now - lastProgress < 100) return;
    lastProgress = now;
    onStage?.({ stage: 'analyzing', received });
  };
  const analysis = await runAnalysis({
    provider,
    model,
    apiKey,
    system: SYSTEM_PROMPT,
    prompt: buildUserPrompt(repoName, files, repo.truncated),
    signal,
    local,
    onProgress,
  });

  const result: AnalysisResult = { ...analysis, meta };
  cache.set(key, { result, at: Date.now() });
  return result;
}
