import { useEffect, useId, useState } from 'react';
import type { Settings } from '../hooks/useSettings';
import { listModels } from '../lib/llm';
import { PROVIDER_ORDER, PROVIDERS, type ProviderId } from '../lib/providers';
import { LocalServerSettings } from './LocalServerSettings';
import { CheckIcon, ExternalIcon, EyeIcon, EyeOffIcon, LockIcon, RefreshIcon, SpinnerIcon, XIcon } from './icons/UiIcons';

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  clearSecrets: () => void;
}

function SecretInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="field pr-10 font-mono"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted hover:text-ink"
        aria-label={show ? 'Hide value' : 'Show value'}
      >
        {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

export function SettingsPanel({ open, onClose, settings, update, clearSecrets }: Props) {
  const ids = { key: useId(), model: useId(), list: useId(), gh: useId() };
  const provider = PROVIDERS[settings.provider];
  const apiKey = settings.keys[settings.provider];
  const [loaded, setLoaded] = useState<Partial<Record<ProviderId, string[]>>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  useEffect(() => setLoadError(null), [settings.provider]);

  const fetchModels = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const models = await listModels(settings.provider, apiKey);
      setLoaded((l) => ({ ...l, [settings.provider]: models }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load models.');
    } finally {
      setLoading(false);
    }
  };

  const suggestions = loaded[settings.provider] ?? provider.models;
  const keyLooksOff = apiKey.length > 0 && provider.keyPattern !== undefined && !provider.keyPattern.test(apiKey);

  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-ink/20 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-paper shadow-[-8px_0_30px_rgb(0_0_0/0.06)] transition-[translate,visibility] duration-500 ease-out-expo ${
          open ? 'visible translate-x-0' : 'invisible translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-5">
          <div>
            <p className="label">Settings</p>
            <h2 className="mt-1 text-xl font-bold tracking-tight">Model &amp; API keys</h2>
          </div>
          <button onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted hover:bg-paper-2 hover:text-ink" aria-label="Close settings">
            <XIcon className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          <section>
            <h3 className="mb-3 text-sm font-semibold">Provider</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
              {PROVIDER_ORDER.map((id) => {
                const p = PROVIDERS[id];
                const active = id === settings.provider;
                const hasKey = !p.local && Boolean(settings.keys[id]);
                return (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={active}
                    onClick={() => update({ provider: id })}
                    className={`relative rounded-xl border px-3 py-3 text-left transition-all duration-300 ease-out-expo ${
                      active ? 'border-ink bg-card shadow-[0_4px_20px_rgb(0_0_0/0.05)]' : 'border-line bg-card/60 hover:border-line-strong'
                    }`}
                  >
                    <span className="block text-sm font-semibold">{p.name}</span>
                    <span className="block text-xs text-muted">{p.vendor}</span>
                    {hasKey && (
                      <span className="absolute right-2 top-2 grid size-4 place-items-center rounded-full bg-emerald-500/15 text-emerald-700" title="Key saved">
                        <CheckIcon className="size-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {provider.local ? (
            <LocalServerSettings
              settings={settings}
              update={update}
              renderKey={(id) => (
                <SecretInput id={id} value={settings.keys.local} placeholder="Optional" onChange={(v) => update({ keys: { ...settings.keys, local: v } })} />
              )}
            />
          ) : (
            <>
          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <label htmlFor={ids.key} className="text-sm font-semibold">{provider.vendor} API key</label>
              {provider.keyUrl && (
              <a href={provider.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover">
                Get a key <ExternalIcon className="size-3" />
              </a>
              )}
            </div>
            <SecretInput
              id={ids.key}
              value={apiKey}
              placeholder={provider.keyPlaceholder}
              onChange={(v) => update({ keys: { ...settings.keys, [settings.provider]: v } })}
            />
            <p className="text-xs leading-relaxed text-muted">
              Use a dedicated key with a spending limit (a project-scoped key where the provider supports it), and revoke it if this device is shared.
            </p>
            {keyLooksOff && (
              <p className="text-xs text-amber-700">This doesn't look like a {provider.vendor} key ({provider.keyPlaceholder}).</p>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <label htmlFor={ids.model} className="text-sm font-semibold">Model</label>
              <button
                type="button"
                onClick={fetchModels}
                disabled={!apiKey || loading}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover disabled:cursor-not-allowed disabled:text-muted"
              >
                {loading ? <SpinnerIcon className="size-3 animate-spin" /> : <RefreshIcon className="size-3" />}
                Load available models
              </button>
            </div>
            <input
              id={ids.model}
              list={ids.list}
              value={settings.models[settings.provider]}
              onChange={(e) => update({ models: { ...settings.models, [settings.provider]: e.target.value.trim() } })}
              className="field font-mono"
              spellCheck={false}
            />
            <datalist id={ids.list}>
              {suggestions.map((m) => <option key={m} value={m} />)}
            </datalist>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {provider.models.slice(0, 4).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => update({ models: { ...settings.models, [settings.provider]: m } })}
                  className={`rounded-full px-2.5 py-1 font-mono text-[0.7rem] transition-colors ${
                    settings.models[settings.provider] === m ? 'bg-ink text-paper' : 'bg-paper-2 text-body hover:bg-accent-soft hover:text-ink'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {loadError && <p className="text-xs text-red-700">{loadError}</p>}
            {loaded[settings.provider] && (
              <p className="text-xs text-muted">{loaded[settings.provider]!.length} models available to this key. Start typing to search.</p>
            )}
          </section>

            </>
          )}

          <section className="space-y-2">
            <label htmlFor={ids.gh} className="text-sm font-semibold">
              GitHub token <span className="font-normal text-muted">(optional)</span>
            </label>
            <SecretInput id={ids.gh} value={settings.githubToken} placeholder="github_pat_..." onChange={(v) => update({ githubToken: v })} />
            <p className="text-xs leading-relaxed text-muted">
              Scan private repositories and raise GitHub's rate limit. Use a fine-grained token limited to the repositories you scan, with read-only <span className="font-mono">Contents</span> access and a short expiry.
            </p>
          </section>

          <section className="space-y-3 rounded-xl border border-line bg-paper-2/60 p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={settings.remember}
                onChange={(e) => update({ remember: e.target.checked })}
                className="mt-0.5 size-4 accent-ink"
              />
              <span>
                <span className="block text-sm font-medium">Remember keys on this device</span>
                <span className="block text-xs leading-relaxed text-muted">Off: keys are forgotten when you close this tab.</span>
                {settings.remember && (
                  <span className="mt-1.5 block text-xs leading-relaxed text-amber-800">
                    Keys stay in this browser until you clear them. Don't enable this on a shared or public computer.
                  </span>
                )}
              </span>
            </label>
            <div className="flex gap-2.5 border-t border-line pt-3 text-xs leading-relaxed text-body">
              <LockIcon className="mt-0.5 size-4 shrink-0 text-accent" />
              <p>
                Keys stay in your browser and are sent only to the provider you choose. There is no Guardian server. Scanned code goes to GitHub and to that provider; likely secret values are redacted before it is sent. With a model on this computer, the code never leaves it.
              </p>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line px-6 py-4">
          <button onClick={clearSecrets} className="text-sm font-medium text-muted hover:text-red-700">Clear all keys</button>
          <button onClick={onClose} className="btn-primary">Done</button>
        </div>
      </aside>
    </div>
  );
}
