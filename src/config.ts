import { FORWARDER_CONFIG, TAX_CONFIG } from '../shared/config';

export type ForwarderHubCode = 'US' | 'UK' | 'DE' | 'IT' | 'AU' | 'JP';

export interface ForwarderHubOption {
  code: ForwarderHubCode;
  label: string;
  rateUsdPerKg: number;
  transit: string;
  domShipUsd: number;
}

const HUB_LABELS: Record<ForwarderHubCode, string> = {
  US: 'United States Hub',
  UK: 'United Kingdom Hub',
  DE: 'Germany Hub',
  IT: 'Italy Hub',
  JP: 'Japan Hub',
  AU: 'Australia Hub',
};

const DOM_SHIP_USD: Record<ForwarderHubCode, number> = {
  US: 10,
  UK: 12,
  DE: 11,
  IT: 12,
  JP: 11,
  AU: 14,
};

const HUB_ORDER: ForwarderHubCode[] = ['US', 'UK', 'DE', 'IT', 'JP', 'AU'];

export const PACKED_WEIGHTS_KG = {
  singleLp: FORWARDER_CONFIG.packed_weight_kg.single_lp,
  doubleLp: FORWARDER_CONFIG.packed_weight_kg.double_lp,
} as const;

export const CLIENT_TAX_DEFAULTS = {
  vatRate: TAX_CONFIG.vat_rate,
  upliftRate: TAX_CONFIG.uplift_rate,
  vinylDutyRate: TAX_CONFIG.vinyl_duty_rate,
  conservativeDutyRate: TAX_CONFIG.conservative_duty_buffer,
  clearanceFeeZar: TAX_CONFIG.clearance_fee_default_zar,
} as const;

export const FORWARDER_HUBS: ForwarderHubOption[] = HUB_ORDER.map((code) => {
  const rates = FORWARDER_CONFIG.hubs.aramex_global_shopper.rate_usd_per_kg;
  const transit = FORWARDER_CONFIG.hubs.aramex_global_shopper.transit_days[code] ?? [7, 14];
  return {
    code,
    label: HUB_LABELS[code],
    rateUsdPerKg: rates[code] ?? 11,
    transit: `${transit[0]}–${transit[1]} days`,
    domShipUsd: DOM_SHIP_USD[code],
  };
});
