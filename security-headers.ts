/**
 * Single source of truth for the Content-Security-Policy and security headers.
 * Used by vite.config.ts (meta tag + dist/_headers). vercel.json mirrors these values.
 *
 * API keys live in the browser, so the CSP is the main defence against key theft:
 * scripts may only load from this origin, and network requests may only go to
 * GitHub, the three cloud model providers and local model servers on this machine.
 */

/**
 * Local model servers (Ollama, LM Studio, llama.cpp, vLLM...) on the user's own machine, any port.
 * CSP has no syntax for IPv6 literals, so [::1] cannot be listed; localhost covers it.
 */
export const LOOPBACK_SRC = ['http://localhost:*', 'http://127.0.0.1:*', 'https://localhost:*', 'https://127.0.0.1:*'];

const BASE_CONNECT_SRC = [
  "'self'",
  'https://api.anthropic.com',
  'https://api.openai.com',
  'https://generativelanguage.googleapis.com',
  'https://api.github.com',
  'https://raw.githubusercontent.com',
  ...LOOPBACK_SRC,
];

// Host names and IPv4 only: CSP source expressions cannot express IPv6 literals.
const ORIGIN_RE = /^https?:\/\/[a-z0-9.-]+(:(\d{1,5}|\*))?$/i;

/**
 * Extra origins for model servers that are not on this machine (a LAN box or a
 * self-hosted vLLM), from the build-time GG_EXTRA_CONNECT_SRC variable,
 * separated by spaces or commas. Each must be an exact origin such as
 * http://192.168.1.20:11434; wildcards in the host are refused on purpose.
 */
export function parseExtraOrigins(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw.split(/[\s,]+/).filter(Boolean).map((o) => {
    const origin = o.replace(/\/+$/, '');
    if (!ORIGIN_RE.test(origin) || origin.includes('*.')) {
      throw new Error(`GG_EXTRA_CONNECT_SRC: "${o}" is not an exact origin like http://192.168.1.20:11434`);
    }
    return origin;
  });
}

export function connectSrc(extra: string[] = []): string[] {
  return [...BASE_CONNECT_SRC, ...extra];
}

function directives(extra: string[]): Record<string, string[]> {
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    'style-src': ["'self'"],
    // React sets a few inline style attributes (e.g. the progress bar width); no inline <style> or <script>.
    'style-src-attr': ["'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:'],
    'connect-src': connectSrc(extra),
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  };
}

const toPolicy = (d: Record<string, string[]>) =>
  Object.entries(d)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');

/** Policy for the <meta> tag (frame-ancestors is ignored in meta tags). */
export const cspMeta = (extra: string[] = []) => toPolicy(directives(extra));

/**
 * Policy for real HTTP headers, which can also forbid framing.
 * No upgrade-insecure-requests: it would rewrite http://localhost model servers to https and break them.
 */
export const cspHeader = (extra: string[] = []) => toPolicy({ ...directives(extra), 'frame-ancestors': ["'none'"] });

export function securityHeaders(extra: string[] = []): Record<string, string> {
  return {
    'Content-Security-Policy': cspHeader(extra),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  };
}
