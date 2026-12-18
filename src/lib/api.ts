import type { FingerprintData, FxRatesData, SseEvent } from '../../shared/types';
import {
  getTurnstileChallengeToken,
  resetTurnstileWidget,
  resolveTurnstileToken,
} from './turnstile';

export interface IdentifyResponse {
  ok: boolean;
  fingerprintKey: string;
  fingerprint: FingerprintData;
  matchCount: number;
  noMatch?: boolean;
  isDemoFixture?: boolean;
  cached?: boolean;
  transcript?: string;
  error?: string;
}

export interface ServerCapabilities {
  voice: boolean;
  ebay: boolean;
  browserRun: boolean;
  push: boolean;
}

export async function fetchCapabilities(): Promise<ServerCapabilities> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { voice: false, ebay: false, browserRun: false, push: false };
    const json = (await res.json()) as { capabilities?: ServerCapabilities };
    return json.capabilities ?? { voice: false, ebay: false, browserRun: false, push: false };
  } catch {
    return { voice: false, ebay: false, browserRun: false, push: false };
  }
}

export async function fetchLatestFx(): Promise<FxRatesData> {
  const res = await fetch('/api/fx');
  if (!res.ok) throw new Error('Unable to refresh rates');
  return (await res.json()) as FxRatesData;
}

export async function identifyRecord(payload: {
  kind: 'text' | 'barcode' | 'photo' | 'voice';
  text?: string;
  barcode?: string;
  image_b64?: string;
  audio_b64?: string;
  turnstile_token?: string;
}): Promise<IdentifyResponse> {
  const token = payload.turnstile_token ?? (await resolveTurnstileToken('identify'));
  const res = await fetch('/api/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, turnstile_token: token }),
  });
  resetTurnstileWidget();
  const json = (await res.json()) as IdentifyResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error ?? 'Busy right now — try again in a few seconds.');
  }
  return json;
}

export async function streamSearchEvents(
  params: { fpKey?: string; query?: string },
  onEvent: (evt: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const search = new URLSearchParams();
  if (params.fpKey) search.set('fp', params.fpKey);
  if (params.query) search.set('q', params.query);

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
      const line = frame.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      const jsonText = line.slice(5).trim();
      if (!jsonText) continue;
      try {
        onEvent(JSON.parse(jsonText) as SseEvent);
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

export { getTurnstileChallengeToken };
