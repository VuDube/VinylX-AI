import type { CurrencyCode, FxRatesData } from '../../shared/types';

export function formatMoneyFromZar(
  amountZar: number,
  currency: CurrencyCode,
  fx: FxRatesData,
): string {
  let value = amountZar;
  if (currency !== 'ZAR') {
    const zarPerUnit = fx.rates[currency];
    if (zarPerUnit && zarPerUnit > 0) {
      value = amountZar / zarPerUnit;
    }
  }

  const locale = currency === 'ZAR' ? 'en-ZA' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: currency === 'JPY' ? 0 : 2,
    maximumFractionDigits: currency === 'JPY' ? 0 : 2,
  }).format(value);
}

export function formatZarCompact(amountZar: number): string {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits: 0,
  }).format(amountZar);
}
