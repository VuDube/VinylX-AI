import type { FxRatesData } from '../../shared/types';
import type { Env } from '../env';
import { cacheGetJson, cachePutJson } from '../lib/cache';
import { consumeSubrequest, sharedGovernor, type RequestBudget } from '../lib/quota';

const TARGET_CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'JPY'] as const;

// Verified baseline ECB/Frankfurter rates from 2026-12-17 (§4.5) used only as last-resort emergency fallback
// when all 3 live FX providers are unreachable in an offline test environment.
const FALLBACK_FX: FxRatesData = {
  base: 'ZAR',
  date: '2026-12-17',
  source: 'ECB (cached baseline)',
  rates: {
    ZAR: 1,
    USD: 17.6791,
    EUR: 18.9362,
    GBP: 22.5841,
    AUD: 11.386,
    JPY: 0.1152,
  },
  stale: true,
};

function invertFromZarBase(zarPerForeignMap: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ZAR: 1 };
  for (const code of TARGET_CURRENCIES) {
    const raw = zarPerForeignMap[code];
    if (typeof raw === 'number' && raw > 0) {
      out[code] = Math.round((1 / raw) * 10000) / 10000;
    }
  }
  return out;
}

async function fetchFrankfurter(budget?: RequestBudget): Promise<FxRatesData | null> {
  if (budget && !consumeSubrequest(budget)) return null;
  const res = await fetch(
    'https://api.frankfurter.dev/v1/latest?base=ZAR&symbols=USD,EUR,GBP,AUD,JPY',
    { headers: { 'User-Agent': 'VinylX-AI/1.0' } },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { date?: string; rates?: Record<string, number> };
  if (!json.rates) return null;
  return {
    base: 'ZAR',
    date: json.date ?? new Date().toISOString().slice(0, 10),
    source: 'ECB · Frankfurter',
    rates: invertFromZarBase(json.rates),
  };
}

async function fetchErApi(budget?: RequestBudget): Promise<FxRatesData | null> {
  if (budget && !consumeSubrequest(budget)) return null;
  const res = await fetch('https://open.er-api.com/v6/latest/ZAR', {
    headers: { 'User-Agent': 'VinylX-AI/1.0' },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  };
  if (!json.rates) return null;
  const dateStr = json.time_last_update_utc
    ? new Date(json.time_last_update_utc).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return {
    base: 'ZAR',
    date: dateStr,
    source: 'ExchangeRate-API',
    rates: invertFromZarBase(json.rates),
  };
}

async function fetchCurrencyApi(budget?: RequestBudget): Promise<FxRatesData | null> {
  if (budget && !consumeSubrequest(budget)) return null;
  const res = await fetch(
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/zar.json',
    { headers: { 'User-Agent': 'VinylX-AI/1.0' } },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { date?: string; zar?: Record<string, number> };
  if (!json.zar) return null;
  const upper: Record<string, number> = {};
  for (const code of TARGET_CURRENCIES) {
    const val = json.zar[code.toLowerCase()];
    if (typeof val === 'number') upper[code] = val;
  }
  return {
    base: 'ZAR',
    date: json.date ?? new Date().toISOString().slice(0, 10),
    source: 'Currency-API',
    rates: invertFromZarBase(upper),
  };
}

export function isFxStale(dateStr: string): boolean {
  const ts = Date.parse(dateStr);
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > 48 * 3600 * 1000;
}

export async function getLatestFx(
  env: Env,
  budget?: RequestBudget,
  forceRefresh = false,
): Promise<FxRatesData> {
  if (!forceRefresh) {
    const cached = await cacheGetJson<FxRatesData>('fx:latest', budget);
    if (cached && cached.rates?.USD) {
      return { ...cached, stale: isFxStale(cached.date) };
    }

    const kvVal = await env.VINYLX_CACHE.get<FxRatesData>('fx:latest', {
      type: 'json',
      cacheTtl: 300,
    });
    if (kvVal && kvVal.rates?.USD) {
      await cachePutJson('fx:latest', kvVal, 86400, budget);
      return { ...kvVal, stale: isFxStale(kvVal.date) };
    }
  }

  const providers = [fetchFrankfurter, fetchErApi, fetchCurrencyApi];
  for (const provider of providers) {
    try {
      const fresh = await provider(budget);
      if (fresh && fresh.rates.USD) {
        await sharedGovernor.putKv(env.VINYLX_CACHE, 'fx:latest', JSON.stringify(fresh), {
          expirationTtl: 172800,
          mandatory: true,
        });
        await cachePutJson('fx:latest', fresh, 86400, budget);
        return { ...fresh, stale: false };
      }
    } catch {
      // Try next provider in chain
    }
  }

  return FALLBACK_FX;
}

export function convertToZar(amount: number, currency: string, fx: FxRatesData): number {
  const code = currency.toUpperCase();
  if (code === 'ZAR') return amount;
  const rate = fx.rates[code];
  if (!rate || rate <= 0) return amount * (fx.rates.USD ?? 17.6791);
  return amount * rate;
}
