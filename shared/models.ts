import { z } from 'zod';

export type ModelSlotName = 'needle' | 'whistle' | 'mirage';
export type ModelProxyResource = 'manifest' | ModelSlotName;

export interface ModelSpec {
  name: ModelSlotName;
  filename: string;
  maxBytes: number;
  estimatedMb: number;
  role: 'query' | 'voice' | 'vision';
}

export const MODEL_SPECS: Record<ModelSlotName, ModelSpec> = {
  needle: {
    name: 'needle',
    filename: 'vinylx-needle-cq.cact',
    maxBytes: 35 * 1024 * 1024,
    estimatedMb: 12,
    role: 'query',
  },
  whistle: {
    name: 'whistle',
    filename: 'vinylx-whistle-cq.cact',
    maxBytes: 25 * 1024 * 1024,
    estimatedMb: 17,
    role: 'voice',
  },
  mirage: {
    name: 'mirage',
    filename: 'vinylx-mirage-cq.cact',
    maxBytes: 30 * 1024 * 1024,
    estimatedMb: 13,
    role: 'vision',
  },
};

export const MODEL_MANIFEST_FILENAME = 'model-manifest.json';
export const MODEL_MANIFEST_MAX_BYTES = 64 * 1024;
export const MODEL_TOTAL_ESTIMATED_MB =
  MODEL_SPECS.needle.estimatedMb +
  MODEL_SPECS.whistle.estimatedMb +
  MODEL_SPECS.mirage.estimatedMb;

export const ALLOWED_MODEL_RESOURCES: ReadonlySet<string> = new Set<ModelProxyResource>([
  'manifest',
  'needle',
  'whistle',
  'mirage',
]);

export const ALLOWED_MODEL_RELEASE_HOSTS: ReadonlySet<string> = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
]);

export const ModelAssetManifestEntry = z.object({
  name: z.enum(['needle', 'whistle', 'mirage']),
  filename: z.string().regex(/^[a-z0-9._-]+\.cact$/i),
  sizeBytes: z.number().int().positive().max(40 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const ModelManifest = z.object({
  schemaVersion: z.literal(1),
  releaseTag: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  generatedAt: z.string().min(10),
  assets: z.array(ModelAssetManifestEntry).min(1).max(3),
});

export type ModelManifestType = z.infer<typeof ModelManifest>;

export function isValidModelResource(name: string): name is ModelProxyResource {
  return ALLOWED_MODEL_RESOURCES.has(name);
}

export function isAllowedModelReleaseUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MODEL_RELEASE_HOSTS.has(host)) return false;
  if (parsed.port && parsed.port !== '443') return false;
  return true;
}

export function buildReleaseAssetUrl(
  owner: string,
  repo: string,
  releaseTag: string,
  filename: string,
): string | null {
  const safeOwner = owner.trim();
  const safeRepo = repo.trim();
  const safeTag = releaseTag.trim();
  const safeFile = filename.trim();
  if (!safeOwner || safeOwner === '<github-owner>' || !/^[a-zA-Z0-9_.-]+$/.test(safeOwner)) {
    return null;
  }
  if (!safeRepo || !/^[a-zA-Z0-9_.-]+$/.test(safeRepo)) return null;
  if (!safeTag || !/^[a-zA-Z0-9._-]+$/.test(safeTag)) return null;
  if (!/^[a-zA-Z0-9._-]+\.(?:cact|json)$/i.test(safeFile)) return null;
  const url = `https://github.com/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/releases/download/${encodeURIComponent(safeTag)}/${encodeURIComponent(safeFile)}`;
  return isAllowedModelReleaseUrl(url) ? url : null;
}

export async function verifySha256Hex(
  data: ArrayBuffer | Uint8Array,
  expectedHex: string,
): Promise<boolean> {
  const cleanExpected = expectedHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanExpected)) return false;
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  const actualHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (actualHex.length !== cleanExpected.length) return false;
  // Constant-time string comparison
  let diff = 0;
  for (let i = 0; i < actualHex.length; i += 1) {
    diff |= actualHex.charCodeAt(i) ^ cleanExpected.charCodeAt(i);
  }
  return diff === 0;
}
