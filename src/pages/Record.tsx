import React, { useState } from 'react';
import { ArrowLeft, Disc3, Play } from 'lucide-react';
import { useNavigate } from 'react-router';
import { forwarderLandedCost, landedCost } from '../../shared/landed-cost';
import type { ListingData } from '../../shared/types';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { ForwarderModal } from '../components/ForwarderModal';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';

export const RecordPage: React.FC = () => {
  const navigate = useNavigate();
  const fp = useAppStore((s) => s.activeFingerprint);
  const listings = useAppStore((s) => s.activeListings);
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const [receiptListing, setReceiptListing] = useState<ListingData | null>(null);
  const [forwarderListing, setForwarderListing] = useState<ListingData | null>(null);

  if (!fp) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <h1 className="font-display text-2xl font-bold text-foreground">No pressing selected</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Search or scan a vinyl record first to inspect its pressing sheet.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
        >
          Back to Search
        </button>
      </div>
    );
  }

  const usdRate = fx.rates.USD ?? 17.6791;
  const basePriceZar = listings[0]?.price_zar ?? 45 * usdRate;
  const directEstimate = landedCost({ itemZar: basePriceZar, shipZar: 28 * usdRate });
  const fwdEstimate = forwarderLandedCost({
    itemZar: basePriceZar,
    originDomesticShipZar: 12 * usdRate,
    weightKg: 0.75,
    hubRateUsdPerKg: 11,
    usdToZar: usdRate,
  });
  const localEstimate = landedCost({ itemZar: 850, shipZar: 60, local: true });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-6 flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to listings</span>
      </button>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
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
                  <span className="font-mono font-semibold">iTunes</span>
                  <span>{COPY.preview.attribution}</span>
                </div>
              </div>
            )}

            {fp.tracks && fp.tracks.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <h2 className="text-xs font-semibold text-muted-foreground">Tracklist</h2>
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
              Direct vs Forwarder vs Local Comparison
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-border bg-secondary/40 p-4">
                <p className="text-xs text-muted-foreground">Direct International</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                  {formatMoneyFromZar(directEstimate.total, currency, fx)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Incl. VAT & clearance</p>
              </div>

              <div className="rounded-md border border-primary/40 bg-accent p-4">
                <p className="text-xs text-accent-foreground">Via UK Hub Forwarder</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-primary">
                  {formatMoneyFromZar(fwdEstimate.total, currency, fx)}
                </p>
                <p className="mt-1 text-xs text-accent-foreground">1.0 kg parcel step</p>
              </div>

              <div className="rounded-md border border-trust/40 bg-trust/10 p-4">
                <p className="text-xs text-trust">Local SA Benchmark</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                  {formatMoneyFromZar(localEstimate.total, currency, fx)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Zero import duty/VAT</p>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-xl font-bold text-foreground">Seller Offers</h2>
            {listings.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                No verified seller offers were attached to this session yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4">Store</th>
                      <th className="py-2 pr-4">Grade</th>
                      <th className="py-2 pr-4 text-right">Landed Est.</th>
                      <th className="py-2 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {listings.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 font-medium text-foreground">{item.store}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                          {item.condition_goldmine ?? 'Unlisted'}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-primary">
                          {formatMoneyFromZar(item.landed.total, currency, fx)}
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
                    ))}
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
