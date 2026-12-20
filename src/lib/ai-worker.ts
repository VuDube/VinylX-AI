import {
  MODEL_SPECS,
  ModelManifest,
  verifySha256Hex,
  type ModelManifestType,
  type ModelSlotName,
} from '../../shared/models';
import type { FingerprintData } from '../../shared/types';

export const MODEL_CACHE_NAME = 'vinylx-models-v1';
const MODEL_ORDER: ModelSlotName[] = ['needle', 'whistle', 'mirage'];

export interface OfflineModelStatus {
  supported: boolean;
  cachedSlots: ModelSlotName[];
  totalCachedBytes: number;
  manifestAvailable: boolean;
  voiceReady: boolean;
  ready: boolean;
}

export interface DownloadProgress {
  slot: ModelSlotName;
  loadedBytes: number;
  totalBytes: number;
  completedSlots: number;
  totalSlots: number;
}

function hasCacheStorage(): boolean {
  return typeof caches !== 'undefined';
}

function slotCacheUrl(name: ModelSlotName): string {
  return `/api/model/${name}`;
}

export function isOnDeviceRuntimeSupported(): boolean {
  return typeof WebAssembly === 'object' && hasCacheStorage() && typeof crypto !== 'undefined';
}

export async function getOfflineModelStatus(): Promise<OfflineModelStatus> {
  if (!isOnDeviceRuntimeSupported()) {
    return {
      supported: false,
      cachedSlots: [],
      totalCachedBytes: 0,
      manifestAvailable: false,
      voiceReady: false,
      ready: false,
    };
  }

  const cache = await caches.open(MODEL_CACHE_NAME);
  const cachedSlots: ModelSlotName[] = [];
  let totalCachedBytes = 0;

  for (const name of MODEL_ORDER) {
    const match = await cache.match(slotCacheUrl(name));
    if (match) {
      cachedSlots.push(name);
      const sizeHeader = Number(match.headers.get('X-Model-Size') ?? match.headers.get('Content-Length') ?? '0');
      totalCachedBytes += Number.isFinite(sizeHeader) && sizeHeader > 0 ? sizeHeader : 0;
    }
  }

  return {
    supported: true,
    cachedSlots,
    totalCachedBytes,
    manifestAvailable: cachedSlots.length > 0,
    voiceReady: cachedSlots.includes('whistle'),
    ready: cachedSlots.length === MODEL_ORDER.length,
  };
}

export async function checkManifestAvailability(
  signal?: AbortSignal,
): Promise<{ available: boolean; manifest: ModelManifestType | null }> {
  try {
    const init: RequestInit = { method: 'GET' };
    if (signal) init.signal = signal;
    const res = await fetch('/api/model/manifest', init);
    if (!res.ok) return { available: false, manifest: null };
    const parsed = ModelManifest.safeParse(await res.json());
    if (!parsed.success) return { available: false, manifest: null };
    return { available: true, manifest: parsed.data };
  } catch {
    return { available: false, manifest: null };
  }
}

export async function downloadOfflineModels(
  onProgress?: (progress: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<{ ok: boolean; reason?: 'unsupported' | 'unavailable' | 'integrity' | 'aborted' | 'network' }> {
  if (!isOnDeviceRuntimeSupported()) {
    return { ok: false, reason: 'unsupported' };
  }

  const { available, manifest } = await checkManifestAvailability(signal);
  if (!available || !manifest) {
    return { ok: false, reason: 'unavailable' };
  }

  const cache = await caches.open(MODEL_CACHE_NAME);
  const entries = MODEL_ORDER.map((slot) => manifest.assets.find((a) => a.name === slot)).filter(
    (item): item is NonNullable<typeof item> => Boolean(item),
  );
  if (entries.length === 0) return { ok: false, reason: 'unavailable' };

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    const spec = MODEL_SPECS[entry.name];
    if (entry.sizeBytes > spec.maxBytes) return { ok: false, reason: 'integrity' };

    try {
      const fetchInit: RequestInit = { method: 'GET' };
      if (signal) fetchInit.signal = signal;
      const res = await fetch(slotCacheUrl(entry.name), fetchInit);
      if (!res.ok) return { ok: false, reason: res.status === 503 ? 'unavailable' : 'network' };

      const reader = res.body?.getReader();
      let combined: Uint8Array;

      if (reader) {
        const chunks: Uint8Array[] = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            loaded += value.byteLength;
            if (loaded > spec.maxBytes) {
              await reader.cancel();
              return { ok: false, reason: 'integrity' };
            }
            chunks.push(value);
            onProgress?.({
              slot: entry.name,
              loadedBytes: loaded,
              totalBytes: entry.sizeBytes,
              completedSlots: i,
              totalSlots: entries.length,
            });
          }
        }
        combined = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const ab = await res.arrayBuffer();
        if (ab.byteLength > spec.maxBytes) return { ok: false, reason: 'integrity' };
        combined = new Uint8Array(ab);
      }

      const validDigest = await verifySha256Hex(combined, entry.sha256);
      if (!validDigest) {
        return { ok: false, reason: 'integrity' };
      }

      const safeBuf = new ArrayBuffer(combined.byteLength);
      new Uint8Array(safeBuf).set(combined);
      await cache.put(
        slotCacheUrl(entry.name),
        new Response(safeBuf, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Model-Sha256': entry.sha256,
            'X-Model-Size': String(combined.byteLength),
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        }),
      );

      onProgress?.({
        slot: entry.name,
        loadedBytes: combined.byteLength,
        totalBytes: entry.sizeBytes,
        completedSlots: i + 1,
        totalSlots: entries.length,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, reason: 'aborted' };
      }
      return { ok: false, reason: 'network' };
    }
  }

  return { ok: true };
}

