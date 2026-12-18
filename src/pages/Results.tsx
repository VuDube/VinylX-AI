import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { useOutletContext, useSearchParams } from 'react-router';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { meetsGradeFloor } from '../../shared/grades';
import type { FingerprintData, ListingData, SseEvent } from '../../shared/types';
import { AlertModal } from '../components/AlertModal';
import { EmptyState } from '../components/EmptyState';
import { ExcludedListingsAccordion } from '../components/ExcludedListingsAccordion';
import { FilterBar, type SortMode } from '../components/FilterBar';
import { FingerprintHeader } from '../components/FingerprintHeader';
import { ForwarderModal } from '../components/ForwarderModal';
import { ListingCard } from '../components/ListingCard';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { ListingSkeletonGrid } from '../components/Skeletons';
import { COPY } from '../copy';
import { ApiError, identifyRecord, pollScanJob, streamSearchEvents } from '../lib/api';
import { db } from '../lib/db';
import { useAppStore, type ConditionFloor } from '../lib/store';
import type { AppShellContext } from './Home';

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

const MAX_SCAN_POLL_MS = 120_000;

interface SearchRunState {
  key: string;
  loading: boolean;
  errorMessage: string | null;
  progressText: string;
  listings: ListingData[];
  excluded: Array<{ listing: ListingData; reason: string }>;
  deepScanJobId: string | null;
}

