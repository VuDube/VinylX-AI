import Dexie, { type EntityTable } from 'dexie';
import type { FingerprintData } from '../../shared/types';

export interface SavedCrateItem {
  id: string;
  artist: string;
  title: string;
  label: string | null;
  catalog_no: string | null;
  barcode_ean: string | null;
  press_year: number | null;
  cover_url: string | null;
  targetZar: number;
  lowestSeenZar: number | null;
  availableNow: boolean;
  savedAt: string;
  fingerprint: FingerprintData;
}

export interface PriceAlertItem {
  id: string;
  query: string;
  title: string;
  maxZar: number;
  notifyLocal: boolean;
  active: boolean;
  createdAt: string;
}

export interface RecentCheckItem {
  id: string;
  query: string;
  artist: string;
  title: string;
  cover_url: string | null;
  lowestZar: number | null;
  checkedAt: string;
  fingerprint: FingerprintData;
}

export interface OfflineCatalogEntry {
  id: string;
  artist: string;
  title: string;
  label: string;
  catalog_no: string;
  year: number;
  format: string;
  estZar: number;
}

class VinylXDatabase extends Dexie {
  savedCrates!: EntityTable<SavedCrateItem, 'id'>;
  alerts!: EntityTable<PriceAlertItem, 'id'>;
  recentChecks!: EntityTable<RecentCheckItem, 'id'>;
  popularCatalog!: EntityTable<OfflineCatalogEntry, 'id'>;

  constructor() {
    super('vinylx_local_db');
    this.version(1).stores({
      savedCrates: 'id, artist, title, savedAt',
      alerts: 'id, title, active, createdAt',
      recentChecks: 'id, checkedAt',
      popularCatalog: 'id, artist, title, catalog_no, label',
    });
  }
}

export const db = new VinylXDatabase();

const SEED_POPULAR_CATALOG: OfflineCatalogEntry[] = [
  {
    id: 'cat-1',
    artist: 'Dave Lee',
    title: 'Z Records Presents Broken Beat',
    label: 'Z Records',
    catalog_no: 'ZEDDLP050',
    year: 2024,
    format: '2xLP Vinyl',
    estZar: 1654,
  },
  {
    id: 'cat-2',
    artist: 'Miles Davis',
    title: 'Kind of Blue',
    label: 'Columbia',
    catalog_no: 'CS8163',
    year: 1959,
    format: 'LP Vinyl',
    estZar: 1290,
  },
  {
    id: 'cat-3',
    artist: 'Hugh Masekela',
    title: 'Stimela (The Coal Train)',
    label: 'Analogue Productions',
    catalog_no: 'APJ012',
    year: 1994,
    format: '2xLP 45RPM Vinyl',
    estZar: 1850,
  },
  {
    id: 'cat-4',
    artist: 'Abdullah Ibrahim',
    title: 'Mannenberg — Is Where It Is Happening',
    label: 'The Sun',
    catalog_no: 'SRK786134',
    year: 1974,
    format: 'LP Vinyl',
    estZar: 980,
  },
  {
    id: 'cat-5',
    artist: 'Daft Punk',
    title: 'Random Access Memories',
    label: 'Columbia',
    catalog_no: '88883716861',
    year: 2013,
    format: '2xLP Vinyl',
    estZar: 1420,
  },
];

export async function ensurePopularCatalogSeeded(): Promise<OfflineCatalogEntry[]> {
  try {
    const count = await db.popularCatalog.count();
    if (count === 0) {
      await db.popularCatalog.bulkPut(SEED_POPULAR_CATALOG);
    }
    return await db.popularCatalog.toArray();
  } catch {
    return SEED_POPULAR_CATALOG;
  }
}
