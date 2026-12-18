import React, { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronDown, Disc3, Heart, Lock, Play, SlidersHorizontal } from 'lucide-react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { meetsGradeFloor } from '../../shared/grades';
import type { FingerprintData, ListingData, SseEvent } from '../../shared/types';
import { AlertModal } from '../components/AlertModal';
import { EmptyState } from '../components/EmptyState';
import { ForwarderModal } from '../components/ForwarderModal';
import { ListingCard } from '../components/ListingCard';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { ListingSkeletonGrid } from '../components/Skeletons';
import { COPY } from '../copy';
import { pollScanJob, streamSearchEvents } from '../lib/api';
import { db } from '../lib/db';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore, type ConditionFloor } from '../lib/store';
import type { AppShellContext } from './Home';

type SortMode = 'total' | 'item' | 'grade' | 'local';

const GRADE_SCORE: Record<string, number> = {
  M: 8,
  NM: 7,
  'VG+': 6,
  VG: 5,
  'G+': 4,
  G: 3,
  F: 2,
  P: 1,
};

export const Results: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { openGrades, runSearch } = useOutletContext<AppShellContext>();

  const fpKey = searchParams.get('fp') ?? '';
  const queryParam = searchParams.get('q') ?? '';
  const isDemo = searchParams.get('demo') === '1';

  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const activeFingerprint = useAppStore((s) => s.activeFingerprint);
  const setActiveResults = useAppStore((s) => s.setActiveResults);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const [fingerprint, setFingerprint] = useState<FingerprintData | null>(activeFingerprint);
  const [listings, setListings] = useState<ListingData[]>([]);
  const [excluded, setExcluded] = useState<Array<{ listing: ListingData; reason: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [progressText, setProgressText] = useState('');
  const [deepScanJobId, setDeepScanJobId] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);

  const [gradeFilter, setGradeFilter] = useState<ConditionFloor>('ANY');
  const [shipsOnly, setShipsOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('total');

  const [receiptListing, setReceiptListing] = useState<ListingData | null>(null);
  const [forwarderListing, setForwarderListing] = useState<ListingData | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    if (!fpKey && !queryParam) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setListings([]);
    setExcluded([]);
    setDeepScanJobId(null);
    setProgressText(COPY.results.checkingLive);

    const collected: ListingData[] = [];
    let resolvedFp: FingerprintData | null = null;

    streamSearchEvents(
      {
        ...(fpKey ? { fpKey } : {}),
        ...(queryParam ? { query: queryParam } : {}),
        demo: isDemo,
      },
      (evt: SseEvent) => {
        if (evt.type === 'fingerprint') {
          resolvedFp = evt.fingerprint;
          setFingerprint(evt.fingerprint);
        } else if (evt.type === 'listing') {
          collected.push(evt.listing);
          setListings([...collected]);
        } else if (evt.type === 'excluded') {
          setExcluded((prev) => [...prev, { listing: evt.listing, reason: evt.reason }]);
        } else if (evt.type === 'progress') {
          setProgressText(evt.message);
          if (evt.scanJobId) setDeepScanJobId(evt.scanJobId);
        } else if (evt.type === 'done') {
          if (evt.scanJobId) setDeepScanJobId(evt.scanJobId);
          setLoading(false);
          if (resolvedFp) {
            setActiveResults(resolvedFp, collected);
            const lowest = collected.length
              ? Math.min(...collected.map((l) => l.landed.total))
              : null;
            db.recentChecks
              .put({
                id: fpKey || `${resolvedFp.artist}-${resolvedFp.title}`,
                query: queryParam || `${resolvedFp.artist} ${resolvedFp.title}`,
                artist: resolvedFp.artist,
                title: resolvedFp.title,
                cover_url: resolvedFp.cover_url ?? null,
                lowestZar: lowest,
                checkedAt: new Date().toISOString(),
                fingerprint: resolvedFp,
              })
              .catch(() => undefined);
          }
        } else if (evt.type === 'error') {
          setProgressText(evt.message);
          setLoading(false);
        }
      },
      controller.signal,
    ).catch((err) => {
      if ((err as Error).name !== 'AbortError') {
        setProgressText(COPY.results.busyCopy);
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [fpKey, queryParam, isDemo, setActiveResults]);

  // Deep scan deterministic polling (>=5s interval)
  useEffect(() => {
    if (!deepScanJobId) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await pollScanJob(deepScanJobId);
        if (res.status === 'complete' && Array.isArray(res.listings)) {
          setListings((prev) => [...prev, ...(res.listings as ListingData[])]);
          setDeepScanJobId(null);
          window.clearInterval(timer);
        }
      } catch {
        // Keep polling gracefully
      }
    }, 5500);
    return () => window.clearInterval(timer);
  }, [deepScanJobId]);

  const filtered = useMemo(() => {
    const out = listings.filter((item) => {
      if (!meetsGradeFloor(item.condition_goldmine, gradeFilter)) return false;
      if (shipsOnly && (item.ships_to === 'blocked' || item.ships_to === 'unknown')) return false;
      if (inStockOnly && !item.in_stock) return false;
      return true;
    });

    out.sort((a, b) => {
      if (sortBy === 'item') return a.price_zar - b.price_zar;
      if (sortBy === 'grade') {
        return (
          (GRADE_SCORE[b.condition_goldmine ?? ''] ?? 0) -
          (GRADE_SCORE[a.condition_goldmine ?? ''] ?? 0)
        );
      }
      if (sortBy === 'local') {
        const aLocal = a.ships_to === 'local' ? 0 : 1;
        const bLocal = b.ships_to === 'local' ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
      }
      return a.landed.total - b.landed.total;
    });
    return out;
  }, [listings, gradeFilter, shipsOnly, inStockOnly, sortBy]);

  const handleToggleSave = async () => {
    if (!fingerprint) return;
    const id = fpKey || `${fingerprint.artist}-${fingerprint.title}`;
    if (isSaved) {
      await db.savedCrates.delete(id);
      setIsSaved(false);
      pushToast('Removed from saved crate.', 'gold');
    } else {
      const lowest = listings.length ? Math.min(...listings.map((l) => l.landed.total)) : null;
      await db.savedCrates.put({
        id,
        artist: fingerprint.artist,
        title: fingerprint.title,
        label: fingerprint.label,
        catalog_no: fingerprint.catalog_no,
        barcode_ean: fingerprint.barcode_ean,
        press_year: fingerprint.press_year,
        cover_url: fingerprint.cover_url ?? null,
        targetZar: lowest ? Math.round(lowest) : 1500,
        lowestSeenZar: lowest,
        availableNow: listings.some((l) => l.in_stock),
        savedAt: new Date().toISOString(),
        fingerprint,
      });
      setIsSaved(true);
      pushToast('Saved to your crate on this device.', 'trust');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {isDemo && (
        <div className="mb-4 rounded-md border border-primary/40 bg-accent px-4 py-2.5 text-xs text-accent-foreground">
          {COPY.results.demoBanner}
        </div>
      )}

      {fingerprint && (
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary">
                {fingerprint.cover_url ? (
                  <img
                    src={fingerprint.cover_url}
                    alt={fingerprint.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Disc3 className="h-9 w-9 text-primary/70" />
                )}
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-primary">{fingerprint.artist}</p>
                <h1 className="font-display text-2xl font-bold text-foreground">
                  {fingerprint.title}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground">
                  <span>{fingerprint.format}</span>
                  {fingerprint.label && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{fingerprint.label}</span>
                    </>
                  )}
                  {fingerprint.catalog_no && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{fingerprint.catalog_no}</span>
                    </>
                  )}
                  {fingerprint.press_year && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{fingerprint.press_year}</span>
                    </>
                  )}
                  {fingerprint.barcode_ean && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{fingerprint.barcode_ean}</span>
                    </>
                  )}
                </div>

                {fingerprint.confidence > 0 && fingerprint.confidence < 0.5 && (
                  <p className="mt-2 text-xs text-accent-foreground">
                    {COPY.results.lowConfidenceNote}
                  </p>
                )}

                {fingerprint.market_range_zar && (
                  <p className="mt-2 font-mono text-xs tabular-nums text-muted-foreground">
                    Market range: Low {formatMoneyFromZar(fingerprint.market_range_zar.low, currency, fx)}{' '}
                    · Median {formatMoneyFromZar(fingerprint.market_range_zar.median, currency, fx)}{' '}
                    · High {formatMoneyFromZar(fingerprint.market_range_zar.high, currency, fx)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {fingerprint.preview_url && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewTrack({
                      url: fingerprint.preview_url!,
                      title: fingerprint.track_name || fingerprint.title,
                      artist: fingerprint.artist,
                      coverUrl: fingerprint.cover_url ?? null,
                    })
                  }
                  className="flex min-h-[44px] items-center gap-2 rounded-md border border-primary/40 bg-accent px-3.5 text-xs font-semibold text-accent-foreground cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>30s Preview</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleSave}
                className={`flex min-h-[44px] items-center gap-2 rounded-md border px-3.5 text-xs font-semibold cursor-pointer ${
                  isSaved
                    ? 'border-trust/60 bg-trust/15 text-trust'
                    : 'border-border bg-secondary/40 text-foreground hover:border-primary/50'
                }`}
              >
                <Heart className="h-4 w-4" />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAlertOpen(true)}
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary/40 px-3.5 text-xs font-semibold text-foreground hover:border-primary/50 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span>Alert</span>
              </button>

              <Link
                to={`/record/${encodeURIComponent(fpKey || 'detail')}`}
                className="flex min-h-[44px] items-center rounded-md border border-border px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Release Sheet
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Sticky filter bar */}
      <div className="sticky top-16 z-30 -mx-4 mt-4 border-y border-border bg-background/95 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-primary/40 bg-accent px-3 text-xs font-semibold text-accent-foreground">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{COPY.results.vinylOnlyLocked}</span>
            </span>

            <select
              aria-label="Filter by condition"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as ConditionFloor)}
              className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-foreground cursor-pointer"
            >
              <option value="ANY">Condition: Any</option>
              <option value="M">Mint Only</option>
              <option value="NM">Near Mint & Up</option>
              <option value="VG+">VG+ & Up</option>
              <option value="VG">VG & Up</option>
            </select>

            <button
              type="button"
              onClick={() => setShipsOnly((v) => !v)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                shipsOnly
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-card text-foreground'
              }`}
            >
              {COPY.results.shipsToMe}
            </button>

            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                inStockOnly
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-card text-foreground'
              }`}
            >
              {COPY.results.inStockOnly}
            </button>

            <button
              type="button"
              onClick={openGrades}
              className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {COPY.results.gradesGuide}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <select
              aria-label="Sort listings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-foreground cursor-pointer"
            >
              <option value="total">Sort: Lowest Total to Door</option>
              <option value="item">Sort: Lowest Item Price</option>
              <option value="grade">Sort: Best Condition</option>
              <option value="local">Sort: Direct SA First</option>
            </select>
          </div>
        </div>
      </div>

      {loading && (
        <div className="mt-6">
          <p className="mb-4 text-xs text-muted-foreground" aria-live="polite">
            {progressText}
          </p>
          <ListingSkeletonGrid count={6} />
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <ListingCard
              key={item.id}
              listing={item}
              onViewBreakdown={(l) => setReceiptListing(l)}
            />
          ))}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="mt-6">
          <EmptyState
            onClearFilters={() => {
              setGradeFilter('ANY');
              setShipsOnly(false);
              setInStockOnly(false);
            }}
            onSaveAlert={() => setAlertOpen(true)}
          />
          {!isDemo && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() =>
                  runSearch({
                    kind: 'text',
                    value: 'Dave Lee - Z Records Presents Broken Beat',
                    demo: true,
                  })
                }
                className="min-h-[44px] text-xs font-medium text-primary underline underline-offset-4 cursor-pointer"
              >
                Preview sample landed-cost breakdown fixture
              </button>
            </div>
          )}
        </div>
      )}

      {excluded.length > 0 && (
        <section className="mt-8 rounded-lg border border-border bg-card">
          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <span>
              {COPY.results.hiddenAccordionPrefix} {excluded.length}{' '}
              {COPY.results.hiddenAccordionSuffix}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${showHidden ? 'rotate-180' : ''}`}
            />
          </button>

          {showHidden && (
            <div className="divide-y divide-border border-t border-border px-4">
              {excluded.map((item, idx) => (
                <div
                  key={`${item.listing.id}-${idx}`}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm text-foreground">{item.listing.title}</p>
                    <p className="text-xs text-muted-foreground">{item.reason}</p>
                  </div>
                  <a
                    href={item.listing.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {item.listing.store}
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ReceiptSheet
        listing={receiptListing}
        onClose={() => setReceiptListing(null)}
        onCompareForwarders={(l) => {
          setReceiptListing(null);
          setForwarderListing(l);
        }}
      />

      <ForwarderModal
        listing={forwarderListing}
        onClose={() => setForwarderListing(null)}
      />

      <AlertModal
        open={alertOpen}
        defaultTitle={
          fingerprint ? `${fingerprint.artist} — ${fingerprint.title}` : queryParam || 'Vinyl Watch'
        }
        defaultQuery={queryParam || (fingerprint ? `${fingerprint.artist} ${fingerprint.title}` : '')}
        onClose={() => setAlertOpen(false)}
      />
    </div>
  );
};
