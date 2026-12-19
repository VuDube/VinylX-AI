import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { COPY } from '../copy';
import { useAppStore } from '../lib/store';

export const PreviewPlayer: React.FC = () => {
  const previewTrack = useAppStore((s) => s.previewTrack);
  const setPreviewTrack = useAppStore((s) => s.setPreviewTrack);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !previewTrack) return;
    audio.src = previewTrack.url;
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));

    return () => {
      audio.pause();
    };
  }, [previewTrack]);

  if (!previewTrack) return null;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  return (
    <aside
      aria-label={COPY.preview.playerAria}
      className="fixed bottom-[var(--bottom-nav-fab-clear)] left-3 right-3 z-[var(--z-player)] mx-auto max-w-xl rounded-lg border border-primary/30 bg-card/95 p-3 shadow-2xl backdrop-blur-md md:bottom-4"
    >
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) setProgress((el.currentTime / el.duration) * 100);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? COPY.preview.pause : COPY.preview.play}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground cursor-pointer"
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-foreground">{previewTrack.title}</p>
            <span className="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
              {COPY.preview.badgeLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{previewTrack.artist}</span>
            <span className="shrink-0">{COPY.preview.attribution}</span>
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full bg-primary transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPreviewTrack(null)}
          aria-label={COPY.preview.close}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
};
