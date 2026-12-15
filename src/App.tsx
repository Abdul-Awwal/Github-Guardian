import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Header } from './components/Header';
import { SettingsPanel } from './components/SettingsPanel';
import { ScanProgress } from './components/ScanProgress';
import { ResultsDisplay } from './components/ResultsDisplay';
import { GithubIcon } from './components/icons/GithubIcon';
import { ArrowRightIcon, KeyIcon } from './components/icons/UiIcons';
import { useSettings } from './hooks/useSettings';
import { scanRepository } from './lib/analyze';
import { CLOUD_PROVIDERS, PROVIDERS } from './lib/providers';
import { isLoopback, LOCAL_PRESETS, parseBaseUrl } from './lib/local';
import type { AnalysisResult, ScanStage } from './types';

const EXAMPLES = ['OWASP/NodeGoat', 'bridgecrewio/terragoat', 'madhuakula/kubernetes-goat'];

const STEPS = [
  { n: '01', title: 'Fetch', body: 'Guardian walks the repository tree through the GitHub API and pulls IaC, source and config files, skipping vendored code, lockfiles and build output.' },
  { n: '02', title: 'Audit', body: 'Your chosen model reviews the code for OWASP Top 10 issues, IaC misconfigurations, LLM app risks and hardcoded secrets, returning schema-validated JSON.' },
  { n: '03', title: 'Prioritize', body: 'Findings are ranked by Impact × Likelihood into an executive action plan, each with a fix, a time estimate and authoritative sources.' },
];

