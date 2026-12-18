import React from 'react';
import { Bell, Disc3, Heart, Play } from 'lucide-react';
import { Link } from 'react-router';
import type { CurrencyCode, FingerprintData, FxRatesData } from '../../shared/types';
import { COPY } from '../copy';
import { formatMoneyFromZar } from '../lib/fx-display';

interface FingerprintHeaderProps {
  fingerprint: FingerprintData;
  fpKey: string;
  currency: CurrencyCode;
  fx: FxRatesData;
  isSaved: boolean;
  onPlayPreview: () => void;
  onToggleSave: () => void;
  onOpenAlert: () => void;
}

export const FingerprintHeader: React.FC<FingerprintHeaderProps> = ({
  fingerprint,
  fpKey,
  currency,
  fx,
  isSaved,
  onPlayPreview,
  onToggleSave,
  onOpenAlert,
}) => {
  const showLowConfidence = fingerprint.confidence > 0 && fingerprint.confidence < 0.5;
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary">
            {fingerprint.cover_url ? (
              <img
                src={fingerprint.cover_url}
                alt={fingerprint.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <Disc3 className="h-9 w-9 text-primary/70" />
            )}
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium text-primary">{fingerprint.artist}</p>
            <h1 className="font-display text-2xl font-bold text-foreground">{fingerprint.title}</h1>
            <p className="mt-1.5 font-mono text-xs text-muted-foreground">
              {[
                fingerprint.format,
                fingerprint.label,
                fingerprint.catalog_no,
                fingerprint.press_year,
                fingerprint.barcode_ean,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {showLowConfidence && (
              <p className="mt-2 text-xs text-accent-foreground">
                {COPY.results.lowConfidenceNote}
              </p>
            )}

            {fingerprint.market_range_zar && (
              <p className="mt-2 font-mono text-xs tabular-nums text-muted-foreground">
                {COPY.results.marketRangePrefix} {COPY.results.marketLow}{' '}
                {formatMoneyFromZar(fingerprint.market_range_zar.low, currency, fx)}
                {fingerprint.market_range_zar.median !== null && (
                  <>
                    {' '}
                    · {COPY.results.marketMedian}{' '}
                    {formatMoneyFromZar(fingerprint.market_range_zar.median, currency, fx)}
                  </>
                )}
                {fingerprint.market_range_zar.high !== null && (
                  <>
                    {' '}
                    · {COPY.results.marketHigh}{' '}
                    {formatMoneyFromZar(fingerprint.market_range_zar.high, currency, fx)}
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {fingerprint.preview_url && (
            <button
              type="button"
              onClick={onPlayPreview}
              className="flex min-h-[44px] items-center gap-2 rounded-md border border-primary/40 bg-accent px-3.5 text-xs font-semibold text-accent-foreground cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{COPY.preview.shortLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSave}
            className={`flex min-h-[44px] items-center gap-2 rounded-md border px-3.5 text-xs font-semibold cursor-pointer ${
              isSaved
                ? 'border-trust/60 bg-trust/15 text-trust'
                : 'border-border bg-secondary/40 text-foreground hover:border-primary/50'
            }`}
          >
            <Heart className="h-4 w-4" />
            <span>{isSaved ? COPY.results.savedButton : COPY.results.saveButton}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAlert}
            className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary/40 px-3.5 text-xs font-semibold text-foreground hover:border-primary/50 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            <span>{COPY.results.alertButton}</span>
          </button>

          <Link
            to={`/record/${encodeURIComponent(fpKey || 'detail')}`}
            className="flex min-h-[44px] items-center rounded-md border border-border px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {COPY.results.releaseSheet}
          </Link>
        </div>
      </div>
    </section>
  );
};
