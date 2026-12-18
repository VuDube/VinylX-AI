import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router';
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
import { pollScanJob, streamSearchEvents } from '../lib/api';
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

export const Results: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { openGrades } = useOutletContext<AppShellContext>();

  const fpKey = searchParams.get('fp') ?? '';
  const queryParam = searchParams.get('q') ?? '';

  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const activeFingerprint = useAppStore((s) => s.activeFingerprint);
  const setActiveResults = useAppStore((s) => s.setActiveResults);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const [fingerprint, setFingerprint] = useState<FingerprintData | null>(activeFingerprint);
  const [listings, setListings] = useState<ListingData[]>([]);
  const [excluded, setExcluded] = useState<Array<{ listing: ListingData; reason: string }>>([]);
  const hasSearch = Boolean(fpKey || queryParam);
  const [loading, setLoading] = useState(hasSearch);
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
    if (!hasSearch) return;

    const controller = new AbortController();
    const collected: ListingData[] = [];
    let resolvedFp: FingerprintData | null = null;

    const timerId = window.setTimeout(() => {
      setLoading(true);
      setListings([]);
      setExcluded([]);
      setDeepScanJobId(null);
      setProgressText(COPY.results.checkingLive);
    }, 0);

    streamSearchEvents(
      { ...(fpKey ? { fpKey } : {}), ...(queryParam ? { query: queryParam } : {}) },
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

    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      controller.abort();
    };
  }, [hasSearch, fpKey, queryParam, setActiveResults]);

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
        // Keep polling on >=5s cadence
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
      pushToast(COPY.results.removedToast, 'gold');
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
      pushToast(COPY.results.savedToast, 'trust');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {fingerprint && (
        <FingerprintHeader
          fingerprint={fingerprint}
          fpKey={fpKey}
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
            <ListingCard key={item.id} listing={item} onViewBreakdown={setReceiptListing} />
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
        </div>
      )}

      <ExcludedListingsAccordion
        excluded={excluded}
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
