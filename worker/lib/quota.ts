import type { MiddlewareHandler } from 'hono';
import type { Env, KVNamespaceLike } from '../env';

export const SUBREQUEST_HARD_CAP = 50;
export const SUBREQUEST_SOFT_STOP = 45;
export const KV_DAILY_WRITE_CAP = 1000;
export const KV_SOFT_OPTIONAL_CAP = 950;
export const AI_DAILY_NEURON_CAP = 10000;
export const AI_SOFT_NEURON_CAP = 9500;
export const DEEP_SCAN_DAILY_GLOBAL_CAP = 50;
export const DEEP_SCAN_DAILY_IP_CAP = 3;

export const NEURON_RATES: Record<string, { inPerM: number; outPerM: number; typical: number }> = {
  '@cf/qwen/qwen3-30b-a3b-fp8': { inPerM: 4625, outPerM: 30475, typical: 8.27 },
  '@cf/meta/llama-3.2-3b-instruct': { inPerM: 4625, outPerM: 30475, typical: 8.27 },
  '@cf/openai/gpt-oss-20b': { inPerM: 18182, outPerM: 27273, typical: 18.64 },
  '@cf/meta/llama-4-scout-17b-16e-instruct': { inPerM: 24545, outPerM: 77273, typical: 52.27 },
  '@cf/google/gemma-3-12b-it': { inPerM: 31371, outPerM: 50560, typical: 57.17 },
  '@cf/openai/whisper-large-v3-turbo': { inPerM: 0, outPerM: 0, typical: 46.63 },
  '@cf/baai/bge-m3': { inPerM: 1075, outPerM: 0, typical: 0.11 },
};

export function computeActualNeurons(
  model: string,
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number },
): number {
  const rate = NEURON_RATES[model];
  if (!rate) return 10;
  const promptTok = usage?.prompt_tokens ?? 0;
  const completionTok = usage?.completion_tokens ?? 0;
  if (promptTok > 0 || completionTok > 0) {
    const computed = (promptTok * rate.inPerM + completionTok * rate.outPerM) / 1_000_000;
    return Math.max(0.01, Math.round(computed * 100) / 100);
  }
  return rate.typical;
}

export interface RequestBudget {
  subrequests: number;
  maxSubrequests: number;
  softStopAt: number;
  degraded: boolean;
}

export function createRequestBudget(
  max = SUBREQUEST_HARD_CAP,
  soft = SUBREQUEST_SOFT_STOP,
): RequestBudget {
  return { subrequests: 0, maxSubrequests: max, softStopAt: soft, degraded: false };
}

export function consumeSubrequest(budget: RequestBudget, count = 1): boolean {
  if (budget.subrequests + count > budget.maxSubrequests) {
    budget.degraded = true;
    return false;
  }
  budget.subrequests += count;
  if (budget.subrequests >= budget.softStopAt) {
    budget.degraded = true;
  }
  return true;
}

export function canContinueOptional(budget: RequestBudget): boolean {
  return budget.subrequests < budget.softStopAt;
}

