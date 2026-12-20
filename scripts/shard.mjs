import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_SHARD_BYTES = 15 * 1024 * 1024; // <15 MB shard target (5 MB headroom below jsDelivr 20 MB cap)

export function bucketKey(artist, title) {
  const norm = `${artist ?? ''}|${title ?? ''}`.toLowerCase().replace(/[^a-z0-9|]+/g, '');
  return crypto.createHash('sha1').update(norm).digest('hex').slice(0, 2);
}

export function writeBoundedShards(recordsMap, outDir, prefix = 'shard') {
  fs.mkdirSync(outDir, { recursive: true });
  const files = [];

  for (const [bucket, items] of recordsMap.entries()) {
    let part = 0;
    let chunk = [];
    for (const item of items) {
      chunk.push(item);
      const serialized = JSON.stringify(chunk);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_SHARD_BYTES && chunk.length > 1) {
        const overflow = chunk.pop();
        const filename = `${prefix}-${bucket}-${part}.json`;
        const fullPath = path.join(outDir, filename);
        fs.writeFileSync(fullPath, JSON.stringify(chunk), 'utf8');
        files.push(fullPath);
        part += 1;
        chunk = [overflow];
      }
    }
    if (chunk.length > 0) {
      const filename = `${prefix}-${bucket}-${part}.json`;
      const fullPath = path.join(outDir, filename);
      const serialized = JSON.stringify(chunk);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_SHARD_BYTES) {
        throw new Error(`Single record exceeds ${MAX_SHARD_BYTES} bytes in ${filename}`);
      }
      fs.writeFileSync(fullPath, serialized, 'utf8');
      files.push(fullPath);
    }
  }

  return files;
}
