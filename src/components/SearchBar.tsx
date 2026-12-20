import React, { useEffect, useRef, useState } from 'react';
import { Camera, Disc3, ImagePlus, Loader2, Mic, Search, Square, X } from 'lucide-react';
import { COPY } from '../copy';
import { db, type OfflineCatalogEntry } from '../lib/db';
import { queryOfflineSearchIndex, seedOfflineSearchIndex } from '../lib/search-client';

interface SearchBarProps {
  initialValue?: string;
  loading?: boolean;
  compact?: boolean;
  voiceEnabled?: boolean;
  onSubmitText: (query: string) => void;
  onOpenScanner: () => void;
  onSelectPhotoFile?: (file: File) => void;
  onSubmitVoiceAudio?: (audioB64: string) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  initialValue = '',
  loading = false,
  compact = false,
  voiceEnabled = false,
  onSubmitText,
  onOpenScanner,
  onSelectPhotoFile,
  onSubmitVoiceAudio,
}) => {
  const [value, setValue] = useState(initialValue);
  const [prevInitialValue, setPrevInitialValue] = useState(initialValue);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [suggestions, setSuggestions] = useState<Array<OfflineCatalogEntry & { source: 'local' | 'popular' }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const seededCountRef = useRef(0);
  const seedingRef = useRef(false);
  const localIdsRef = useRef<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  if (prevInitialValue !== initialValue) {
    setPrevInitialValue(initialValue);
    setValue(initialValue);
  }

  // Lazy-seed MiniSearch worker from local Dexie crate + cached popular catalog on focus/input
  const ensureIndexSeeded = () => {
    if (seedingRef.current) return;
    seedingRef.current = true;
    Promise.all([
      db.savedCrates.toArray().catch(() => []),
      db.recentChecks.limit(20).toArray().catch(() => []),
      db.popularCatalog.toArray().catch(() => []),
    ])
      .then(([saved, recents, popular]) => {
        const totalSourceCount = saved.length + recents.length + popular.length;
        if (totalSourceCount === 0 || totalSourceCount === seededCountRef.current) return;
        const localIds = new Set<string>();
        const merged: OfflineCatalogEntry[] = [];
        const seen = new Set<string>();

        for (const s of saved) {
          if (seen.has(s.id)) continue;
          seen.add(s.id);
          localIds.add(s.id);
          merged.push({
            id: s.id,
            artist: s.artist,
            title: s.title,
            label: s.label ?? '',
            catalog_no: s.catalog_no ?? '',
            year: s.press_year ?? 0,
            format: 'Vinyl',
            estZar: s.lowestSeenZar ?? 0,
          });
        }
        for (const r of recents) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          localIds.add(r.id);
          merged.push({
            id: r.id,
            artist: r.artist,
            title: r.title,
            label: r.fingerprint?.label ?? '',
            catalog_no: r.fingerprint?.catalog_no ?? '',
            year: r.fingerprint?.press_year ?? 0,
            format: 'Vinyl',
            estZar: r.lowestZar ?? 0,
          });
        }
        for (const p of popular) {
          if (seen.has(p.id)) continue;
          seen.add(p.id);
          merged.push(p);
        }
        localIdsRef.current = localIds;
        seededCountRef.current = totalSourceCount;
        if (merged.length > 0) seedOfflineSearchIndex(merged);
      })
      .catch(() => undefined)
      .finally(() => {
        seedingRef.current = false;
      });
  };

  // Query MiniSearch worker instantaneously with zero network wait
  useEffect(() => {
    const q = value.trim();
    if (!showSuggestions || q.length < 2) return;
    let cancelled = false;
    queryOfflineSearchIndex(q)
      .then((rows) => {
        if (cancelled) return;
        const mapped = rows.slice(0, 6).map((row) => ({
          ...row,
          source: localIdsRef.current.has(row.id) ? ('local' as const) : ('popular' as const),
        }));
        setSuggestions(mapped);
        setActiveIndex(-1);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [value, showSuggestions]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    if (!showSuggestions) return;
    const onPointer = (e: MouseEvent) => {
      if (formRef.current && !formRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [showSuggestions]);

  // Focus search input when user presses '/' outside form fields
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((document.activeElement as HTMLElement | null)?.isContentEditable) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const trimmed = value.trim();
    if (!trimmed) {
      setValidationError(COPY.home.emptyQueryHint);
      inputRef.current?.focus();
      return;
    }
    setValidationError(null);
    onSubmitText(trimmed);
  };

  const stopRecording = () => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const toggleVoice = async () => {
    if (loading) return;
    if (recording) {
      stopRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string' && onSubmitVoiceAudio) {
            onSubmitVoiceAudio(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      stopTimerRef.current = window.setTimeout(() => stopRecording(), 12_000);
    } catch {
      setRecording(false);
    }
  };

  const inputId = compact ? 'refine-vinyl-search' : 'universal-vinyl-search';
  const errorId = compact ? 'refine-vinyl-search-error' : 'vinyl-search-error';
  const listboxId = compact ? 'refine-search-suggestions' : 'universal-search-suggestions';
  const visibleSuggestions = showSuggestions && value.trim().length >= 2 && suggestions.length > 0;

  const pickSuggestion = (entry: OfflineCatalogEntry) => {
    const queryText =
      entry.artist && entry.artist !== 'Unknown Artist' && entry.artist !== 'Various Artists'
        ? `${entry.artist} - ${entry.title}`
        : entry.title;
    setValue(queryText);
    setShowSuggestions(false);
    setSuggestions([]);
    setValidationError(null);
    onSubmitText(queryText);
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="relative w-full" role="search" noValidate>
      <div
        className={`w-full rounded-lg border bg-card p-1.5 transition-colors focus-within:border-primary ${
          validationError ? 'border-destructive focus-within:border-destructive' : 'border-input'
        } ${
          compact
            ? 'flex min-h-[48px] items-center gap-1'
            : 'flex flex-col gap-1.5 sm:min-h-[56px] sm:flex-row sm:items-center sm:gap-1.5'
        }`}
      >
        <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5">
          <Search
            aria-hidden="true"
            className="ml-2 h-4 w-4 shrink-0 text-muted-foreground sm:ml-2.5 sm:h-5 sm:w-5"
          />
          <label htmlFor={inputId} className="sr-only">
            {compact ? COPY.results.refineSearchLabel : COPY.home.searchPlaceholder}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            role="combobox"
            aria-expanded={visibleSuggestions}
            aria-controls={visibleSuggestions ? listboxId : undefined}
            aria-autocomplete="list"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            disabled={loading}
            aria-invalid={Boolean(validationError)}
            aria-describedby={validationError ? errorId : undefined}
            onFocus={() => {
              ensureIndexSeeded();
              setShowSuggestions(true);
            }}
            onKeyDown={(e) => {
              if (!visibleSuggestions) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % suggestions.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => {
                  if (prev < 1) return suggestions.length - 1;
                  return prev - 1;
                });
              } else if (e.key === 'Escape') {
                setShowSuggestions(false);
              } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
                e.preventDefault();
                pickSuggestion(suggestions[activeIndex]!);
              }
            }}
            onChange={(e) => {
              const next = e.target.value;
              setValue(next);
              ensureIndexSeeded();
              setShowSuggestions(true);
              if (next.trim().length < 2) setSuggestions([]);
              if (validationError) setValidationError(null);
            }}
            placeholder={
              recording
                ? COPY.home.voiceListening
                : compact
                  ? COPY.results.refineSearchLabel
                  : COPY.home.searchPlaceholder
            }
            className="h-11 min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60 sm:px-2 sm:text-base"
          />
          {value && !loading && (
            <button
              type="button"
              onClick={() => {
                setValue('');
                setSuggestions([]);
                setShowSuggestions(false);
                setValidationError(null);
                inputRef.current?.focus();
              }}
              aria-label={COPY.home.clearSearchAria}
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className={`flex items-center gap-1.5 ${
            compact
              ? 'shrink-0'
              : 'justify-between border-t border-border/70 pt-1.5 sm:border-t-0 sm:pt-0'
          }`}
        >
          <div className="flex items-center gap-1">
            {!compact && voiceEnabled && onSubmitVoiceAudio && (
              <button
                type="button"
                disabled={loading}
                onClick={toggleVoice}
                aria-label={recording ? COPY.home.voiceStopAria : COPY.home.voiceStartAria}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
                  recording
                    ? 'bg-destructive/20 text-destructive'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                {recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
              </button>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={onOpenScanner}
              aria-label={COPY.home.cameraAria}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer disabled:opacity-60"
            >
              <Camera className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
            </button>

            {!compact && onSelectPhotoFile && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={COPY.home.uploadAria}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="h-5 w-5" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label={COPY.home.uploadAria}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && !loading) onSelectPhotoFile(file);
                    e.target.value = '';
                  }}
                />
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-70 cursor-pointer ${
              compact ? 'px-3.5 text-xs sm:px-4 sm:text-sm' : 'flex-1 px-5 sm:flex-none'
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{COPY.home.searchingCta}</span>
              </>
            ) : (
              COPY.home.searchCta
            )}
          </button>
        </div>
      </div>

      {visibleSuggestions && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={COPY.results.typeaheadHeading}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-[var(--z-modal)] max-h-80 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-2xl"
        >
          {suggestions.map((entry, idx) => (
            <li key={entry.id} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickSuggestion(entry)}
                className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  idx === activeIndex ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-secondary'
                }`}
              >
                <Disc3 className="h-4 w-4 shrink-0 text-primary/70" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{entry.title}</p>
                  <p className="truncate text-muted-foreground">
                    {[entry.artist, entry.catalog_no, entry.year > 0 ? entry.year : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <span className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {entry.source === 'local'
                    ? COPY.results.typeaheadLocalBadge
                    : COPY.results.typeaheadPopularBadge}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {validationError && (
        <p
          id={errorId}
          role="alert"
          className="mt-2 px-1 text-xs font-medium text-destructive"
        >
          {validationError}
        </p>
      )}
    </form>
  );
};
