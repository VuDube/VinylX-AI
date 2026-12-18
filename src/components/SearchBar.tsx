import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Mic, Search, Square } from 'lucide-react';
import { COPY } from '../copy';

interface SearchBarProps {
  initialValue?: string;
  loading?: boolean;
  voiceEnabled?: boolean;
  onSubmitText: (query: string) => void;
  onOpenScanner: () => void;
  onSelectPhotoFile: (file: File) => void;
  onSubmitVoiceAudio?: (audioB64: string) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  initialValue = '',
  loading = false,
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

  return (
    <form onSubmit={handleSubmit} className="w-full" role="search" noValidate>
      <div
        className={`flex min-h-[56px] w-full items-center gap-1.5 rounded-lg border bg-card p-1.5 transition-colors focus-within:border-primary ${
          validationError ? 'border-destructive focus-within:border-destructive' : 'border-input'
        }`}
      >
        <Search aria-hidden="true" className="ml-2.5 h-5 w-5 shrink-0 text-muted-foreground" />
        <label htmlFor="universal-vinyl-search" className="sr-only">
          {COPY.home.searchPlaceholder}
        </label>
        <input
          ref={inputRef}
          id="universal-vinyl-search"
          type="search"
          value={value}
          disabled={loading}
          aria-invalid={Boolean(validationError)}
          aria-describedby={validationError ? 'vinyl-search-error' : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder={recording ? COPY.home.voiceListening : COPY.home.searchPlaceholder}
          className="h-11 min-w-0 flex-1 bg-transparent px-2 text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
        />

        {voiceEnabled && onSubmitVoiceAudio && (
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
          <Camera className="h-5 w-5" />
        </button>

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

        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary px-4 sm:px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-70 cursor-pointer"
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

      {validationError && (
        <p
          id="vinyl-search-error"
          role="alert"
          className="mt-2 px-1 text-xs font-medium text-destructive"
        >
          {validationError}
        </p>
      )}
    </form>
  );
};
