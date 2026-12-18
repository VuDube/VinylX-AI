export function computeEanCheckDigit(digitsWithoutCheck: string): number {
  const len = digitsWithoutCheck.length;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const digit = Number(digitsWithoutCheck[i]);
    // Standard GS1 weight: from right to left, odd positions (closest to check) weight 3, even weight 1
    const posFromRight = len - i;
    const weight = posFromRight % 2 === 1 ? 3 : 1;
    sum += digit * weight;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidBarcode(raw: string): boolean {
  const clean = raw.replace(/\D/g, '');
  if (!/^\d{8}$|^\d{12,14}$/.test(clean)) return false;
  const body = clean.slice(0, -1);
  const check = Number(clean.slice(-1));
  return computeEanCheckDigit(body) === check;
}

export const DEMO_FIXTURE_EAN = '5060162575605';
