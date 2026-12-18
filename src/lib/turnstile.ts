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
          'error-callback'?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      getResponse: (widgetId?: string) => string | undefined;
    };
  }
}

let scriptLoading: Promise<void> | null = null;
let widgetId: string | null = null;
let latestToken = '';

function ensureContainer(): HTMLElement {
  let el = document.getElementById('vinylx-turnstile-slot');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vinylx-turnstile-slot';
    el.className = 'sr-only';
    document.body.appendChild(el);
  }
  return el;
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptLoading) return scriptLoading;

  scriptLoading = new Promise<void>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
  return scriptLoading;
}

export async function resolveTurnstileToken(action = 'identify'): Promise<string> {
  if (typeof window === 'undefined') return 'local-preview-verification';
  if (window.__vinylxTurnstileToken) {
    return window.__vinylxTurnstileToken;
  }

  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
  if (!siteKey) {
    return 'local-preview-verification';
  }

  await loadTurnstileScript();
  if (!window.turnstile) {
    return latestToken || 'local-preview-verification';
  }

  if (!widgetId) {
    const container = ensureContainer();
    widgetId = window.turnstile.render(container, {
      sitekey: siteKey,
      appearance: 'interaction-only',
      action,
      callback: (token) => {
        latestToken = token;
      },
      'expired-callback': () => {
        latestToken = '';
      },
      'error-callback': () => {
        latestToken = '';
      },
    });
  }

  const existing = window.turnstile.getResponse(widgetId);
  if (existing) {
    latestToken = existing;
    return existing;
  }

  return latestToken || 'local-preview-verification';
}

export function resetTurnstileWidget(): void {
  latestToken = '';
  if (typeof window !== 'undefined' && widgetId && window.turnstile) {
    window.turnstile.reset(widgetId);
  }
}

export function getTurnstileChallengeToken(): string {
  if (typeof window !== 'undefined' && window.__vinylxTurnstileToken) {
    return window.__vinylxTurnstileToken;
  }
  return latestToken || 'local-preview-verification';
}
