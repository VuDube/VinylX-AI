import React, { useEffect, useState } from 'react';
import { Bell, Disc3, Search, Trash2 } from 'lucide-react';
import { useLocation, useOutletContext } from 'react-router';
import { COPY } from '../copy';
import {
  db,
  syncPopularCatalogFromShard,
  type OfflineCatalogEntry,
  type PriceAlertItem,
  type SavedCrateItem,
} from '../lib/db';
import { formatMoneyFromZar } from '../lib/fx-display';
import { queryOfflineSearchIndex, seedOfflineSearchIndex } from '../lib/search-client';
import { useAppStore } from '../lib/store';
import type { AppShellContext } from './Home';

const CrateCapControl: React.FC<{
  item: SavedCrateItem;
  onChange: (item: SavedCrateItem, nextZar: number) => void;
}> = ({ item, onChange }) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const [draft, setDraft] = useState<string | null>(null);

  const clampCap = (n: number) => Math.max(100, Math.min(25000, Math.round(n)));

  const handleNumericChange = (raw: string) => {
    setDraft(raw);
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 100 && parsed <= 25000) {
      onChange(item, clampCap(parsed));
    }
  };

  const handleNumericBlur = () => {
    if (draft !== null) {
      const parsed = Number(draft);
      if (Number.isFinite(parsed) && draft.trim() !== '') {
        onChange(item, clampCap(parsed));
      }
      setDraft(null);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{COPY.saved.targetCap}</span>
        <span className="font-mono font-semibold tabular-nums text-primary">
          {formatMoneyFromZar(item.targetZar, currency, fx)}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="range"
          min={350}
          max={4500}
          step={50}
          value={Math.max(350, Math.min(4500, item.targetZar))}
          aria-label={`${COPY.saved.targetSliderAriaPrefix} ${item.title}`}
          onChange={(e) => {
            setDraft(null);
            onChange(item, Number(e.target.value));
          }}
          className="min-w-0 flex-1 accent-primary cursor-pointer"
        />
        <label className="sr-only" htmlFor={`cap-input-${item.id}`}>
          {`${COPY.saved.targetInputLabel} for ${item.title} (ZAR)`}
        </label>
        <div className="relative flex shrink-0 items-center">
          <span className="pointer-events-none absolute left-2 font-mono text-xs text-muted-foreground">
            R
          </span>
          <input
            id={`cap-input-${item.id}`}
            type="number"
            inputMode="numeric"
            min={100}
            max={25000}
            step={50}
            value={draft ?? String(item.targetZar)}
            onChange={(e) => handleNumericChange(e.target.value)}
            onBlur={handleNumericBlur}
            className="min-h-[44px] w-24 rounded-md border border-input bg-secondary py-1 pl-5 pr-2 text-right font-mono text-xs tabular-nums text-foreground"
          />
        </div>
      </div>
    </>
  );
};

