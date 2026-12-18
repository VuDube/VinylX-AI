export async function extractSleeveTextOcr(imageDataUrl: string): Promise<string> {
  // Only run client-side Tesseract WASM OCR when explicitly configured with self-hosted assets,
  // avoiding blocked external CDN/WASM script fetches under strict default-src 'self' CSP.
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
    } = await worker.recognize(imageDataUrl);
    return text.replace(/\s+/g, ' ').trim().slice(0, 220);
  } finally {
    await worker.terminate();
  }
}
