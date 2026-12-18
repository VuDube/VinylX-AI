import fs from 'node:fs';
import path from 'node:path';

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'VinylX-AI/1.0 (+https://github.com/vinylx-ai)' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

export async function runFxDaily(outFile = 'data/fx.json') {
  const symbols = ['USD', 'EUR', 'GBP', 'AUD', 'JPY'];
  let result = null;

  try {
    const frankfurter = await fetchJson(
      `https://api.frankfurter.dev/v1/latest?base=ZAR&symbols=${symbols.join(',')}`,
    );
    const rates = {};
    for (const cur of symbols) {
      const zarToCur = Number(frankfurter?.rates?.[cur]);
      if (zarToCur > 0) rates[cur] = Number((1 / zarToCur).toFixed(6));
    }
    if (rates.USD) {
      result = {
        base: 'ZAR',
        date: frankfurter.date ?? new Date().toISOString().slice(0, 10),
        source: 'ECB (Frankfurter)',
        rates,
      };
    }
  } catch {
    // Fallback to open.er-api.com
  }

  if (!result) {
    try {
      const erApi = await fetchJson('https://open.er-api.com/v6/latest/ZAR');
      const rates = {};
      for (const cur of symbols) {
        const zarToCur = Number(erApi?.rates?.[cur]);
        if (zarToCur > 0) rates[cur] = Number((1 / zarToCur).toFixed(6));
      }
      if (rates.USD) {
        result = {
          base: 'ZAR',
          date: new Date().toISOString().slice(0, 10),
          source: 'ExchangeRate-API',
          rates,
        };
      }
    } catch {
      // Fallback to currency-api CDN
    }
  }

  if (!result) {
    const cdn = await fetchJson(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/zar.json',
    );
    const rates = {};
    for (const cur of symbols) {
      const zarToCur = Number(cdn?.zar?.[cur.toLowerCase()]);
      if (zarToCur > 0) rates[cur] = Number((1 / zarToCur).toFixed(6));
    }
    if (!rates.USD) throw new Error('All three FX providers failed');
    result = {
      base: 'ZAR',
      date: cdn.date ?? new Date().toISOString().slice(0, 10),
      source: 'Fawaz Currency API',
      rates,
    };
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(`FX written to ${outFile}: 1 USD = R${result.rates.USD} (${result.source}, ${result.date})`);
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runFxDaily().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
