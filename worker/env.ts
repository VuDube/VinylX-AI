export interface KVGetOptions {
  type?: 'text' | 'json' | 'arrayBuffer' | 'stream';
  cacheTtl?: number;
}

export interface KVPutOptions {
  expirationTtl?: number;
}

export interface KVNamespaceLike {
  get<T = unknown>(key: string, options?: KVGetOptions | 'text' | 'json'): Promise<T | null>;
  put(key: string, value: string, options?: KVPutOptions): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface AiBindingLike {
  run(
    model: string,
    inputs: Record<string, unknown>,
    options?: { gateway?: { id: string; cacheTtl?: number } },
  ): Promise<unknown>;
}

export interface AssetsBindingLike {
  fetch(request: Request): Promise<Response>;
}

export interface LocalGeminiRunnerInput {
  kind: 'text' | 'photo' | 'auditor';
  systemInstruction: string;
  text?: string;
  imageBase64?: string;
  mimeType?: string;
}

export interface Env {
  ASSETS?: AssetsBindingLike;
  AI?: AiBindingLike;
  VINYLX_CACHE: KVNamespaceLike;
  AI_GATEWAY_ID: string;
  GH_OWNER: string;
  GH_REPO: string;
  DISPLAY_CURRENCY_DEFAULT: string;
  DISCOGS_TOKEN?: string;
  GH_DISPATCH_TOKEN?: string;
  TURNSTILE_SECRET_KEY?: string;
  GROQ_API_KEY?: string;
  GEMINI_API_KEY?: string;
  // Optional flagged adapters (default OFF per AGENTS.md §2)
  ENABLE_VOICE_SEARCH?: string;
  EBAY_CLIENT_ID?: string;
  EBAY_CLIENT_SECRET?: string;
  EBAY_ENV?: 'production' | 'sandbox';
  ENABLE_BROWSER_RUN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  ENABLE_WEB_PUSH?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  MODEL_RELEASE_TAG?: string;
  // Injected only by local Node preview server (server.ts) so worker/ stays free of Node SDK imports
  LOCAL_GEMINI_RUNNER?: (input: LocalGeminiRunnerInput) => Promise<string | null>;
}
