import type { OfflineCatalogEntry } from './db';

let workerInstance: Worker | null = null;
let reqCounter = 0;
const pending = new Map<number, (rows: OfflineCatalogEntry[]) => void>();

function ensureWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./search-worker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (
      ev: MessageEvent<{ type: string; id?: number; results?: OfflineCatalogEntry[] }>,
    ) => {
      if (ev.data.type === 'results' && ev.data.id !== undefined) {
        const resolver = pending.get(ev.data.id);
        if (resolver) {
          pending.delete(ev.data.id);
          resolver(ev.data.results ?? []);
        }
      }
    };
  }
  return workerInstance;
}

export function seedOfflineSearchIndex(items: OfflineCatalogEntry[]): void {
  const worker = ensureWorker();
  worker?.postMessage({ type: 'seed', items });
}

export function queryOfflineSearchIndex(query: string): Promise<OfflineCatalogEntry[]> {
  const worker = ensureWorker();
  if (!worker) return Promise.resolve([]);
  const id = ++reqCounter;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    worker.postMessage({ type: 'search', query, id });
  });
}
