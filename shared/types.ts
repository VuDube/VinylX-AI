export type CurrencyCode = 'ZAR' | 'USD' | 'EUR' | 'GBP' | 'AUD' | 'JPY';

export type GoldmineGrade = 'M' | 'NM' | 'VG+' | 'VG' | 'G+' | 'G' | 'F' | 'P';

export type ShippingChannel = 'direct' | 'forwarder' | 'local' | 'unknown' | 'blocked';

export type TaxRegime = 'standard' | 'de_minimis' | 'local';

export type QueryIntent =
  | 'barcode'
  | 'catno'
  | 'artist_title'
  | 'artist_only'
  | 'song_only'
  | 'descriptive';

export interface ReleaseCandidate {
  id: string;
  artist: string;
  title: string;
  press_year: number | null;
  label: string | null;
  catalog_no: string | null;
  country?: string | null;
  barcode_ean: string | null;
  mbid?: string | null;
  format?: string;
  cover_url?: string | null;
  kind: 'album' | 'pressing' | 'recording';
}

export interface ArtworkGalleryItem {
  url: string;
  label: string;
  types: string[];
}

export interface FingerprintData {
  artist: string;
  title: string;
  format: 'Vinyl';
  press_year: number | null;
  label: string | null;
  catalog_no: string | null;
  barcode_ean: string | null;
  discogs_release_id: number | null;
  confidence: number;
  query_intent?: QueryIntent;
  candidates?: ReleaseCandidate[];
  gallery?: ArtworkGalleryItem[];
  mbid?: string | null;
  cover_url?: string | null;
  preview_url?: string | null;
  track_name?: string | null;
  tracks?: string[];
  market_range_zar?: { low: number; median: number | null; high: number | null } | null;
}

export interface LandedBreakdown {
  customs: number;
  duty: number;
  atv: number | null;
  import_vat: number;
  clearance: number;
  total: number;
  regime: TaxRegime;
}

export interface ListingData {
  id: string;
  store: string;
  store_country: string;
  url: string;
  title: string;
  format: string;
  condition_raw: string | null;
  condition_goldmine: GoldmineGrade | null;
  grade_flags: string[];
  price: number;
  currency: string;
  price_zar: number;
  in_stock: boolean;
  ships_to: ShippingChannel;
  shipping_zar: number | null;
  image: string | null;
  match_score: number;
  landed: LandedBreakdown;
  fetched_at: string;
  excluded_reason?: string | null;
  forwarder_hub?: string | null;
  edition_note?: string | null;
}

export interface FxRatesData {
  base: 'ZAR';
  date: string;
  source: string;
  rates: Record<string, number>;
  stale?: boolean;
}

export type SseEvent =
  | { type: 'fingerprint'; fingerprint: FingerprintData; cached?: boolean }
  | { type: 'listing'; listing: ListingData }
  | { type: 'excluded'; listing: ListingData; reason: string }
  | {
      type: 'progress';
      message: string;
      scanJobId?: string;
      degraded?: boolean;
      checked?: number;
      total?: number;
    }
  | { type: 'done'; total: number; hidden: number; scanJobId?: string }
  | { type: 'error'; message: string };