export const Saved: React.FC = () => {
  const location = useLocation();
  const { runSearch } = useOutletContext<AppShellContext>();
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const pushToast = useAppStore((s) => s.pushToast);

  const [crates, setCrates] = useState<SavedCrateItem[]>([]);
  const [alerts, setAlerts] = useState<PriceAlertItem[]>([]);
  const [offlineQuery, setOfflineQuery] = useState('');
  const [offlineResults, setOfflineResults] = useState<OfflineCatalogEntry[]>([]);

  useEffect(() => {
    db.savedCrates
      .orderBy('savedAt')
      .reverse()
      .toArray()
      .then(setCrates)
      .catch(() => undefined);
    db.alerts
      .orderBy('createdAt')
      .reverse()
      .toArray()
      .then(setAlerts)
      .catch(() => undefined);
    syncPopularCatalogFromShard(fx.rates).then((entries) => {
      seedOfflineSearchIndex(entries);
      setOfflineResults(entries);
    });
  }, [fx.rates]);

  useEffect(() => {
    if (location.hash === '#alerts') {
      const target = document.getElementById('alerts');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash, alerts.length]);

  useEffect(() => {
    const q = offlineQuery.trim();
    if (!q) {
      db.popularCatalog
        .toArray()
        .then(setOfflineResults)
        .catch(() => undefined);
      return;
    }
    queryOfflineSearchIndex(q).then(setOfflineResults);
  }, [offlineQuery]);

  const handleTargetChange = async (item: SavedCrateItem, targetZar: number) => {
    await db.savedCrates.update(item.id, { targetZar });
    setCrates((prev) => prev.map((c) => (c.id === item.id ? { ...c, targetZar } : c)));
  };

  const handleRemoveCrate = async (id: string) => {
    await db.savedCrates.delete(id);
    setCrates((prev) => prev.filter((c) => c.id !== id));
    pushToast(COPY.results.removedToast, 'gold');
  };

  const handleRemoveAlert = async (id: string) => {
    await db.alerts.delete(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    pushToast(COPY.saved.alertDeletedToast, 'gold');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6">
      <section>
        <h1 className="font-display text-3xl font-bold text-foreground">{COPY.saved.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{COPY.settings.privacyNote}</p>

        {crates.length === 0 ? (
          <div className="mt-6 rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            {COPY.saved.empty}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {crates.map((item) => (
              <article key={item.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-secondary">
                    {item.cover_url ? (
                      <img
                        src={item.cover_url}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Disc3 className="h-7 w-7 text-primary/70" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-primary">{item.artist}</p>
                    <h2 className="truncate font-semibold text-foreground">{item.title}</h2>
                    <p
                      className={`mt-1 text-xs font-medium ${
                        item.availableNow ? 'text-trust' : 'text-muted-foreground'
                      }`}
                    >
                      {item.availableNow ? COPY.saved.availableNow : COPY.saved.watching}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCrate(item.id)}
                    aria-label={`${COPY.saved.removeCrateAriaPrefix} ${item.title}`}
                    className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-2 items-center justify-center text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-4 border-t border-border pt-3">
                  <CrateCapControl item={item} onChange={handleTargetChange} />
                  <button
                    type="button"
                    onClick={() =>
                      runSearch({ kind: 'text', value: `${item.artist} - ${item.title}` })
                    }
                    className="mt-2 min-h-[44px] w-full rounded-md border border-border text-xs font-semibold text-foreground hover:border-primary/50 cursor-pointer"
                  >
                    {COPY.saved.checkLive}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section id="alerts" className="scroll-mt-20 border-t border-border pt-8">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {COPY.saved.activeAlertsHeading}
        </h2>
        {alerts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{COPY.saved.noAlerts}</p>
        ) : (
          <div className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">
            {alerts.map((alert) => (
              <div key={alert.id} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Bell className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{alert.title}</p>
                    <p className="font-mono text-xs tabular-nums text-muted-foreground">
                      {COPY.saved.maxBudgetPrefix} {formatMoneyFromZar(alert.maxZar, currency, fx)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveAlert(alert.id)}
                  aria-label={`${COPY.saved.removeAlertAriaPrefix} ${alert.title}`}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center text-muted-foreground hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="border-t border-border pt-8">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {COPY.saved.offlineCatalogHeading}
        </h2>
        <div className="mt-3 flex min-h-[44px] items-center gap-2 rounded-md border border-input bg-card px-3">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={offlineQuery}
            onChange={(e) => setOfflineQuery(e.target.value)}
            placeholder={COPY.saved.offlineSearchPlaceholder}
            aria-label={COPY.saved.offlineSearchPlaceholder}
            className="h-11 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>

        {offlineResults.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">{COPY.saved.offlineCatalogEmpty}</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {offlineResults.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() =>
                  runSearch({ kind: 'text', value: `${entry.artist} - ${entry.title}` })
                }
                className="rounded-lg border border-border bg-card p-4 text-left hover:border-primary/50 cursor-pointer"
              >
                <p className="text-xs text-primary">{entry.artist}</p>
                <p className="font-semibold text-foreground">{entry.title}</p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  {[entry.label, entry.catalog_no, entry.year > 0 ? entry.year : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {entry.estZar > 0 && (
                  <p className="mt-2 font-mono text-sm font-semibold tabular-nums text-foreground">
                    {COPY.saved.typicalLandedPrefix}{' '}
                    {formatMoneyFromZar(entry.estZar, currency, fx)}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
