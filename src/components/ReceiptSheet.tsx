import React, { useRef, useState } from 'react';
import { Copy, ExternalLink, Package, X } from 'lucide-react';
import { landedCost } from '../../shared/landed-cost';
import type { ListingData } from '../../shared/types';
import { CLIENT_TAX_DEFAULTS } from '../config';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

interface ReceiptSheetProps {
  listing: ListingData | null;
  onClose: () => void;
  onCompareForwarders: (listing: ListingData) => void;
}

export const ReceiptSheet: React.FC<ReceiptSheetProps> = ({
  listing,
  onClose,
  onCompareForwarders,
}) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const showForwarders = useAppStore((s) => s.showForwarders);
  const pushToast = useAppStore((s) => s.pushToast);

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
        className="sheet-enter w-full max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-border bg-card px-5 pt-4 pb-[calc(1.5rem+var(--safe-bottom))] transition-transform sm:h-[100dvh] sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0 sm:p-6"
      >
        <div data-sheet-drag-handle="true" className="pb-2 sm:hidden">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
        </div>
        <div
          data-sheet-drag-handle="true"
          className="sticky top-0 z-10 -mx-5 flex items-start justify-between gap-4 border-b border-border bg-card/95 px-5 pb-4 pt-1 backdrop-blur-sm sm:static sm:mx-0 sm:px-0 sm:pt-0"
        >
          <div className="min-w-0">
            <h2 id="receipt-title" className="font-display text-xl font-bold text-foreground">
              {COPY.receipt.title}
            </h2>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {listing.store} · {listing.store_country}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.receipt.closeAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-1 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm">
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
        </div>

        <p className="mt-5 rounded-md border border-border bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
          {COPY.receipt.disclaimer}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          {!isLocal && showForwarders && (
            <button
              type="button"
              onClick={() => onCompareForwarders(listing)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-primary/40 bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors hover:bg-primary/20 cursor-pointer"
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

          <a
            href={listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <span>{COPY.results.goToStore}</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
};
