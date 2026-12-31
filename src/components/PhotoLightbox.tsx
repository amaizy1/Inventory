import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DesignPhoto } from '../types/catalogue';
import { useBlobUrl } from '../hooks/useBlobUrl';
import { fetchDesignPhotoBlob, getCloudinaryDeliveryUrl } from '../utils/cloudinary';
import {
  ensureWatermarkedBlob,
  formatWatermarkCode,
  triggerBlobDownload,
} from '../utils/imageUtils';
import { ColorDot } from './ColorDot';

interface PhotoLightboxProps {
  photos: DesignPhoto[];
  initialIndex: number;
  designNumber: string;
  shareCode?: string;
  onResolveShareCode?: () => Promise<string>;
  mainDesignCode: string;
  colorName: string;
  colorHex: string;
  onClose: () => void;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;

export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  photos,
  initialIndex,
  designNumber,
  shareCode,
  onResolveShareCode,
  mainDesignCode,
  colorName,
  colorHex,
  onClose,
}) => {
  const [index, setIndex] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, photos.length - 1)),
  );
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const pinchRef = useRef<{ startDist: number; startScale: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const activePhoto = photos[index];
  const activeUrl = useBlobUrl(
    activePhoto?.blob,
    getCloudinaryDeliveryUrl(activePhoto?.imageUrl, 2000),
  );

  const resetTransform = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const goPrev = () => {
    if (photos.length <= 1) return;
    setIndex((prev) => (prev - 1 + photos.length) % photos.length);
    resetTransform();
  };

  const goNext = () => {
    if (photos.length <= 1) return;
    setIndex((prev) => (prev + 1) % photos.length);
    resetTransform();
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(ZOOM_MAX, Number((s + 0.5).toFixed(2))));
      }
      if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(ZOOM_MIN, Number((s - 0.5).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const handleZoomIn = () => {
    setScale((s) => Math.min(ZOOM_MAX, Number((s + 0.75).toFixed(2))));
  };

  const handleZoomOut = () => {
    setScale((s) => {
      const next = Math.max(ZOOM_MIN, Number((s - 0.75).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleDoubleTap = () => {
    if (scale > 1) {
      resetTransform();
    } else {
      setScale(2.25);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (scale <= 1) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { startDist: Math.hypot(dx, dy), startScale: scale };
      dragRef.current.active = false;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 260) {
        handleDoubleTap();
      }
      lastTapRef.current = now;
      if (scale > 1) {
        dragRef.current = {
          active: true,
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          origX: offset.x,
          origY: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = Math.min(
        ZOOM_MAX,
        Math.max(ZOOM_MIN, pinchRef.current.startScale * (dist / pinchRef.current.startDist)),
      );
      setScale(next);
      if (next <= 1.02) setOffset({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && dragRef.current.active && scale > 1) {
      setOffset({
        x: dragRef.current.origX + (e.touches[0].clientX - dragRef.current.startX),
        y: dragRef.current.origY + (e.touches[0].clientY - dragRef.current.startY),
      });
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current = null;
    dragRef.current.active = false;
  };

  const getEffectiveCode = async (): Promise<string> => {
    if (shareCode && /^f-\d{6,}$/i.test(shareCode.trim())) {
      return formatWatermarkCode(shareCode);
    }
    if (onResolveShareCode) {
      const resolved = await onResolveShareCode();
      return formatWatermarkCode(resolved);
    }
    return shareCode ? formatWatermarkCode(shareCode) : '';
  };

  const buildFileName = (tag: string) => {
    const safeTag = tag || 'photo';
    return `${safeTag}_${colorName.trim().replace(/\s+/g, '_')}.jpg`;
  };

  const handleDownload = async () => {
    if (!activePhoto) return;
    const tag = await getEffectiveCode();
    const blob =
      (await ensureWatermarkedBlob(activePhoto, tag)) ??
      (await fetchDesignPhotoBlob(activePhoto));
    if (!blob) return;
    triggerBlobDownload(blob, buildFileName(tag));
  };

  const handleShare = async () => {
    if (!activePhoto) return;
    const tag = await getEffectiveCode();
    const blob =
      (await ensureWatermarkedBlob(activePhoto, tag)) ??
      (await fetchDesignPhotoBlob(activePhoto));
    if (!blob) return;
    const fileName = buildFileName(tag);
    try {
      const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: tag || 'Design Photo',
          text: tag ? `${tag} · ${colorName}` : colorName,
          files: [file],
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    triggerBlobDownload(blob, fileName);
  };

  if (!activePhoto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0D0F13] text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Full screen photo viewer for design ${designNumber}`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/80 to-transparent z-10">
        <div className="min-w-0 flex items-center gap-2.5">
          <ColorDot hex={colorHex} size="md" className="border-white/30" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold leading-tight">
              <span className="font-mono tabular-nums">{designNumber}</span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span className="truncate">{colorName}</span>
            </div>
            <div className="text-xs text-white/65 tabular-nums">
              {mainDesignCode} · {index + 1} / {photos.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/90 hover:bg-white/10 active:bg-white/20 transition-colors focus-visible:outline-2 focus-visible:outline-white"
            aria-label="Share photo"
          >
            <Share2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 active:bg-white/20 transition-colors focus-visible:outline-2 focus-visible:outline-white"
            aria-label="Download photo"
          >
            <Download className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 active:bg-white/20 transition-colors focus-visible:outline-2 focus-visible:outline-white"
            aria-label="Close full-screen viewer"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* Main Zoom Canvas */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-hidden touch-none select-none"
        onDoubleClick={handleDoubleTap}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {activeUrl ? (
          <img
            src={activeUrl}
            alt={`Design ${designNumber} ${colorName}`}
            draggable={false}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full object-contain transition-transform duration-150 ease-out"
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              cursor: scale > 1 ? 'grab' : 'zoom-in',
            }}
          />
        ) : null}

        {photos.length > 1 ? (
          <>
            <button
              type="button"
              onClick={goPrev}
              className="absolute left-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70 backdrop-blur-sm transition-colors"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="absolute right-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70 backdrop-blur-sm transition-colors"
              aria-label="Next photo"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        ) : null}
      </div>

      {/* Bottom Controls */}
      <div className="px-4 py-3 pb-safe bg-gradient-to-t from-black/85 to-transparent flex flex-col items-center gap-2 z-10">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= ZOOM_MIN}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-5 w-5" />
          </button>
          <span className="min-w-[54px] text-center font-mono text-xs font-medium tabular-nums text-white/90">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= ZOOM_MAX}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-5 w-5" />
          </button>
          {scale > 1 ? (
            <button
              type="button"
              onClick={resetTransform}
              className="flex h-11 px-3 items-center gap-1.5 rounded-full bg-white/15 text-xs font-medium text-white hover:bg-white/25 transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          ) : null}
        </div>
        <p className="text-[11px] text-white/55">
          Double-tap or pinch to zoom
        </p>
      </div>
    </div>
  );
};
