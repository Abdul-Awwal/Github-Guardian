import { useCallback, useEffect, useState } from 'react';
import { PROVIDERS, type ProviderId } from '../lib/providers';
import { CONTEXT_OPTIONS, DEFAULT_LOCAL, LOCAL_PRESETS, type LocalConfig } from '../lib/local';

export interface Settings {
  provider: ProviderId;
  models: Record<ProviderId, string>;
  keys: Record<ProviderId, string>;
  githubToken: string;
  /** Connection settings for a model served on this machine or the local network. */
  local: LocalConfig;
  /** When true, keys persist in localStorage; otherwise they live only for this browser tab (sessionStorage). */
  remember: boolean;
}

const PREFS_KEY = 'gg:prefs';
const SECRETS_KEY = 'gg:secrets';

type Prefs = Pick<Settings, 'provider' | 'models' | 'remember' | 'local'>;
type Secrets = Pick<Settings, 'keys' | 'githubToken'>;

const defaults: Settings = {
  provider: 'anthropic',
  models: {
    anthropic: PROVIDERS.anthropic.defaultModel,
    openai: PROVIDERS.openai.defaultModel,
    google: PROVIDERS.google.defaultModel,
    // Empty means "use the first model the server reports".
    local: '',
  },
  // Keys are only ever entered at runtime in Settings; nothing is read from build-time env vars.
  keys: { anthropic: '', openai: '', google: '', local: '' },
  githubToken: '',
  local: DEFAULT_LOCAL,
  remember: false,
};

function read<T>(storage: Storage, key: string): Partial<T> {
  try {
    return JSON.parse(storage.getItem(key) ?? '{}') as Partial<T>;
  } catch {
    return {};
  }
}

function loadLocal(raw: Partial<LocalConfig> | undefined): LocalConfig {
  const local = { ...DEFAULT_LOCAL, ...raw };
  if (!(local.preset in LOCAL_PRESETS)) local.preset = DEFAULT_LOCAL.preset;
  if (local.api !== 'ollama' && local.api !== 'openai') local.api = LOCAL_PRESETS[local.preset].api;
  if (typeof local.baseUrl !== 'string') local.baseUrl = DEFAULT_LOCAL.baseUrl;
  if (!CONTEXT_OPTIONS.includes(local.contextTokens)) local.contextTokens = DEFAULT_LOCAL.contextTokens;
  return local;
}

function load(): Settings {
  const prefs = read<Prefs>(localStorage, PREFS_KEY);
  const remember = prefs.remember ?? false;
  const secrets = read<Secrets>(remember ? localStorage : sessionStorage, SECRETS_KEY);
  return {
    provider: prefs.provider && prefs.provider in PROVIDERS ? prefs.provider : defaults.provider,
    models: { ...defaults.models, ...prefs.models },
    local: loadLocal(prefs.local),
    remember,
    keys: { ...defaults.keys, ...Object.fromEntries(Object.entries(secrets.keys ?? {}).filter(([, v]) => v)) },
    githubToken: secrets.githubToken || defaults.githubToken,
  };
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);

  useEffect(() => {
    const { provider, models, remember, local, keys, githubToken } = settings;
    localStorage.setItem(PREFS_KEY, JSON.stringify({ provider, models, remember, local }));
    const secrets = JSON.stringify({ keys, githubToken });
    if (remember) {
      localStorage.setItem(SECRETS_KEY, secrets);
      sessionStorage.removeItem(SECRETS_KEY);
    } else {
      sessionStorage.setItem(SECRETS_KEY, secrets);
      localStorage.removeItem(SECRETS_KEY);
    }
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);

  const clearSecrets = useCallback(() => {
    localStorage.removeItem(SECRETS_KEY);
    sessionStorage.removeItem(SECRETS_KEY);
    setSettings((s) => ({ ...s, keys: { ...defaults.keys }, githubToken: '' }));
  }, []);

  return { settings, update, clearSecrets };
}
