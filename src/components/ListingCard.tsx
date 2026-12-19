import React, { useState } from 'react';
import { Disc3, ExternalLink } from 'lucide-react';
import { landedCost } from '../../shared/landed-cost';
import type { GoldmineGrade, ListingData } from '../../shared/types';
import { CLIENT_TAX_DEFAULTS } from '../config';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';
import { useAppStore } from '../lib/store';

interface ListingCardProps {
  listing: ListingData;
  onViewBreakdown: (listing: ListingData) => void;
}

const COUNTRY_LABELS: Record<string, string> = {
  ZA: 'South Africa',
  US: 'United States',
  GB: 'United Kingdom',
  DE: 'Germany',
  JP: 'Japan',
  IT: 'Italy',
  AU: 'Australia',
};

const GRADE_DISPLAY_LABELS: Record<GoldmineGrade, string> = {
  M: 'Mint (Sealed)',
  NM: 'Like New',
  'VG+': 'Excellent',
  VG: 'Very Good',
  'G+': 'Good Plus',
  G: 'Good',
  F: 'Fair',
  P: 'Poor',
};

export const ListingCard: React.FC<ListingCardProps> = ({ listing, onViewBreakdown }) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const [imgFailed, setImgFailed] = useState(false);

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

  const gradeDisplay = listing.condition_goldmine
    ? GRADE_DISPLAY_LABELS[listing.condition_goldmine]
    : 'Ask seller about condition';
  const taxEstimate = liveCalc.duty + liveCalc.importVat + liveCalc.clearance;

  const shippingLabel =
    listing.ships_to === 'local'
      ? COPY.results.shipsLocal
      : listing.ships_to === 'direct'
        ? COPY.results.shipsDirect
        : listing.ships_to === 'forwarder'
          ? COPY.results.shipsForwarder
          : listing.ships_to === 'blocked'
            ? COPY.results.wontShip
            : COPY.results.shipsUnknown;

  const shippingColor =
    listing.ships_to === 'local' || listing.ships_to === 'direct'
      ? 'text-trust'
      : listing.ships_to === 'forwarder'
        ? 'text-accent-foreground'
        : listing.ships_to === 'blocked'
          ? 'text-destructive'
          : 'text-muted-foreground';

  return (
    <article className="group flex flex-col justify-between rounded-lg border border-border bg-card p-2.5 transition-colors hover:border-primary/40 sm:p-4">
      <div className="flex flex-row gap-2.5 sm:flex-col sm:gap-0">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md bg-secondary/70 sm:mb-4 sm:flex sm:aspect-square sm:h-auto sm:w-full sm:items-center sm:justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2 hidden h-4/5 w-4/5 rounded-full border border-white/10 bg-neutral-950 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-3.5 sm:block"
          />
          {listing.image && !imgFailed ? (
            <img
              src={listing.image}
              alt={listing.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="relative z-10 h-full w-full rounded-md object-cover"
            />
          ) : (
            <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-secondary to-background p-2 text-center sm:gap-2 sm:p-4">
              <Disc3 className="h-7 w-7 text-primary/75 sm:h-10 sm:w-10" />
              <span className="hidden line-clamp-2 text-xs text-muted-foreground sm:block">
                {listing.title}
              </span>
            </div>
          )}

          {listing.condition_goldmine && (
            <span className="absolute right-1.5 top-1.5 z-20 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground sm:right-2 sm:top-2 sm:px-2 sm:text-xs">
              {listing.condition_goldmine}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground">{listing.store}</span>
            <span className="shrink-0">
              {COUNTRY_LABELS[listing.store_country] ?? listing.store_country}
            </span>
          </div>

          <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-foreground sm:mt-1.5">
            {listing.title}
          </h3>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground sm:mt-2 sm:gap-y-1">
            <span>{gradeDisplay}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${shippingColor}`}>{shippingLabel}</span>
          </div>

          {listing.grade_flags.length > 0 && (
            <p className="mt-1 text-xs text-accent-foreground sm:mt-1.5">{listing.grade_flags[0]}</p>
          )}
        </div>
      </div>

      <div className="mt-1.5 border-t border-border pt-1.5 sm:mt-4 sm:pt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="font-mono text-xl font-bold leading-tight tabular-nums text-primary">
            {formatMoneyFromZar(liveCalc.total, currency, fx)}
          </span>
          <span className="text-xs text-muted-foreground">
            {hasShippingQuote ? COPY.results.estToDoor : COPY.results.estExclShipping}
          </span>
        </div>

        <p className="mt-0.5 truncate font-mono text-xs leading-tight tabular-nums text-muted-foreground sm:mt-1 sm:whitespace-normal">
          {formatMoneyFromZar(listing.price_zar, currency, fx)}
          {' + '}
          {hasShippingQuote
            ? formatMoneyFromZar(listing.shipping_zar!, currency, fx)
            : COPY.results.shippingTbc}
          {' + '}
          {formatMoneyFromZar(taxEstimate, currency, fx)} {COPY.results.estTaxSuffix}
        </p>

        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:mt-3">
          <button
            type="button"
            onClick={() => onViewBreakdown(listing)}
            className="min-h-[44px] truncate rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer sm:px-3"
          >
            {COPY.results.viewBreakdown}
          </button>

          <a
            href={listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-md border border-border px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 sm:gap-1.5 sm:px-3"
          >
            <span className="truncate">{COPY.results.goToStore}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
};
