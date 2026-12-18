export async function resizeImageForUpload(
  fileOrBlob: Blob,
  maxPixels = 2_000_000,
  maxBytes = 1_500_000,
): Promise<string> {
  const bitmap = await createImageBitmap(fileOrBlob);
  const currentPixels = bitmap.width * bitmap.height;
  const scale = currentPixels > maxPixels ? Math.sqrt(maxPixels / currentPixels) : 1;
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  let quality = 0.86;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length * 0.75 > maxBytes && quality > 0.4) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}
