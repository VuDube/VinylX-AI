import { describe, expect, it } from 'vitest';
import {
  buildReleaseAssetUrl,
  isAllowedModelReleaseUrl,
  verifySha256Hex,
} from '../shared/models';
import { parseQueryFallbackLocal } from '../src/lib/ai-worker';
import type { Env, KVNamespaceLike } from '../worker/env';
import { app } from '../worker/index';

class MemoryKv implements KVNamespaceLike {
  async get<T = unknown>(): Promise<T | null> {
    return null;
  }
  async put(): Promise<void> {
    return undefined;
  }
}

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    VINYLX_CACHE: new MemoryKv(),
    AI_GATEWAY_ID: 'vinylx',
    GH_OWNER: '<github-owner>',
    GH_REPO: 'vinylx-ai',
    DISPLAY_CURRENCY_DEFAULT: 'ZAR',
    ...overrides,
  };
}

describe('Phase 4 on-device model proxy & integrity checks', () => {
  it('enforces strict HTTPS GitHub release URL allowlist and rejects SSRF targets', () => {
    expect(
      isAllowedModelReleaseUrl(
        'https://github.com/VuDube/VinylX-AI/releases/download/models-2026-12/vinylx-needle-cq.cact',
      ),
    ).toBe(true);
    expect(
      isAllowedModelReleaseUrl('https://objects.githubusercontent.com/some/path/file.cact'),
    ).toBe(true);
    expect(isAllowedModelReleaseUrl('http://github.com/a/b/c.cact')).toBe(false);
    expect(isAllowedModelReleaseUrl('https://evil.example.com/vinylx-needle-cq.cact')).toBe(false);
    expect(isAllowedModelReleaseUrl('https://127.0.0.1/model.cact')).toBe(false);
    expect(isAllowedModelReleaseUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isAllowedModelReleaseUrl('https://user:pass@github.com/a/b/c.cact')).toBe(false);
    expect(buildReleaseAssetUrl('<github-owner>', 'vinylx-ai', 'v1', 'a.cact')).toBeNull();
    expect(buildReleaseAssetUrl('VuDube', 'VinylX-AI', 'models-1', '../secret.json')).toBeNull();
  });

  it('rejects unknown model names with 404 and returns honest 503 when unpublished', async () => {
    const resInvalid = await app.request('/api/model/evil-model', {}, makeEnv());
    expect(resInvalid.status).toBe(404);

    const resUnpublished = await app.request('/api/model/needle', {}, makeEnv());
    expect(resUnpublished.status).toBe(503);
    const body = (await resUnpublished.json()) as { available?: boolean };
    expect(body.available).toBe(false);

    const resManifestUnpub = await app.request(
      '/api/model/manifest',
      {},
      makeEnv({ MODEL_RELEASE_TAG: 'models-2026-12' }),
    );
    expect(resManifestUnpub.status).toBe(503);
  });

  it('verifies SHA-256 digests and rejects tampered bytes', async () => {
    const payload = new TextEncoder().encode('vinylx-verified-payload');
    const digest = await crypto.subtle.digest('SHA-256', payload);
    const expectedHex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    expect(await verifySha256Hex(payload, expectedHex)).toBe(true);
    const tampered = new TextEncoder().encode('vinylx-tampered-payload');
    expect(await verifySha256Hex(tampered, expectedHex)).toBe(false);
    expect(await verifySha256Hex(payload, 'not-a-hex-digest')).toBe(false);
  });

  it('provides clean deterministic local query fallback when weights are absent', () => {
    const fp = parseQueryFallbackLocal('Miles Davis - Kind of Blue 1959');
    expect(fp?.artist).toBe('Miles Davis');
    expect(fp?.title).toBe('Kind of Blue 1959');
    expect(fp?.press_year).toBe(1959);
    expect(fp?.format).toBe('Vinyl');
    expect(parseQueryFallbackLocal('a')).toBeNull();
  });
});
