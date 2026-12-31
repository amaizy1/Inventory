import { firebaseAuth } from '../firebase';
import type { DesignPhoto } from '../types/catalogue';

const CLOUDINARY_UPLOAD_RE = /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i;
const CLOUDINARY_PUBLIC_ID_RE = /^garment-catalogue\/[a-zA-Z0-9_-]{1,128}$/;

let statusCache: { configured: boolean; checkedAt: number } | null = null;
const STATUS_CACHE_TTL_MS = 60_000;

export function isSafeCloudinaryUrl(url?: string | null): url is string {
  return typeof url === 'string' && CLOUDINARY_UPLOAD_RE.test(url.trim());
}

export function isValidCloudinaryPublicId(publicId?: string | null): publicId is string {
  return typeof publicId === 'string' && CLOUDINARY_PUBLIC_ID_RE.test(publicId.trim());
}

/**
 * Builds a Myntra-style auto-optimized Cloudinary delivery URL (WebP/AVIF + best quality + responsive width).
 * Leaves the stored original image 100% untouched on Cloudinary.
 */
export function getCloudinaryDeliveryUrl(url?: string | null, maxWidth?: number): string | null {
  if (!isSafeCloudinaryUrl(url)) return null;
  const clean = url.trim();
  const marker = '/image/upload/';
  const idx = clean.indexOf(marker);
  if (idx === -1) return clean;
  const prefix = clean.slice(0, idx + marker.length);
  const rest = clean.slice(idx + marker.length);
  // Don't double-insert transforms if already present
  if (/^(?:f_|q_|w_|c_|dpr_)/.test(rest)) return clean;

  const parts = ['f_auto', 'q_auto:best'];
  if (typeof maxWidth === 'number' && Number.isFinite(maxWidth) && maxWidth >= 100) {
    parts.push('c_limit', `w_${Math.min(2400, Math.round(maxWidth))}`);
  }
  return `${prefix}${parts.join(',')}/${rest}`;
}

export function hasPhotoMedia(photo?: Pick<DesignPhoto, 'blob' | 'imageUrl'> | null): boolean {
  return Boolean(photo && (photo.blob || isSafeCloudinaryUrl(photo.imageUrl)));
}

/**
 * Resolves a DesignPhoto into a real Blob (from local IndexedDB blob or remote Cloudinary CDN URL)
 * for sharing, downloading, or zip export.
 */
export async function fetchDesignPhotoBlob(
  photo?: Pick<DesignPhoto, 'blob' | 'imageUrl'> | null,
  maxWidth?: number,
): Promise<Blob | null> {
  if (!photo) return null;
  if (photo.blob) return photo.blob;
  const url = maxWidth
    ? getCloudinaryDeliveryUrl(photo.imageUrl, maxWidth)
    : isSafeCloudinaryUrl(photo.imageUrl)
      ? photo.imageUrl.trim()
      : null;
  if (!url) return null;
  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

export async function checkCloudinaryStatus(force = false): Promise<boolean> {
  if (!force && statusCache && Date.now() - statusCache.checkedAt < STATUS_CACHE_TTL_MS) {
    return statusCache.configured;
  }
  try {
    const resp = await fetch('/api/media/status', { method: 'GET', cache: 'no-store' });
    if (!resp.ok) {
      statusCache = { configured: false, checkedAt: Date.now() };
      return false;
    }
    const data = (await resp.json()) as { configured?: unknown };
    const configured = Boolean(data.configured);
    statusCache = { configured, checkedAt: Date.now() };
    return configured;
  } catch {
    statusCache = { configured: false, checkedAt: Date.now() };
    return false;
  }
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  width: number;
  height: number;
  bytes: number;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
}

export async function uploadPhotoToCloudinary(params: {
  photoId: string;
  blob: Blob;
  fileName?: string;
}): Promise<CloudinaryUploadResult> {
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('Connect owner Google account before uploading HD images.');
  }
  const idToken = await user.getIdToken();

  const signResp = await fetch('/api/media/sign-upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ photoId: params.photoId }),
  });

  const signData = (await signResp.json().catch(() => ({}))) as {
    ok?: boolean;
    cloudName?: string;
    apiKey?: string;
    timestamp?: number;
    signature?: string;
    folder?: string;
    publicId?: string;
    overwrite?: string;
    invalidate?: string;
    error?: string;
  };

  if (
    !signResp.ok ||
    !signData.ok ||
    !signData.cloudName ||
    !signData.apiKey ||
    !signData.signature ||
    !signData.timestamp ||
    !signData.folder ||
    !signData.publicId
  ) {
    throw new Error(signData.error || 'Could not sign Cloudinary upload.');
  }

  const form = new FormData();
  form.append('file', params.blob, params.fileName || `${signData.publicId}.jpg`);
  form.append('api_key', signData.apiKey);
  form.append('timestamp', String(signData.timestamp));
  form.append('signature', signData.signature);
  form.append('folder', signData.folder);
  form.append('public_id', signData.publicId);
  form.append('overwrite', signData.overwrite || 'true');
  form.append('invalidate', signData.invalidate || 'true');

  const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signData.cloudName)}/image/upload`;
  const uploadResp = await fetch(uploadUrl, {
    method: 'POST',
    body: form,
  });

  const uploaded = (await uploadResp.json().catch(() => ({}))) as {
    secure_url?: unknown;
    public_id?: unknown;
    width?: unknown;
    height?: unknown;
    bytes?: unknown;
    format?: unknown;
    error?: { message?: unknown };
  };

  if (!uploadResp.ok || typeof uploaded.secure_url !== 'string' || !isSafeCloudinaryUrl(uploaded.secure_url)) {
    const reason =
      typeof uploaded.error?.message === 'string'
        ? uploaded.error.message
        : 'Cloudinary image upload failed.';
    throw new Error(reason);
  }

  const publicId =
    typeof uploaded.public_id === 'string' && isValidCloudinaryPublicId(uploaded.public_id)
      ? uploaded.public_id
      : `${signData.folder}/${signData.publicId}`;

  const rawFormat = typeof uploaded.format === 'string' ? uploaded.format.toLowerCase() : '';
  const mimeType: 'image/jpeg' | 'image/webp' | 'image/png' =
    rawFormat === 'png' ? 'image/png' : rawFormat === 'webp' ? 'image/webp' : 'image/jpeg';

  return {
    secureUrl: uploaded.secure_url,
    publicId,
    width: typeof uploaded.width === 'number' && Number.isFinite(uploaded.width) ? Math.round(uploaded.width) : 0,
    height: typeof uploaded.height === 'number' && Number.isFinite(uploaded.height) ? Math.round(uploaded.height) : 0,
    bytes: typeof uploaded.bytes === 'number' && Number.isFinite(uploaded.bytes) ? Math.round(uploaded.bytes) : params.blob.size,
    mimeType,
  };
}

export async function deletePhotoFromCloudinary(publicId?: string | null): Promise<void> {
  if (!isValidCloudinaryPublicId(publicId)) return;
  const user = firebaseAuth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/media/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ publicId }),
    });
  } catch {
    // Non-fatal cleanup
  }
}
