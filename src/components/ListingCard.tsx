import React, { useState } from 'react';
import { ExternalLink, Disc3 } from 'lucide-react';
import type { ListingData } from '../../shared/types';
import { normalizeGrade } from '../../shared/grades';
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

export const ListingCard: React.FC<ListingCardProps> = ({ listing, onViewBreakdown }) => {
  const currency = useAppStore((s) => s.currency);
  const fx = useAppStore((s) => s.fx);
  const [imgFailed, setImgFailed] = useState(false);

  const gradeInfo = normalizeGrade(listing.condition_raw, listing.title);
  const taxEstimate = listing.landed.duty + listing.landed.import_vat + listing.landed.clearance;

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
    <article className="group flex flex-col justify-between rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div>
        <div className="relative mb-4 flex items-center justify-center overflow-hidden rounded-md bg-secondary/70 aspect-square">
          {/* Peeking vinyl disc on hover */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2 h-4/5 w-4/5 rounded-full bg-neutral-950 border border-white/10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-3.5"
          />
          {listing.image && !imgFailed ? (
            <img
              src={listing.image}
              alt={listing.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="relative z-10 h-full w-full object-cover rounded-md"
            />
          ) : (
            <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-secondary to-background p-4 text-center">
              <Disc3 className="h-10 w-10 text-primary/75" />
              <span className="line-clamp-2 text-xs text-muted-foreground">{listing.title}</span>
            </div>
          )}

          {listing.condition_goldmine && (
            <span className="absolute right-2 top-2 z-20 rounded bg-black/75 px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
              {listing.condition_goldmine}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground truncate">{listing.store}</span>
          <span className="shrink-0">
            {COUNTRY_LABELS[listing.store_country] ?? listing.store_country}
          </span>
        </div>

        <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold text-foreground leading-snug">
          {listing.title}
        </h3>

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{gradeInfo.display}</span>
          <span aria-hidden="true">·</span>
          <span className={`font-medium ${shippingColor}`}>{shippingLabel}</span>
        </div>

        {gradeInfo.flags.length > 0 && (
          <p className="mt-1.5 text-xs text-accent-foreground">{gradeInfo.flags[0]}</p>
        )}
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-xl font-bold tabular-nums text-primary">
            {formatMoneyFromZar(listing.landed.total, currency, fx)}
          </span>
          <span className="text-xs text-muted-foreground">{COPY.results.estToDoor}</span>
        </div>

        <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
          {formatMoneyFromZar(listing.price_zar, currency, fx)} +{' '}
          {formatMoneyFromZar(listing.shipping_zar ?? 0, currency, fx)} +{' '}
          {formatMoneyFromZar(taxEstimate, currency, fx)} est. tax
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onViewBreakdown(listing)}
            className="min-h-[44px] whitespace-nowrap rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer"
          >
            {COPY.results.viewBreakdown}
          </button>

          <a
            href={listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/50"
          >
            <span>{COPY.results.goToStore}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
};
