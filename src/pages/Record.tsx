import React, { useState } from 'react';
import { ArrowLeft, Disc3, Play } from 'lucide-react';
import { useNavigate } from 'react-router';
import { forwarderLandedCost, landedCost } from '../../shared/landed-cost';
import type { ListingData } from '../../shared/types';
import { ForwarderModal } from '../components/ForwarderModal';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { CLIENT_TAX_DEFAULTS, FORWARDER_HUBS, PACKED_WEIGHTS_KG } from '../config';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';

export const RecordPage: React.FC = () => {
  const navigate = useNavigate();
  const fp = useAppStore((s) => s.activeFingerprint);
  const listings = useAppStore((s) => s.activeListings);
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const [receiptListing, setReceiptListing] = useState<ListingData | null>(null);
  const [forwarderListing, setForwarderListing] = useState<ListingData | null>(null);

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
    bestDirectOffer && usdRate > 0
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-6 flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{COPY.record.backToListings}</span>
      </button>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-secondary">
              {fp.cover_url ? (
                <img
                  src={fp.cover_url}
                  alt={fp.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Disc3 className="h-14 w-14 text-primary/70" />
              )}
            </div>

            <p className="mt-4 text-xs font-medium text-primary">{fp.artist}</p>
            <h1 className="font-display text-2xl font-bold text-foreground">{fp.title}</h1>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {[fp.format, fp.label, fp.catalog_no, fp.press_year].filter(Boolean).join(' · ')}
            </p>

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
                  <Play className="h-3.5 w-3.5" />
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
          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-xl font-bold text-foreground">
              {COPY.record.comparisonHeading}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-border bg-secondary/40 p-4">
                <p className="text-xs text-muted-foreground">{COPY.record.directLabel}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                  {directEstimate
                    ? formatMoneyFromZar(directEstimate.total, currency, fx)
                    : COPY.record.noBenchmarkYet}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {bestDirectOffer ? bestDirectOffer.store : COPY.record.directNote}
                </p>
              </div>

              <div className="rounded-md border border-primary/40 bg-accent p-4">
                <p className="text-xs text-accent-foreground">{COPY.record.forwarderLabel}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-primary">
                  {fwdEstimate
                    ? formatMoneyFromZar(fwdEstimate.total, currency, fx)
                    : COPY.record.noBenchmarkYet}
                </p>
                <p className="mt-1 text-xs text-accent-foreground">{COPY.record.forwarderNote}</p>
              </div>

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

          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-xl font-bold text-foreground">
              {COPY.record.sellerOffersHeading}
            </h2>
            {listings.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{COPY.record.noOffersBody}</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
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
                      return (
                        <tr key={item.id}>
                          <td className="py-3 pr-4 font-medium text-foreground">{item.store}</td>
                          <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                            {item.condition_goldmine ?? COPY.record.unlistedGrade}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-primary">
                            {formatMoneyFromZar(live.total, currency, fx)}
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
            )}
          </section>
        </div>
      </div>

      <ReceiptSheet
        listing={receiptListing}
        onClose={() => setReceiptListing(null)}
        onCompareForwarders={(l) => {
          setReceiptListing(null);
          setForwarderListing(l);
        }}
      />

      <ForwarderModal listing={forwarderListing} onClose={() => setForwarderListing(null)} />
    </div>
  );
};
