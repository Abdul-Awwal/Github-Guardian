/// <reference types="vite/client" />

/** connect-src allowlist baked in at build time; null in dev, where no CSP is enforced. */
declare const __GG_CONNECT_SRC__: string[] | null;
