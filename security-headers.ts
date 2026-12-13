/**
 * Single source of truth for the Content-Security-Policy and security headers.
 * Used by vite.config.ts (meta tag + dist/_headers). vercel.json mirrors these values.
 *
 * API keys live in the browser, so the CSP is the main defence against key theft:
 * scripts may only load from this origin, and network requests may only go to
 * GitHub and the three model providers, which blocks exfiltration elsewhere.
 */
export const CONNECT_SRC = [
  "'self'",
  'https://api.anthropic.com',
  'https://api.openai.com',
  'https://generativelanguage.googleapis.com',
  'https://api.github.com',
  'https://raw.githubusercontent.com',
];

const directives: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  // React sets a few inline style attributes (e.g. the progress bar width); no inline <style> or <script>.
  'style-src-attr': ["'unsafe-inline'"],
  'font-src': ["'self'", 'data:'],
  'img-src': ["'self'", 'data:', 'blob:'],
  'connect-src': CONNECT_SRC,
  'worker-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

const toPolicy = (d: Record<string, string[]>) =>
  Object.entries(d)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');

/** Policy for the <meta> tag (frame-ancestors is ignored in meta tags). */
export const CSP_META = toPolicy(directives);

/** Policy for real HTTP headers, which can also forbid framing. */
export const CSP_HEADER = toPolicy({ ...directives, 'frame-ancestors': ["'none'"] }) + '; upgrade-insecure-requests';

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP_HEADER,
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
};
