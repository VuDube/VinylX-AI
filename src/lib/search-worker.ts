import MiniSearch from 'minisearch';
import type { OfflineCatalogEntry } from './db';

const index = new MiniSearch<OfflineCatalogEntry>({
  fields: ['artist', 'title', 'label', 'catalog_no', 'format'],
  storeFields: ['id', 'artist', 'title', 'label', 'catalog_no', 'year', 'format', 'estZar'],
  searchOptions: {
    prefix: true,
    fuzzy: 0.2,
    boost: { catalog_no: 3, artist: 2, title: 2 },
  },
});

self.onmessage = (
  ev: MessageEvent<{
    type: 'seed' | 'search';
    items?: OfflineCatalogEntry[];
    query?: string;
    id?: number;
  }>,
) => {
  const msg = ev.data;
  if (msg.type === 'seed' && msg.items) {
    index.removeAll();
    index.addAll(msg.items);
    self.postMessage({ type: 'seeded', count: msg.items.length });
    return;
  }

  if (msg.type === 'search') {
    const q = (msg.query ?? '').trim();
    const results = q ? index.search(q) : [];
    self.postMessage({ type: 'results', id: msg.id, results });
  }
};
