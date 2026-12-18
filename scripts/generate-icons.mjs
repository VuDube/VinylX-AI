import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

// Minimal pure-Node RGBA PNG encoder so PWA icons are valid binary PNGs with zero native deps.
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderVinylIcon(size, maskable = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const scale = maskable ? 0.72 : 0.86;
  const maxR = (size / 2) * scale;
  const labelR = maxR * 0.35;
  const spindleR = maxR * 0.08;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      let r = 26, g = 26, b = 26, a = 255; // #1A1A1A background

      if (dist <= spindleR) {
        r = 26; g = 26; b = 26;
      } else if (dist <= labelR) {
        // Gold center label #D1A84B
        r = 209; g = 168; b = 75;
      } else if (dist <= labelR + Math.max(1.5, size * 0.01)) {
        r = 11; g = 11; b = 11;
      } else if (dist <= maxR) {
        // Grooves alternating #0D0D0D and #1B1B1B
        const ring = Math.floor((dist - labelR) / Math.max(2, size * 0.016)) % 2;
        if (ring === 0) {
          r = 13; g = 13; b = 13;
        } else {
          r = 29; g = 28; b = 26;
        }
        if (dist > maxR - Math.max(1.5, size * 0.012)) {
          r = 62; g = 54; b = 36; // subtle rim
        }
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const targets = [
  { file: 'pwa-64x64.png', size: 64, maskable: false },
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon-180.png', size: 180, maskable: false },
];

for (const t of targets) {
  fs.writeFileSync(path.join(outDir, t.file), renderVinylIcon(t.size, t.maskable));
}
console.log('Generated PNG icons:', targets.map((t) => t.file).join(', '));