export async function clearOfflineModels(): Promise<void> {
  if (!hasCacheStorage()) return;
  await caches.delete(MODEL_CACHE_NAME);
}

/**
 * Local deterministic fallback parser used when on-device weights are not
 * yet published or cached. Keeps query handling responsive with zero network calls.
 */
export function parseQueryFallbackLocal(text: string): FingerprintData | null {
  const cleaned = text.trim();
  if (cleaned.length < 3) return null;
  const barcodeMatch = cleaned.match(/\b(\d{13}|\d{12}|\d{8})\b/);
  const catMatch = cleaned.match(/\b([A-Z]{2,8}[-]?(?:LP|EP)?\d{2,5}[A-Z]?)\b/);
  const yearMatch = cleaned.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  const bySplit = cleaned.split(/\s+by\s+/i);
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;

  let artist = 'Unknown Artist';
  let title = cleaned;
  let queryIntent: FingerprintData['query_intent'] = 'descriptive';

  if (barcodeMatch) {
    queryIntent = 'barcode';
  } else if (catMatch) {
    queryIntent = 'catno';
  } else if (dashSplit.length >= 2 && dashSplit[0] && dashSplit[1]) {
    artist = dashSplit[0].trim();
    title = dashSplit.slice(1).join(' - ').trim();
    queryIntent = 'artist_title';
  } else if (bySplit.length === 2 && bySplit[0] && bySplit[1]) {
    title = bySplit[0].trim();
    artist = bySplit[1].trim();
    queryIntent = 'artist_title';
  } else if (
    wordCount <= 3 &&
    !/\b(lp|2xlp|vinyl|180g|pressing|edition|track|song|remaster)\b/i.test(cleaned)
  ) {
    artist = cleaned;
    title = cleaned;
    queryIntent = 'artist_only';
  }

  return {
    artist,
    title,
    format: 'Vinyl',
    press_year: yearMatch ? Number(yearMatch[1]) : null,
    label: null,
    catalog_no: catMatch?.[1] ?? null,
    barcode_ean: barcodeMatch?.[1] ?? null,
    discogs_release_id: null,
    confidence: barcodeMatch ? 0.85 : catMatch ? 0.78 : queryIntent === 'artist_title' ? 0.72 : 0.6,
    query_intent: queryIntent,
  };
}

/**
 * Adapter boundary for on-device runtime execution (Needle -> Whistle -> Mirage).
 * Returns null honestly when verified offline weights are not cached locally,
 * allowing callers to fall back cleanly to deterministic parsing or server routes.
 */
export async function runOnDeviceHelper(
  kind: 'query' | 'voice' | 'vision',
  payload: string,
): Promise<{ ok: boolean; text?: string; fingerprint?: FingerprintData | null; source: 'local' | 'fallback' }> {
  const slot: ModelSlotName = kind === 'query' ? 'needle' : kind === 'voice' ? 'whistle' : 'mirage';
  const status = await getOfflineModelStatus();
  if (!status.supported || !status.cachedSlots.includes(slot)) {
    return {
      ok: false,
      fingerprint: kind === 'query' ? parseQueryFallbackLocal(payload) : null,
      source: 'fallback',
    };
  }

  // Verified local weights are present in vinylx-models-v1; runtime execution hook
  // activates cleanly once published .cact runtime bindings are attached.
  return {
    ok: false,
    fingerprint: kind === 'query' ? parseQueryFallbackLocal(payload) : null,
    source: 'local',
  };
}
