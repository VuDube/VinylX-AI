import React, { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, ImagePlus, X } from 'lucide-react';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { routeQrPayload } from '../../shared/qr-router';
import { COPY } from '../copy';
import {
  createBarcodeVoter,
  decodeBarcodeFromBlob,
  decodeBarcodeFromVideoFrame,
} from '../lib/barcode';
import { useModalA11y } from '../lib/useModalA11y';

interface ScannerOverlayProps {
  open: boolean;
  onClose: () => void;
  onDetectedBarcode: (ean: string) => void;
  onDetectedQuery?: ((query: string) => void) | undefined;
  onCapturedSleeve: (file: Blob) => void;
}

export const ScannerOverlay: React.FC<ScannerOverlayProps> = ({
  open,
  onClose,
  onDetectedBarcode,
  onDetectedQuery,
  onCapturedSleeve,
}) => {
  const [mode, setMode] = useState<'barcode' | 'cover'>('barcode');
  const [statusMessage, setStatusMessage] = useState<string>(COPY.scanner.alignHint);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useModalA11y(open, dialogRef, onClose);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let timer: number | undefined;

    const startCamera = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(COPY.scanner.cameraUnavailable);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));

        if (mode === 'barcode') {
          const voter = createBarcodeVoter(2);
          const tick = async () => {
            if (!active || !videoRef.current) return;
            if (videoRef.current.readyState >= 2) {
              const rawHit = await decodeBarcodeFromVideoFrame(videoRef.current);
              const hit = rawHit ? voter.push(rawHit) : null;
              if (hit && active) {
                if (hit.isQr) {
                  const routed = routeQrPayload(hit.rawValue);
                  if (routed?.kind === 'barcode') {
                    setStatusMessage(`${COPY.scanner.detectedPrefix} ${routed.value}`);
                    onDetectedBarcode(routed.value);
                    return;
                  }
                  if (routed?.kind === 'text' && onDetectedQuery) {
                    setStatusMessage(routed.value);
                    onDetectedQuery(routed.value);
                    return;
                  }
                } else {
                  setStatusMessage(`${COPY.scanner.detectedPrefix} ${hit.rawValue}`);
                  onDetectedBarcode(hit.rawValue);
                  return;
                }
              }
            }
            timer = window.setTimeout(tick, 450);
          };
          timer = window.setTimeout(tick, 500);
        }
      } catch {
        setCameraError(COPY.scanner.cameraDenied);
      }
    };

    void startCamera();

    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, mode, onDetectedBarcode, onDetectedQuery]);

  if (!open) return null;

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleCaptureCover = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1080;
    canvas.height = video.videoHeight || 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) onCapturedSleeve(blob);
      },
      'image/jpeg',
      0.9,
    );
  };

  const handleGalleryFile = async (file: File) => {
    if (mode === 'barcode') {
      try {
        const hit = await decodeBarcodeFromBlob(file);
        if (hit) {
          if (hit.isQr) {
            const routed = routeQrPayload(hit.rawValue);
            if (routed?.kind === 'barcode') {
              setStatusMessage(`${COPY.scanner.detectedPrefix} ${routed.value}`);
              onDetectedBarcode(routed.value);
              return;
            }
            if (routed?.kind === 'text' && onDetectedQuery) {
              setStatusMessage(routed.value);
              onDetectedQuery(routed.value);
              return;
            }
          } else {
            setStatusMessage(`${COPY.scanner.detectedPrefix} ${hit.rawValue}`);
            onDetectedBarcode(hit.rawValue);
            return;
          }
        }
      } catch {
        // Fall through to sleeve crop modal if image cannot be decoded as barcode
      }
    }
    onCapturedSleeve(file);
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[var(--z-scanner)] flex h-[100dvh] flex-col justify-between bg-background/95 pt-[calc(0.75rem+var(--safe-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(0.75rem+var(--safe-bottom))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-title"
    >
      <div className="mx-auto flex w-full max-w-2xl shrink-0 items-center justify-between gap-3">
        <h2 id="scanner-title" className="font-display text-lg font-bold text-foreground">
          {COPY.scanner.title}
        </h2>
        <div className="flex items-center gap-2">
          {torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              aria-label={COPY.scanner.torch}
              aria-pressed={torchOn}
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border ${
                torchOn
                  ? 'border-primary bg-accent text-primary'
                  : 'border-border bg-card text-foreground'
              } cursor-pointer`}
            >
              <Flashlight className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.scanner.closeAria}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mx-auto my-2 flex min-h-0 w-full max-w-md flex-1 flex-col items-center justify-center overflow-y-auto py-1">
        <div className="relative aspect-square max-h-[42dvh] w-full max-w-[min(100%,42dvh)] shrink-0 overflow-hidden rounded-lg border border-primary/50 bg-black">
          {cameraError ? (
            <div className="flex h-full flex-col items-center justify-center p-4 text-center text-sm text-muted-foreground">
              <Camera className="mb-2 h-9 w-9 text-primary/70" />
              <p>{cameraError}</p>
            </div>
          ) : (
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          )}

          <div className="pointer-events-none absolute inset-4 rounded-md border-2 border-primary/70 sm:inset-6">
            <div className="scanline-pulse absolute left-2 right-2 top-1/2 h-0.5 bg-primary shadow-[0_0_10px_#D1A84B]" />
          </div>
        </div>

        <p aria-live="polite" className="mt-2.5 text-center text-xs text-muted-foreground">
          {statusMessage}
        </p>

        <div className="mt-3 flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            aria-pressed={mode === 'barcode'}
            onClick={() => {
              setMode('barcode');
              setStatusMessage(COPY.scanner.alignHint);
            }}
            className={`min-h-[44px] rounded-md px-4 text-xs font-semibold cursor-pointer ${
              mode === 'barcode' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            {COPY.scanner.modeBarcode}
          </button>
          <button
            type="button"
            aria-pressed={mode === 'cover'}
            onClick={() => {
              setMode('cover');
              setStatusMessage(COPY.scanner.cropHint);
            }}
            className={`min-h-[44px] rounded-md px-4 text-xs font-semibold cursor-pointer ${
              mode === 'cover' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            {COPY.scanner.modeCover}
          </button>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-md shrink-0 flex-col gap-2">
        {mode === 'cover' && !cameraError && (
          <button
            type="button"
            onClick={handleCaptureCover}
            className="min-h-[48px] w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground cursor-pointer"
          >
            {COPY.scanner.captureCover}
          </button>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => galleryRef.current?.click()}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:border-primary/50 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4" />
            <span>{COPY.scanner.galleryFallback}</span>
          </button>

          <button
            type="button"
            onClick={() => onDetectedBarcode(DEMO_FIXTURE_EAN)}
            title={COPY.scanner.demoFixtureLabel}
            className="flex min-h-[44px] items-center justify-center rounded-md border border-primary/30 bg-accent px-3 text-xs font-medium text-accent-foreground hover:bg-primary/20 cursor-pointer"
          >
            {COPY.scanner.demoFixture}
          </button>
        </div>

        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          aria-label={COPY.scanner.galleryFallback}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleGalleryFile(file);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
};
