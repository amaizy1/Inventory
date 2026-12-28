export interface CompressedImageResult {
  blob: Blob;
  bytes: ArrayBuffer;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;

async function decodeImageFallback(file: File | Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement for Android WebViews / formats where createImageBitmap throws
    }
  }

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not read this image file.'));
    img.src = url;
  });

  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

export async function compressImageFile(
  file: File | Blob,
  maxDimension = MAX_DIMENSION,
): Promise<CompressedImageResult> {
  const decoded = await decodeImageFallback(file);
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

    // Fill white background for transparent PNGs converted to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Image compression failed'));
        },
        'image/jpeg',
        JPEG_QUALITY,
      );
    });

    const bytes = await blob.arrayBuffer();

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

export function getPhotoBlob(photo: {
  blob?: Blob | null;
  bytes?: ArrayBuffer | Uint8Array | null;
  mimeType?: string;
} | null | undefined): Blob | null {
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
