import React from 'react';
import { Disc3 } from 'lucide-react';
import type { QueryIntent, ReleaseCandidate } from '../../shared/types';
import { COPY } from '../copy';

interface ReleasePickerStripProps {
  intent?: QueryIntent | undefined;
  candidates: ReleaseCandidate[];
  activeCatalogNo?: string | null | undefined;
  onSelectCandidate: (candidate: ReleaseCandidate) => void;
}

export const ReleasePickerStrip: React.FC<ReleasePickerStripProps> = ({
  intent,
  candidates,
  activeCatalogNo,
  onSelectCandidate,
}) => {
  if (!candidates || candidates.length === 0) return null;

  const isArtistBrowse = intent === 'artist_only' || candidates[0]?.kind === 'album';
  const isRecordingMatch = intent === 'song_only' || candidates[0]?.kind === 'recording';

  const heading = isArtistBrowse
    ? COPY.results.albumPickerHeading
    : isRecordingMatch
      ? COPY.results.recordingMatchesHeading
      : COPY.results.pressingSwitcherHeading;

  if (isArtistBrowse) {
    return (
      <section
        aria-label={heading}
        className="mt-2.5 rounded-lg border border-primary/30 bg-card p-3 sm:mt-4 sm:p-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-bold text-foreground">{heading}</h2>
          <p className="text-xs text-muted-foreground">{COPY.results.artistBrowseHint}</p>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {candidates.map((cand) => (
            <button
              key={cand.id}
              type="button"
              onClick={() => onSelectCandidate(cand)}
              className="flex min-h-[56px] items-center gap-2 rounded-md border border-border bg-secondary/50 p-2 text-left transition-colors hover:border-primary/60 hover:bg-accent/50 cursor-pointer"
            >
              <Disc3 className="h-4 w-4 shrink-0 text-primary/80" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{cand.title}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  {[cand.press_year, cand.format].filter(Boolean).join(' · ')}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={heading}
      className="mt-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:mt-3"
    >
      <span className="shrink-0 whitespace-nowrap pr-1 text-xs font-medium text-muted-foreground">
        {heading}
      </span>
      {candidates.map((cand) => {
        const isActive =
          Boolean(activeCatalogNo && cand.catalog_no) &&
          cand.catalog_no?.toLowerCase() === activeCatalogNo?.toLowerCase();
        const label = [
          cand.country,
          cand.press_year,
          cand.catalog_no || cand.label,
        ]
          .filter(Boolean)
          .join(' · ') || cand.title;
        return (
          <button
            key={cand.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectCandidate(cand)}
            className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              isActive
                ? 'border-primary bg-accent text-accent-foreground'
                : 'border-border bg-card text-foreground hover:border-primary/50'
            }`}
          >
            {label}
          </button>
        );
      })}
    </section>
  );
};
