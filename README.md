# GitHub Guardian

An AI-powered static code analyzer that scans GitHub repositories for security vulnerabilities. Paste a repo URL, pick a model from **Anthropic (Claude)**, **OpenAI (GPT)** or **Google (Gemini)** with your own API key, and Guardian returns a prioritized, source-cited security report with an executive summary you can export as a PDF.

**Stack:** TypeScript · React 19 · Vite 8 · Tailwind CSS 4 · Anthropic, OpenAI and Google Gen AI SDKs · GitHub REST API · jsPDF

## Features

- **Any major provider, your own key.** Choose Claude, GPT or Gemini in Settings, paste your API key, and pick a model from the suggested defaults or from the live list your key can access ("Load available models"). You can also type any model ID.
- **No backend, no leaked keys.** Everything runs in your browser. Keys are sent only to the provider you choose and are kept for the current tab unless you tick "Remember keys on this device". Production builds never contain an API key.
- **Broad coverage.** Scans IaC (Terraform, Dockerfiles, Compose, Kubernetes YAML, Bicep), application code (JS/TS, Python, Go, Java, Kotlin, Rust, C#, PHP, Ruby, Swift, C/C++ and more) and config files for IaC misconfigurations, OWASP Top 10 issues, LLM app risks (OWASP Top 10 for LLM Applications) and hardcoded secrets.
- **Structured, enforceable output.** One JSON Schema drives every provider's native structured-output mode (Claude `output_config.format`, OpenAI strict `json_schema`, Gemini `responseJsonSchema`), so every finding has a file, line, severity, fix and time-to-fix estimate.
- **Cited recommendations.** Every finding and holistic recommendation cites authoritative sources (OWASP, CIS, NIST, vendor docs).
- **Executive summary and PDF export.** A risk-ranked action plan (Risk = Impact × Likelihood), downloadable as a PDF with clickable sources.
- **Interactive report.** Severity counts, findings you can filter by severity, a "View file" link to the exact line on GitHub, and a timeline of the prioritized action plan.
- **Private repos and rate limits.** An optional GitHub token (read-only Contents access) scans private repositories and raises GitHub's rate limit. Without one, file contents come from `raw.githubusercontent.com`, so large public repos stay within the unauthenticated API limit.
- **Smart file selection.** Skips vendored code, build output, lockfiles, minified files and symlinks, then fits files to a context budget and tells you when a repo was only partially scanned.
- **Prompt-injection resistant.** Each file is wrapped in a delimiter carrying a random per-scan nonce, and any delimiter-like text inside files is neutralised, so a malicious repository cannot break out of the data block. Attempts to instruct the model from inside the code are reported as findings.
- **Secrets redacted before they leave the browser.** Likely secret values (known token formats, private keys, credentials in URLs, quoted secret assignments, values in `.env`/`.tfvars` files) are replaced with markers before code is sent to a provider. Key names and line numbers are kept so the model can still report them.
- **Model output treated as untrusted.** Every response is validated and normalised (types, enums, lengths, counts) before rendering, and source links must be `https`, with their real domain always shown, in both the UI and the PDF.
- **Live progress.** Each stage (resolve repo, read tree, download files, AI audit) is shown as it runs, and a scan can be cancelled at any time.

## How It Works

```
Repo URL ──> GitHub API (repo + tree) + raw file contents ──> filter, prioritize, fit to budget
         ──> Claude / GPT / Gemini (schema-constrained JSON) ──> interactive report + PDF export
```

1. The URL is parsed and the default branch is resolved (or the branch from a `/tree/<branch>` URL is used).
2. The repo tree is fetched and filtered to supported file types.
3. Files are prioritized (IaC first, then source, then config, smaller files first) and fitted to the scan budget, then downloaded 8 at a time.
4. The chosen model audits the files against a strict response schema.
5. Results render as an interactive report and are cached in memory for 1 hour per repo, branch and model.

**Accepted inputs:** `https://github.com/owner/repo`, `github.com/owner/repo`, `owner/repo`, or `https://github.com/owner/repo/tree/branch`.

**Scan limits:** up to 300 files, 200 KB per file, and about 600 KB of code in total per scan.

**Claude specifics:** responses are streamed, and on models that support it the server-side refusal fallback is enabled, so a security review that trips a safety classifier is retried on a fallback model instead of failing.

## Run Locally

**Prerequisites:** Node.js 20.19+ or 22.12+

```bash
npm install
```

```bash
npm run dev
```

Open the app, click **Settings**, choose a provider and paste your key:

| Provider | Default model | Get a key |
|---|---|---|
| Anthropic | `claude-opus-5-5` | https://platform.claude.com/settings/keys |
| OpenAI | `gpt-5.5` | https://platform.openai.com/api-keys |
| Google | `gemini-3.8-flash` | https://aistudio.google.com/apikey |

Keys are always entered at runtime in Settings, including during development. The app never reads keys from environment variables, so there is nothing to leak into a build.

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check, build to `dist/`, then fail if `dist/` contains credential patterns or `vercel.json` is out of date |
| `npm test` | Unit tests for redaction, prompt delimiters and output validation |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check only |
| `npm run sync-headers` | Regenerate `vercel.json` after editing `security-headers.ts` |

`dist/` is a static site. The security headers below ship with it: `vercel.json` for Vercel, `dist/_headers` for Netlify and Cloudflare Pages, and a CSP `<meta>` tag for any other host (for example GitHub Pages).

## Security & Privacy

- Your code is sent to GitHub (to read it) and to the one model provider you select. Nothing else receives it, and likely secret values are redacted first.
- API keys and the GitHub token are stored in `sessionStorage` by default, or `localStorage` if you opt in. "Clear all keys" in Settings removes them. Use dedicated, spend-capped provider keys and a fine-grained, read-only, short-lived GitHub token.
- Production builds enforce a strict Content-Security-Policy (`security-headers.ts`): scripts load only from the app's origin, and network requests may only go to GitHub and the three provider APIs, which blocks exfiltration of stored keys to any other host. Fonts are self-hosted, so no third-party origins are needed. `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options` and `Permissions-Policy` are set as well.
- CI runs `npm audit`, the unit tests, the build-time credential check and CodeQL; Dependabot keeps dependencies current.
- Each provider's own data-retention policy applies to the code you send for analysis.

## Project Structure

```
src/
├── App.tsx                 page layout, scan flow
├── components/             Header, SettingsPanel, ScanProgress, ResultsDisplay,
│                           ExecutiveReport, FindingCard, SeverityBadge, icons
├── hooks/useSettings.ts    provider, model and key storage
└── lib/
    ├── github.ts           URL parsing, tree walk, file selection and download
    ├── providers.ts        provider list and default models
    ├── llm.ts              Claude, GPT and Gemini calls, model listing
    ├── schema.ts           shared JSON Schema for structured output
    ├── prompt.ts           system prompt and nonce-delimited file packaging
    ├── redact.ts           client-side secret redaction
    ├── sanitize.ts         model output validation and link safety
    ├── analyze.ts          scan orchestration and cache
    └── pdf.ts              PDF report export
```

## Limitations & Future Work

- Keys are used directly from the browser (each SDK's browser mode). That suits a personal tool. A shared, hosted deployment that pays for usage should proxy model calls through a backend instead.
- Very large repositories are scanned as a prioritized subset that fits the scan budget.
- Secret redaction is pattern-based and best-effort: unusual secret formats in variables with generic names can still reach the provider.
- AI review supplements, but does not replace, a professional security assessment. A malicious repository can still try to influence the model's findings.
- Planned: diff-aware rescans, SARIF export and CI integration.
