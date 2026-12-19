import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { useOutletContext } from 'react-router';
import { DeliveryPill } from '../components/DeliveryPill';
import { SearchBar } from '../components/SearchBar';
import { COPY } from '../copy';
import { db, type RecentCheckItem } from '../lib/db';
import { formatZarCompact } from '../lib/fx-display';

export interface AppShellContext {
  openScanner: () => void;
  openPhotoBlob: (blob: Blob) => void;
  openGrades: () => void;
  runSearch: (params: { kind: 'text' | 'barcode'; value: string }) => void;
  runVoiceSearch: (audioB64: string) => void;
  voiceEnabled: boolean;
  searching: boolean;
}

export const Home: React.FC = () => {
  const { openScanner, openPhotoBlob, runSearch, runVoiceSearch, voiceEnabled, searching } =
    useOutletContext<AppShellContext>();
  const [recents, setRecents] = useState<RecentCheckItem[]>([]);

  useEffect(() => {
    db.recentChecks
      .orderBy('checkedAt')
      .reverse()
      .limit(8)
      .toArray()
      .then(setRecents)
      .catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16">
      <section className="mx-auto max-w-3xl text-center">
        <h1 className="font-display text-[clamp(2.25rem,6vw,4.5rem)] font-bold leading-[1.06] tracking-tight text-foreground text-balance">
          {COPY.home.heroHeadline}
        </h1>

        <div className="mt-8">
          <SearchBar
            loading={searching}
            voiceEnabled={voiceEnabled}
            onSubmitText={(q) => runSearch({ kind: 'text', value: q })}
            onOpenScanner={openScanner}
            onSelectPhotoFile={(file) => openPhotoBlob(file)}
            onSubmitVoiceAudio={runVoiceSearch}
          />
        </div>

        <DeliveryPill />

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {COPY.home.exampleChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                if ('action' in chip && chip.action === 'scan') {
                  openScanner();
                } else if ('query' in chip) {
                  runSearch({ kind: 'text', value: chip.query });
                }
              }}
              className="min-h-[44px] rounded-md border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:border-primary/50 cursor-pointer"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </section>

      {recents.length > 0 && (
        <section className="mt-14" aria-labelledby="recent-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-heading" className="font-display text-2xl font-bold text-foreground">
              {COPY.home.recentlyChecked}
            </h2>
            <button
              type="button"
              onClick={() => {
                db.recentChecks
                  .clear()
                  .then(() => {
                    setRecents([]);
                  })
                  .catch(() => undefined);
              }}
              className="min-h-[44px] rounded-md px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {COPY.home.clearRecents}
            </button>
          </div>
          <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-2 sm:gap-4">
            {recents.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => runSearch({ kind: 'text', value: `${item.artist} - ${item.title}` })}
                className="w-44 shrink-0 snap-start rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 cursor-pointer sm:w-56"
              >
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded bg-secondary">
                  {item.cover_url ? (
                    <img
                      src={item.cover_url}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Disc3 className="h-8 w-8 text-primary/70" />
                  )}
                </div>
                <p className="mt-2 truncate text-sm font-semibold text-foreground">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">{item.artist}</p>
                {item.lowestZar !== null && (
                  <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-primary">
                    {COPY.home.fromPrefix} {formatZarCompact(item.lowestZar)}
                  </p>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mt-16 border-t border-border pt-12" aria-labelledby="how-heading">
        <h2 id="how-heading" className="font-display text-2xl font-bold text-foreground">
          {COPY.home.howItWorksTitle}
        </h2>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {COPY.home.howItWorksSteps.map((item) => (
            <div key={item.step} className="rounded-lg border border-border bg-card p-6">
              <span className="font-mono text-xs font-semibold text-primary">{item.step}</span>
              <h3 className="mt-2 font-display text-lg font-semibold text-foreground">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
