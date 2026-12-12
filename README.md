# GitHub Guardian

An AI-powered static code analyzer that scans GitHub repositories for security vulnerabilities. Paste a repo URL, pick a model from **Anthropic (Claude)**, **OpenAI (GPT)** or **Google (Gemini)**, and Guardian returns a prioritized, source-cited security report, including an executive summary you can export as a PDF.

**Stack:** TypeScript · React 19 · Vite 8 · Tailwind CSS 4 · Anthropic, OpenAI and Google Gen AI SDKs · GitHub REST API · jsPDF

## Features

- **Bring your own key, any major provider.** Pick Claude, GPT or Gemini in Settings, paste your API key, and choose a model, either from the suggested defaults or from the live list your key can access ("Load available models").
- **No backend, no leaked keys.** Keys are kept in your browser (for the tab only by default, or on the device if you opt in) and are sent only to the provider you choose. Production builds never contain an API key.
- **Broad coverage.** Scans IaC (Terraform, Dockerfiles, Compose, Kubernetes YAML, Bicep), application code (JS/TS, Python, Go, Java, Kotlin, Rust, C#, PHP, Ruby, C/C++ and more) and config files for IaC misconfigurations, OWASP Top 10 issues, LLM app risks and hardcoded secrets.
- **Structured, enforceable output.** One JSON Schema drives every provider's native structured-output mode (Claude `output_config.format`, OpenAI strict `json_schema`, Gemini `responseJsonSchema`), so every finding has a file, line, severity, fix and time-to-fix.
- **Cited recommendations.** Every finding and recommendation cites authoritative sources (OWASP, CIS, NIST, vendor docs).
- **Executive summary and PDF.** A risk-ranked action plan (Risk = Impact × Likelihood), exportable as a PDF with clickable sources.
- **Private repos and rate limits.** Add an optional GitHub token to scan private repositories and raise GitHub's rate limit. Without one, file contents come from `raw.githubusercontent.com`, so even large public repos stay within the unauthenticated API limit.
- **Smart file selection.** Skips vendored code, build output, lockfiles, minified files and symlinks, then fits files to a context budget (IaC first, then source, then config), and tells you when a repo was only partially scanned.
- **Prompt-injection aware.** Repository files are treated as untrusted data; attempts to instruct the model from inside the code are reported as findings.

## How It Works

```
Repo URL ──> GitHub API (tree) + raw file contents ──> filter, prioritize, fit to budget
         ──> Claude / GPT / Gemini (schema-constrained JSON) ──> interactive report + PDF export
```

## Run Locally

**Prerequisites:** Node.js 20.19+ (or 22.12+)

```bash
npm install
npm run dev
```

Open the app, click **Settings**, choose a provider and paste your key:

| Provider | Default model | Get a key |
|---|---|---|
| Anthropic | `claude-opus-5-5` | https://platform.claude.com/settings/keys |
| OpenAI | `gpt-5.5` | https://platform.openai.com/api-keys |
| Google | `gemini-3.8-flash` | https://aistudio.google.com/apikey |

For local convenience you can prefill keys by copying `.env.example` to `.env.local`. Those values are read only by `npm run dev` and are never bundled into `npm run build`.

```bash
npm run build      # type-check + production build to dist/
npm run preview    # serve the production build
```

## Limitations & Future Work

- Keys are used directly from the browser (each SDK's browser mode). That suits a personal tool. A shared, hosted deployment that pays for usage should proxy model calls through a backend instead.
- Very large repositories are scanned as a prioritized subset that fits the context budget.
- Planned: diff-aware rescans, SARIF export and CI integration.
