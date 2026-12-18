import type { FingerprintData, FxRatesData, SseEvent } from '../../shared/types';
import { COPY } from '../copy';
import {
  getTurnstileChallengeToken,
  resetTurnstileWidget,
  resolveTurnstileToken,
} from './turnstile';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function mapHttpStatusToCopy(status: number, serverMessage?: string): string {
  if (status === 403) return serverMessage || COPY.results.verificationCopy;
  if (status === 429) return COPY.results.rateLimitCopy;
  if (status >= 500) return COPY.results.busyCopy;
  return serverMessage || COPY.results.busyCopy;
}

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
  if (!res.ok) throw new ApiError('Unable to refresh rates', res.status);
  return (await res.json()) as FxRatesData;
}

export async function identifyRecord(
  payload: {
    kind: 'text' | 'barcode' | 'photo' | 'voice';
    text?: string;
    barcode?: string;
    image_b64?: string;
    audio_b64?: string;
    turnstile_token?: string;
  },
  signal?: AbortSignal,
): Promise<IdentifyResponse> {
  const token = payload.turnstile_token ?? (await resolveTurnstileToken('identify'));
  const fetchInit: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, turnstile_token: token }),
  };
  if (signal) fetchInit.signal = signal;

  let res: Response;
  try {
    res = await fetch('/api/identify', fetchInit);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(COPY.results.networkErrorCopy, 0);
  } finally {
    resetTurnstileWidget();
  }

  let json: (IdentifyResponse & { error?: string }) | null;
  try {
    json = (await res.json()) as IdentifyResponse & { error?: string };
  } catch {
    json = null;
  }

  if (!res.ok || !json) {
    throw new ApiError(mapHttpStatusToCopy(res.status, json?.error), res.status);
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
  let res: Response;
  try {
    res = await fetch(`/api/search?${search.toString()}`, fetchInit);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(COPY.results.networkErrorCopy, 0);
  }

  if (!res.ok || !res.body) {
    let serverMsg: string | undefined;
    try {
      const errJson = (await res.json()) as { error?: string };
      serverMsg = errJson.error;
    } catch {
      serverMsg = undefined;
    }
    throw new ApiError(mapHttpStatusToCopy(res.status, serverMsg), res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processFrame = (frame: string) => {
    const line = frame.split(/\r?\n/).find((l) => l.startsWith('data:'));
    if (!line) return;
    const jsonText = line.slice(5).trim();
    if (!jsonText) return;
    try {
      onEvent(JSON.parse(jsonText) as SseEvent);
    } catch {
      // Ignore malformed frame
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      processFrame(frame);
    }
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }
}

export async function pollScanJob(jobId: string): Promise<{ status: string; listings: unknown[] }> {
  const res = await fetch(`/api/scan/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new ApiError(mapHttpStatusToCopy(res.status), res.status);
  }
  return (await res.json()) as { status: string; listings: unknown[] };
}

export { getTurnstileChallengeToken };
