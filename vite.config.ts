import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { connectSrc, cspMeta, parseExtraOrigins, securityHeaders } from './security-headers.ts';

/**
 * Production-only security hardening:
 * - injects the CSP and referrer policy as <meta> tags, so the policy applies on any static host;
 * - emits dist/_headers (Netlify, Cloudflare Pages) with the full header set, including frame-ancestors.
 * Dev mode is left alone because Vite's HMR and React Refresh need inline scripts.
 */
function securityHeadersPlugin(extra: string[]): Plugin {
  return {
    name: 'gg-security-headers',
    apply: 'build',
    transformIndexHtml() {
      return [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: cspMeta(extra) }, injectTo: 'head-prepend' },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
      ];
    },
    generateBundle() {
      const lines = Object.entries(securityHeaders(extra)).map(([k, v]) => `  ${k}: ${v}`);
      this.emitFile({ type: 'asset', fileName: '_headers', source: `/*\n${lines.join('\n')}\n` });
    },
  };
}

export default defineConfig(({ command }) => {
  // Non-secret: extra model-server origins to allow in the CSP (see security-headers.ts).
  const extra = parseExtraOrigins(process.env.GG_EXTRA_CONNECT_SRC);
  const enforced = command === 'build';
  return {
    plugins: [react(), tailwindcss(), securityHeadersPlugin(extra)],
    define: {
      // Lets the app explain a blocked model-server URL before the browser silently refuses it.
      __GG_CONNECT_SRC__: JSON.stringify(enforced ? connectSrc(extra) : null),
    },
    build: {
      target: 'es2022',
    },
  };
});
