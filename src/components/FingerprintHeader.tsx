import React from 'react';
import { Bell, Disc3, Heart, Play, ZoomIn } from 'lucide-react';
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
  onOpenArtwork?: (() => void) | undefined;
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
  onOpenArtwork,
}) => {
  const isArtistBrowse = fingerprint.query_intent === 'artist_only';
  const showLowConfidence =
    !isArtistBrowse && fingerprint.confidence > 0 && fingerprint.confidence < 0.5;
  const hasArtwork = Boolean(fingerprint.cover_url || (fingerprint.gallery?.length ?? 0) > 0);
  const metaParts = isArtistBrowse
    ? [COPY.results.artistBrowseLabel, fingerprint.format]
    : [
        fingerprint.format,
        fingerprint.label,
        fingerprint.catalog_no,
        fingerprint.press_year,
        fingerprint.barcode_ean,
      ].filter(Boolean);

  return (
    <section className="rounded-lg border border-border bg-card p-2 sm:p-5">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div className="flex items-start gap-2.5 sm:gap-4">
          {hasArtwork && onOpenArtwork ? (
            <button
              type="button"
              onClick={onOpenArtwork}
              aria-label={COPY.results.artworkZoomAria}
              className="group relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary cursor-pointer sm:h-20 sm:w-20"
            >
              <img
                src={fingerprint.cover_url || fingerprint.gallery![0]!.url}
                alt={fingerprint.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary sm:h-20 sm:w-20">
              {fingerprint.cover_url ? (
                <img
                  src={fingerprint.cover_url}
                  alt={fingerprint.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Disc3 className="h-6 w-6 text-primary/70 sm:h-9 sm:w-9" aria-hidden="true" />
              )}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-primary">
              {isArtistBrowse ? COPY.results.artistBrowseLabel : fingerprint.artist}
            </p>
            <h1 className="truncate font-display text-lg font-bold leading-tight text-foreground sm:whitespace-normal sm:text-2xl">
              {fingerprint.title}
            </h1>
            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground sm:mt-1.5 sm:whitespace-normal">
              {metaParts.join(' · ')}
            </p>

            {showLowConfidence && (
              <p className="mt-1 text-xs text-accent-foreground sm:mt-2">
                {COPY.results.lowConfidenceNote}
              </p>
            )}

            {fingerprint.market_range_zar && !isArtistBrowse && (
              <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground sm:mt-2 sm:whitespace-normal">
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

        <div className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:gap-2 sm:overflow-visible">
          {fingerprint.preview_url && !isArtistBrowse && (
            <button
              type="button"
              onClick={onPlayPreview}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-primary/40 bg-accent px-2.5 text-xs font-semibold text-accent-foreground cursor-pointer sm:gap-2 sm:px-3.5"
            >
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{COPY.preview.shortLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSave}
            title={isSaved ? COPY.results.toggleSavedAria : COPY.results.toggleSaveAria}
            aria-pressed={isSaved}
            className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold cursor-pointer sm:gap-2 sm:px-3.5 ${
              isSaved
                ? 'border-trust/60 bg-trust/15 text-trust'
                : 'border-border bg-secondary/40 text-foreground hover:border-primary/50'
            }`}
          >
            <Heart className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isSaved ? COPY.results.savedButton : COPY.results.saveButton}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAlert}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-secondary/40 px-2.5 text-xs font-semibold text-foreground hover:border-primary/50 cursor-pointer sm:gap-2 sm:px-3.5"
          >
            <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{COPY.results.alertButton}</span>
          </button>

          {!isArtistBrowse && (
            <Link
              to={`/record/${encodeURIComponent(fpKey || 'detail')}`}
              className="flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:px-3.5"
            >
              {COPY.results.releaseSheet}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
};
