export type ProviderId = 'anthropic' | 'openai' | 'google' | 'local';

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  vendor: string;
  defaultModel: string;
  /** Suggested models; the user may type any model ID or load the live list. */
  models: string[];
  keyPlaceholder: string;
  keyUrl?: string;
  keyPattern?: RegExp;
  /** Runs on a server the user controls (Ollama, LM Studio, llama.cpp, vLLM...). */
  local?: boolean;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: 'anthropic',
    name: 'Claude',
    vendor: 'Anthropic',
    defaultModel: 'claude-opus-5-5',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
    keyPlaceholder: 'sk-ant-...',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPattern: /^sk-ant-/,
  },
  openai: {
    id: 'openai',
    name: 'GPT',
    vendor: 'OpenAI',
    defaultModel: 'gpt-5.5',
    models: ['gpt-5.5', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-6.3-astra', 'gpt-6.2-sol'],
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPattern: /^sk-/,
  },
  google: {
    id: 'google',
    name: 'Gemini',
    vendor: 'Google',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'],
    keyPlaceholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPattern: /^AIza/,
  },
  local: {
    id: 'local',
    name: 'Local',
    vendor: 'Self-hosted',
    defaultModel: '',
    models: [],
    keyPlaceholder: 'Optional',
    local: true,
  },
};

export const PROVIDER_ORDER: ProviderId[] = ['anthropic', 'openai', 'google', 'local'];
export const CLOUD_PROVIDERS: ProviderId[] = ['anthropic', 'openai', 'google'];
