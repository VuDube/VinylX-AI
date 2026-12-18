import type { FingerprintData, FxRatesData, SseEvent } from '../../shared/types';

export interface IdentifyResponse {
  ok: boolean;
  fingerprintKey: string;
  fingerprint: FingerprintData;
  matchCount: number;
  noMatch?: boolean;
  isDemoFixture?: boolean;
  cached?: boolean;
  error?: string;
}

export async function fetchLatestFx(): Promise<FxRatesData> {
  const res = await fetch('/api/fx');
  if (!res.ok) throw new Error('Unable to refresh rates');
  return (await res.json()) as FxRatesData;
}

export async function identifyRecord(payload: {
  kind: 'text' | 'barcode' | 'photo';
  text?: string;
  barcode?: string;
  image_b64?: string;
  turnstile_token: string;
}): Promise<IdentifyResponse> {
  const res = await fetch('/api/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as IdentifyResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error ?? 'Busy right now — try again in a few seconds.');
  }
  return json;
}

export async function streamSearchEvents(
  params: { fpKey?: string; query?: string; demo?: boolean },
  onEvent: (evt: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const search = new URLSearchParams();
  if (params.fpKey) search.set('fp', params.fpKey);
  if (params.query) search.set('q', params.query);
  if (params.demo) search.set('demo', '1');

  const fetchInit: RequestInit = signal ? { signal } : {};
  const res = await fetch(`/api/search?${search.toString()}`, fetchInit);
  if (!res.ok || !res.body) {
    throw new Error('Busy right now — try again in a few seconds.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      const line = frame
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (!line) continue;
      const jsonText = line.slice(5).trim();
      if (!jsonText) continue;
      try {
        const evt = JSON.parse(jsonText) as SseEvent;
        onEvent(evt);
      } catch {
        // Ignore malformed frame
      }
    }
  }
}

export async function pollScanJob(jobId: string): Promise<{ status: string; listings: unknown[] }> {
  const res = await fetch(`/api/scan/${encodeURIComponent(jobId)}`);
  return (await res.json()) as { status: string; listings: unknown[] };
}

export function getTurnstileChallengeToken(): string {
  const globalWindow = window as unknown as { __vinylxTurnstileToken?: string };
  return globalWindow.__vinylxTurnstileToken || 'local-preview-verification';
}
