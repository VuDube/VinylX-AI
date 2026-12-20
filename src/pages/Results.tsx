import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { useOutletContext, useSearchParams } from 'react-router';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { meetsGradeFloor } from '../../shared/grades';
import type {
  FingerprintData,
  ListingData,
  ReleaseCandidate,
  SseEvent,
} from '../../shared/types';
import { AlertModal } from '../components/AlertModal';
import { EmptyState } from '../components/EmptyState';
import { ExcludedListingsAccordion } from '../components/ExcludedListingsAccordion';
import { FilterBar, type SortMode } from '../components/FilterBar';
import { FingerprintHeader } from '../components/FingerprintHeader';
import { ForwarderModal } from '../components/ForwarderModal';
import { ListingCard } from '../components/ListingCard';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { ReleasePickerStrip } from '../components/ReleasePickerStrip';
import { SearchBar } from '../components/SearchBar';
import { FingerprintHeaderSkeleton, ListingSkeletonGrid } from '../components/Skeletons';
import { COPY } from '../copy';
import { ApiError, identifyRecord, pollScanJob, streamSearchEvents } from '../lib/api';
import { db } from '../lib/db';
import { useAppStore, type ConditionFloor } from '../lib/store';
import type { AppShellContext } from './Home';

const LazyArtworkLightbox = lazy(() => import('../components/ArtworkLightbox'));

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
  fingerprint: FingerprintData | null;
  resolvedFpKey: string;
  listings: ListingData[];
  excluded: Array<{ listing: ListingData; reason: string }>;
  deepScanJobId: string | null;
}

