// Regenerates vercel.json from dist/_headers (built from security-headers.ts).
// Run after changing security-headers.ts:  npm run build && npm run sync-headers
import { readFileSync, writeFileSync } from 'node:fs';

export function headersFromDist() {
  return readFileSync('dist/_headers', 'utf8')
    .split('\n')
    .slice(1)
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':');
      return { key: l.slice(0, i).trim(), value: l.slice(i + 1).trim() };
    });
}

export function vercelConfig() {
  return { $schema: 'https://openapi.vercel.sh/vercel.json', headers: [{ source: '/(.*)', headers: headersFromDist() }] };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync('vercel.json', JSON.stringify(vercelConfig(), null, 2) + '\n');
  console.log('vercel.json updated from dist/_headers');
}
