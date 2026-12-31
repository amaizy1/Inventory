export interface CompressedImageResult {
  blob: Blob;
  bytes: ArrayBuffer;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

// Tuned for sharp, crisp mobile garment photos while keeping saving & offline storage fast
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.9;
const STEP_TIMEOUT_MS = 4500;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function decodeImageFast(file: File | Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  // Fast path: HTMLImageElement with ObjectURL is the most reliable & fastest across Android WebViews/Chrome
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not load image file.'));
        img.src = url;
      }),
      STEP_TIMEOUT_MS,
      'Image load',
    );
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
  }

  // Secondary fallback: createImageBitmap
  if (typeof createImageBitmap === 'function') {
    const bitmap = await withTimeout(createImageBitmap(file), STEP_TIMEOUT_MS, 'Image decode');
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  throw new Error('Could not decode this photo format. Try a JPEG or PNG photo.');
}

export async function compressImageFile(
  file: File | Blob,
  maxDimension = MAX_DIMENSION,
): Promise<CompressedImageResult> {
  // Fast skip: if already crisp JPEG/WebP/PNG under 350 KB, store raw bytes directly with zero re-encoding loss
  const isSmallWebImage =
    file.size > 0 &&
    file.size <= 350 * 1024 &&
    (file.type === 'image/jpeg' || file.type === 'image/webp' || file.type === 'image/png');

  if (isSmallWebImage) {
    try {
      const directBytes = await file.arrayBuffer();
      const mimeType = file.type || 'image/jpeg';
      return {
        blob: new Blob([directBytes], { type: mimeType }),
        bytes: directBytes,
        mimeType,
        width: 0,
        height: 0,
        sizeBytes: directBytes.byteLength,
      };
    } catch {
      // Fall through to canvas compression
    }
  }

  const decoded = await decodeImageFast(file);
  try {
    let targetW = decoded.width;
    let targetH = decoded.height;

    if (targetW > maxDimension || targetH > maxDimension) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH * maxDimension) / targetW);
        targetW = maxDimension;
      } else {
        targetW = Math.round((targetW * maxDimension) / targetH);
        targetH = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

    // Try fast toBlob with timeout; fallback synchronously to toDataURL (never hangs on Android!)
    let bytes: ArrayBuffer;
    let blob: Blob;
    try {
      blob = await withTimeout(
        new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (result) => {
              if (result) resolve(result);
              else reject(new Error('toBlob returned null'));
            },
            'image/jpeg',
            JPEG_QUALITY,
          );
        }),
        2500,
        'Image encode',
      );
      bytes = await blob.arrayBuffer();
    } catch {
      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      const u8 = dataUrlToUint8Array(dataUrl);
      bytes = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
      blob = new Blob([bytes], { type: 'image/jpeg' });
    }

    return {
      blob,
      bytes,
      mimeType: 'image/jpeg',
      width: canvas.width,
      height: canvas.height,
      sizeBytes: bytes.byteLength,
    };
  } finally {
    decoded.cleanup();
  }
}

export function formatWatermarkCode(code: string): string {
  const clean = code.trim();
  if (!clean) return '';
  if (/^f-/i.test(clean)) {
    return `f-${clean.slice(2).trim()}`;
  }
  return `f-${clean}`;
}

/**
 * Generates a unique 6-digit f-XXXXXX photo code separate from the internal Design Number.
 */
