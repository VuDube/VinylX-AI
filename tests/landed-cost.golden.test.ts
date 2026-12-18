import { describe, expect, it } from 'vitest';
import { forwarderLandedCost, landedCost } from '../shared/landed-cost';

const FX_USD_ZAR = 17.6791;

describe('landedCost golden vectors (§13.3)', () => {
  it('V1: $45 item + $28 ship, duty 0 => R1,653.52', () => {
    const res = landedCost({
      itemZar: 45 * FX_USD_ZAR,
      shipZar: 28 * FX_USD_ZAR,
      dutyRate: 0,
    });
    expect(res.regime).toBe('standard');
    expect(res.customs).toBe(1290.57);
    expect(res.duty).toBe(0.0);
    expect(res.atv).toBe(1419.63);
    expect(res.importVat).toBe(212.94);
    expect(res.clearance).toBe(150);
    expect(res.total).toBe(1653.52);
  });

  it('V2: $45 + ($12 dom + $11 fwd 1 kg) => R1,550.54', () => {
    const res = forwarderLandedCost({
      itemZar: 45 * FX_USD_ZAR,
      originDomesticShipZar: 12 * FX_USD_ZAR,
      weightKg: 0.75, // rounds up to 1.0 kg billable
      hubRateUsdPerKg: 11,
      usdToZar: FX_USD_ZAR,
      dutyRate: 0,
    });
    expect(res.billableKg).toBe(1.0);
    expect(res.regime).toBe('standard');
    expect(res.customs).toBe(1202.18);
    expect(res.duty).toBe(0.0);
    expect(res.atv).toBe(1322.4);
    expect(res.importVat).toBe(198.36);
    expect(res.clearance).toBe(150);
    expect(res.total).toBe(1550.54);
  });

  it('V3: V1 with dutyRate 0.05 => R1,727.73', () => {
    const res = landedCost({
      itemZar: 45 * FX_USD_ZAR,
      shipZar: 28 * FX_USD_ZAR,
      dutyRate: 0.05,
    });
    expect(res.regime).toBe('standard');
    expect(res.customs).toBe(1290.57);
    expect(res.duty).toBe(64.53);
    expect(res.atv).toBe(1484.16);
    expect(res.importVat).toBe(222.62);
    expect(res.clearance).toBe(150);
    expect(res.total).toBe(1727.73);
  });

  it('V4: local R850 + R60 => R910.00 (zero import tax)', () => {
    const res = landedCost({
      itemZar: 850,
      shipZar: 60,
      local: true,
    });
    expect(res.regime).toBe('local');
    expect(res.customs).toBe(910.0);
    expect(res.duty).toBe(0);
    expect(res.atv).toBeNull();
    expect(res.importVat).toBe(0);
    expect(res.clearance).toBe(0);
    expect(res.total).toBe(910.0);
  });

  it('V5: R300 + R150 (<= R500 de-minimis) => R771.00', () => {
    const res = landedCost({
      itemZar: 300,
      shipZar: 150,
    });
    expect(res.regime).toBe('de_minimis');
    expect(res.customs).toBe(450.0);
    expect(res.duty).toBe(90.0);
    expect(res.atv).toBeNull();
    expect(res.importVat).toBe(81.0);
    expect(res.clearance).toBe(150);
    expect(res.total).toBe(771.0);
  });

  it('Boundary: exact R500 customs triggers de_minimis; R500.01 triggers standard', () => {
    expect(landedCost({ itemZar: 400, shipZar: 100 }).regime).toBe('de_minimis');
    expect(landedCost({ itemZar: 400.01, shipZar: 100 }).regime).toBe('standard');
  });
});
