/** Local model servers: presets, URL checks and context budgeting. */

export type LocalApi = 'ollama' | 'openai';
export type LocalPresetId = 'ollama' | 'lmstudio' | 'llamacpp' | 'vllm' | 'custom';

export interface LocalConfig {
  preset: LocalPresetId;
  api: LocalApi;
  baseUrl: string;
  /** Model context window in tokens; the scan budget is derived from it. */
  contextTokens: number;
}

export interface LocalPreset {
  id: LocalPresetId;
  name: string;
  api: LocalApi;
  baseUrl: string;
  /** How to let the browser talk to this server (CORS). `{origin}` is replaced with this page's origin. */
  cors: string;
}

export const LOCAL_PRESETS: Record<LocalPresetId, LocalPreset> = {
  ollama: {
    id: 'ollama',
    name: 'Ollama',
    api: 'ollama',
    baseUrl: 'http://localhost:11434',
    cors: 'Ollama accepts requests from localhost pages by default. For any other origin, start it with OLLAMA_ORIGINS={origin} ollama serve (or set OLLAMA_ORIGINS in the Ollama app environment and restart it).',
  },
  lmstudio: {
    id: 'lmstudio',
    name: 'LM Studio',
    api: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    cors: 'In LM Studio open the Developer tab, start the server, and turn on "Enable CORS" in its settings.',
  },
  llamacpp: {
    id: 'llamacpp',
    name: 'llama.cpp',
    api: 'openai',
    baseUrl: 'http://localhost:8080/v1',
    cors: 'llama-server answers cross-origin requests by default. Start it with a large enough context, for example llama-server -m model.gguf -c 32768.',
  },
  vllm: {
    id: 'vllm',
    name: 'vLLM',
    api: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    cors: `vLLM allows all origins by default. To restrict it, pass --allowed-origins '["{origin}"]' to vllm serve.`,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    api: 'openai',
    baseUrl: '',
    cors: 'The server must allow cross-origin requests from {origin}, including the Content-Type and Authorization headers.',
  },
};

export const LOCAL_PRESET_ORDER: LocalPresetId[] = ['ollama', 'lmstudio', 'llamacpp', 'vllm', 'custom'];

export const CONTEXT_OPTIONS = [8_192, 16_384, 32_768, 65_536, 131_072];
export const DEFAULT_LOCAL: LocalConfig = { preset: 'ollama', api: 'ollama', baseUrl: LOCAL_PRESETS.ollama.baseUrl, contextTokens: 32_768 };

/** Parses and normalises a server URL (no trailing slash), or explains what is wrong with it. */
export function parseBaseUrl(raw: string): { url: string } | { error: string } {
  const value = raw.trim();
  if (!value) return { error: 'Enter the server URL.' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { error: 'That is not a valid URL. Include the scheme, for example http://localhost:11434.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Use an http:// or https:// URL.' };
  if (url.username || url.password) return { error: 'Remove the username and password from the URL; use the API key field instead.' };
  if (url.search || url.hash) return { error: 'Remove the query string from the URL.' };
  return { url: `${url.origin}${url.pathname.replace(/\/+$/, '')}` };
}

/** True when the server is this machine, so scanned code never leaves it. */
export function isLoopback(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host);
  } catch {
    return false;
  }
}

/** Does a CSP connect-src source expression (scheme://host[:port|:*]) allow this URL? */
function sourceMatches(source: string, url: URL): boolean {
  if (source === "'self'") return url.origin === globalThis.location?.origin;
  const m = /^(https?):\/\/(\[[^\]]+\]|[^:/]+)(?::(\d+|\*))?$/i.exec(source);
  if (!m) return false;
  const [, scheme, host, port] = m;
  if (`${scheme.toLowerCase()}:` !== url.protocol) return false;
  if (host.toLowerCase() !== url.hostname.toLowerCase()) return false;
  if (port === '*') return true;
  const want = port ?? (scheme.toLowerCase() === 'https' ? '443' : '80');
  const have = url.port || (url.protocol === 'https:' ? '443' : '80');
  return want === have;
}

/**
 * Checks a model-server URL against this build's Content-Security-Policy, so we can
 * explain a blocked server instead of failing with an opaque network error.
 * `allowed` is null in dev builds, where no CSP is enforced.
 */
export function cspAllows(raw: string, allowed: string[] | null = __GG_CONNECT_SRC__): boolean {
  if (!allowed) return true;
  try {
    const url = new URL(raw);
    return allowed.some((s) => sourceMatches(s, url));
  } catch {
    return false;
  }
}

export const CSP_BLOCKED_HELP =
  "This deployment's security policy only allows model servers on this computer (localhost or 127.0.0.1). To use a server elsewhere on your network, run Guardian locally with npm run dev, or rebuild it with GG_EXTRA_CONNECT_SRC set to that server's origin.";

/** Output tokens reserved for the JSON report. */
export function outputReserve(contextTokens: number): number {
  return Math.min(8_192, Math.max(2_048, Math.floor(contextTokens / 4)));
}

/** Rough tokens for the system prompt plus the inlined JSON schema. */
const PROMPT_OVERHEAD_TOKENS = 2_600;
/** Code tokenises at roughly 3-3.5 characters per token; stay on the safe side. */
const CHARS_PER_TOKEN = 3.2;

/** Bytes of repository content that fit the model's context window alongside the prompt and the reply. */
export function scanBudgetBytes(contextTokens: number): number {
  const inputTokens = contextTokens - outputReserve(contextTokens) - PROMPT_OVERHEAD_TOKENS;
  return Math.max(4_000, Math.floor(inputTokens * CHARS_PER_TOKEN));
}

export function corsHelp(preset: LocalPresetId, origin: string): string {
  return LOCAL_PRESETS[preset].cors.replaceAll('{origin}', origin);
}
