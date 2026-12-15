import { useEffect, useId, useState } from 'react';
import type { Settings } from '../hooks/useSettings';
import { listModels } from '../lib/llm';
import {
  CONTEXT_OPTIONS,
  corsHelp,
  cspAllows,
  CSP_BLOCKED_HELP,
  isLoopback,
  LOCAL_PRESET_ORDER,
  LOCAL_PRESETS,
  parseBaseUrl,
  scanBudgetBytes,
  type LocalConfig,
} from '../lib/local';
import { CheckIcon, RefreshIcon, SpinnerIcon } from './icons/UiIcons';

interface Props {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  renderKey: (id: string) => React.ReactNode;
}

const fmtTokens = (n: number) => `${Math.round(n / 1024)}K`;

export function LocalServerSettings({ settings, update, renderKey }: Props) {
  const ids = { url: useId(), api: useId(), model: useId(), list: useId(), ctx: useId(), key: useId() };
  const local = settings.local;
  const model = settings.models.local;
  const [models, setModels] = useState<string[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  const parsed = parseBaseUrl(local.baseUrl);
  const url = 'url' in parsed ? parsed.url : null;
  const blocked = url !== null && !cspAllows(url);
  const remote = url !== null && !isLoopback(url);

  const setLocal = (patch: Partial<LocalConfig>) => update({ local: { ...local, ...patch } });

  // A different server means a different model list.
  useEffect(() => {
    setModels(null);
    setTestError(null);
  }, [local.baseUrl, local.api]);

  const test = async () => {
    if (!url) return;
    setTesting(true);
    setTestError(null);
    try {
      const found = await listModels('local', settings.keys.local, { config: local, baseUrl: url });
      setModels(found);
      if (found.length && (!model || !found.includes(model))) update({ models: { ...settings.models, local: found[0] } });
    } catch (e) {
      setModels(null);
      setTestError(e instanceof Error ? e.message : 'Could not reach the server.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Server</h3>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Local server type">
          {LOCAL_PRESET_ORDER.map((id) => {
            const p = LOCAL_PRESETS[id];
            const active = local.preset === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setLocal({ preset: id, api: p.api, baseUrl: id === 'custom' ? local.baseUrl : p.baseUrl })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active ? 'bg-ink text-paper' : 'bg-paper-2 text-body hover:bg-accent-soft hover:text-ink'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <label htmlFor={ids.url} className="text-xs font-medium text-body">Server URL</label>
          <input
            id={ids.url}
            value={local.baseUrl}
            onChange={(e) => setLocal({ baseUrl: e.target.value.trim() })}
            placeholder="http://localhost:11434"
            className="field font-mono"
            spellCheck={false}
            autoComplete="off"
          />
          {'error' in parsed && local.baseUrl && <p className="text-xs text-red-700">{parsed.error}</p>}
          {blocked && <p className="text-xs leading-relaxed text-red-700">{CSP_BLOCKED_HELP}</p>}
          {remote && !blocked && (
            <p className="text-xs leading-relaxed text-amber-800">
              This server is not on this computer. Scanned code will be sent to {new URL(url).host}, with likely secrets redacted first.
            </p>
          )}
        </div>

        {local.preset === 'custom' && (
          <div className="space-y-1.5">
            <label htmlFor={ids.api} className="text-xs font-medium text-body">API</label>
            <select id={ids.api} value={local.api} onChange={(e) => setLocal({ api: e.target.value as LocalConfig['api'] })} className="field">
              <option value="openai">OpenAI-compatible (/v1/chat/completions)</option>
              <option value="ollama">Ollama (/api/chat)</option>
            </select>
          </div>
        )}

        <p className="rounded-lg bg-paper-2/70 px-3 py-2 text-xs leading-relaxed text-body">
          <span className="font-medium text-ink">Allow this page: </span>
          {corsHelp(local.preset, window.location.origin)}
          {!isLoopback(window.location.origin) && ' Your browser may also ask whether this site can reach devices on your local network: allow it.'}
        </p>
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor={ids.model} className="text-sm font-semibold">Model</label>
          <button
            type="button"
            onClick={test}
            disabled={!url || blocked || testing}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover disabled:cursor-not-allowed disabled:text-muted"
          >
            {testing ? <SpinnerIcon className="size-3 animate-spin" /> : <RefreshIcon className="size-3" />}
            Test connection &amp; load models
          </button>
        </div>
        <input
          id={ids.model}
          list={ids.list}
          value={model}
          onChange={(e) => update({ models: { ...settings.models, local: e.target.value.trim() } })}
          placeholder="First model the server lists"
          className="field font-mono"
          spellCheck={false}
        />
        <datalist id={ids.list}>{models?.map((m) => <option key={m} value={m} />)}</datalist>
        {models && models.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {models.slice(0, 8).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => update({ models: { ...settings.models, local: m } })}
                className={`rounded-full px-2.5 py-1 font-mono text-[0.7rem] transition-colors ${
                  model === m ? 'bg-ink text-paper' : 'bg-paper-2 text-body hover:bg-accent-soft hover:text-ink'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        )}
        {models && (
          <p className="inline-flex items-center gap-1 text-xs text-emerald-700">
            <CheckIcon className="size-3" /> Connected · {models.length} model{models.length === 1 ? '' : 's'} available
          </p>
        )}
        {models?.length === 0 && <p className="text-xs text-amber-800">The server is running but has no models. Pull or load one first.</p>}
        {testError && <p className="text-xs leading-relaxed text-red-700">{testError}</p>}
        <p className="text-xs leading-relaxed text-muted">
          Security review needs a capable model. Larger instruction-tuned coding models (roughly 14B parameters and up) give far better results than small ones.
        </p>
      </section>

      <section className="space-y-2">
        <label htmlFor={ids.ctx} className="text-sm font-semibold">Context window</label>
        <select
          id={ids.ctx}
          value={local.contextTokens}
          onChange={(e) => setLocal({ contextTokens: Number(e.target.value) })}
          className="field"
        >
          {CONTEXT_OPTIONS.map((n) => (
            <option key={n} value={n}>{fmtTokens(n)} tokens</option>
          ))}
        </select>
        <p className="text-xs leading-relaxed text-muted">
          Guardian sends up to about {Math.round(scanBudgetBytes(local.contextTokens) / 1000)} KB of code to fit this window.
          {local.api === 'ollama'
            ? ' Ollama loads the model with this context size; larger windows need more memory.'
            : ' Match the context length the model was loaded with on the server.'}
        </p>
      </section>

      <section className="space-y-2">
        <label htmlFor={ids.key} className="text-sm font-semibold">
          API key <span className="font-normal text-muted">(optional)</span>
        </label>
        {renderKey(ids.key)}
        <p className="text-xs leading-relaxed text-muted">Only needed if your server requires one. It is sent as a Bearer token to this server only.</p>
      </section>
    </>
  );
}
