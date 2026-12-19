import { isValidBarcode } from '../../shared/ean';

export interface BarcodeDecodeResult {
  rawValue: string;
  format: string;
  engine: 'zxing-polyfill' | 'native-android';
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

type ZxingReaderInstance = {
  decodeFromCanvas: (canvas: HTMLCanvasElement) => {
    getText: () => string;
    getBarcodeFormat: () => unknown;
  };
};

let zxingReaderPromise: Promise<ZxingReaderInstance> | null = null;
let reusableCanvas: HTMLCanvasElement | null = null;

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
      ]);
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

async function decodeWithZxingBrowser(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
): Promise<BarcodeDecodeResult | null> {
  try {
    const reader = await getZxingReader();

    let canvas: HTMLCanvasElement;
    if (source instanceof HTMLCanvasElement) {
      canvas = source;
    } else {
      const width = source instanceof HTMLVideoElement ? source.videoWidth || 640 : source.width;
      const height = source instanceof HTMLVideoElement ? source.videoHeight || 480 : source.height;
      canvas = getReusableCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, width, height);
    }

    const result = reader.decodeFromCanvas(canvas);
    const text = result.getText();
    if (isValidBarcode(text)) {
      return {
        rawValue: text,
        format: String(result.getBarcodeFormat()),
        engine: 'zxing-polyfill',
      };
    }
  } catch {
    return null;
  }
  return null;
}

// C7: Uses @zxing/browser pure-JS decoder directly (zero external WASM fetch, strict-CSP safe);
// native BarcodeDetector runs only as Android hardware fast-path.
export async function decodeBarcodeFromVideoFrame(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
): Promise<BarcodeDecodeResult | null> {
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] as const;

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
      const valid = hits.find((h) => isValidBarcode(h.rawValue));
      if (valid) {
        return { rawValue: valid.rawValue, format: valid.format, engine: 'native-android' };
      }
    } catch {
      // Fall through to @zxing/browser pure-JS path
    }
  }

  return decodeWithZxingBrowser(source);
}

export async function decodeBarcodeFromBlob(blob: Blob): Promise<BarcodeDecodeResult | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return await decodeBarcodeFromVideoFrame(canvas);
  } finally {
    bitmap.close();
  }
}
