export interface LandedInput {
  itemZar: number;
  shipZar: number;
  dutyRate?: number;   // default 0 (vinyl HS 8523.80, SA duty-free)
  uplift?: number;     // default 0.10 (outside SACU)
  vat?: number;        // default 0.15
  clearance?: number;  // default 150 (configurable estimate)
  local?: boolean;     // SA domestic seller => no import regime
}

export interface LandedResult {
  regime: 'local' | 'de_minimis' | 'standard';
  customs: number;
  duty: number;
  atv: number | null;
  importVat: number;
  clearance: number;
  total: number;
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function landedCost(i: LandedInput): LandedResult {
  const {
    itemZar,
    shipZar,
    dutyRate = 0,
    uplift = 0.10,
    vat = 0.15,
    clearance = 150,
    local = false,
  } = i;

  if (local) {
    const total = itemZar + shipZar;
    return {
      regime: 'local',
      customs: r2(total),
      duty: 0,
      atv: null,
      importVat: 0,
      clearance: 0,
      total: r2(total),
    };
  }

  const customs = itemZar + shipZar; // CIF-style: item + all transport to SA border
  if (customs <= 500) {              // SARS de-minimis (since 1 Sep 2024; 2026 Act)
    const duty = customs * 0.20;
    const importVat = (customs + duty) * vat; // simplified base; labeled estimate
    return {
      regime: 'de_minimis',
      customs: r2(customs),
      duty: r2(duty),
      atv: null,
      importVat: r2(importVat),
      clearance: r2(clearance),
      total: r2(customs + duty + importVat + clearance),
    };
  }

  const duty = customs * dutyRate;
  const atv = customs * (1 + uplift) + duty;
  const importVat = atv * vat;
  return {
    regime: 'standard',
    customs: r2(customs),
    duty: r2(duty),
    atv: r2(atv),
    importVat: r2(importVat),
    clearance: r2(clearance),
    total: r2(customs + duty + importVat + clearance),
  };
}

export interface ForwarderEstimateInput {
  itemZar: number;
  originDomesticShipZar: number;
  weightKg: number;
  hubRateUsdPerKg: number;
  usdToZar: number;
  dutyRate?: number;
  vat?: number;
  clearance?: number;
}

export function forwarderLandedCost(input: ForwarderEstimateInput): LandedResult & { billableKg: number; intlShipZar: number } {
  const billableKg = Math.ceil(input.weightKg * 2) / 2;
  const intlShipZar = billableKg * input.hubRateUsdPerKg * input.usdToZar;
  const shipZar = input.originDomesticShipZar + intlShipZar;
  const res = landedCost({
    itemZar: input.itemZar,
    shipZar,
    ...(input.dutyRate !== undefined ? { dutyRate: input.dutyRate } : {}),
    ...(input.vat !== undefined ? { vat: input.vat } : {}),
    ...(input.clearance !== undefined ? { clearance: input.clearance } : {}),
    local: false,
  });
  return {
    ...res,
    billableKg,
    intlShipZar: r2(intlShipZar),
  };
}
