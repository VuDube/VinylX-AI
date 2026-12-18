import { describe, expect, it } from 'vitest';
import { computeEanCheckDigit, DEMO_FIXTURE_EAN, isValidBarcode } from '../shared/ean';

describe('EAN / UPC checksum validation', () => {
  it('validates demo fixture EAN 5060162575605', () => {
    expect(isValidBarcode(DEMO_FIXTURE_EAN)).toBe(true);
    expect(computeEanCheckDigit('506016257560')).toBe(5);
  });

  it('rejects single-digit corruption on valid barcodes', () => {
    expect(isValidBarcode('5060162575604')).toBe(false);
    expect(isValidBarcode('5060162575615')).toBe(false);
  });

  it('validates UPC-A (12 digits) and EAN-8 (8 digits)', () => {
    expect(isValidBarcode('036000291452')).toBe(true);
    expect(isValidBarcode('96385074')).toBe(true);
  });

  it('rejects unsupported lengths and non-digits', () => {
    expect(isValidBarcode('12345')).toBe(false);
    expect(isValidBarcode('506016257560a')).toBe(false);
  });
});