export function utcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export class QuotaGovernor {
  private isolateKvWrites = 0;
  private isolateNeurons = 0;
  private pendingKvBatch = 0;
  private pendingNeuronBatch = 0;

  async canWriteKv(
    kv: KVNamespaceLike,
    mandatory = false,
    day = utcDayKey(),
    budget?: RequestBudget,
  ): Promise<boolean> {
    if (this.isolateKvWrites >= KV_DAILY_WRITE_CAP) return false;
    if (!mandatory && this.isolateKvWrites >= KV_SOFT_OPTIONAL_CAP) return false;
    if (budget && !consumeSubrequest(budget)) return false;

    const stored = await kv.get<number>(`budget:${day}`, 'json');
    const total = Math.max(this.isolateKvWrites, typeof stored === 'number' ? stored : 0);
    if (total >= KV_DAILY_WRITE_CAP) return false;
    if (!mandatory && total >= KV_SOFT_OPTIONAL_CAP) return false;
    return true;
  }

  async putKv(
    kv: KVNamespaceLike,
    key: string,
    value: string,
    options: { expirationTtl?: number; mandatory?: boolean; day?: string; budget?: RequestBudget } = {},
  ): Promise<boolean> {
    const day = options.day ?? utcDayKey();
    const allowed = await this.canWriteKv(kv, options.mandatory ?? false, day, options.budget);
    if (!allowed) return false;
    if (options.budget && !consumeSubrequest(options.budget)) return false;

    await kv.put(
      key,
      value,
      options.expirationTtl ? { expirationTtl: options.expirationTtl } : undefined,
    );
    this.isolateKvWrites += 1;
    this.pendingKvBatch += 1;

    // Batch counter persistence every 10 writes to keep overhead <= 100 writes/day (§9.5)
    if (this.pendingKvBatch >= 10 && this.isolateKvWrites < KV_DAILY_WRITE_CAP) {
      if (options.budget && !canContinueOptional(options.budget)) {
        return true;
      }
      if (options.budget && !consumeSubrequest(options.budget, 2)) {
        return true;
      }
      const batchSize = this.pendingKvBatch;
      this.pendingKvBatch = 0;
      const stored = (await kv.get<number>(`budget:${day}`, 'json')) ?? 0;
      const next = Math.max(stored + batchSize, this.isolateKvWrites) + 1;
      await kv.put(`budget:${day}`, String(next), { expirationTtl: 172800 });
      this.isolateKvWrites = next;
    }
    return true;
  }

  async canSpendNeurons(
    kv: KVNamespaceLike,
    estimatedNeurons: number,
    day = utcDayKey(),
    budget?: RequestBudget,
  ): Promise<boolean> {
    if (this.isolateNeurons + estimatedNeurons >= AI_SOFT_NEURON_CAP) return false;
    if (budget && (!canContinueOptional(budget) || !consumeSubrequest(budget))) return false;
    const stored = (await kv.get<number>(`budget:${day}:neurons`, 'json')) ?? 0;
    const current = Math.max(this.isolateNeurons, stored);
    return current + estimatedNeurons < AI_SOFT_NEURON_CAP;
  }

  async recordNeurons(
    kv: KVNamespaceLike,
    neurons: number,
    day = utcDayKey(),
    budget?: RequestBudget,
  ): Promise<void> {
    this.isolateNeurons += neurons;
    this.pendingNeuronBatch += 1;
    if (this.pendingNeuronBatch >= 10) {
      const delta = this.isolateNeurons;
      const allowed = await this.canWriteKv(kv, false, day, budget);
      if (allowed && (!budget || consumeSubrequest(budget))) {
        this.pendingNeuronBatch = 0;
        await kv.put(`budget:${day}:neurons`, String(Math.round(delta * 100) / 100), {
          expirationTtl: 172800,
        });
        this.isolateKvWrites += 1;
        this.pendingKvBatch += 1;
      }
    }
  }

  async canDispatchDeepScan(
    kv: KVNamespaceLike,
    ipHash: string,
    day = utcDayKey(),
    budget?: RequestBudget,
  ): Promise<boolean> {
    if (budget && !consumeSubrequest(budget)) return false;
    const globalCount = (await kv.get<number>(`budget:${day}:scans`, 'json')) ?? 0;
    if (globalCount >= DEEP_SCAN_DAILY_GLOBAL_CAP) return false;
    if (budget && !consumeSubrequest(budget)) return false;
    const ipCount = (await kv.get<number>(`budget:${day}:scanip:${ipHash}`, 'json')) ?? 0;
    if (ipCount >= DEEP_SCAN_DAILY_IP_CAP) return false;
    return true;
  }

  async recordDeepScan(
    kv: KVNamespaceLike,
    ipHash: string,
    day = utcDayKey(),
    budget?: RequestBudget,
  ): Promise<void> {
    if (budget && !consumeSubrequest(budget, 2)) return;
    const globalCount = ((await kv.get<number>(`budget:${day}:scans`, 'json')) ?? 0) + 1;
    const ipCount = ((await kv.get<number>(`budget:${day}:scanip:${ipHash}`, 'json')) ?? 0) + 1;
    await this.putKv(kv, `budget:${day}:scans`, String(globalCount), {
      expirationTtl: 86400,
      mandatory: true,
      day,
      ...(budget ? { budget } : {}),
    });
    await this.putKv(kv, `budget:${day}:scanip:${ipHash}`, String(ipCount), {
      expirationTtl: 86400,
      mandatory: true,
      day,
      ...(budget ? { budget } : {}),
    });
  }

  getSnapshot() {
    return {
      isolateKvWrites: this.isolateKvWrites,
      isolateNeurons: this.isolateNeurons,
    };
  }
}

export const sharedGovernor = new QuotaGovernor();

export const quotaGuard: MiddlewareHandler<{
  Bindings: Env;
  Variables: { budget: RequestBudget };
}> = async (c, next) => {
  c.set('budget', createRequestBudget());
  await next();
};