export const Results: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { openGrades } = useOutletContext<AppShellContext>();

  const fpKey = searchParams.get('fp') ?? '';
  const queryParam = searchParams.get('q') ?? '';
  const barcodeParam = searchParams.get('barcode') ?? '';

  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const conditionFloor = useAppStore((s) => s.conditionFloor);
  const activeFingerprint = useAppStore((s) => s.activeFingerprint);
  const setActiveResults = useAppStore((s) => s.setActiveResults);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const hasSearch = Boolean(fpKey || queryParam || barcodeParam);
  const [retryNonce, setRetryNonce] = useState(0);
  const runKey = `${fpKey}|${queryParam}|${barcodeParam}|${retryNonce}`;

  const [fingerprint, setFingerprint] = useState<FingerprintData | null>(activeFingerprint);
  const [resolvedFpKey, setResolvedFpKey] = useState(fpKey);
  const [runState, setRunState] = useState<SearchRunState>({
    key: hasSearch ? runKey : '',
    loading: hasSearch,
    errorMessage: null,
    progressText: hasSearch ? COPY.results.checkingLive : '',
    listings: [],
    excluded: [],
    deepScanJobId: null,
  });
  const [showHidden, setShowHidden] = useState(false);

  const [gradeFilter, setGradeFilter] = useState<ConditionFloor>(conditionFloor);
  const [shipsOnly, setShipsOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('total');

  const [receiptListing, setReceiptListing] = useState<ListingData | null>(null);
  const [forwarderListing, setForwarderListing] = useState<ListingData | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [savedCrateId, setSavedCrateId] = useState<string | null>(null);

  const prevFloorRef = useRef(conditionFloor);
  useEffect(() => {
    if (prevFloorRef.current !== conditionFloor) {
      prevFloorRef.current = conditionFloor;
      setGradeFilter(conditionFloor);
    }
  }, [conditionFloor]);

  const activeCrateId =
    resolvedFpKey || fpKey || (fingerprint ? `${fingerprint.artist}-${fingerprint.title}` : '');
  const isSaved = Boolean(activeCrateId && savedCrateId === activeCrateId);

  // Hydrate saved state from IndexedDB whenever active fingerprint/key changes
  useEffect(() => {
    if (!activeCrateId) return;
    let cancelled = false;
    db.savedCrates
      .get(activeCrateId)
      .then((row) => {
        if (!cancelled) {
          setSavedCrateId(row ? activeCrateId : null);
        }
      })
      .catch(() => {
        if (!cancelled) setSavedCrateId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCrateId]);

  useEffect(() => {
    if (!hasSearch) return;

    const controller = new AbortController();
    const collected: ListingData[] = [];
    const collectedExcluded: Array<{ listing: ListingData; reason: string }> = [];
    let resolvedFp: FingerprintData | null = null;
    let activeFpKey = fpKey;
    const currentKey = runKey;

    const runPipeline = async () => {
      if (!activeFpKey && (queryParam || barcodeParam)) {
        const isBarcode = Boolean(barcodeParam);
        const idRes = await identifyRecord(
          {
            kind: isBarcode ? 'barcode' : 'text',
            ...(isBarcode ? { barcode: barcodeParam } : { text: queryParam }),
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

        activeFpKey = idRes.fingerprintKey;
        resolvedFp = idRes.fingerprint;
        setResolvedFpKey(activeFpKey);
        setFingerprint(idRes.fingerprint);

        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('fp', activeFpKey);
        if (!nextParams.get('q')) {
          nextParams.set('q', queryParam || barcodeParam);
        }
        setSearchParams(nextParams, { replace: true });
      }

      await streamSearchEvents(
        {
          ...(activeFpKey ? { fpKey: activeFpKey } : {}),
          ...(queryParam || barcodeParam ? { query: queryParam || barcodeParam } : {}),
        },
        (evt: SseEvent) => {
          if (controller.signal.aborted) return;
          if (evt.type === 'fingerprint') {
            resolvedFp = evt.fingerprint;
            setFingerprint(evt.fingerprint);
          } else if (evt.type === 'listing') {
            collected.push(evt.listing);
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : {
                key: currentKey,
                loading: true,
                errorMessage: null,
                progressText: COPY.results.checkingLive,
                listings: [],
                excluded: [],
                deepScanJobId: null,
              }),
              listings: [...collected],
            }));
          } else if (evt.type === 'excluded') {
            collectedExcluded.push({ listing: evt.listing, reason: evt.reason });
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : {
                key: currentKey,
                loading: true,
                errorMessage: null,
                progressText: COPY.results.checkingLive,
                listings: [...collected],
                excluded: [],
                deepScanJobId: null,
              }),
              excluded: [...collectedExcluded],
            }));
          } else if (evt.type === 'progress') {
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : {
                key: currentKey,
                loading: true,
                errorMessage: null,
                progressText: evt.message,
                listings: [...collected],
                excluded: [...collectedExcluded],
                deepScanJobId: null,
              }),
              progressText: evt.message,
              deepScanJobId: evt.scanJobId ?? prev.deepScanJobId,
            }));
          } else if (evt.type === 'done') {
            setRunState({
              key: currentKey,
              loading: false,
              errorMessage: null,
              progressText: '',
              listings: [...collected],
              excluded: [...collectedExcluded],
              deepScanJobId: evt.scanJobId ?? null,
            });
            if (resolvedFp) {
              setActiveResults(resolvedFp, collected);
              const lowest = collected.length
                ? Math.min(...collected.map((l) => l.landed.total))
                : null;
              db.recentChecks
                .put({
                  id: activeFpKey || `${resolvedFp.artist}-${resolvedFp.title}`,
                  query: queryParam || barcodeParam || `${resolvedFp.artist} ${resolvedFp.title}`,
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
            setRunState({
              key: currentKey,
              loading: false,
              errorMessage: evt.message || COPY.results.busyCopy,
              progressText: evt.message,
              listings: [...collected],
              excluded: [...collectedExcluded],
              deepScanJobId: null,
            });
          }
        },
        controller.signal,
      );
    };

    runPipeline().catch((err) => {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : COPY.results.busyCopy;
      setRunState({
        key: currentKey,
        loading: false,
        errorMessage: msg,
        progressText: msg,
        listings: [],
        excluded: [],
        deepScanJobId: null,
      });
    });

    return () => {
      controller.abort();
    };
    // Intentionally omit searchParams/setSearchParams to avoid re-running on replace
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSearch, fpKey, queryParam, barcodeParam, retryNonce, runKey, setActiveResults]);

  const effective =
    hasSearch && runState.key !== runKey
      ? {
          loading: true,
          errorMessage: null as string | null,
          progressText: COPY.results.checkingLive,
          listings: [] as ListingData[],
          excluded: [] as Array<{ listing: ListingData; reason: string }>,
          deepScanJobId: null as string | null,
        }
      : {
          loading: hasSearch ? runState.loading : false,
          errorMessage: hasSearch ? runState.errorMessage : null,
          progressText: hasSearch ? runState.progressText : '',
          listings: hasSearch ? runState.listings : [],
          excluded: hasSearch ? runState.excluded : [],
          deepScanJobId: hasSearch ? runState.deepScanJobId : null,
        };

  useEffect(() => {
    const activeJobId = effective.deepScanJobId;
    if (!activeJobId) return;
    const startedAt = Date.now();
    const timer = window.setInterval(async () => {
      if (Date.now() - startedAt > MAX_SCAN_POLL_MS) {
        setRunState((prev) => ({ ...prev, deepScanJobId: null }));
        window.clearInterval(timer);
        return;
      }
      try {
        const res = await pollScanJob(activeJobId);
        if (res.status === 'complete' && Array.isArray(res.listings)) {
          const incoming = res.listings as ListingData[];
          setRunState((prev) => {
            const seen = new Set(prev.listings.map((item) => item.id || item.url));
            const merged = [...prev.listings];
            for (const item of incoming) {
              const key = item.id || item.url;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(item);
              }
            }
            return { ...prev, listings: merged, deepScanJobId: null };
          });
          window.clearInterval(timer);
        } else if (res.status === 'not_found' || res.status === 'error' || res.status === 'failed') {
          setRunState((prev) => ({ ...prev, deepScanJobId: null }));
          window.clearInterval(timer);
        }
      } catch {
        setRunState((prev) => ({ ...prev, deepScanJobId: null }));
        window.clearInterval(timer);
      }
    }, 5500);
    return () => window.clearInterval(timer);
  }, [effective.deepScanJobId]);

  const handleRetry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  const filtered = useMemo(() => {
    const out = effective.listings.filter((item) => {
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
  }, [effective.listings, gradeFilter, shipsOnly, inStockOnly, sortBy]);

  const handleToggleSave = async () => {
    if (!fingerprint) return;
    const id = activeCrateId;
    if (!id) return;
    if (isSaved) {
      await db.savedCrates.delete(id);
      setSavedCrateId(null);
      pushToast(COPY.results.removedToast, 'gold');
    } else {
      const lowest = effective.listings.length
        ? Math.min(...effective.listings.map((l) => l.landed.total))
        : null;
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
        availableNow: effective.listings.some((l) => l.in_stock),
        savedAt: new Date().toISOString(),
        fingerprint,
      });
      setSavedCrateId(id);
      pushToast(COPY.results.savedToast, 'trust');
    }
  };

  const isDemoBarcode =
    fingerprint?.barcode_ean === DEMO_FIXTURE_EAN || barcodeParam === DEMO_FIXTURE_EAN;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {fingerprint && (
        <FingerprintHeader
          fingerprint={fingerprint}
          fpKey={resolvedFpKey || fpKey}
          currency={currency}
          fx={fx}
          isSaved={isSaved}
          onPlayPreview={() => {
            if (!fingerprint.preview_url) return;
            setPreviewTrack({
              url: fingerprint.preview_url,
              title: fingerprint.track_name || fingerprint.title,
              artist: fingerprint.artist,
              coverUrl: fingerprint.cover_url ?? null,
            });
          }}
          onToggleSave={handleToggleSave}
          onOpenAlert={() => setAlertOpen(true)}
        />
      )}

      {isDemoBarcode && (
        <div className="mt-4 rounded-lg border border-border bg-secondary px-4 py-2.5 text-xs text-muted-foreground">
          {COPY.scanner.demoFixtureLabel}
        </div>
      )}

      <FilterBar
        gradeFilter={gradeFilter}
        shipsOnly={shipsOnly}
        inStockOnly={inStockOnly}
        sortBy={sortBy}
        onGradeChange={setGradeFilter}
        onToggleShips={() => setShipsOnly((v) => !v)}
        onToggleInStock={() => setInStockOnly((v) => !v)}
        onSortChange={setSortBy}
        onOpenGrades={openGrades}
      />

      {effective.loading && (
        <div className="mt-6">
          <p className="mb-4 text-xs text-muted-foreground" aria-live="polite">
            {effective.progressText}
          </p>
          <ListingSkeletonGrid count={6} />
        </div>
      )}

      {!effective.loading && effective.errorMessage && (
        <div
          role="alert"
          className="mt-6 flex flex-col items-center justify-center rounded-xl border border-destructive/40 bg-card px-6 py-10 text-center"
        >
          <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            {COPY.results.errorHeading}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{effective.errorMessage}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{COPY.results.retrySearch}</span>
          </button>
        </div>
      )}

      {!effective.loading && !effective.errorMessage && filtered.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <ListingCard key={item.id} listing={item} onViewBreakdown={setReceiptListing} />
          ))}
        </div>
      )}

      {!effective.loading && !effective.errorMessage && filtered.length === 0 && (
        <div className="mt-6">
          <EmptyState
            onClearFilters={() => {
              setGradeFilter('ANY');
              setShipsOnly(false);
              setInStockOnly(false);
            }}
            onSaveAlert={() => setAlertOpen(true)}
          />
        </div>
      )}

      <ExcludedListingsAccordion
        excluded={effective.excluded}
        open={showHidden}
        onToggle={() => setShowHidden((v) => !v)}
      />
      <ReceiptSheet
        listing={receiptListing}
        onClose={() => setReceiptListing(null)}
        onCompareForwarders={(l) => {
          setReceiptListing(null);
          setForwarderListing(l);
        }}
      />
      <ForwarderModal listing={forwarderListing} onClose={() => setForwarderListing(null)} />
      <AlertModal
        open={alertOpen}
        defaultTitle={
          fingerprint
            ? `${fingerprint.artist} — ${fingerprint.title}`
            : queryParam || COPY.alertsModal.defaultWatch
        }
        defaultQuery={
          queryParam || (fingerprint ? `${fingerprint.artist} ${fingerprint.title}` : '')
        }
        onClose={() => setAlertOpen(false)}
      />
    </div>
  );
};