export function generateUniqueShareCode(
  existingShareCodes: Set<string>,
  avoidDesignNumbers?: Set<string>,
): string {
  for (let attempt = 0; attempt < 500; attempt++) {
    const num = Math.floor(100000 + Math.random() * 900000);
    const digits = String(num);
    const candidate = `f-${digits}`;
    const lowerCandidate = candidate.toLowerCase();
    if (existingShareCodes.has(lowerCandidate)) continue;
    if (avoidDesignNumbers && (avoidDesignNumbers.has(digits) || avoidDesignNumbers.has(lowerCandidate))) {
      continue;
    }
    existingShareCodes.add(lowerCandidate);
    return candidate;
  }
  // Extremely unlikely fallback with timestamp tail
  const fallback = `f-${String(Date.now()).slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
  existingShareCodes.add(fallback.toLowerCase());
  return fallback;
}

/**
 * Stamps a clean PNG-style unique code (e.g. "f-482913") with NO background box
 * onto the bottom-left corner of the image pixels (white text with subtle dark
 * outline + soft shadow so it stays readable on both white and dark fabrics).
 */
export async function stampDesignNumberOnImage(
  source: CompressedImageResult | Blob | File,
  shareCode: string,
  options?: { mimeType?: string; quality?: number },
): Promise<CompressedImageResult> {
  const label = formatWatermarkCode(shareCode);
  const inputBlob =
    source instanceof Blob ? source : source.blob;
  const preferredMime =
    options?.mimeType === 'image/png' || options?.mimeType === 'image/webp' || options?.mimeType === 'image/jpeg'
      ? options.mimeType
      : 'image/jpeg';
  const quality = options?.quality ?? 0.94;

  if (!label) {
    if (!(source instanceof Blob)) return source;
    const raw = await source.arrayBuffer();
    return {
      blob: new Blob([raw], { type: source.type || 'image/jpeg' }),
      bytes: raw,
      mimeType: source.type || 'image/jpeg',
      width: 0,
      height: 0,
      sizeBytes: raw.byteLength,
    };
  }

  const decoded = await decodeImageFast(inputBlob);
  try {
    const w = Math.max(1, decoded.width);
    const h = Math.max(1, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, w, h);

    // Proportional transparent PNG-style text at bottom-left corner (no background box)
    const minDim = Math.min(w, h);
    let fontSize = Math.max(16, Math.min(44, Math.round(minDim * 0.04)));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;

    // Shrink font slightly if the code string is unusually long
    const maxTextWidth = w * 0.65;
    let textWidth = ctx.measureText(label).width;
    while (textWidth > maxTextWidth && fontSize > 12) {
      fontSize -= 2;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
      textWidth = ctx.measureText(label).width;
    }

    const marginX = Math.max(10, Math.round(minDim * 0.028));
    const marginY = Math.max(10, Math.round(minDim * 0.026));
    const tx = marginX;
    const ty = h - marginY;

    ctx.save();
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    // Subtle soft shadow + crisp thin dark outline for readability on light & dark photos
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(3, Math.round(fontSize * 0.22));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;

    ctx.lineWidth = Math.max(2.5, Math.round(fontSize * 0.14));
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeText(label, tx, ty);

    // Clean white foreground text with no box behind it
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, tx, ty);
    ctx.restore();

    let bytes: ArrayBuffer;
    let blob: Blob;
    try {
      blob = await withTimeout(
        new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (res) => {
              if (res) resolve(res);
              else reject(new Error('toBlob returned null'));
            },
            preferredMime,
            preferredMime === 'image/png' ? undefined : quality,
          );
        }),
        4500,
        'Watermark encode',
      );
      bytes = await blob.arrayBuffer();
    } catch {
      const dataUrl = canvas.toDataURL(
        preferredMime,
        preferredMime === 'image/png' ? undefined : quality,
      );
      const u8 = dataUrlToUint8Array(dataUrl);
      bytes = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
      blob = new Blob([bytes], { type: preferredMime });
    }

    return {
      blob,
      bytes,
      mimeType: blob.type || preferredMime,
      width: w,
      height: h,
      sizeBytes: bytes.byteLength,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Returns a Blob guaranteed to carry the bottom-left unique f- code stamp
 * without double-stamping photos that were already watermarked with this exact code.
 */
export async function ensureWatermarkedBlob(
  photo: { blob?: Blob | null; bytes?: ArrayBuffer | Uint8Array | null; mimeType?: string; watermarkedCode?: string },
  shareCode: string,
): Promise<Blob | null> {
  const baseBlob = getPhotoBlob(photo);
  if (!baseBlob) return null;
  const formatted = formatWatermarkCode(shareCode);
  if (!formatted) return baseBlob;
  if (
    photo.watermarkedCode &&
    photo.watermarkedCode.trim().toLowerCase() === formatted.toLowerCase()
  ) {
    return baseBlob;
  }
  try {
    const stamped = await stampDesignNumberOnImage(baseBlob, formatted);
    return stamped.blob;
  } catch {
    return baseBlob;
  }
}

export function getOriginalPhotoBlob(
  photo:
    | {
        originalBytes?: ArrayBuffer | Uint8Array | null;
        originalMimeType?: string;
        blob?: Blob | null;
        bytes?: ArrayBuffer | Uint8Array | null;
        mimeType?: string;
      }
    | null
    | undefined,
): { blob: Blob; mimeType: string; isOriginal: boolean } | null {
  if (!photo) return null;
  if (photo.originalBytes) {
    try {
      const view =
        photo.originalBytes instanceof ArrayBuffer
          ? new Uint8Array(photo.originalBytes)
          : new Uint8Array(
              photo.originalBytes.buffer,
              photo.originalBytes.byteOffset,
              photo.originalBytes.byteLength,
            );
      if (view.byteLength > 0) {
        const copy = new Uint8Array(view.byteLength);
        copy.set(view);
        const mimeType = photo.originalMimeType || photo.mimeType || 'image/jpeg';
        return { blob: new Blob([copy], { type: mimeType }), mimeType, isOriginal: true };
      }
    } catch {
      // Fallback to standard gallery copy
    }
  }
  const fallback = getPhotoBlob(photo);
  if (!fallback) return null;
  return { blob: fallback, mimeType: photo.mimeType || fallback.type || 'image/jpeg', isOriginal: false };
}

export function getExtensionForMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower === 'image/png') return 'png';
  if (lower === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * Prepares the highest-resolution uncropped image File for sharing via Android Native Share Sheet / WhatsApp.
 * When includeStamp is true, stamps the transparent Print Number at original dimensions and high quality.
 */
export async function getShareReadyPhotoFile(
  photo: {
    originalBytes?: ArrayBuffer | Uint8Array | null;
    originalMimeType?: string;
    originalWidth?: number;
    originalHeight?: number;
    blob?: Blob | null;
    bytes?: ArrayBuffer | Uint8Array | null;
    mimeType?: string;
    watermarkedCode?: string;
    width?: number;
    height?: number;
  },
  shareCode: string,
  baseName: string,
  includeStamp = true,
): Promise<{ file: File; blob: Blob; width: number; height: number; mimeType: string; isOriginal: boolean } | null> {
  const source = getOriginalPhotoBlob(photo);
  if (!source) return null;

  const formattedCode = formatWatermarkCode(shareCode);
  let outputBlob = source.blob;
  let outputMime = source.mimeType;
  let outW = source.isOriginal ? (photo.originalWidth || photo.width || 0) : (photo.width || 0);
  let outH = source.isOriginal ? (photo.originalHeight || photo.height || 0) : (photo.height || 0);

  if (includeStamp && formattedCode) {
    // Only stamp if we have the unstamped original, or if the gallery copy lacks this stamp
    const alreadyStampedWithSame =
      !source.isOriginal &&
      Boolean(photo.watermarkedCode) &&
      photo.watermarkedCode!.trim().toLowerCase() === formattedCode.toLowerCase();
    if (!alreadyStampedWithSame) {
      try {
        const stamped = await stampDesignNumberOnImage(source.blob, formattedCode, {
          mimeType: source.mimeType,
          quality: 0.95,
        });
        outputBlob = stamped.blob;
        outputMime = stamped.mimeType;
        outW = stamped.width || outW;
        outH = stamped.height || outH;
      } catch {
        // Preserve original file if canvas re-encoding fails
      }
    }
  }

  const ext = getExtensionForMime(outputMime);
  const safeBase = baseName.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'garment';
  const fileName = `${safeBase}.${ext}`;
  const file = new File([outputBlob], fileName, { type: outputMime });
  return { file, blob: outputBlob, width: outW, height: outH, mimeType: outputMime, isOriginal: source.isOriginal };
}

export function getPhotoBlob(
  photo:
    | {
        blob?: Blob | null;
        bytes?: ArrayBuffer | Uint8Array | null;
        mimeType?: string;
      }
    | null
    | undefined,
): Blob | null {
  if (!photo) return null;
  if (photo.bytes) {
    try {
      const view =
        photo.bytes instanceof ArrayBuffer
          ? new Uint8Array(photo.bytes)
          : new Uint8Array(photo.bytes.buffer, photo.bytes.byteOffset, photo.bytes.byteLength);
      if (view.byteLength > 0) {
        const copy = new Uint8Array(view.byteLength);
        copy.set(view);
        return new Blob([copy], { type: photo.mimeType || 'image/jpeg' });
      }
    } catch {
      // Fall back to legacy blob
    }
  }
  if (photo.blob instanceof Blob && photo.blob.size > 0) {
    return photo.blob;
  }
  return null;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert image to base64'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl);
  return response.blob();
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'AED', symbol: 'AED ', label: 'AED' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
] as const;

export function getCurrencySymbol(currencyCode?: string): string {
  const match = CURRENCY_OPTIONS.find((c) => c.code === (currencyCode || 'INR').toUpperCase());
  return match?.symbol ?? '₹';
}

export function formatCurrencyPrice(
  price: number | undefined | null,
  currencyCode = 'INR',
): string | null {
  if (price === undefined || price === null || Number.isNaN(price) || price <= 0) return null;
  const code = (currencyCode || 'INR').toUpperCase();
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const formatted = Number.isInteger(price)
    ? price.toLocaleString(locale)
    : price.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${getCurrencySymbol(code)}${formatted}`;
}

export function formatPrice(price: number | undefined | null): string | null {
  return formatCurrencyPrice(price, 'INR');
}

export function parsePriceInput(raw: string): number | undefined {
  const cleaned = raw.replace(/[^0-9.]/g, '').trim();
  if (!cleaned) return undefined;
  const val = parseFloat(cleaned);
  if (Number.isNaN(val) || val < 0) return undefined;
  return val;
}

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
