import Dexie, { type EntityTable } from 'dexie';
import type { FingerprintData, ListingData } from '../../shared/types';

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
  listings?: ListingData[];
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
  listings?: ListingData[];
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

interface ShardPopularItem {
  artist?: string;
  title?: string;
  label?: string | null;
  catno?: string | null;
  year?: number | null;
  format?: string;
  discogs_id?: number;
  price?: number;
  currency?: string;
}

export async function syncPopularCatalogFromShard(
  fxRates?: Record<string, number>,
): Promise<OfflineCatalogEntry[]> {
  try {
    const existing = await db.popularCatalog.toArray();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return existing;
    }

    const res = await fetch('/api/shard/popular');
    if (!res.ok) return existing;
    const json = (await res.json()) as { items?: ShardPopularItem[] };
    const rows = Array.isArray(json.items) ? json.items : [];
    if (rows.length === 0) return existing;

    const mapped: OfflineCatalogEntry[] = rows
      .filter((r) => Boolean(r.title))
      .slice(0, 200)
      .map((r, idx) => {
        const cur = (r.currency ?? 'USD').toUpperCase();
        const rate = cur === 'ZAR' ? 1 : fxRates?.[cur];
        const estZar =
          typeof r.price === 'number' && r.price > 0 && typeof rate === 'number' && rate > 0
            ? Math.round(r.price * rate)
            : 0;
        return {
          id: `shard-${r.discogs_id ?? idx}`,
          artist: r.artist || 'Various Artists',
          title: r.title!,
          label: r.label || 'Independent',
          catalog_no: r.catno || '',
          year: r.year ?? 0,
          format: r.format || 'Vinyl',
          estZar,
        };
      });

    if (mapped.length > 0) {
      await db.popularCatalog.bulkPut(mapped);
    }
    return await db.popularCatalog.toArray();
  } catch {
    try {
      return await db.popularCatalog.toArray();
    } catch {
      return [];
    }
  }
}
