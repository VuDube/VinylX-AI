import { isValidBarcode } from '../../shared/ean';

export interface BarcodeDecodeResult {
  rawValue: string;
  format: string;
  isQr: boolean;
  engine: 'zxing-worker' | 'zxing-polyfill' | 'zxing-wasm' | 'native-android';
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

function isSafeSelfHostedBase(baseUrl: string): boolean {
  if (!baseUrl) return false;
  if (baseUrl.startsWith('/') && !baseUrl.startsWith('//')) return true;
  try {
    const parsed = new URL(baseUrl);
    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    }
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

type ZxingReaderInstance = {
  decodeFromCanvas: (canvas: HTMLCanvasElement) => {
    getText: () => string;
    getBarcodeFormat: () => unknown;
  };
};

interface WorkerHitPayload {
  id: number;
  hit: { rawValue: string; format: string; isQr: boolean } | null;
}

let zxingReaderPromise: Promise<ZxingReaderInstance> | null = null;
let reusableCanvas: HTMLCanvasElement | null = null;
let barcodeWorker: Worker | null = null;
let barcodeWorkerFailed = false;
let workerReqId = 0;
const workerPending = new Map<number, (hit: WorkerHitPayload['hit']) => void>();

function ensureBarcodeWorker(): Worker | null {
  if (barcodeWorkerFailed || typeof Worker === 'undefined') return null;
  if (!barcodeWorker) {
    try {
      barcodeWorker = new Worker(new URL('./barcode-worker.ts', import.meta.url), {
        type: 'module',
      });
      barcodeWorker.onmessage = (ev: MessageEvent<WorkerHitPayload>) => {
        const resolver = workerPending.get(ev.data.id);
        if (resolver) {
          workerPending.delete(ev.data.id);
          resolver(ev.data.hit);
        }
      };
      barcodeWorker.onerror = () => {
        barcodeWorkerFailed = true;
        for (const resolver of workerPending.values()) resolver(null);
        workerPending.clear();
        barcodeWorker?.terminate();
        barcodeWorker = null;
      };
    } catch {
      barcodeWorkerFailed = true;
      return null;
    }
  }
  return barcodeWorker;
}

function getZxingReader(): Promise<ZxingReaderInstance> {
  if (!zxingReaderPromise) {
    zxingReaderPromise = (async () => {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.QR_CODE,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);
      return new BrowserMultiFormatReader(hints);
    })().catch((err) => {
      zxingReaderPromise = null;
      throw err;
    });
  }
  return zxingReaderPromise;
}

function getReusableCanvas(width: number, height: number): HTMLCanvasElement {
  if (!reusableCanvas) {
    reusableCanvas = document.createElement('canvas');
  }
  if (reusableCanvas.width !== width) reusableCanvas.width = width;
  if (reusableCanvas.height !== height) reusableCanvas.height = height;
  return reusableCanvas;
}

function drawCroppedRoiToCanvas(
  source: HTMLVideoElement | ImageBitmap,
  roiFraction = 0.78,
): HTMLCanvasElement | null {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth || 640 : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight || 480 : source.height;
  if (srcW <= 0 || srcH <= 0) return null;

  const cropW = Math.max(120, Math.round(srcW * roiFraction));
  const cropH = Math.max(120, Math.round(srcH * roiFraction));
  const sx = Math.round((srcW - cropW) / 2);
  const sy = Math.round((srcH - cropH) / 2);
  const canvas = getReusableCanvas(cropW, cropH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
  return canvas;
}

function isQrFormatName(format: string): boolean {
  const upper = format.toUpperCase();
  return upper.includes('QR') || upper === '11';
}

/**
 * Multi-frame voting helper to reject transient single-frame misreads on worn sleeves.
 */
export function createBarcodeVoter(requiredHits = 2): {
  push: (hit: BarcodeDecodeResult) => BarcodeDecodeResult | null;
  reset: () => void;
} {
  const counts = new Map<string, number>();
  return {
    push(hit: BarcodeDecodeResult) {
      const key = `${hit.isQr ? 'qr' : '1d'}:${hit.rawValue}`;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      if (next >= requiredHits || hit.isQr) {
        counts.clear();
        return hit;
      }
      return null;
    },
    reset() {
      counts.clear();
    },
  };
}

export function isSelfHostedZxingWasmConfigured(): boolean {
  const baseUrl = (import.meta.env.VITE_ZXING_WASM_BASE_URL as string | undefined)?.trim() ?? '';
  return isSafeSelfHostedBase(baseUrl);
}

/**
 * Optional lazy self-hosted WASM decoder boundary for damaged/glare-heavy sleeves.
 * Returns null cleanly unless VITE_ZXING_WASM_BASE_URL points to hosted zxing-wasm assets,
 * keeping default bundle size small and strict default-src 'self' CSP intact.
 */
export async function trySelfHostedZxingWasmFallback(
  canvas: HTMLCanvasElement,
): Promise<BarcodeDecodeResult | null> {
  const baseUrl = (import.meta.env.VITE_ZXING_WASM_BASE_URL as string | undefined)?.trim() ?? '';
  if (!isSafeSelfHostedBase(baseUrl)) return null;
  try {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const mod = (await import(/* @vite-ignore */ `${cleanBase}/reader.mjs`)) as {
      readBarcodes?: (
        data: ImageData,
        opts?: { formats?: string[]; tryHarder?: boolean },
      ) => Promise<Array<{ text?: string; format?: string }>>;
    };
    if (typeof mod.readBarcodes !== 'function') return null;
    const hits = await mod.readBarcodes(imageData, {
      formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'QRCode'],
      tryHarder: true,
    });
    const qrHit = hits.find((h) => isQrFormatName(h.format ?? '') && h.text?.trim());
    if (qrHit?.text) {
      return {
        rawValue: qrHit.text.trim(),
        format: 'QR_CODE',
        isQr: true,
        engine: 'zxing-wasm',
      };
    }
    const valid = hits.find((h) => h.text && isValidBarcode(h.text.trim()));
    if (valid?.text) {
      return {
        rawValue: valid.text.trim(),
        format: valid.format ?? 'EAN_13',
        isQr: false,
        engine: 'zxing-wasm',
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function decodeBarcodeInWorker(
  canvas: HTMLCanvasElement,
): Promise<BarcodeDecodeResult | null | 'unavailable'> {
  const worker = ensureBarcodeWorker();
  if (!worker) return 'unavailable';
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const copy = frame.data.slice().buffer;
    const id = ++workerReqId;
    const hit = await new Promise<WorkerHitPayload['hit']>((resolve) => {
      const timeout = setTimeout(() => {
        workerPending.delete(id);
        resolve(null);
      }, 2500);
      workerPending.set(id, (res) => {
        clearTimeout(timeout);
        resolve(res);
      });
      worker.postMessage({ id, width: frame.width, height: frame.height, rgbaBuffer: copy }, [copy]);
    });
    if (!hit) return null;
    return { ...hit, engine: 'zxing-worker' };
  } catch {
    return 'unavailable';
  }
}

async function decodeWithZxingBrowser(canvas: HTMLCanvasElement): Promise<BarcodeDecodeResult | null> {
  try {
    const reader = await getZxingReader();
    const result = reader.decodeFromCanvas(canvas);
    const text = result.getText().trim();
    const format = String(result.getBarcodeFormat());
    const isQr = isQrFormatName(format);
    if (isQr && text.length > 0) {
      return {
        rawValue: text,
        format: 'QR_CODE',
        isQr: true,
        engine: 'zxing-polyfill',
      };
    }
    if (isValidBarcode(text)) {
      return {
        rawValue: text,
        format,
        isQr: false,
        engine: 'zxing-polyfill',
      };
    }
  } catch {
    return null;
  }
  return null;
}

// C7: Uses off-main-thread Web Worker + @zxing/library pure-JS decoder by default (strict-CSP safe);
// native BarcodeDetector runs only as Android hardware fast-path; optional self-hosted WASM fallback
// runs only when VITE_ZXING_WASM_BASE_URL is explicitly configured.
export async function decodeBarcodeFromVideoFrame(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
): Promise<BarcodeDecodeResult | null> {
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'] as const;

  // Android-only native fast-path
  if (isAndroidDevice() && 'BarcodeDetector' in window) {
    try {
      const NativeDetector = (
        window as unknown as {
          BarcodeDetector: new (opts: { formats: readonly string[] }) => {
            detect: (img: unknown) => Promise<Array<{ rawValue: string; format: string }>>;
          };
        }
      ).BarcodeDetector;
      const detector = new NativeDetector({ formats });
      const hits = await detector.detect(source);
      const qrHit = hits.find((h) => isQrFormatName(h.format) && h.rawValue.trim().length > 0);
      if (qrHit) {
        return {
          rawValue: qrHit.rawValue.trim(),
          format: 'QR_CODE',
          isQr: true,
          engine: 'native-android',
        };
      }
      const valid = hits.find((h) => isValidBarcode(h.rawValue));
      if (valid) {
        return {
          rawValue: valid.rawValue,
          format: valid.format,
          isQr: false,
          engine: 'native-android',
        };
      }
    } catch {
      // Fall through to worker / pure-JS path
    }
  }

  let canvas: HTMLCanvasElement | null;
  if (source instanceof HTMLCanvasElement) {
    canvas = source;
  } else if (source instanceof HTMLVideoElement) {
    canvas = drawCroppedRoiToCanvas(source, 0.78);
  } else {
    canvas = getReusableCanvas(source.width, source.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, source.width, source.height);
  }
  if (!canvas) return null;

  const workerResult = await decodeBarcodeInWorker(canvas);
  if (workerResult && workerResult !== 'unavailable') return workerResult;

  if (workerResult === 'unavailable') {
    const mainThread = await decodeWithZxingBrowser(canvas);
    if (mainThread) return mainThread;
  }

  return trySelfHostedZxingWasmFallback(canvas);
}

export async function decodeBarcodeFromBlob(blob: Blob): Promise<BarcodeDecodeResult | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return await decodeBarcodeFromVideoFrame(canvas);
  } finally {
    bitmap.close();
  }
}
