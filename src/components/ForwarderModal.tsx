import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { forwarderLandedCost } from '../../shared/landed-cost';
import type { ListingData } from '../../shared/types';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';

interface ForwarderModalProps {
  listing: ListingData | null;
  onClose: () => void;
}

const HUBS: Array<{
  code: 'US' | 'UK' | 'DE' | 'IT' | 'AU' | 'JP';
  label: string;
  rateUsdPerKg: number;
  transit: string;
  domShipUsd: number;
}> = [
  { code: 'US', label: 'United States Hub', rateUsdPerKg: 9, transit: '7–14 days', domShipUsd: 10 },
  { code: 'UK', label: 'United Kingdom Hub', rateUsdPerKg: 11, transit: '5–10 days', domShipUsd: 12 },
  { code: 'DE', label: 'Germany Hub', rateUsdPerKg: 12, transit: '6–12 days', domShipUsd: 11 },
  { code: 'IT', label: 'Italy Hub', rateUsdPerKg: 12, transit: '7–14 days', domShipUsd: 12 },
  { code: 'JP', label: 'Japan Hub', rateUsdPerKg: 13, transit: '8–16 days', domShipUsd: 11 },
  { code: 'AU', label: 'Australia Hub', rateUsdPerKg: 14, transit: '10–18 days', domShipUsd: 14 },
];

export const ForwarderModal: React.FC<ForwarderModalProps> = ({ listing, onClose }) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const includeVat = useAppStore((s) => s.includeVat);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);

  const [selectedHub, setSelectedHub] = useState<'US' | 'UK' | 'DE' | 'IT' | 'AU' | 'JP'>('UK');
  const [weightKg, setWeightKg] = useState<0.45 | 0.75>(0.75);

  useEffect(() => {
    if (!listing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listing, onClose]);

  if (!listing) return null;

  const hub = HUBS.find((h) => h.code === selectedHub) ?? HUBS[1]!;
  const usdToZar = fx.rates.USD ?? 17.6791;
  const estimate = forwarderLandedCost({
    itemZar: listing.price_zar,
    originDomesticShipZar: hub.domShipUsd * usdToZar,
    weightKg,
    hubRateUsdPerKg: hub.rateUsdPerKg,
    usdToZar,
    dutyRate: conservativeDuty ? 0.05 : 0,
    vat: includeVat ? 0.15 : 0,
    clearance: clearanceFeeZar,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forwarder-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-border bg-card p-6">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
          <div>
            <h2 id="forwarder-title" className="font-display text-xl font-bold text-foreground">
              Parcel Forwarder Comparison
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Estimated hub forwarding to South Africa
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forwarder comparison"
            className="flex min-h-[44px] min-w-[44px] -mr-2 -mt-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">Packed vinyl weight</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setWeightKg(0.45)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                weightKg === 0.45
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-secondary/40 text-foreground'
              }`}
            >
              Single LP (~0.45 kg)
            </button>
            <button
              type="button"
              onClick={() => setWeightKg(0.75)}
              className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                weightKg === 0.75
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-secondary/40 text-foreground'
              }`}
            >
              Double LP (~0.75 kg)
            </button>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">Forwarding hub</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {HUBS.map((item) => (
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
                <div className="font-semibold">{item.code} Hub</div>
                <div className="font-mono text-[11px] text-muted-foreground">${item.rateUsdPerKg}/kg</div>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-2 rounded-md border border-border bg-secondary/40 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Hub transit window</span>
            <span className="font-mono text-foreground">{hub.transit}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Billable step weight</span>
            <span className="font-mono tabular-nums text-foreground">{estimate.billableKg.toFixed(1)} kg</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">International hub freight</span>
            <span className="font-mono tabular-nums text-foreground">
              {formatMoneyFromZar(estimate.intlShipZar, currency, fx)}
            </span>
          </div>
          <div className="flex justify-between border-t border-border pt-2 font-semibold">
            <span className="text-foreground">Total via {hub.label}</span>
            <span className="font-mono tabular-nums text-primary">
              {formatMoneyFromZar(estimate.total, currency, fx)}
            </span>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          Annual forwarder membership fees (approx. $45/yr on select providers) are excluded from per-record totals.
        </p>
      </div>
    </div>
  );
};
