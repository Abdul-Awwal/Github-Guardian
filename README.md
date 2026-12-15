# GitHub Guardian

An AI-powered static code analyzer that scans GitHub repositories for security vulnerabilities. Paste a repo URL, pick a model from **Anthropic (Claude)**, **OpenAI (GPT)** or **Google (Gemini)** with your own API key, or run one **locally** with Ollama, LM Studio, llama.cpp or vLLM, and Guardian returns a prioritized, source-cited security report with an executive summary you can export as a PDF.

**Stack:** TypeScript · React 19 · Vite 8 · Tailwind CSS 4 · Anthropic, OpenAI and Google Gen AI SDKs · GitHub REST API · jsPDF

## Features

- **Any major provider, your own key.** Choose Claude, GPT or Gemini in Settings, paste your API key, and pick a model from the suggested defaults or from the live list your key can access ("Load available models"). You can also type any model ID.
- **Local models.** Point Guardian at a model server on your own machine (Ollama, LM Studio, llama.cpp, vLLM or any OpenAI-compatible server) and your code never leaves it. See [Local models](#local-models).
- **No backend, no leaked keys.** Everything runs in your browser. Keys are sent only to the provider you choose and are kept for the current tab unless you tick "Remember keys on this device". Production builds never contain an API key.
- **Broad coverage.** Scans IaC (Terraform, Dockerfiles, Compose, Kubernetes YAML, Bicep), application code (JS/TS, Python, Go, Java, Kotlin, Rust, C#, PHP, Ruby, Swift, C/C++ and more) and config files for IaC misconfigurations, OWASP Top 10 issues, LLM app risks (OWASP Top 10 for LLM Applications) and hardcoded secrets.
- **Structured, enforceable output.** One JSON Schema drives every provider's native structured-output mode (Claude `output_config.format`, OpenAI strict `json_schema`, Gemini `responseJsonSchema`), so every finding has a file, line, severity, fix and time-to-fix estimate. Local servers get the same schema through Ollama's `format`, or `response_format` on OpenAI-compatible servers, with fallbacks for servers that support less.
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
         ──> Claude / GPT / Gemini / local model (schema-constrained JSON) ──> interactive report + PDF export
```

1. The URL is parsed and the default branch is resolved (or the branch from a `/tree/<branch>` URL is used).
2. The repo tree is fetched and filtered to supported file types.
3. Files are prioritized (IaC first, then source, then config, smaller files first) and fitted to the scan budget, then downloaded 8 at a time.
4. The chosen model audits the files against a strict response schema.
5. Results render as an interactive report and are cached in memory for 1 hour per repo, branch and model.

**Accepted inputs:** `https://github.com/owner/repo`, `github.com/owner/repo`, `owner/repo`, or `https://github.com/owner/repo/tree/branch`.

**Scan limits:** up to 300 files, 200 KB per file, and about 600 KB of code in total per scan. With a local model the total is sized to the context window you choose in Settings.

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

To use a model on your own machine instead, choose **Local** (see below).

Keys are always entered at runtime in Settings, including during development. The app never reads keys from environment variables, so there is nothing to leak into a build.

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check, build to `dist/`, then fail if `dist/` contains credential patterns or `vercel.json` is out of date |
| `npm test` | Unit tests for redaction, prompt delimiters, output validation, CSP origin checks and the local-model client |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check only |
| `npm run sync-headers` | Regenerate `vercel.json` after editing `security-headers.ts` |

`dist/` is a static site. The security headers below ship with it: `vercel.json` for Vercel, `dist/_headers` for Netlify and Cloudflare Pages, and a CSP `<meta>` tag for any other host (for example GitHub Pages).

## Local Models

Choose **Local** in Settings, pick your server and click **Test connection & load models**. Leave the model empty to use the first one the server lists.

| Server | Default URL | API used | Let the browser connect (CORS) |
|---|---|---|---|
| Ollama | `http://localhost:11434` | native `/api/chat` | Allowed for `localhost` pages by default. For a deployed copy, start Ollama with `OLLAMA_ORIGINS=<this site's origin>` |
| LM Studio | `http://localhost:1234/v1` | OpenAI-compatible | Developer tab → server settings → **Enable CORS** |
| llama.cpp | `http://localhost:8080/v1` | OpenAI-compatible | Allowed by default; start with a big enough context, e.g. `llama-server -m model.gguf -c 32768` |
| vLLM | `http://localhost:8000/v1` | OpenAI-compatible | Allowed by default (`--allowed-origins` to restrict) |
| Custom | any | OpenAI-compatible or Ollama | Must allow this origin and the `Content-Type` and `Authorization` headers |

```bash
ollama pull qwen3-coder:30b
```

```bash
OLLAMA_ORIGINS=https://your-guardian.vercel.app ollama serve
```

- **Context window.** Local models have much smaller windows than hosted ones. Pick the window your model runs with (8K to 128K tokens); Guardian sizes the scan to fit, reserves room for the report, and with Ollama loads the model at that size (`num_ctx`). If a reply is cut off, you'll be told to pick a larger window.
- **Model choice.** Security review is demanding. Larger instruction-tuned coding models (roughly 14B parameters and up) give far better results than small ones. Reasoning models work: `<think>` blocks are stripped before the JSON is read.
- **Privacy.** When the server is `localhost` or `127.0.0.1`, code goes from GitHub straight to your model and never leaves the machine, so it is sent without redaction and the report says so. A server anywhere else gets redacted code, like a cloud provider.
- **API key.** Optional. If your server requires one, it is sent as a Bearer token to that server only.
- **Servers on another machine.** The production CSP allows `localhost` and `127.0.0.1` on any port. To use a LAN or self-hosted server from a deployed copy, build with its exact origin (space- or comma-separated; wildcards and IPv6 literals are refused):

  ```bash
  GG_EXTRA_CONNECT_SRC=http://192.168.1.20:11434 npm run build
  ```

  `npm run dev` enforces no CSP, so any server works there. Browsers may ask whether a deployed site may reach devices on your local network; allow it. Safari blocks `http://` servers from `https://` pages, so use Chrome, Firefox or Edge, or run Guardian locally.

## Security & Privacy

- Your code is sent to GitHub (to read it) and to the one model provider you select. Nothing else receives it, and likely secret values are redacted first. With a model on your own machine, it never leaves the machine.
- API keys and the GitHub token are stored in `sessionStorage` by default, or `localStorage` if you opt in. "Clear all keys" in Settings removes them. Use dedicated, spend-capped provider keys and a fine-grained, read-only, short-lived GitHub token.
- Production builds enforce a strict Content-Security-Policy (`security-headers.ts`): scripts load only from the app's origin, and network requests may only go to GitHub, the three provider APIs, local model servers on `localhost`/`127.0.0.1` and any origins you add with `GG_EXTRA_CONNECT_SRC`, which blocks exfiltration of stored keys to any other host. Fonts are self-hosted, so no third-party origins are needed. `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options` and `Permissions-Policy` are set as well.
- CI runs `npm audit`, the unit tests, the build-time credential check and CodeQL; Dependabot keeps dependencies current.
- Each provider's own data-retention policy applies to the code you send for analysis.

## Project Structure

```
src/
├── App.tsx                 page layout, scan flow
├── components/             Header, SettingsPanel, LocalServerSettings, ScanProgress, ResultsDisplay,
│                           ExecutiveReport, FindingCard, SeverityBadge, icons
├── hooks/useSettings.ts    provider, model and key storage
└── lib/
    ├── github.ts           URL parsing, tree walk, file selection and download
    ├── providers.ts        provider list and default models
    ├── llm.ts              Claude, GPT, Gemini and local calls, model listing, JSON parsing
    ├── local.ts            local server presets, URL and CSP checks, context budget
    ├── localClient.ts      Ollama and OpenAI-compatible streaming client (plain fetch)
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
