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

async function decodeWithZxingBrowser(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
): Promise<BarcodeDecodeResult | null> {
  try {
    const { BrowserMultiFormatReader } = await import('@zxing/browser');
    const reader = new BrowserMultiFormatReader();
    let canvas: HTMLCanvasElement;
    if (source instanceof HTMLCanvasElement) {
      canvas = source;
    } else {
      canvas = document.createElement('canvas');
      canvas.width = source instanceof HTMLVideoElement ? source.videoWidth || 640 : source.width;
      canvas.height =
        source instanceof HTMLVideoElement ? source.videoHeight || 480 : source.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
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

// C7: @zxing/browser / barcode-detector polyfill is primary; native BarcodeDetector only on Android fast-path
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
      // Fall through to @zxing/browser polyfill path
    }
  }

  // Primary path: @zxing/browser + barcode-detector polyfill
  try {
    const { BarcodeDetector: PolyfillDetector } = await import('barcode-detector');
    const detector = new PolyfillDetector({ formats: [...formats] });
    const hits = await detector.detect(source as unknown as ImageBitmapSource);
    const valid = hits.find((h) => isValidBarcode(h.rawValue));
    if (valid) {
      return { rawValue: valid.rawValue, format: valid.format, engine: 'zxing-polyfill' };
    }
  } catch {
    // Fall through to @zxing/browser BrowserMultiFormatReader fallback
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