export default function App() {
  const { settings, update, clearSecrets } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [stage, setStage] = useState<ScanStage | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const provider = PROVIDERS[settings.provider];
  const model = settings.models[settings.provider];
  const apiKey = settings.keys[settings.provider];
  const isLocal = Boolean(provider.local);
  const localUrl = parseBaseUrl(settings.local.baseUrl);
  // Local servers need a valid URL; cloud providers need a key.
  const ready = isLocal ? 'url' in localUrl : Boolean(apiKey);
  const codeStaysHere = isLocal && 'url' in localUrl && isLoopback(localUrl.url);
  const providerLabel = isLocal ? LOCAL_PRESETS[settings.local.preset].name : provider.name;
  const modelLabel = model || (isLocal ? 'auto' : '');
  const scanning = stage !== null;

  const scan = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      if (!repoUrl.trim()) return;
      if (!ready) {
        setSettingsOpen(true);
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setResult(null);
      setStage({ stage: 'resolving' });
      try {
        const res = await scanRepository({
          repoUrl,
          provider: settings.provider,
          model,
          apiKey,
          local: settings.local,
          githubToken: settings.githubToken || undefined,
          signal: controller.signal,
          onStage: setStage,
        });
        setResult(res);
        requestAnimationFrame(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' }));
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        setStage(null);
        abortRef.current = null;
      }
    },
    [repoUrl, ready, apiKey, settings.provider, settings.local, settings.githubToken, model],
  );

  const cancel = () => abortRef.current?.abort();
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  return (
    <div id="top" className="min-h-screen">
      <Header onOpenSettings={() => setSettingsOpen(true)} needsKey={!ready} />

      <main>
        <section className="relative flex min-h-[88vh] items-center justify-center px-[clamp(1.5rem,5vw,4rem)] pb-16 pt-32">
          <div className="w-full max-w-3xl text-center">
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-xs font-medium text-body animate-fade-up [animation-delay:0.2s]">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-soft-pulse" />
              Bring your own key · Claude, GPT, Gemini or a local model
            </div>
            <h1 className="text-[clamp(2.5rem,5.5vw,4rem)] font-bold leading-[1.1] tracking-[-0.035em] animate-fade-up [animation-delay:0.35s]">
              Find security flaws <br className="hidden sm:block" />before attackers do
            </h1>
            <p className="mx-auto mb-10 mt-5 max-w-xl text-[clamp(1rem,2vw,1.15rem)] leading-relaxed text-body animate-fade-up [animation-delay:0.5s]">
              Paste a GitHub repository. Guardian audits its code and infrastructure with the model of your choice and returns a prioritized, source-cited security report.
            </p>

            {scanning ? (
              <ScanProgress stage={stage} model={modelLabel} local={isLocal} onCancel={cancel} />
            ) : (
              <div className="animate-fade-up [animation-delay:0.65s]">
                <form onSubmit={scan} className="card mx-auto flex max-w-2xl items-center gap-2 rounded-full p-1.5 pl-5 shadow-[0_8px_30px_rgb(0_0_0/0.05)] focus-within:border-line-strong">
                  <GithubIcon className="size-4 shrink-0 text-muted" />
                  <label htmlFor="repo" className="sr-only">GitHub repository URL</label>
                  <input
                    id="repo"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    placeholder="github.com/owner/repository"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-w-0 flex-1 bg-transparent py-2 text-[0.95rem] placeholder:text-muted focus:outline-none"
                  />
                  <button type="submit" disabled={!repoUrl.trim()} className="btn-primary shrink-0">
                    Scan <ArrowRightIcon className="size-4 opacity-70" />
                  </button>
                </form>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-body transition-colors hover:border-line-strong hover:text-ink"
                  >
                    <KeyIcon className={`size-3.5 ${ready ? 'text-emerald-600' : 'text-accent'}`} />
                    <span className="font-medium">{providerLabel}</span>
                    <span className="font-mono text-xs text-muted">{modelLabel}</span>
                  </button>
                  <span className="text-muted">Try</span>
                  {EXAMPLES.map((ex) => (
                    <button key={ex} onClick={() => setRepoUrl(`https://github.com/${ex}`)} className="font-mono text-xs text-body underline decoration-line-strong underline-offset-4 hover:text-accent hover:decoration-accent">
                      {ex}
                    </button>
                  ))}
                </div>

                <p className="mt-4 text-xs text-muted">
                  {codeStaysHere
                    ? 'Code goes from GitHub straight to the model on this computer. It never leaves your machine.'
                    : isLocal
                      ? 'Code is sent from your browser to your model server for analysis. Likely secrets are redacted first.'
                      : `Code is sent from your browser to ${provider.vendor} for analysis. Likely secrets are redacted first.`}
                </p>

                {!ready && (
                  <p className="mt-6 text-sm text-muted">
                    {isLocal ? 'Set your local server URL' : (
                      <>
                        Add an{' '}
                        {CLOUD_PROVIDERS.map((id, i) => (
                          <span key={id}>
                            {i > 0 && (i === CLOUD_PROVIDERS.length - 1 ? ' or ' : ', ')}
                            {PROVIDERS[id].vendor}
                          </span>
                        ))}{' '}
                        API key, or connect a local model,
                      </>
                    )}{' '}
                    in{' '}
                    <button onClick={() => setSettingsOpen(true)} className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover">Settings</button>{' '}
                    to start.
                  </p>
                )}
              </div>
            )}

            {error && (
              <div role="alert" className="mx-auto mt-6 max-w-2xl rounded-xl border border-red-200 bg-red-50 px-5 py-3.5 text-left text-sm text-red-800">
                <span className="font-semibold">Scan failed. </span>{error}
              </div>
            )}
          </div>
        </section>

        {result && (
          <section id="results" className="mx-auto max-w-[1080px] scroll-mt-24 px-[clamp(1.5rem,5vw,4rem)] pb-24">
            <ResultsDisplay result={result} />
          </section>
        )}

        <div className="mx-auto max-w-[1080px] px-[clamp(1.5rem,5vw,4rem)]"><hr className="border-line" /></div>

        <section id="how" className="mx-auto max-w-[1080px] px-[clamp(1.5rem,5vw,4rem)] py-[clamp(5rem,10vw,8rem)]">
          <p className="label">How it works</p>
          <h2 className="mt-3 text-[clamp(1.5rem,3vw,2rem)] font-bold leading-tight tracking-tight">From repository to remediation plan</h2>
          <p className="mt-3 max-w-lg text-[0.95rem] text-body">Everything runs in your browser. Your code goes to GitHub and the model you pick, nowhere else. Run a local model and it never leaves your machine.</p>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="card card-hover p-6">
                <p className="font-mono text-xs text-accent">{s.n}</p>
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-body">{s.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-6 py-10 text-center text-xs text-muted">
        GitHub Guardian · Built by{' '}
        <a href="https://github.com/Abdul-Awwal" target="_blank" rel="noopener noreferrer" className="text-body hover:text-accent">Abdul-Awwal Adesalu</a>
        {' '}· AI review supplements, but does not replace, a professional security assessment.
      </footer>

      <SettingsPanel open={settingsOpen} onClose={closeSettings} settings={settings} update={update} clearSecrets={clearSecrets} />
    </div>
  );
}
