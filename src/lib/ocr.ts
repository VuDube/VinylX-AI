export interface OcrOptions {
  neuralOcrEnabled?: boolean;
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

export function isNeuralSceneOcrConfigured(): boolean {
  const baseUrl = (import.meta.env.VITE_SCENE_OCR_BASE_URL as string | undefined)?.trim() ?? '';
  return isSafeSelfHostedBase(baseUrl);
}

/**
 * Pre-processes sleeve/spine photos (grayscale + contrast stretch + adaptive threshold)
 * to improve text extraction accuracy on glossy vinyl sleeves and obi strips.
 */
export async function preprocessImageForOcr(imageDataUrl: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return imageDataUrl;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = imageDataUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return imageDataUrl;

    ctx.drawImage(img, 0, 0, width, height);
    const frame = ctx.getImageData(0, 0, width, height);
    const data = frame.data;

    // 1. Convert to luminance & measure min/max for contrast stretch
    let minL = 255;
    let maxL = 0;
    const lum = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const l = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
      lum[p] = l;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }

    const span = Math.max(1, maxL - minL);
    let sum = 0;
    for (let p = 0; p < lum.length; p += 1) {
      const stretched = Math.min(255, Math.max(0, Math.round(((lum[p]! - minL) / span) * 255)));
      lum[p] = stretched;
      sum += stretched;
    }
    const mean = sum / Math.max(1, lum.length);
    const threshold = Math.max(96, Math.min(185, mean * 0.94));

    // 2. Soft binarization preserving edge legibility for stylized fonts
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const v = lum[p]!;
      const out = v < threshold ? Math.max(0, v - 40) : Math.min(255, v + 35);
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
    ctx.putImageData(frame, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return imageDataUrl;
  }
}

/**
 * Optional opt-in neural scene-text OCR adapter (self-hosted onnxruntime-web + PP-OCRv5)
 * for stylized sleeves and vertical/Japanese obi strips. Returns empty string honestly
 * when self-hosted model assets are not configured, keeping strict CSP & small initial JS.
 */
export async function extractSceneTextNeuralOcr(imageDataUrl: string): Promise<string> {
  const baseUrl = (import.meta.env.VITE_SCENE_OCR_BASE_URL as string | undefined)?.trim() ?? '';
  if (!isSafeSelfHostedBase(baseUrl)) return '';

  try {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const mod = (await import(/* @vite-ignore */ `${cleanBase}/scene-ocr.mjs`)) as {
      recognizeSceneText?: (dataUrl: string, opts: { baseUrl: string }) => Promise<string>;
    };
    if (typeof mod.recognizeSceneText !== 'function') return '';
    const text = await mod.recognizeSceneText(imageDataUrl, { baseUrl: cleanBase });
    return text.replace(/\s+/g, ' ').trim().slice(0, 220);
  } catch {
    return '';
  }
}

export async function extractSleeveTextOcr(
  imageDataUrl: string,
  options?: OcrOptions,
): Promise<string> {
  const prepared = await preprocessImageForOcr(imageDataUrl);

  // Try opt-in self-hosted scene-text neural OCR first when enabled & hosted
  if (options?.neuralOcrEnabled && isNeuralSceneOcrConfigured()) {
    const neuralText = await extractSceneTextNeuralOcr(prepared);
    if (neuralText) return neuralText;
  }

  // Only run client-side Tesseract OCR when explicitly configured with self-hosted assets,
  // avoiding blocked external CDN fetches under strict default-src 'self' CSP.
  const baseUrl = (import.meta.env.VITE_TESSERACT_BASE_URL as string | undefined)?.trim();
  if (!baseUrl) return '';

  const { createWorker } = await import('tesseract.js');
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const worker = await createWorker('eng', 1, {
    workerPath: `${cleanBase}/worker.min.js`,
    corePath: `${cleanBase}/tesseract-core.wasm.js`,
    langPath: cleanBase,
  });
  try {
    const {
      data: { text },
    } = await worker.recognize(prepared);
    return text.replace(/\s+/g, ' ').trim().slice(0, 220);
  } finally {
    await worker.terminate();
  }
}
