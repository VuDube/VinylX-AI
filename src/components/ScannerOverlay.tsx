import React, { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, ImagePlus, X } from 'lucide-react';
import { DEMO_FIXTURE_EAN } from '../../shared/ean';
import { COPY } from '../copy';
import { decodeBarcodeFromBlob, decodeBarcodeFromVideoFrame } from '../lib/barcode';

interface ScannerOverlayProps {
  open: boolean;
  onClose: () => void;
  onDetectedBarcode: (ean: string) => void;
  onCapturedSleeve: (file: Blob) => void;
}

export const ScannerOverlay: React.FC<ScannerOverlayProps> = ({
  open,
  onClose,
  onDetectedBarcode,
  onCapturedSleeve,
}) => {
  const [mode, setMode] = useState<'barcode' | 'cover'>('barcode');
  const [statusMessage, setStatusMessage] = useState('Align barcode inside the gold frame');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let timer: number | undefined;

    const startCamera = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is unavailable in this browser. Upload an image instead.');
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
          const tick = async () => {
            if (!active || !videoRef.current) return;
            if (videoRef.current.readyState >= 2) {
              const hit = await decodeBarcodeFromVideoFrame(videoRef.current);
              if (hit && active) {
                setStatusMessage(`Detected barcode ${hit.rawValue}`);
                onDetectedBarcode(hit.rawValue);
                return;
              }
            }
            timer = window.setTimeout(tick, 450);
          };
          timer = window.setTimeout(tick, 500);
        }
      } catch {
        setCameraError('Camera permission was denied or unavailable. Upload a sleeve photo below.');
      }
    };

    startCamera();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      if (timer) window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, mode, onClose, onDetectedBarcode]);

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
      const hit = await decodeBarcodeFromBlob(file);
      if (hit) {
        setStatusMessage(`Detected barcode ${hit.rawValue}`);
        onDetectedBarcode(hit.rawValue);
        return;
      }
    }
    onCapturedSleeve(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-background/95 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-title"
    >
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
        <h2 id="scanner-title" className="font-display text-lg font-bold text-foreground">
          {COPY.scanner.title}
        </h2>
        <div className="flex items-center gap-2">
          {torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              aria-label={COPY.scanner.torch}
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border ${
                torchOn ? 'border-primary bg-accent text-primary' : 'border-border bg-card text-foreground'
              } cursor-pointer`}
            >
              <Flashlight className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mx-auto my-4 flex w-full max-w-md flex-1 flex-col items-center justify-center">
        <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-primary/50 bg-black">
          {cameraError ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-muted-foreground">
              <Camera className="mb-3 h-10 w-10 text-primary/70" />
              <p>{cameraError}</p>
            </div>
          ) : (
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          )}

          {/* Gold reticle overlay */}
          <div className="pointer-events-none absolute inset-6 rounded-md border-2 border-primary/70">
            <div className="scanline-pulse absolute left-2 right-2 top-1/2 h-0.5 bg-primary shadow-[0_0_10px_#D1A84B]" />
          </div>
        </div>

        <p aria-live="polite" className="mt-3 text-center text-xs text-muted-foreground">
          {statusMessage}
        </p>

        <div className="mt-4 flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => {
              setMode('barcode');
              setStatusMessage('Align barcode inside the gold frame');
            }}
            className={`min-h-[44px] rounded-md px-4 text-xs font-semibold cursor-pointer ${
              mode === 'barcode' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            {COPY.scanner.modeBarcode}
          </button>
          <button
            type="button"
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

      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        {mode === 'cover' && !cameraError && (
          <button
            type="button"
            onClick={handleCaptureCover}
            className="min-h-[48px] w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground cursor-pointer"
          >
            Capture Sleeve Photo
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
