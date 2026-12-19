import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_INITIAL_JS_GZ_BYTES = 174_080; // 170 KiB
const distDir = path.resolve('dist');
const htmlPath = path.join(distDir, 'index.html');

if (!fs.existsSync(htmlPath)) {
  console.error('BUNDLE BUDGET FAILED: dist/index.html missing. Run npm run build first.');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');
const refs = new Set();

for (const match of html.matchAll(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/gi)) {
  if (match[1]) refs.add(match[1]);
}
for (const match of html.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+)["']/gi)) {
  if (match[1]) refs.add(match[1]);
}

let totalRaw = 0;
let totalGz = 0;
const details = [];

for (const ref of refs) {
  const clean = ref.split('?')[0].replace(/^\/+/, '');
  const fullPath = path.join(distDir, clean);
  if (!fs.existsSync(fullPath)) continue;
  const buf = fs.readFileSync(fullPath);
  const gz = zlib.gzipSync(buf, { level: 9 }).byteLength;
  totalRaw += buf.byteLength;
  totalGz += gz;
  details.push({ file: clean, raw: buf.byteLength, gz });
}

details.sort((a, b) => b.gz - a.gz);
for (const d of details) {
  console.log(` - ${d.file}: ${d.raw} B raw / ${d.gz} B gz`);
}
console.log(
  `Initial JS total: ${totalRaw} B raw / ${totalGz} B gz (limit: ${MAX_INITIAL_JS_GZ_BYTES} B gz)`,
);

if (totalGz > MAX_INITIAL_JS_GZ_BYTES) {
  console.error(
    `BUNDLE BUDGET FAILED: ${totalGz} B gz exceeds ${MAX_INITIAL_JS_GZ_BYTES} B gz limit (+${totalGz - MAX_INITIAL_JS_GZ_BYTES} B).`,
  );
  process.exit(1);
}
console.log(
  `BUNDLE BUDGET PASSED: ${MAX_INITIAL_JS_GZ_BYTES - totalGz} B gz headroom remaining.`,
);
