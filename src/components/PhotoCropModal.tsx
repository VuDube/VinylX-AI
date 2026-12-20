import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw, X } from 'lucide-react';
import { COPY } from '../copy';
import { resizeImageForUpload } from '../lib/image-resize';
import { extractSleeveTextOcr } from '../lib/ocr';
import { useAppStore } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

interface PhotoCropModalProps {
  blob: Blob | null;
  onClose: () => void;
  onConfirm: (dataUrl: string, ocrHint?: string) => void;
}

const PREVIEW_SIZE = 512;
const EXPORT_SIZE = 1024;

function drawCroppedToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  zoom: number,
  rotationDeg: number,
  panX: number,
  panY: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const size = canvas.width;
  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const isQuarterTurn = rotationDeg % 180 !== 0;
  const srcW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
  const srcH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
  const baseScale = Math.max(size / srcW, size / srcH);
  const drawScale = baseScale * zoom;

  const drawnW = srcW * drawScale;
  const drawnH = srcH * drawScale;
  const maxOffsetX = Math.max(0, (drawnW - size) / 2);
  const maxOffsetY = Math.max(0, (drawnH - size) / 2);

  const clampedX = Math.max(-1, Math.min(1, panX)) * maxOffsetX;
  const clampedY = Math.max(-1, Math.min(1, panY)) * maxOffsetY;

  ctx.translate(size / 2 + clampedX, size / 2 + clampedY);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.scale(drawScale, drawScale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

interface InnerProps {
  blob: Blob;
  previewUrl: string;
  onClose: () => void;
  onConfirm: (dataUrl: string, ocrHint?: string) => void;
}

const PhotoCropInner: React.FC<InnerProps> = ({ blob, previewUrl, onClose, onConfirm }) => {
  const neuralOcrEnabled = useAppStore((s) => s.neuralOcrEnabled);
  const [processing, setProcessing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [imgReady, setImgReady] = useState(false);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  useModalA11y(true, panelRef, onClose);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setImgReady(true);
      setImgLoadFailed(false);
    };
    img.onerror = () => {
      if (!active) return;
      setImgLoadFailed(true);
    };
    img.src = previewUrl;
    return () => {
      active = false;
    };
  }, [previewUrl]);

  const paintPreview = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgReady) return;
    drawCroppedToCanvas(canvas, img, zoom, rotation, pan.x, pan.y);
  }, [imgReady, pan.x, pan.y, rotation, zoom]);

  useEffect(() => {
    paintPreview();
  }, [paintPreview]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!imgRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !canvas || !img) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const isQuarterTurn = rotation % 180 !== 0;
    const srcW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const srcH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
    const baseScale = Math.max(rect.width / srcW, rect.height / srcH);
    const drawnW = srcW * baseScale * zoom;
    const drawnH = srcH * baseScale * zoom;
    const maxOffsetX = Math.max(0, (drawnW - rect.width) / 2);
    const maxOffsetY = Math.max(0, (drawnH - rect.height) / 2);

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nextX =
      maxOffsetX > 0 ? Math.max(-1, Math.min(1, drag.origPanX + dx / maxOffsetX)) : 0;
    const nextY =
      maxOffsetY > 0 ? Math.max(-1, Math.min(1, drag.origPanY + dy / maxOffsetY)) : 0;
    setPan({ x: nextX, y: nextY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
    }
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  };

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
    setPan({ x: 0, y: 0 });
  };

  const exportCroppedBlob = async (): Promise<Blob> => {
    const img = imgRef.current;
    if (!img) return blob;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = EXPORT_SIZE;
    outCanvas.height = EXPORT_SIZE;
    drawCroppedToCanvas(outCanvas, img, zoom, rotation, pan.x, pan.y);
    const cropped = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
    );
    return cropped ?? blob;
  };

  const handleConfirm = async () => {
    setProcessing(true);
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      const sourceBlob = await exportCroppedBlob();
      const resized = await resizeImageForUpload(sourceBlob);
      const ocrHint = await Promise.race([
        extractSleeveTextOcr(resized, { neuralOcrEnabled }).catch(() => ''),
        new Promise<string>((resolve) => {
          timerId = setTimeout(() => resolve(''), 1200);
        }),
      ]);
      onConfirm(resized, ocrHint.trim() || undefined);
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-crop-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-y-auto overscroll-contain rounded-lg border border-border bg-card px-5 pt-4 pb-[calc(1.25rem+var(--safe-bottom))] sm:px-6"
      >
        <div className="sticky top-0 z-10 -mx-5 mb-4 flex shrink-0 items-center justify-between border-b border-border bg-card/95 px-5 pb-3 pt-1 backdrop-blur-sm sm:-mx-6 sm:px-6">
          <h2 id="photo-crop-title" className="font-display text-lg font-bold text-foreground">
            {COPY.scanner.cropTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.scanner.cropCloseAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-auto aspect-square w-full max-w-[min(320px,55dvh)] shrink-0 overflow-hidden rounded-md border border-primary/50 bg-black">
          <canvas
            ref={canvasRef}
            width={PREVIEW_SIZE}
            height={PREVIEW_SIZE}
            aria-label={COPY.scanner.cropAlt}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
          />
        </div>

        <div className="mt-4 shrink-0 space-y-3">
          <div className="flex items-center gap-3">
            <label htmlFor="crop-zoom" className="shrink-0 text-xs font-medium text-foreground">
              {COPY.scanner.cropZoomLabel}
            </label>
            <input
              id="crop-zoom"
              type="range"
              min={1}
              max={2.5}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer"
            />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
              {zoom.toFixed(1)}×
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRotate}
              className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-secondary px-3 text-xs font-medium text-foreground hover:border-primary/50 cursor-pointer"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>{COPY.scanner.cropRotate}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={zoom === 1 && rotation === 0 && pan.x === 0 && pan.y === 0}
              className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{COPY.scanner.cropReset}</span>
            </button>
          </div>
        </div>

        <p className="mt-3 shrink-0 text-xs text-muted-foreground">{COPY.scanner.cropHint}</p>

        <div className="mt-5 flex shrink-0 justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground cursor-pointer"
          >
            {COPY.scanner.cropRetake}
          </button>
          <button
            type="button"
            disabled={processing || (!imgReady && !imgLoadFailed)}
            onClick={handleConfirm}
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60 cursor-pointer"
          >
            {processing ? COPY.scanner.cropPreparing : COPY.scanner.usePhoto}
          </button>
        </div>
      </div>
    </div>
  );
};

export const PhotoCropModal: React.FC<PhotoCropModalProps> = ({ blob, onClose, onConfirm }) => {
  const [dataUrlState, setDataUrlState] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (!blob) return;
    let cancelled = false;
    const reader = new FileReader();
    reader.onload = () => {
      if (!cancelled && typeof reader.result === 'string') {
        setDataUrlState({ blob, url: reader.result });
      }
    };
    reader.readAsDataURL(blob);
    return () => {
      cancelled = true;
    };
  }, [blob]);

  if (!blob) return null;
  const previewUrl = dataUrlState?.blob === blob ? dataUrlState.url : '';
  if (!previewUrl) return null;

  return (
    <PhotoCropInner
      key={previewUrl.slice(0, 64) + previewUrl.length}
      blob={blob}
      previewUrl={previewUrl}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
};
