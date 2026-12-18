import React, { useRef, useState } from 'react';
import { ExternalLink, Package, X } from 'lucide-react';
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

  const panelRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

  useModalA11y(Boolean(listing), panelRef, onClose);

  if (!listing) return null;

  const isLocal = listing.ships_to === 'local';
  const liveCalc = landedCost({
    itemZar: listing.price_zar,
    shipZar: listing.shipping_zar ?? 0,
    dutyRate: conservativeDuty
      ? CLIENT_TAX_DEFAULTS.conservativeDutyRate
      : CLIENT_TAX_DEFAULTS.vinylDutyRate,
    uplift: CLIENT_TAX_DEFAULTS.upliftRate,
    vat: includeVat ? CLIENT_TAX_DEFAULTS.vatRate : 0,
    clearance: isLocal ? 0 : clearanceFeeZar,
    local: isLocal,
  });

  const fxRateVal = fx.rates[listing.currency] ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-stretch sm:justify-end"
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
          touchStartY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          if (touchStartY.current === null) return;
          const delta = (e.touches[0]?.clientY ?? 0) - touchStartY.current;
          if (delta > 0) setDragY(Math.min(delta, 220));
        }}
        onTouchEnd={() => {
          if (dragY > 90) {
            setDragY(0);
            onClose();
          } else {
            setDragY(0);
          }
          touchStartY.current = null;
        }}
        className="w-full max-h-[90vh] overflow-y-auto rounded-t-2xl border-t border-border bg-card p-6 transition-transform sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0"
      >
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2 id="receipt-title" className="font-display text-xl font-bold text-foreground">
              {COPY.receipt.title}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {listing.store} · {listing.store_country}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.receipt.closeAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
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
            <span className="font-mono tabular-nums text-foreground">
              {formatMoneyFromZar(listing.shipping_zar ?? 0, currency, fx)}
            </span>
          </div>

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
            <span className="font-semibold text-foreground">{COPY.receipt.totalDoor}</span>
            <span className="font-mono text-2xl font-bold tabular-nums text-primary">
              {formatMoneyFromZar(liveCalc.total, currency, fx)}
            </span>
          </div>
        </div>

        <p className="mt-5 rounded-md border border-border bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
          {COPY.receipt.disclaimer}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          {!isLocal && (
            <button
              type="button"
              onClick={() => onCompareForwarders(listing)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-primary/40 bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors hover:bg-primary/20 cursor-pointer"
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              <span>{COPY.receipt.compareForwarder}</span>
            </button>
          )}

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
