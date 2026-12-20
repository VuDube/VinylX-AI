import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { ArtworkGalleryItem } from '../../shared/types';
import { COPY } from '../copy';
import { useModalA11y } from '../lib/useModalA11y';

interface ArtworkLightboxProps {
  open: boolean;
  items: ArtworkGalleryItem[];
  title: string;
  initialIndex?: number;
  onClose: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

export const ArtworkLightbox: React.FC<ArtworkLightboxProps> = ({
  open,
  items,
  title,
  initialIndex = 0,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<number>(0);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useModalA11y(open, dialogRef, onClose);

  if (!open || items.length === 0) return null;

  const safeIndex = Math.min(Math.max(0, index), items.length - 1);
  const current = items[safeIndex]!;

  const resetTransform = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const go = (delta: number) => {
    setIndex((prev) => (prev + delta + items.length) % items.length);
    resetTransform();
  };

  const adjustZoom = (next: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100));
    setZoom(clamped);
    if (clamped <= 1) setOffset({ x: 0, y: 0 });
  };

  const touchDistance = (touches: React.TouchList): number => {
    if (touches.length < 2) return 0;
    const dx = touches[0]!.clientX - touches[1]!.clientX;
    const dy = touches[0]!.clientY - touches[1]!.clientY;
    return Math.hypot(dx, dy);
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex flex-col justify-between bg-black/95 pt-[calc(0.75rem+var(--safe-top))] pb-[calc(0.75rem+var(--safe-bottom))] px-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="artwork-lightbox-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="mx-auto flex h-full w-full max-w-5xl flex-col justify-between"
      >
        <div className="flex shrink-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="artwork-lightbox-title"
              className="truncate font-display text-base font-bold text-foreground sm:text-lg"
            >
              {COPY.results.lightboxTitle} · {current.label}
            </h2>
            <p className="truncate text-xs text-muted-foreground">{title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(zoom - 0.5)}
              disabled={zoom <= MIN_ZOOM}
              aria-label={COPY.results.lightboxZoomOut}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground disabled:opacity-40 cursor-pointer"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(zoom + 0.5)}
              disabled={zoom >= MAX_ZOOM}
              aria-label={COPY.results.lightboxZoomIn}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={resetTransform}
                aria-label={COPY.results.lightboxResetZoom}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={COPY.results.lightboxCloseAria}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className="relative my-3 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-black/50 touch-none select-none"
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              pinchStartDistRef.current = touchDistance(e.touches);
              pinchStartZoomRef.current = zoom;
              panStartRef.current = null;
            } else if (e.touches.length === 1) {
              const now = Date.now();
              if (now - lastTapRef.current < 280) {
                adjustZoom(zoom > 1.2 ? 1 : 2.2);
                lastTapRef.current = 0;
                return;
              }
              lastTapRef.current = now;
              if (zoom > 1) {
                panStartRef.current = {
                  x: e.touches[0]!.clientX,
                  y: e.touches[0]!.clientY,
                  ox: offset.x,
                  oy: offset.y,
                };
              }
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchStartDistRef.current) {
              const ratio = touchDistance(e.touches) / pinchStartDistRef.current;
              adjustZoom(pinchStartZoomRef.current * ratio);
            } else if (e.touches.length === 1 && panStartRef.current && zoom > 1) {
              const dx = e.touches[0]!.clientX - panStartRef.current.x;
              const dy = e.touches[0]!.clientY - panStartRef.current.y;
              setOffset({
                x: Math.max(-240, Math.min(240, panStartRef.current.ox + dx)),
                y: Math.max(-240, Math.min(240, panStartRef.current.oy + dy)),
              });
            }
          }}
          onTouchEnd={() => {
            pinchStartDistRef.current = null;
            panStartRef.current = null;
          }}
          onDoubleClick={() => adjustZoom(zoom > 1.2 ? 1 : 2.2)}
        >
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={COPY.results.lightboxPrev}
              className="absolute left-2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-card/80 text-foreground backdrop-blur-sm cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}

          <img
            src={current.url}
            alt={`${title} — ${current.label}`}
            referrerPolicy="no-referrer"
            draggable={false}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            }}
            className="max-h-full max-w-full object-contain transition-transform duration-150"
          />

          {items.length > 1 && (
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={COPY.results.lightboxNext}
              className="absolute right-2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-card/80 text-foreground backdrop-blur-sm cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {items.length > 1 && (
          <div className="flex shrink-0 items-center justify-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {items.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                aria-pressed={idx === safeIndex}
                onClick={() => {
                  setIndex(idx);
                  resetTransform();
                }}
                className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-md border px-2 py-1 text-xs font-medium cursor-pointer ${
                  idx === safeIndex
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                <img
                  src={item.url}
                  alt={item.label}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded object-cover"
                />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ArtworkLightbox;
