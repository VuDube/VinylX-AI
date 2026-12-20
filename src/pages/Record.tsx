import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, Disc3, Heart, Play, ZoomIn } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { forwarderLandedCost, landedCost } from '../../shared/landed-cost';
import type { FingerprintData, ListingData } from '../../shared/types';
import { AlertModal } from '../components/AlertModal';
import { ForwarderModal } from '../components/ForwarderModal';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { FingerprintHeaderSkeleton } from '../components/Skeletons';
import { CLIENT_TAX_DEFAULTS, FORWARDER_HUBS, PACKED_WEIGHTS_KG } from '../config';
import { COPY } from '../copy';
import { db } from '../lib/db';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';

const LazyArtworkLightbox = lazy(() => import('../components/ArtworkLightbox'));

export const RecordPage: React.FC = () => {
  const { id: rawId } = useParams();
  const decodedId = rawId ? decodeURIComponent(rawId) : '';
  const navigate = useNavigate();

  const storeFp = useAppStore((s) => s.activeFingerprint);
  const storeListings = useAppStore((s) => s.activeListings);
  const setActiveResults = useAppStore((s) => s.setActiveResults);
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const showForwarders = useAppStore((s) => s.showForwarders);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const [hydrated, setHydrated] = useState<{
    id: string;
    loading: boolean;
    fp: FingerprintData | null;
    listings: ListingData[];
  }>({
    id: decodedId,
    loading: Boolean(decodedId),
    fp: null,
    listings: [],
  });
  const [savedCrateId, setSavedCrateId] = useState<string | null>(null);
  const [receiptListing, setReceiptListing] = useState<ListingData | null>(null);
  const [forwarderListing, setForwarderListing] = useState<ListingData | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!decodedId) return;
    let cancelled = false;

    const loadRecord = async () => {
      const { activeFingerprint: fallbackFp, activeListings: fallbackListings } =
        useAppStore.getState();
      try {
        const saved = await db.savedCrates.get(decodedId);
        if (!cancelled && saved) {
          setSavedCrateId(saved.id);
          const rows = saved.listings ?? (fallbackFp ? fallbackListings : []);
          setHydrated({ id: decodedId, loading: false, fp: saved.fingerprint, listings: rows });
          setActiveResults(saved.fingerprint, rows);
          return;
        }
        const recent = await db.recentChecks.get(decodedId);
        if (!cancelled && recent) {
          const rows = recent.listings ?? (fallbackFp ? fallbackListings : []);
          setHydrated({ id: decodedId, loading: false, fp: recent.fingerprint, listings: rows });
          setActiveResults(recent.fingerprint, rows);
          return;
        }
        if (!cancelled) {
          setHydrated({
            id: decodedId,
            loading: false,
            fp: fallbackFp,
            listings: fallbackFp ? fallbackListings : [],
          });
        }
      } catch {
        if (!cancelled) {
          setHydrated({
            id: decodedId,
            loading: false,
            fp: fallbackFp,
            listings: fallbackFp ? fallbackListings : [],
          });
        }
      }
    };

    void loadRecord();
    return () => {
      cancelled = true;
    };
  }, [decodedId, setActiveResults]);

  const fp = hydrated.id === decodedId && hydrated.fp ? hydrated.fp : storeFp;
  const listings =
    hydrated.id === decodedId && hydrated.fp ? hydrated.listings : storeFp ? storeListings : [];
  const lightboxItems = useMemo(() => {
    if (!fp) return [];
    if (fp.gallery && fp.gallery.length > 0) return fp.gallery;
    if (fp.cover_url) return [{ url: fp.cover_url, label: COPY.results.lightboxTitle, types: ['Front'] }];
    return [];
  }, [fp]);
  const isHydrating = Boolean(decodedId && !fp && (hydrated.id !== decodedId || hydrated.loading));

  const activeCrateId = decodedId || (fp ? `${fp.artist}-${fp.title}` : '');
  const isSaved = Boolean(activeCrateId && savedCrateId === activeCrateId);

  const handleToggleSave = async () => {
    if (!fp || !activeCrateId) return;
    if (isSaved) {
      await db.savedCrates.delete(activeCrateId);
      setSavedCrateId(null);
      pushToast(COPY.results.removedToast, 'gold');
    } else {
      const lowest = listings.length ? Math.min(...listings.map((l) => l.landed.total)) : null;
      await db.savedCrates.put({
        id: activeCrateId,
        artist: fp.artist,
        title: fp.title,
        label: fp.label,
        catalog_no: fp.catalog_no,
        barcode_ean: fp.barcode_ean,
        press_year: fp.press_year,
        cover_url: fp.cover_url ?? null,
        targetZar: lowest ? Math.round(lowest) : 1500,
        lowestSeenZar: lowest,
        availableNow: listings.some((l) => l.in_stock),
        savedAt: new Date().toISOString(),
        fingerprint: fp,
        listings,
      });
      setSavedCrateId(activeCrateId);
      pushToast(COPY.results.savedToast, 'trust');
    }
  };

  if (isHydrating) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <FingerprintHeaderSkeleton />
      </div>
    );
  }

  if (!fp) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <h1 className="font-display text-2xl font-bold text-foreground">
          {COPY.record.noSelectionTitle}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{COPY.record.noSelectionBody}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
        >
          {COPY.record.backToSearch}
        </button>
      </div>
    );
  }

  const computeListingTotal = (item: ListingData) => {
    const isLocal = item.ships_to === 'local';
    return landedCost({
      itemZar: item.price_zar,
      shipZar: item.shipping_zar ?? 0,
      dutyRate: conservativeDuty
        ? CLIENT_TAX_DEFAULTS.conservativeDutyRate
        : CLIENT_TAX_DEFAULTS.vinylDutyRate,
      uplift: CLIENT_TAX_DEFAULTS.upliftRate,
      vat: includeVat ? CLIENT_TAX_DEFAULTS.vatRate : 0,
      clearance: isLocal ? 0 : clearanceFeeZar,
      local: isLocal,
    });
  };

  const intlOffers = listings.filter((l) => l.ships_to !== 'local');
  const localOffers = listings.filter((l) => l.ships_to === 'local');

  const bestDirectOffer = intlOffers.length
    ? intlOffers.reduce((best, cur) =>
        computeListingTotal(cur).total < computeListingTotal(best).total ? cur : best,
      )
    : null;
  const bestLocalOffer = localOffers.length
    ? localOffers.reduce((best, cur) =>
        computeListingTotal(cur).total < computeListingTotal(best).total ? cur : best,
      )
    : null;

  const usdRate = fx.rates.USD ?? 0;
  const ukHub = FORWARDER_HUBS.find((h) => h.code === 'UK') ?? FORWARDER_HUBS[0]!;
  const directEstimate = bestDirectOffer ? computeListingTotal(bestDirectOffer) : null;
  const fwdEstimate =
    bestDirectOffer && usdRate > 0 && showForwarders
      ? forwarderLandedCost({
          itemZar: bestDirectOffer.price_zar,
          originDomesticShipZar: ukHub.domShipUsd * usdRate,
          weightKg: PACKED_WEIGHTS_KG.doubleLp,
          hubRateUsdPerKg: ukHub.rateUsdPerKg,
          usdToZar: usdRate,
          dutyRate: conservativeDuty
            ? CLIENT_TAX_DEFAULTS.conservativeDutyRate
            : CLIENT_TAX_DEFAULTS.vinylDutyRate,
          vat: includeVat ? CLIENT_TAX_DEFAULTS.vatRate : 0,
          clearance: clearanceFeeZar,
        })
      : null;
  const localEstimate = bestLocalOffer ? computeListingTotal(bestLocalOffer) : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-4 flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer sm:mb-6"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{COPY.record.backToListings}</span>
      </button>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <aside className="lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
            {lightboxItems.length > 0 ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={COPY.results.artworkZoomAria}
                className="group relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-md bg-secondary cursor-pointer"
              >
                <img
                  src={lightboxItems[0]!.url}
                  alt={fp.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-transform group-hover:scale-105">
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            ) : (
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-secondary">
                <Disc3 className="h-14 w-14 text-primary/70" aria-hidden="true" />
              </div>
            )}

            <p className="mt-4 text-xs font-medium text-primary">{fp.artist}</p>
            <h1 className="font-display text-2xl font-bold text-foreground">{fp.title}</h1>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {[fp.format, fp.label, fp.catalog_no, fp.press_year].filter(Boolean).join(' · ')}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleToggleSave}
                title={isSaved ? COPY.results.toggleSavedAria : COPY.results.toggleSaveAria}
                aria-pressed={isSaved}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold cursor-pointer ${
                  isSaved
                    ? 'border-trust/60 bg-trust/15 text-trust'
                    : 'border-border bg-secondary/40 text-foreground hover:border-primary/50'
                }`}
              >
                <Heart className="h-4 w-4" aria-hidden="true" />
                <span>{isSaved ? COPY.results.savedButton : COPY.results.saveButton}</span>
              </button>
              <button
                type="button"
                onClick={() => setAlertOpen(true)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-secondary/40 px-3 text-xs font-semibold text-foreground hover:border-primary/50 cursor-pointer"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                <span>{COPY.results.alertButton}</span>
              </button>
            </div>

            {fp.preview_url && (
              <div className="mt-4 rounded-md border border-primary/30 bg-accent p-3">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewTrack({
                      url: fp.preview_url!,
                      title: fp.track_name || fp.title,
                      artist: fp.artist,
                      coverUrl: fp.cover_url ?? null,
                    })
                  }
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded bg-primary text-xs font-semibold text-primary-foreground cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{COPY.preview.play}</span>
                </button>
                <div className="mt-2 flex items-center justify-between text-[11px] text-accent-foreground">
                  <span className="font-mono font-semibold">{COPY.preview.badgeLabel}</span>
                  <span>{COPY.preview.attribution}</span>
                </div>
              </div>
            )}

            {fp.tracks && fp.tracks.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <h2 className="text-xs font-semibold text-muted-foreground">
                  {COPY.record.tracklist}
                </h2>
                <ol className="mt-2 space-y-1.5 text-xs text-foreground">
                  {fp.tracks.map((track, i) => (
                    <li key={i} className="truncate">
                      {track}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </aside>

        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="font-display text-xl font-bold text-foreground">
              {COPY.record.comparisonHeading}
            </h2>
            <div
              className={`mt-4 grid grid-cols-1 gap-3 ${
                showForwarders ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              <div className="rounded-md border border-border bg-secondary/40 p-4">
                <p className="text-xs text-muted-foreground">{COPY.record.directLabel}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                  {directEstimate
                    ? formatMoneyFromZar(directEstimate.total, currency, fx)
                    : COPY.record.noBenchmarkYet}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {bestDirectOffer
                    ? `${bestDirectOffer.store}${bestDirectOffer.shipping_zar === null ? ` · ${COPY.record.shippingTbc}` : ''}`
                    : COPY.record.directNote}
                </p>
              </div>

              {showForwarders && (
                <div className="rounded-md border border-primary/40 bg-accent p-4">
                  <p className="text-xs text-accent-foreground">{COPY.record.forwarderLabel}</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-primary">
                    {fwdEstimate
                      ? formatMoneyFromZar(fwdEstimate.total, currency, fx)
                      : COPY.record.noBenchmarkYet}
                  </p>
                  <p className="mt-1 text-xs text-accent-foreground">{COPY.record.forwarderNote}</p>
                </div>
              )}

              <div className="rounded-md border border-trust/40 bg-trust/10 p-4">
                <p className="text-xs text-trust">{COPY.record.localLabel}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                  {localEstimate
                    ? formatMoneyFromZar(localEstimate.total, currency, fx)
                    : COPY.record.noBenchmarkYet}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {bestLocalOffer ? bestLocalOffer.store : COPY.record.localNote}
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="font-display text-xl font-bold text-foreground">
              {COPY.record.sellerOffersHeading}
            </h2>
            {listings.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{COPY.record.noOffersBody}</p>
            ) : (
              <>
                {/* Mobile stacked offer cards (<640px) */}
                <div className="mt-4 space-y-2.5 sm:hidden">
                  {listings.map((item) => {
                    const live = computeListingTotal(item);
                    const hasShip = item.shipping_zar !== null && item.shipping_zar !== undefined;
                    return (
                      <div
                        key={item.id}
                        className="rounded-md border border-border bg-secondary/40 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {item.store}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                              {item.condition_goldmine ?? COPY.record.unlistedGrade}
                              {!hasShip ? ` · ${COPY.record.shippingTbc}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-base font-bold tabular-nums text-primary">
                            {formatMoneyFromZar(live.total, currency, fx)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReceiptListing(item)}
                          className="mt-2 min-h-[44px] w-full rounded-md border border-border bg-card text-xs font-semibold text-primary cursor-pointer"
                        >
                          {COPY.results.viewBreakdown}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table (>=640px) */}
                <div className="mt-4 hidden overflow-x-auto sm:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">{COPY.record.colStore}</th>
                        <th className="py-2 pr-4">{COPY.record.colGrade}</th>
                        <th className="py-2 pr-4 text-right">{COPY.record.colLanded}</th>
                        <th className="py-2 text-right">{COPY.record.colDetails}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {listings.map((item) => {
                        const live = computeListingTotal(item);
                        const hasShip =
                          item.shipping_zar !== null && item.shipping_zar !== undefined;
                        return (
                          <tr key={item.id}>
                            <td className="py-3 pr-4 font-medium text-foreground">{item.store}</td>
                            <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                              {item.condition_goldmine ?? COPY.record.unlistedGrade}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-primary">
                              {formatMoneyFromZar(live.total, currency, fx)}
                              {!hasShip && (
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                  ({COPY.record.shippingTbc})
                                </span>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setReceiptListing(item)}
                                className="min-h-[44px] text-xs font-semibold text-primary hover:underline cursor-pointer"
                              >
                                {COPY.results.viewBreakdown}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      <ReceiptSheet
        listing={receiptListing}
        fingerprint={fp}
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
            title={`${fp.artist} — ${fp.title}`}
            onClose={() => setLightboxOpen(false)}
          />
        </Suspense>
      )}

      <ForwarderModal listing={forwarderListing} onClose={() => setForwarderListing(null)} />

      <AlertModal
        open={alertOpen}
        defaultTitle={`${fp.artist} — ${fp.title}`}
        defaultQuery={`${fp.artist} ${fp.title}`}
        onClose={() => setAlertOpen(false)}
      />
    </div>
  );
};
