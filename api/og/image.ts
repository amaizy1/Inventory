import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface FirestoreProjectConfig {
  projectId: string;
  databaseId: string;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const DATA_URL_RE = /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=\r\n]+)$/;
const CLOUDINARY_UPLOAD_RE = /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i;

function getCloudinaryOgUrl(raw: string, maxWidth = 1200): string | null {
  const clean = raw.trim();
  if (!CLOUDINARY_UPLOAD_RE.test(clean)) return null;
  const marker = '/image/upload/';
  const idx = clean.indexOf(marker);
  if (idx === -1) return null;
  const prefix = clean.slice(0, idx + marker.length);
  const rest = clean.slice(idx + marker.length);
  if (/^(?:f_|q_|w_|c_|dpr_)/.test(rest)) return clean;
  return `${prefix}f_auto,q_auto:best,c_limit,w_${maxWidth}/${rest}`;
}

function redirectToCloudinary(res: ServerResponse, rawUrl: string): boolean {
  const safeUrl = getCloudinaryOgUrl(rawUrl, 1200);
  if (!safeUrl) return false;
  res.statusCode = 302;
  res.setHeader('Location', safeUrl);
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end();
  return true;
}

let cachedConfig: FirestoreProjectConfig | null = null;

function getFirestoreConfig(): FirestoreProjectConfig | null {
  const envProject = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const envDb = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  if (envProject && envDb) {
    return { projectId: envProject, databaseId: envDb };
  }
  if (cachedConfig) return cachedConfig;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        projectId?: unknown;
        firestoreDatabaseId?: unknown;
      };
      const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
      const databaseId =
        typeof raw.firestoreDatabaseId === 'string' ? raw.firestoreDatabaseId.trim() : '';
      if (projectId && databaseId && ID_RE.test(projectId) && ID_RE.test(databaseId)) {
        cachedConfig = { projectId, databaseId };
        return cachedConfig;
      }
    } catch {
      // Ignore unreadable config candidate
    }
  }
  return null;
}

function getStringField(fields: Record<string, unknown> | undefined, key: string): string {
  const entry = fields?.[key] as { stringValue?: unknown } | undefined;
  return typeof entry?.stringValue === 'string' ? entry.stringValue : '';
}

function getFirstArrayString(fields: Record<string, unknown> | undefined, key: string): string {
  const entry = fields?.[key] as
    | { arrayValue?: { values?: Array<{ stringValue?: unknown }> } }
    | undefined;
  const first = entry?.arrayValue?.values?.[0];
  return typeof first?.stringValue === 'string' ? first.stringValue : '';
}

async function fetchPublicDoc(
  cfg: FirestoreProjectConfig,
  docPath: string,
): Promise<{ fields?: Record<string, unknown> } | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${docPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    return (await resp.json()) as { fields?: Record<string, unknown> };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function sendFallbackIcon(res: ServerResponse): void {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'pwa-512x512.png'),
    path.resolve(process.cwd(), 'dist', 'pwa-512x512.png'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const buf = fs.readFileSync(filePath);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(buf);
      return;
    } catch {
      // Try next candidate
    }
  }
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end('Image not found');
}

function sendDataUrlImage(res: ServerResponse, dataUrl: string): boolean {
  const match = DATA_URL_RE.exec(dataUrl);
  if (!match) return false;
  const mimeType = match[1];
  const base64Clean = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(base64Clean, 'base64');
  if (buf.length < 16 || buf.length > 1_200_000) return false;

  res.statusCode = 200;
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buf);
  return true;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method not allowed');
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawVariantId = (reqUrl.searchParams.get('v') || '').trim();
  const rawPhotoId = (reqUrl.searchParams.get('p') || '').trim();

  const variantId = ID_RE.test(rawVariantId) ? rawVariantId : '';
  const photoId = ID_RE.test(rawPhotoId) ? rawPhotoId : '';

  const cfg = getFirestoreConfig();
  if (!cfg || (!variantId && !photoId)) {
    sendFallbackIcon(res);
    return;
  }

  // 1. Direct full-resolution photo lookup (if photoId passed)
  if (photoId) {
    const photoDoc = await fetchPublicDoc(cfg, `catalogue_photos/${encodeURIComponent(photoId)}`);
    const cloudUrl = getStringField(photoDoc?.fields, 'imageUrl');
    if (cloudUrl && redirectToCloudinary(res, cloudUrl)) return;
    const dataUrl = getStringField(photoDoc?.fields, 'dataUrl');
    if (dataUrl && sendDataUrlImage(res, dataUrl)) return;
  }

  // 2. Variant lookup -> first full photo -> fallback to coverImageUrl / coverThumbDataUrl
  if (variantId) {
    const variantDoc = await fetchPublicDoc(
      cfg,
      `catalogue_variants/${encodeURIComponent(variantId)}`,
    );
    const firstPhotoId = getFirstArrayString(variantDoc?.fields, 'photoIds');
    if (firstPhotoId && ID_RE.test(firstPhotoId) && firstPhotoId !== photoId) {
      const photoDoc = await fetchPublicDoc(
        cfg,
        `catalogue_photos/${encodeURIComponent(firstPhotoId)}`,
      );
      const cloudUrl = getStringField(photoDoc?.fields, 'imageUrl');
      if (cloudUrl && redirectToCloudinary(res, cloudUrl)) return;
      const dataUrl = getStringField(photoDoc?.fields, 'dataUrl');
      if (dataUrl && sendDataUrlImage(res, dataUrl)) return;
    }
    const coverImageUrl = getStringField(variantDoc?.fields, 'coverImageUrl');
    if (coverImageUrl && redirectToCloudinary(res, coverImageUrl)) return;
    const thumbDataUrl = getStringField(variantDoc?.fields, 'coverThumbDataUrl');
    if (thumbDataUrl && sendDataUrlImage(res, thumbDataUrl)) return;
  }

  sendFallbackIcon(res);
}
