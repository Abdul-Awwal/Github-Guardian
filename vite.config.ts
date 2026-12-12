import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { CSP_META, SECURITY_HEADERS } from './security-headers';

/**
 * Production-only security hardening:
 * - injects the CSP and referrer policy as <meta> tags, so the policy applies on any static host;
 * - emits dist/_headers (Netlify, Cloudflare Pages) with the full header set, including frame-ancestors.
 * Dev mode is left alone because Vite's HMR and React Refresh need inline scripts.
 */
function securityHeaders(): Plugin {
  return {
    name: 'gg-security-headers',
    apply: 'build',
    transformIndexHtml() {
      return [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META }, injectTo: 'head-prepend' },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
      ];
    },
    generateBundle() {
      const lines = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
      this.emitFile({ type: 'asset', fileName: '_headers', source: `/*\n${lines.join('\n')}\n` });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), securityHeaders()],
  build: {
    target: 'es2022',
  },
});
