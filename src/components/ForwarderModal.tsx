import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { forwarderLandedCost } from '../../shared/landed-cost';
import type { ListingData } from '../../shared/types';
import {
  CLIENT_TAX_DEFAULTS,
  FORWARDER_HUBS,
  PACKED_WEIGHTS_KG,
  type ForwarderHubCode,
} from '../config';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

interface ForwarderModalProps {
  listing: ListingData | null;
  onClose: () => void;
}

export const ForwarderModal: React.FC<ForwarderModalProps> = ({ listing, onClose }) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const includeVat = useAppStore((s) => s.includeVat);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);

  const [selectedHub, setSelectedHub] = useState<ForwarderHubCode>('UK');
  const [weightKg, setWeightKg] = useState<number>(PACKED_WEIGHTS_KG.doubleLp);
  const panelRef = useRef<HTMLDivElement>(null);

  useModalA11y(Boolean(listing), panelRef, onClose);

  if (!listing) return null;

  const hub = FORWARDER_HUBS.find((h) => h.code === selectedHub) ?? FORWARDER_HUBS[1]!;
  const usdToZar = fx.rates.USD ?? 0;
  const estimate =
    usdToZar > 0
      ? forwarderLandedCost({
          itemZar: listing.price_zar,
          originDomesticShipZar: hub.domShipUsd * usdToZar,
          weightKg,
          hubRateUsdPerKg: hub.rateUsdPerKg,
          usdToZar,
          dutyRate: conservativeDuty
            ? CLIENT_TAX_DEFAULTS.conservativeDutyRate
            : CLIENT_TAX_DEFAULTS.vinylDutyRate,
          vat: includeVat ? CLIENT_TAX_DEFAULTS.vatRate : 0,
          clearance: clearanceFeeZar,
        })
      : null;

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forwarder-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="sheet-enter max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-lg border border-border bg-card px-5 pb-6 pt-4 sm:px-6"
      >
        <div className="sticky top-0 z-10 -mx-5 flex items-start justify-between gap-4 border-b border-border bg-card/95 px-5 pb-3 pt-1 backdrop-blur-sm sm:-mx-6 sm:px-6">
          <div>
            <h2 id="forwarder-title" className="font-display text-xl font-bold text-foreground">
              {COPY.forwarder.title}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">{COPY.forwarder.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.forwarder.closeAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-1 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">
            {COPY.forwarder.weightHeading}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setWeightKg(PACKED_WEIGHTS_KG.singleLp)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                weightKg === PACKED_WEIGHTS_KG.singleLp
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-secondary/40 text-foreground'
              }`}
            >
              {COPY.forwarder.singleLp}
            </button>
            <button
              type="button"
              onClick={() => setWeightKg(PACKED_WEIGHTS_KG.doubleLp)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                weightKg === PACKED_WEIGHTS_KG.doubleLp
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-secondary/40 text-foreground'
              }`}
            >
              {COPY.forwarder.doubleLp}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">{COPY.forwarder.hubHeading}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FORWARDER_HUBS.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setSelectedHub(item.code)}
                className={`min-h-[44px] rounded-md border px-3 py-2 text-left text-xs cursor-pointer ${
                  selectedHub === item.code
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-secondary/40 text-foreground'
                }`}
              >
                <div className="font-semibold">
                  {item.code} {COPY.forwarder.hubSuffix}
                </div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  ${item.rateUsdPerKg}/kg
                </div>
              </button>
            ))}
          </div>
        </div>

        {estimate ? (
          <div className="mt-5 space-y-2 rounded-md border border-border bg-secondary/40 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{COPY.forwarder.transitLabel}</span>
              <span className="font-mono text-foreground">{hub.transit}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{COPY.forwarder.billableLabel}</span>
              <span className="font-mono tabular-nums text-foreground">
                {estimate.billableKg.toFixed(1)} kg
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{COPY.forwarder.intlFreightLabel}</span>
              <span className="font-mono tabular-nums text-foreground">
                {formatMoneyFromZar(estimate.intlShipZar, currency, fx)}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 font-semibold">
              <span className="text-foreground">
                {COPY.forwarder.totalViaPrefix} {hub.label}
              </span>
              <span className="font-mono tabular-nums text-primary">
                {formatMoneyFromZar(estimate.total, currency, fx)}
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-5 rounded-md border border-border bg-secondary/40 p-4 text-xs text-muted-foreground">
            {COPY.offline.ratesLoading}
          </p>
        )}

        <p className="mt-3 text-xs text-muted-foreground">{COPY.forwarder.membershipNote}</p>
      </div>
    </div>
  );
};
