import { describe, expect, it, vi } from 'vitest';
import type { Env, KVNamespaceLike } from '../worker/env';
import { resolveFingerprintWithAi, transcribeVoiceWithWhisper } from '../worker/lib/ai';
import { resolveDeterministicFingerprint } from '../worker/lib/ai-schemas';
import { runPooled } from '../worker/lib/pool';
import {
  canContinueOptional,
  computeActualNeurons,
  consumeSubrequest,
  createRequestBudget,
  QuotaGovernor,
} from '../worker/lib/quota';
import { coarseIpHash } from '../worker/lib/security';

class MockKv implements KVNamespaceLike {
  readonly data = new Map<string, string>();
  async get<T = unknown>(
    key: string,
    options?: { type?: string } | 'text' | 'json',
  ): Promise<T | null> {
    const val = this.data.get(key);
    if (val === undefined) return null;
    const mode = typeof options === 'string' ? options : (options?.type ?? 'text');
    return (mode === 'json' ? JSON.parse(val) : val) as T;
  }
  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
}

describe('Quota governor & budget enforcement (C4 / C13)', () => {
  it('enforces 45 soft stop and 50 hard cap on subrequests', () => {
    const budget = createRequestBudget();
    for (let i = 0; i < 45; i++) {
      expect(consumeSubrequest(budget)).toBe(true);
    }
    expect(canContinueOptional(budget)).toBe(false);
    expect(budget.degraded).toBe(true);

    for (let i = 45; i < 50; i++) {
      expect(consumeSubrequest(budget)).toBe(true);
    }
    expect(consumeSubrequest(budget)).toBe(false);
  });

  it('caps outbound concurrency pool at 6', async () => {
    let active = 0;
    let peak = 0;
    const items = Array.from({ length: 20 }, (_, i) => i);
    await runPooled(items, 12, async (item) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return item * 2;
    });
    expect(peak).toBeLessThanOrEqual(6);
  });

  it('blocks optional KV writes at >=950 and all writes at >=1000', async () => {
    const kv = new MockKv();
    const gov = new QuotaGovernor();
    const day = '2026-12-17';
    await kv.put(`budget:${day}`, '955');

    expect(await gov.canWriteKv(kv, false, day)).toBe(false);
    expect(await gov.canWriteKv(kv, true, day)).toBe(true);

    await kv.put(`budget:${day}`, '1000');
    expect(await gov.canWriteKv(kv, true, day)).toBe(false);
  });

  it('blocks AI calls when neurons reach 9500 soft cap and computes actual token neurons', async () => {
    const kv = new MockKv();
    const gov = new QuotaGovernor();
    const day = '2026-12-17';
    await kv.put(`budget:${day}:neurons`, '9490');

    expect(await gov.canSpendNeurons(kv, 52.27, day)).toBe(false);
    expect(await gov.canSpendNeurons(kv, 8.27, day)).toBe(true);

    const exact = computeActualNeurons('@cf/qwen/qwen3-30b-a3b-fp8', {
      prompt_tokens: 1000,
      completion_tokens: 200,
    });
    expect(exact).toBe(10.72);
    expect(computeActualNeurons('@cf/openai/whisper-large-v3-turbo')).toBe(46.63);
  });

  it('enforces deep-scan per-IP cap (3/day) and global cap (50/day) using coarse IP hash', async () => {
    const kv = new MockKv();
    const gov = new QuotaGovernor();
    const day = '2026-12-17';
    const ipHash1 = await coarseIpHash('198.51.100.42', day);
    const ipHash2 = await coarseIpHash('198.51.100.99', day);

    expect(ipHash1).not.toContain('198.51.100.42');
    expect(ipHash1).toMatch(/^[0-9a-f]{16}$/);

    await kv.put(`budget:${day}:scans`, '10');
    await kv.put(`budget:${day}:scanip:${ipHash1}`, '3');

    expect(await gov.canDispatchDeepScan(kv, ipHash1, day)).toBe(false);
    expect(await gov.canDispatchDeepScan(kv, ipHash2, day)).toBe(true);

    await kv.put(`budget:${day}:scans`, '50');
    expect(await gov.canDispatchDeepScan(kv, ipHash2, day)).toBe(false);
  });

  it('routes clean Artist - Title, catalog number, and barcode queries deterministically with 0 AI neurons', async () => {
    const aiRun = vi.fn();
    const env: Env = {
      VINYLX_CACHE: new MockKv(),
      AI_GATEWAY_ID: 'vinylx',
      GH_OWNER: 'test',
      GH_REPO: 'vinylx-ai',
      DISPLAY_CURRENCY_DEFAULT: 'ZAR',
      AI: { run: aiRun },
    };

    expect(resolveDeterministicFingerprint('Miles Davis - Kind of Blue')?.artist).toBe(
      'Miles Davis',
    );
    expect(resolveDeterministicFingerprint('5060162575605')?.barcode_ean).toBe('5060162575605');
    expect(resolveDeterministicFingerprint('WARPLP180')?.catalog_no).toBe('WARPLP180');
    expect(resolveDeterministicFingerprint('West London broken beat 2xLP')).toBeNull();
    expect(resolveDeterministicFingerprint('Miles Davis CD album')).toBeNull();

    const budget = createRequestBudget();
    const res = await resolveFingerprintWithAi(
      env,
      { kind: 'text', text: 'Miles Davis - Kind of Blue' },
      budget,
    );
    expect(res.aiUsed).toBe(false);
    expect(aiRun).not.toHaveBeenCalled();
    expect(budget.subrequests).toBe(0);
  });

  it('forwards request budget into Workers AI text and Whisper neuron checks', async () => {
    const aiRun = vi.fn().mockResolvedValue({
      response: JSON.stringify({
        artist: 'Dave Lee',
        title: 'Broken Beat',
        format: 'Vinyl',
        press_year: 2022,
        label: 'Z Records',
        catalog_no: 'ZR123',
        barcode_ean: null,
        discogs_release_id: null,
        confidence: 0.86,
      }),
    });
    const env: Env = {
      VINYLX_CACHE: new MockKv(),
      AI_GATEWAY_ID: 'vinylx',
      GH_OWNER: 'test',
      GH_REPO: 'vinylx-ai',
      DISPLAY_CURRENCY_DEFAULT: 'ZAR',
      ENABLE_VOICE_SEARCH: 'true',
      AI: { run: aiRun },
    };

    // Exhaust soft subrequest budget (45) so canSpendNeurons refuses immediately via budget
    const exhaustedBudget = createRequestBudget();
    exhaustedBudget.subrequests = 45;
    exhaustedBudget.degraded = true;

    const textRes = await resolveFingerprintWithAi(
      env,
      { kind: 'text', text: 'West London broken beat 2xLP on Z Records' },
      exhaustedBudget,
    );
    expect(textRes.aiUsed).toBe(false);
    expect(aiRun).not.toHaveBeenCalled();

    const whisperRes = await transcribeVoiceWithWhisper(env, 'dGVzdA==', exhaustedBudget);
    expect(whisperRes).toBeNull();
    expect(aiRun).not.toHaveBeenCalled();

    // Fresh budget allows the Whisper call and increments subrequests
    const freshBudget = createRequestBudget();
    aiRun.mockResolvedValueOnce({ text: 'Kind of Blue vinyl' });
    const okWhisper = await transcribeVoiceWithWhisper(env, 'dGVzdA==', freshBudget);
    expect(okWhisper).toBe('Kind of Blue vinyl');
    expect(freshBudget.subrequests).toBeGreaterThan(0);
  });
});
