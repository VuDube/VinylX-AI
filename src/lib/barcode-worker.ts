import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import { isValidBarcode } from '../../shared/ean';

interface WorkerDecodeRequest {
  id: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
}

interface WorkerDecodeResponse {
  id: number;
  hit: {
    rawValue: string;
    format: string;
    isQr: boolean;
  } | null;
}

const hints = new Map<DecodeHintType, unknown>();
hints.set(DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.QR_CODE,
]);
hints.set(DecodeHintType.TRY_HARDER, true);

const reader = new MultiFormatReader();
reader.setHints(hints);

function rgbaToLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const count = width * height;
  const lum = new Uint8ClampedArray(count);
  for (let i = 0, p = 0; p < count; i += 4, p += 1) {
    // Integer luminance approximation (ITU-R BT.601)
    lum[p] = (rgba[i]! * 77 + rgba[i + 1]! * 150 + rgba[i + 2]! * 29) >> 8;
  }
  return lum;
}

function isQrFormatName(format: string): boolean {
  const upper = format.toUpperCase();
  return upper.includes('QR') || upper === '11';
}

self.onmessage = (ev: MessageEvent<WorkerDecodeRequest>) => {
  const { id, width, height, rgbaBuffer } = ev.data;
  const post = (msg: WorkerDecodeResponse) => self.postMessage(msg);

  try {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const luminance = rgbaToLuminance(rgba, width, height);
    const source = new RGBLuminanceSource(luminance, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = reader.decode(bitmap);
    const text = result.getText().trim();
    const format = String(result.getBarcodeFormat());
    const isQr = isQrFormatName(format);

    if (isQr && text.length > 0) {
      post({ id, hit: { rawValue: text, format: 'QR_CODE', isQr: true } });
      return;
    }
    if (isValidBarcode(text)) {
      post({ id, hit: { rawValue: text, format, isQr: false } });
      return;
    }
    post({ id, hit: null });
  } catch {
    post({ id, hit: null });
  } finally {
    reader.reset();
  }
};