export const Results: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { openGrades, openScanner, runSearch } = useOutletContext<AppShellContext>();

  const fpKey = searchParams.get('fp') ?? '';
  const queryParam = searchParams.get('q') ?? '';
  const barcodeParam = searchParams.get('barcode') ?? '';

  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const conditionFloor = useAppStore((s) => s.conditionFloor);
  const setActiveResults = useAppStore((s) => s.setActiveResults);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const hasSearch = Boolean(fpKey || queryParam || barcodeParam);
  const [retryNonce, setRetryNonce] = useState(0);
  const runKey = `${fpKey}|${queryParam}|${barcodeParam}|${retryNonce}`;

  const [runState, setRunState] = useState<SearchRunState>({
    key: hasSearch ? runKey : '',
    loading: hasSearch,
    errorMessage: null,
    progressText: hasSearch ? COPY.results.checkingLive : '',
    fingerprint: null,
    resolvedFpKey: fpKey,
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
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [savedCrateId, setSavedCrateId] = useState<string | null>(null);

  const prevFloorRef = useRef(conditionFloor);
  useEffect(() => {
    if (prevFloorRef.current !== conditionFloor) {
      prevFloorRef.current = conditionFloor;
      setGradeFilter(conditionFloor);
    }
  }, [conditionFloor]);

  const effective =
    hasSearch && runState.key !== runKey
      ? {
          loading: true,
          errorMessage: null as string | null,
          progressText: COPY.results.checkingLive,
          fingerprint: null as FingerprintData | null,
          resolvedFpKey: fpKey,
          listings: [] as ListingData[],
          excluded: [] as Array<{ listing: ListingData; reason: string }>,
          deepScanJobId: null as string | null,
        }
      : {
          loading: hasSearch ? runState.loading : false,
          errorMessage: hasSearch ? runState.errorMessage : null,
          progressText: hasSearch ? runState.progressText : '',
          fingerprint: hasSearch ? runState.fingerprint : null,
          resolvedFpKey: hasSearch ? runState.resolvedFpKey || fpKey : '',
          listings: hasSearch ? runState.listings : [],
          excluded: hasSearch ? runState.excluded : [],
          deepScanJobId: hasSearch ? runState.deepScanJobId : null,
        };

  const activeCrateId =
    effective.resolvedFpKey ||
    fpKey ||
    (effective.fingerprint ? `${effective.fingerprint.artist}-${effective.fingerprint.title}` : '');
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

    const makeBaseState = (): SearchRunState => ({
      key: currentKey,
      loading: true,
      errorMessage: null,
      progressText: COPY.results.checkingLive,
      fingerprint: resolvedFp,
      resolvedFpKey: activeFpKey,
      listings: [...collected],
      excluded: [...collectedExcluded],
      deepScanJobId: null,
    });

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
        setRunState((prev) => ({
          ...(prev.key === currentKey ? prev : makeBaseState()),
          fingerprint: idRes.fingerprint,
          resolvedFpKey: activeFpKey,
        }));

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
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : makeBaseState()),
              fingerprint: evt.fingerprint,
              resolvedFpKey: activeFpKey,
            }));
          } else if (evt.type === 'listing') {
            collected.push(evt.listing);
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : makeBaseState()),
              listings: [...collected],
            }));
          } else if (evt.type === 'excluded') {
            collectedExcluded.push({ listing: evt.listing, reason: evt.reason });
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : makeBaseState()),
              excluded: [...collectedExcluded],
            }));
          } else if (evt.type === 'progress') {
            setRunState((prev) => ({
              ...(prev.key === currentKey ? prev : makeBaseState()),
              progressText: evt.message,
              deepScanJobId: evt.scanJobId ?? (prev.key === currentKey ? prev.deepScanJobId : null),
            }));
          } else if (evt.type === 'done') {
            setRunState({
              key: currentKey,
              loading: false,
              errorMessage: null,
              progressText: '',
              fingerprint: resolvedFp,
              resolvedFpKey: activeFpKey,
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
                  listings: collected,
                })
                .catch(() => undefined);
            }
          } else if (evt.type === 'error') {
            setRunState({
              key: currentKey,
              loading: false,
              errorMessage: evt.message || COPY.results.busyCopy,
              progressText: evt.message,
              fingerprint: resolvedFp,
              resolvedFpKey: activeFpKey,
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
        fingerprint: resolvedFp,
        resolvedFpKey: activeFpKey,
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

  useEffect(() => {
    const activeJobId = effective.deepScanJobId;
    if (!activeJobId) return;
    const targetKey = runKey;
    const startedAt = Date.now();
    const timer = window.setInterval(async () => {
      if (Date.now() - startedAt > MAX_SCAN_POLL_MS) {
        setRunState((prev) => (prev.key === targetKey ? { ...prev, deepScanJobId: null } : prev));
        window.clearInterval(timer);
        return;
      }
      try {
        const res = await pollScanJob(activeJobId);
        if (res.status === 'complete' && Array.isArray(res.listings)) {
          const incoming = res.listings as ListingData[];
          let syncPayload: { fp: FingerprintData; merged: ListingData[]; fpKey: string } | null =
            null;
          setRunState((prev) => {
            if (prev.key !== targetKey) return prev;
            const seen = new Set(prev.listings.map((item) => item.id || item.url));
            const merged = [...prev.listings];
            for (const item of incoming) {
              const key = item.id || item.url;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(item);
              }
            }
            if (prev.fingerprint) {
              syncPayload = {
                fp: prev.fingerprint,
                merged,
                fpKey: prev.resolvedFpKey || `${prev.fingerprint.artist}-${prev.fingerprint.title}`,
              };
            }
            return { ...prev, listings: merged, deepScanJobId: null };
          });
          if (syncPayload) {
            const payload: { fp: FingerprintData; merged: ListingData[]; fpKey: string } =
              syncPayload;
            queueMicrotask(() => {
              setActiveResults(payload.fp, payload.merged);
              const lowest = payload.merged.length
                ? Math.min(...payload.merged.map((l) => l.landed.total))
                : null;
              db.recentChecks
                .update(payload.fpKey, { listings: payload.merged, lowestZar: lowest })
                .catch(() => undefined);
            });
          }
          window.clearInterval(timer);
        } else if (res.status === 'not_found' || res.status === 'error' || res.status === 'failed') {
          setRunState((prev) => (prev.key === targetKey ? { ...prev, deepScanJobId: null } : prev));
          window.clearInterval(timer);
        }
      } catch {
        setRunState((prev) => (prev.key === targetKey ? { ...prev, deepScanJobId: null } : prev));
        window.clearInterval(timer);
      }
    }, 5500);
    return () => window.clearInterval(timer);
  }, [effective.deepScanJobId, runKey, setActiveResults]);

  const handleRetry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setGradeFilter('ANY');
    setShipsOnly(false);
    setInStockOnly(false);
  }, []);

  const hasActiveFilters = gradeFilter !== 'ANY' || shipsOnly || inStockOnly;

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
    const fp = effective.fingerprint;
    if (!fp) return;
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
        artist: fp.artist,
        title: fp.title,
        label: fp.label,
        catalog_no: fp.catalog_no,
        barcode_ean: fp.barcode_ean,
        press_year: fp.press_year,
        cover_url: fp.cover_url ?? null,
        targetZar: lowest ? Math.round(lowest) : 1500,
        lowestSeenZar: lowest,
        availableNow: effective.listings.some((l) => l.in_stock),
        savedAt: new Date().toISOString(),
        fingerprint: fp,
        listings: effective.listings,
      });
      setSavedCrateId(id);
      pushToast(COPY.results.savedToast, 'trust');
    }
  };

  const isDemoBarcode =
    effective.fingerprint?.barcode_ean === DEMO_FIXTURE_EAN || barcodeParam === DEMO_FIXTURE_EAN;

  const lightboxItems = useMemo(() => {
    const fp = effective.fingerprint;
    if (!fp) return [];
    if (fp.gallery && fp.gallery.length > 0) return fp.gallery;
    if (fp.cover_url) return [{ url: fp.cover_url, label: COPY.results.lightboxTitle, types: ['Front'] }];
    return [];
  }, [effective.fingerprint]);

  const handleSelectCandidate = useCallback(
    (cand: ReleaseCandidate) => {
      if (cand.barcode_ean) {
        runSearch({ kind: 'barcode', value: cand.barcode_ean });
        return;
      }
      if (cand.catalog_no && cand.kind === 'pressing') {
        runSearch({ kind: 'text', value: `${cand.artist} - ${cand.title} ${cand.catalog_no}` });
        return;
      }
      runSearch({ kind: 'text', value: `${cand.artist} - ${cand.title}` });
    },
    [runSearch],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-1.5 sm:px-6 sm:py-6">
      <div className="mb-1.5 sm:mb-4">
        <SearchBar
          compact
          initialValue={queryParam || barcodeParam}
          loading={effective.loading}
          onSubmitText={(q) => runSearch({ kind: 'text', value: q })}
          onOpenScanner={openScanner}
        />
      </div>

      {effective.fingerprint ? (
        <>
          <FingerprintHeader
            fingerprint={effective.fingerprint}
            fpKey={effective.resolvedFpKey || fpKey}
            currency={currency}
            fx={fx}
            isSaved={isSaved}
            onPlayPreview={() => {
              if (!effective.fingerprint?.preview_url) return;
              setPreviewTrack({
                url: effective.fingerprint.preview_url,
                title: effective.fingerprint.track_name || effective.fingerprint.title,
                artist: effective.fingerprint.artist,
                coverUrl: effective.fingerprint.cover_url ?? null,
              });
            }}
            onToggleSave={handleToggleSave}
            onOpenAlert={() => setAlertOpen(true)}
            onOpenArtwork={lightboxItems.length > 0 ? () => setLightboxOpen(true) : undefined}
          />
          {effective.fingerprint.candidates && effective.fingerprint.candidates.length > 0 && (
            <ReleasePickerStrip
              intent={effective.fingerprint.query_intent}
              candidates={effective.fingerprint.candidates}
              activeCatalogNo={effective.fingerprint.catalog_no}
              onSelectCandidate={handleSelectCandidate}
            />
          )}
        </>
      ) : effective.loading ? (
        <FingerprintHeaderSkeleton />
      ) : null}

      {isDemoBarcode && (
        <div className="mt-3 rounded-lg border border-border bg-secondary px-4 py-2 text-xs text-muted-foreground sm:mt-4 sm:py-2.5">
          {COPY.scanner.demoFixtureLabel}
        </div>
      )}

      <FilterBar
        gradeFilter={gradeFilter}
        shipsOnly={shipsOnly}
        inStockOnly={inStockOnly}
        sortBy={sortBy}
        resultCount={effective.loading ? undefined : filtered.length}
        totalCount={effective.loading ? undefined : effective.listings.length}
        onGradeChange={setGradeFilter}
        onToggleShips={() => setShipsOnly((v) => !v)}
        onToggleInStock={() => setInStockOnly((v) => !v)}
        onSortChange={setSortBy}
        onResetFilters={handleResetFilters}
        onOpenGrades={openGrades}
      />

      {effective.loading && (
        <div className="mt-4 sm:mt-6">
          <p className="mb-3 text-xs text-muted-foreground sm:mb-4" aria-live="polite">
            {effective.progressText}
          </p>
          <ListingSkeletonGrid count={6} />
        </div>
      )}

      {!effective.loading && effective.errorMessage && (
        <div
          role="alert"
          className="mt-4 flex flex-col items-center justify-center rounded-xl border border-destructive/40 bg-card px-6 py-10 text-center sm:mt-6"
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
        <div className="mt-2 grid grid-cols-1 gap-2 sm:mt-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {filtered.map((item) => (
            <ListingCard key={item.id} listing={item} onViewBreakdown={setReceiptListing} />
          ))}
        </div>
      )}

      {!effective.loading && !effective.errorMessage && filtered.length === 0 && (
        <div className="mt-4 sm:mt-6">
          <EmptyState
            hasActiveFilters={hasActiveFilters}
            onClearFilters={handleResetFilters}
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
        fingerprint={effective.fingerprint}
        onClose={() => setReceiptListing(null)}
        onCompareForwarders={(l) => {
          setReceiptListing(null);
          setForwarderListing(l);
        }}
      />
      {lightboxOpen && lightboxItems.length > 0 && (
        <Suspense fallback={null}>
          <LazyArtworkLightbox
            open={lightboxOpen}
            items={lightboxItems}
            title={
              effective.fingerprint
                ? `${effective.fingerprint.artist} — ${effective.fingerprint.title}`
                : ''
            }
            onClose={() => setLightboxOpen(false)}
          />
        </Suspense>
      )}
      <ForwarderModal listing={forwarderListing} onClose={() => setForwarderListing(null)} />
      <AlertModal
        open={alertOpen}
        defaultTitle={
          effective.fingerprint
            ? `${effective.fingerprint.artist} — ${effective.fingerprint.title}`
            : queryParam || COPY.alertsModal.defaultWatch
        }
        defaultQuery={
          queryParam ||
          (effective.fingerprint
            ? `${effective.fingerprint.artist} ${effective.fingerprint.title}`
            : '')
        }
        onClose={() => setAlertOpen(false)}
      />
    </div>
  );
};
