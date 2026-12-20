import React, { useRef, useState } from 'react';
import { Copy, ExternalLink, Package, Play, X } from 'lucide-react';
import { landedCost } from '../../shared/landed-cost';
import type { FingerprintData, ListingData } from '../../shared/types';
import { CLIENT_TAX_DEFAULTS } from '../config';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

type DetailTab = 'cost' | 'condition' | 'policy' | 'tracks' | 'context';

interface ReceiptSheetProps {
  listing: ListingData | null;
  fingerprint?: FingerprintData | null | undefined;
  onClose: () => void;
  onCompareForwarders: (listing: ListingData) => void;
}

export const ReceiptSheet: React.FC<ReceiptSheetProps> = ({
  listing,
  fingerprint,
  onClose,
  onCompareForwarders,
}) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const showForwarders = useAppStore((s) => s.showForwarders);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const pushToast = useAppStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<DetailTab>('cost');
  const panelRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const dragAllowed = useRef(false);
  const [dragY, setDragY] = useState(0);

  useModalA11y(Boolean(listing), panelRef, onClose);

  if (!listing) return null;

  const isLocal = listing.ships_to === 'local';
  const hasShippingQuote = listing.shipping_zar !== null && listing.shipping_zar !== undefined;
  const liveCalc = landedCost({
    itemZar: listing.price_zar,
    shipZar: hasShippingQuote ? listing.shipping_zar! : 0,
    dutyRate: conservativeDuty
      ? CLIENT_TAX_DEFAULTS.conservativeDutyRate
      : CLIENT_TAX_DEFAULTS.vinylDutyRate,
    uplift: CLIENT_TAX_DEFAULTS.upliftRate,
    vat: includeVat ? CLIENT_TAX_DEFAULTS.vatRate : 0,
    clearance: isLocal ? 0 : clearanceFeeZar,
    local: isLocal,
  });

  const fxRateVal = fx.rates[listing.currency] ?? 1;
  const channelLabel =
    listing.ships_to === 'local'
      ? COPY.results.shipsLocal
      : listing.ships_to === 'direct'
        ? COPY.results.shipsDirect
        : listing.ships_to === 'forwarder'
          ? COPY.results.shipsForwarder
          : listing.ships_to === 'blocked'
            ? COPY.results.wontShip
            : COPY.results.shipsUnknown;

  const checkedDate = (() => {
    try {
      return new Date(listing.fetched_at).toLocaleString();
    } catch {
      return listing.fetched_at;
    }
  })();

  const handleCopyQuote = async () => {
    const lines = [
      `${listing.title} (${listing.store} · ${listing.store_country})`,
      `${COPY.receipt.itemPrice}: ${formatMoneyFromZar(listing.price_zar, currency, fx)}`,
      `${COPY.receipt.shipping}: ${hasShippingQuote ? formatMoneyFromZar(listing.shipping_zar!, currency, fx) : COPY.receipt.shippingTbc}`,
      `${COPY.receipt.importDuty}: ${formatMoneyFromZar(liveCalc.duty, currency, fx)}`,
      `${COPY.receipt.importVat}: ${formatMoneyFromZar(liveCalc.importVat, currency, fx)}`,
      `${COPY.receipt.clearanceFee}: ${formatMoneyFromZar(liveCalc.clearance, currency, fx)}`,
      `${hasShippingQuote ? COPY.receipt.totalDoor : COPY.receipt.totalExclShipping}: ${formatMoneyFromZar(liveCalc.total, currency, fx)}`,
      listing.url,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      pushToast(COPY.receipt.quoteCopiedToast, 'trust');
    } catch {
      pushToast(COPY.receipt.copyFailedToast, 'error');
    }
  };

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'cost', label: COPY.receipt.tabCost },
    { id: 'condition', label: COPY.receipt.tabCondition },
    { id: 'policy', label: COPY.receipt.tabPolicy },
    { id: 'tracks', label: COPY.receipt.tabTracks },
    { id: 'context', label: COPY.receipt.tabContext },
  ];

  const tracks = fingerprint?.tracks ?? [];
  const marketRange = fingerprint?.market_range_zar ?? null;

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        onTouchStart={(e) => {
          const panel = panelRef.current;
          const startedAtTop = !panel || panel.scrollTop <= 0;
          const startedOnHandle = Boolean(
            (e.target as HTMLElement | null)?.closest('[data-sheet-drag-handle]'),
          );
          dragAllowed.current = startedAtTop || startedOnHandle;
          touchStartY.current = dragAllowed.current ? (e.touches[0]?.clientY ?? null) : null;
        }}
        onTouchMove={(e) => {
          if (!dragAllowed.current || touchStartY.current === null) return;
          const panel = panelRef.current;
          if (panel && panel.scrollTop > 0) {
            dragAllowed.current = false;
            setDragY(0);
            return;
          }
          const delta = (e.touches[0]?.clientY ?? 0) - touchStartY.current;
          if (delta > 0) {
            setDragY(Math.min(delta, 220));
          } else {
            setDragY(0);
          }
        }}
        onTouchEnd={() => {
          if (dragAllowed.current && dragY > 90) {
            setDragY(0);
            onClose();
          } else {
            setDragY(0);
          }
          dragAllowed.current = false;
          touchStartY.current = null;
        }}
        className="sheet-enter flex w-full max-h-[92dvh] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card transition-transform sm:h-[100dvh] sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0"
      >
        <div
          data-sheet-drag-handle="true"
          className="shrink-0 px-5 pt-3 pb-0 sm:px-6 sm:pt-5"
        >
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id="receipt-title" className="font-display text-xl font-bold text-foreground">
                {COPY.receipt.title}
              </h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {listing.store} · {listing.store_country}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={COPY.receipt.closeAria}
              className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-1 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label={COPY.receipt.tabsAria}
            className="mt-3 flex flex-nowrap gap-1 overflow-x-auto border-b border-border no-scrollbar"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {activeTab === 'cost' && (
            <div className="space-y-3 text-sm" role="tabpanel">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{COPY.receipt.itemPrice}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatMoneyFromZar(listing.price_zar, currency, fx)}
                </span>
              </div>

              {listing.currency !== 'ZAR' && (
                <p className="font-mono text-xs text-muted-foreground">
                  1 {listing.currency} = R{fxRateVal.toFixed(4)} · {fx.source} · {fx.date}
                </p>
              )}

              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{COPY.receipt.shipping}</span>
                <span
                  className={`font-mono tabular-nums ${
                    hasShippingQuote ? 'text-foreground' : 'text-accent-foreground font-semibold'
                  }`}
                >
                  {hasShippingQuote
                    ? formatMoneyFromZar(listing.shipping_zar!, currency, fx)
                    : COPY.receipt.shippingTbc}
                </span>
              </div>

              {!hasShippingQuote && (
                <p className="rounded-md border border-primary/30 bg-accent px-3 py-2 text-xs leading-relaxed text-accent-foreground">
                  {COPY.receipt.shippingTbcNote}
                </p>
              )}

              <div className="flex items-center justify-between gap-4 border-t border-border pt-3">
                <span className="text-muted-foreground">{COPY.receipt.customsValue}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatMoneyFromZar(liveCalc.customs, currency, fx)}
                </span>
              </div>

              {liveCalc.regime === 'de_minimis' && (
                <p className="text-xs text-accent-foreground">{COPY.receipt.deMinimisNote}</p>
              )}

              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{COPY.receipt.importDuty}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatMoneyFromZar(liveCalc.duty, currency, fx)}
                </span>
              </div>

              {liveCalc.atv !== null && (
                <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                  <span>{COPY.receipt.upliftNote}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyFromZar(liveCalc.atv, currency, fx)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{COPY.receipt.importVat}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatMoneyFromZar(liveCalc.importVat, currency, fx)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{COPY.receipt.clearanceFee}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatMoneyFromZar(liveCalc.clearance, currency, fx)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-4 border-t border-border pt-4">
                <span className="font-semibold text-foreground">
                  {hasShippingQuote ? COPY.receipt.totalDoor : COPY.receipt.totalExclShipping}
                </span>
                <span className="font-mono text-2xl font-bold tabular-nums text-primary">
                  {formatMoneyFromZar(liveCalc.total, currency, fx)}
                </span>
              </div>

              {!isLocal && showForwarders && (
                <button
                  type="button"
                  onClick={() => onCompareForwarders(listing)}
                  className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-primary/40 bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors hover:bg-primary/20 cursor-pointer"
                >
                  <Package className="h-4 w-4" aria-hidden="true" />
                  <span>{COPY.receipt.compareForwarder}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyQuote}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-border bg-secondary/40 px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/50 cursor-pointer"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>{COPY.receipt.copyQuote}</span>
              </button>
            </div>
          )}

          {activeTab === 'condition' && (
            <div className="space-y-3 text-sm" role="tabpanel">
              <h3 className="font-display text-base font-bold text-foreground">
                {COPY.receipt.conditionHeading}
              </h3>
              <dl className="divide-y divide-border rounded-lg border border-border bg-secondary/30">
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.formatLabel}</dt>
                  <dd className="font-mono text-xs font-semibold text-foreground">{listing.format}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.mappedGradeLabel}</dt>
                  <dd className="font-mono text-xs font-semibold text-primary">
                    {listing.condition_goldmine ?? COPY.record.unlistedGrade}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.rawGradeLabel}</dt>
                  <dd className="text-right text-xs text-foreground">
                    {listing.condition_raw ?? COPY.record.unlistedGrade}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.matchScoreLabel}</dt>
                  <dd className="font-mono text-xs font-semibold text-trust">
                    {Math.round(listing.match_score)}%
                  </dd>
                </div>
              </dl>

              {listing.edition_note && (
                <div className="rounded-md border border-primary/30 bg-accent/60 p-3 text-xs text-accent-foreground">
                  <p className="font-semibold">{COPY.receipt.editionNoteLabel}</p>
                  <p className="mt-1">{listing.edition_note}</p>
                </div>
              )}

              <div className="rounded-md border border-border bg-secondary/30 p-3 text-xs">
                <p className="font-semibold text-foreground">{COPY.receipt.gradeFlagsLabel}</p>
                {listing.grade_flags.length > 0 ? (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted-foreground">
                    {listing.grade_flags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-muted-foreground">{COPY.receipt.noGradeFlags}</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'policy' && (
            <div className="space-y-3 text-sm" role="tabpanel">
              <h3 className="font-display text-base font-bold text-foreground">
                {COPY.receipt.policyHeading}
              </h3>
              <dl className="divide-y divide-border rounded-lg border border-border bg-secondary/30">
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.sellerLabel}</dt>
                  <dd className="font-medium text-foreground">{listing.store}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.originLabel}</dt>
                  <dd className="font-mono text-xs text-foreground">{listing.store_country}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.stockLabel}</dt>
                  <dd className="text-xs font-medium text-foreground">
                    {listing.in_stock ? COPY.receipt.stockIn : COPY.receipt.stockOut}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.channelLabel}</dt>
                  <dd className="text-xs font-medium text-foreground">{channelLabel}</dd>
                </div>
                {listing.forwarder_hub && (
                  <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                    <dt className="text-muted-foreground">{COPY.receipt.forwarderHubLabel}</dt>
                    <dd className="font-mono text-xs text-foreground">{listing.forwarder_hub}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.checkedAtLabel}</dt>
                  <dd className="text-right font-mono text-xs text-muted-foreground">{checkedDate}</dd>
                </div>
              </dl>
              <p className="rounded-md border border-border bg-secondary/40 p-3 text-xs leading-relaxed text-muted-foreground">
                {COPY.receipt.policyNote}
              </p>
            </div>
          )}

          {activeTab === 'tracks' && (
            <div className="space-y-3 text-sm" role="tabpanel">
              {fingerprint?.preview_url && (
                <div className="rounded-md border border-primary/30 bg-accent p-3">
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

              {tracks.length > 0 ? (
                <ol className="divide-y divide-border rounded-lg border border-border bg-secondary/30 text-xs text-foreground">
                  {tracks.map((track, idx) => (
                    <li key={`${track}-${idx}`} className="px-3 py-2.5">
                      {track}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-md border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
                  {COPY.receipt.tracksEmpty}
                </p>
              )}
            </div>
          )}

          {activeTab === 'context' && (
            <div className="space-y-3 text-sm" role="tabpanel">
              <h3 className="font-display text-base font-bold text-foreground">
                {COPY.receipt.contextHeading}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {COPY.receipt.contextRangeNote}
              </p>
              <dl className="divide-y divide-border rounded-lg border border-border bg-secondary/30">
                <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                  <dt className="text-muted-foreground">{COPY.receipt.contextThisOffer}</dt>
                  <dd className="font-mono text-sm font-bold tabular-nums text-primary">
                    {formatMoneyFromZar(liveCalc.total, currency, fx)}
                  </dd>
                </div>
                {marketRange && (
                  <>
                    <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                      <dt className="text-muted-foreground">{COPY.receipt.contextMarketLow}</dt>
                      <dd className="font-mono text-xs tabular-nums text-foreground">
                        {formatMoneyFromZar(marketRange.low, currency, fx)}
                      </dd>
                    </div>
                    {marketRange.median !== null && (
                      <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                        <dt className="text-muted-foreground">{COPY.receipt.contextMarketMedian}</dt>
                        <dd className="font-mono text-xs tabular-nums text-foreground">
                          {formatMoneyFromZar(marketRange.median, currency, fx)}
                        </dd>
                      </div>
                    )}
                    {marketRange.high !== null && (
                      <div className="flex items-center justify-between gap-4 px-3 py-2.5">
                        <dt className="text-muted-foreground">{COPY.receipt.contextMarketHigh}</dt>
                        <dd className="font-mono text-xs tabular-nums text-foreground">
                          {formatMoneyFromZar(marketRange.high, currency, fx)}
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>
              {!marketRange && (
                <p className="rounded-md border border-border bg-secondary/40 p-3 text-xs text-muted-foreground">
                  {COPY.receipt.contextNoMarketData}
                </p>
              )}
            </div>
          )}

          <p className="mt-4 rounded-md border border-border bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
            {COPY.receipt.disclaimer}
          </p>
        </div>

        <div className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[calc(1rem+var(--safe-bottom))] sm:px-6 sm:pb-5">
          <a
            href={listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <span>
              {COPY.results.buyAtStorePrefix} {listing.store}
            </span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
};

export { ReceiptSheet as ListingDetailSheet };
