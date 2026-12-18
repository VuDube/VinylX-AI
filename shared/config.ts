import bundle from './config-bundle.json';

export interface StoreConfigItem {
  id: string;
  name: string;
  base_url: string;
  country: string;
  platform: 'shopify' | 'woo' | 'custom' | 'linkout';
  status: 'unknown' | 'ok' | 'blocked';
  ships_to_za: 'yes' | 'no' | 'unknown';
  shipping_flat_zar: number | null;
  default_currency: string;
  default_shipping_orig: number;
  rate_limit_rps?: number;
  robots_checked_at?: string | null;
  notes?: string;
}

export interface ForwarderBundleConfig {
  packed_weight_kg: {
    single_lp: number;
    double_lp: number;
  };
  hubs: {
    aramex_global_shopper: {
      name: string;
      countries: number;
      membership_usd_per_year: number;
      rate_usd_per_kg: Record<string, number>;
      transit_days: Record<string, number[]>;
    };
    myus: { name: string; membership: string; verify?: boolean };
    stackry: { name: string; membership: string; verify?: boolean };
    forward2me: { name: string; membership: string; verify?: boolean };
  };
  local_sa: {
    pudo: { locker_to_locker_from_zar: number; size_L_zar: number };
    courier_guy: { economy_from_zar: number };
  };
  clearance_fee_default_zar: number;
}

export interface TaxBundleConfig {
  vat_rate: number;
  uplift_rate: number;
  vinyl_duty_rate: number;
  conservative_duty_buffer: number;
  clearance_fee_default_zar: number;
  de_minimis: {
    threshold_zar: number;
    flat_duty_rate: number;
    effective_date: string;
    notes: string;
  };
}

export const STORES_CONFIG = bundle.stores as StoreConfigItem[];
export const FORWARDER_CONFIG = bundle.forwarders as ForwarderBundleConfig;
export const TAX_CONFIG = bundle.tax as TaxBundleConfig;
