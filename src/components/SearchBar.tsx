import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Mic, Search, Square, X } from 'lucide-react';
import { COPY } from '../copy';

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
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  if (prevInitialValue !== initialValue) {
    setPrevInitialValue(initialValue);
    setValue(initialValue);
  }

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

  return (
    <form onSubmit={handleSubmit} className="w-full" role="search" noValidate>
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
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            disabled={loading}
            aria-invalid={Boolean(validationError)}
            aria-describedby={validationError ? errorId : undefined}
            onChange={(e) => {
              setValue(e.target.value);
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
