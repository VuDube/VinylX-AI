import { COPY } from '../copy';

declare global {
  interface Window {
    __vinylxTurnstileToken?: string;
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          appearance?: 'always' | 'execute' | 'interaction-only';
          action?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
          'timeout-callback'?: () => void;
        },
      ) => string;
      execute?: (containerOrId?: HTMLElement | string, options?: { action?: string }) => void;
      reset: (widgetId?: string) => void;
      remove?: (widgetId?: string) => void;
      getResponse: (widgetId?: string) => string | undefined;
    };
  }
}

interface PendingChallenge {
  resolve: (token: string) => void;
  reject: (err: Error) => void;
  timer: number;
}

const CHALLENGE_TIMEOUT_MS = 12_000;

let scriptLoading: Promise<void> | null = null;
let widgetId: string | null = null;
let widgetAction = 'identify';
let latestToken = '';
let pending: PendingChallenge | null = null;

function ensureContainer(): HTMLElement {
  let el = document.getElementById('vinylx-turnstile-slot');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vinylx-turnstile-slot';
    // Keep container visible & interactive when Cloudflare requires user interaction
    // under appearance: 'interaction-only' (never clipped via sr-only).
    el.className =
      'fixed bottom-[var(--bottom-nav-fab-clear)] left-1/2 z-[var(--z-turnstile)] -translate-x-1/2 md:bottom-4';
    document.body.appendChild(el);
  }
  return el;
}

function settleSuccess(token: string): void {
  latestToken = token;
  if (pending) {
    const active = pending;
    pending = null;
    window.clearTimeout(active.timer);
    active.resolve(token);
  }
}

function settleFailure(message: string): void {
  latestToken = '';
  if (pending) {
    const active = pending;
    pending = null;
    window.clearTimeout(active.timer);
    active.reject(new Error(message));
  }
}

function loadTurnstileScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.turnstile) return Promise.resolve(true);
  if (!scriptLoading) {
    scriptLoading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptLoading = null;
        reject(new Error(COPY.results.verificationCopy));
      };
      document.head.appendChild(script);
    });
  }
  return scriptLoading.then(
    () => Boolean(window.turnstile),
    () => false,
  );
}

export async function resolveTurnstileToken(action = 'identify'): Promise<string> {
  if (typeof window === 'undefined') return 'local-preview-verification';
  if (window.__vinylxTurnstileToken) {
    return window.__vinylxTurnstileToken;
  }

  const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
  if (!siteKey) {
    return 'local-preview-verification';
  }

  const loaded = await loadTurnstileScript();
  if (!loaded || !window.turnstile) {
    throw new Error(COPY.results.verificationCopy);
  }

  const container = ensureContainer();

  if (widgetId && widgetAction !== action) {
    if (window.turnstile.remove) {
      window.turnstile.remove(widgetId);
    }
    widgetId = null;
    latestToken = '';
  }

  if (!widgetId) {
    widgetAction = action;
    widgetId = window.turnstile.render(container, {
      sitekey: siteKey,
      appearance: 'interaction-only',
      action,
      callback: (token) => {
        settleSuccess(token);
      },
      'expired-callback': () => {
        latestToken = '';
        if (pending) {
          settleFailure(COPY.results.verificationCopy);
        }
      },
      'error-callback': () => {
        settleFailure(COPY.results.verificationCopy);
      },
      'timeout-callback': () => {
        settleFailure(COPY.results.verificationCopy);
      },
    });
  }

  const existing = window.turnstile.getResponse(widgetId);
  if (existing) {
    latestToken = existing;
    return existing;
  }
  if (latestToken) {
    return latestToken;
  }

  if (pending) {
    return new Promise<string>((resolve, reject) => {
      const prev = pending!;
      pending = {
        resolve: (token) => {
          prev.resolve(token);
          resolve(token);
        },
        reject: (err) => {
          prev.reject(err);
          reject(err);
        },
        timer: prev.timer,
      };
    });
  }

  return new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      settleFailure(COPY.results.verificationCopy);
    }, CHALLENGE_TIMEOUT_MS);
    pending = { resolve, reject, timer };
    try {
      window.turnstile?.execute?.(widgetId!);
    } catch {
      // Widget may auto-execute after render()
    }
  });
}

export function resetTurnstileWidget(): void {
  latestToken = '';
  if (pending) {
    const active = pending;
    pending = null;
    window.clearTimeout(active.timer);
    active.reject(new Error(COPY.results.verificationCopy));
  }
  if (typeof window !== 'undefined' && widgetId && window.turnstile) {
    window.turnstile.reset(widgetId);
  }
}

export function getTurnstileChallengeToken(): string {
  if (typeof window !== 'undefined' && window.__vinylxTurnstileToken) {
    return window.__vinylxTurnstileToken;
  }
  return latestToken;
}
