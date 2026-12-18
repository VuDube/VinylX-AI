export async function extractSleeveTextOcr(imageDataUrl: string): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const {
      data: { text },
    } = await worker.recognize(imageDataUrl);
    return text.replace(/\s+/g, ' ').trim().slice(0, 220);
  } finally {
    await worker.terminate();
  }
}
