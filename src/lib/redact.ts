/**
 * Client-side secret redaction, applied before any file content leaves the
 * browser for a model provider. Values are replaced in place and newlines are
 * never removed, so line numbers in findings stay accurate. Key names are kept
 * so the model can still report "hardcoded secret in X".
 */

const mark = (kind: string, value: string) => `[REDACTED ${kind}, ${value.length} chars]`;

/** Well-known credential formats, redacted wherever they appear. */
const TOKEN_PATTERNS: [string, RegExp][] = [
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
  ['OpenAI key', /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ['Stripe key', /\b[rs]k_live_[A-Za-z0-9]{20,}/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
];

const SECRET_NAME = String.raw`[\w.-]*(?:secret|passw(?:or)?d|pwd|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?token|credential|connection[_-]?string)[\w.-]*`;

/** `name = "literal"` / `name: 'literal'` in any language or config format. */
const QUOTED_ASSIGNMENT = new RegExp(String.raw`(["']?${SECRET_NAME}["']?\s*(?::=|=>|[:=])\s*)(["'\`])([^"'\`\n]{4,})\2`, 'gi');

/** Unquoted `NAME=value` lines, only in env-style files where values are literal by definition. */
const ENV_ASSIGNMENT = new RegExp(String.raw`^(\s*(?:export\s+)?${SECRET_NAME}\s*[:=]\s*)([^\s#'"][^\n#]*?)(\s*(?:#.*)?)$`, 'gim');

/** Credentials embedded in URLs, e.g. postgres://user:pass@host. */
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:)([^\s@/'"]{3,})(@)/gi;

const PRIVATE_KEY_BLOCK = /-----BEGIN ([A-Z ]*)PRIVATE KEY-----[\s\S]*?-----END \1PRIVATE KEY-----/g;

/** Values that are references or placeholders rather than secrets; redacting them would hide useful context. */
function isReference(value: string): boolean {
  return /^\$\{|^\$\(|^\{\{|^%\(|^<[^>]+>$|^process\.env|^os\.environ|^env\(|^var\.|^local\.|^data\.|^module\.|REDACTED/i.test(value.trim());
}

function isEnvStyle(path: string): boolean {
  return /(^|\/)\.env(\.[\w-]+)?$|\.(tfvars|properties|ini|conf|cfg)$/i.test(path);
}

export interface RedactionResult {
  content: string;
  count: number;
}

export function redactSecrets(path: string, input: string): RedactionResult {
  let count = 0;
  let out = input.replace(PRIVATE_KEY_BLOCK, (block, kind: string) => {
    count++;
    const lines = block.split('\n').length - 1;
    return `[REDACTED ${kind}PRIVATE KEY]${'\n'.repeat(lines)}`;
  });

  for (const [kind, re] of TOKEN_PATTERNS) {
    out = out.replace(re, (m) => {
      count++;
      return mark(kind, m);
    });
  }

  out = out.replace(URL_CREDENTIALS, (m, pre: string, pass: string, at: string) => {
    if (isReference(pass)) return m;
    count++;
    return `${pre}${mark('password', pass)}${at}`;
  });

  out = out.replace(QUOTED_ASSIGNMENT, (m, pre: string, q: string, value: string) => {
    if (isReference(value)) return m;
    count++;
    return `${pre}${q}${mark('secret', value)}${q}`;
  });

  if (isEnvStyle(path)) {
    out = out.replace(ENV_ASSIGNMENT, (m, pre: string, value: string, tail: string) => {
      if (isReference(value) || value.trim().length < 4) return m;
      count++;
      return `${pre}${mark('secret', value)}${tail}`;
    });
  }

  return { content: out, count };
}
