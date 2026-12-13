// Fails the build if anything that looks like a credential ends up in dist/.
// Defence in depth: the app never reads keys from env vars, so this should always pass.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PATTERNS = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI key', /sk-(?:proj-|svcacct-|admin-)[A-Za-z0-9_-]{20,}/],
  ['Google API key', /AIza[0-9A-Za-z_-]{35}/],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}/],
  ['AWS access key', /(?:AKIA|ASIA)[0-9A-Z]{16}/],
  ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|mjs|css|html|json|map|txt)$/.test(name)) yield p;
  }
}

const hits = [];
for (const file of walk('dist')) {
  const text = readFileSync(file, 'utf8');
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(text);
    if (m) hits.push(`${file}: ${kind} (${m[0].slice(0, 10)}…)`);
  }
}

if (hits.length) {
  console.error('Possible credentials found in the production bundle:\n  ' + hits.join('\n  '));
  process.exit(1);
}
console.log('Bundle check passed: no credential patterns in dist/.');

// Keep vercel.json in step with the headers generated from security-headers.ts.
const { vercelConfig } = await import('./sync-headers.mjs');
const expected = JSON.stringify(vercelConfig());
let actual = '';
try {
  actual = JSON.stringify(JSON.parse(readFileSync('vercel.json', 'utf8')));
} catch {
  /* missing or invalid */
}
if (actual !== expected) {
  console.error('vercel.json is out of date with security-headers.ts. Run: npm run sync-headers');
  process.exit(1);
}
console.log('Header check passed: vercel.json matches security-headers.ts.');
