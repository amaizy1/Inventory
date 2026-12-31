import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const OWNER_EMAIL = 'amaizy1@gmail.com';
const CLOUD_NAME_RE = /^[a-z0-9_-]{2,64}$/i;
const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const PUBLIC_ID_RE = /^garment-catalogue\/[a-zA-Z0-9_-]{1,128}$/;
export const CLOUDINARY_FOLDER = 'garment-catalogue';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  if (!CLOUD_NAME_RE.test(cloudName)) return null;
  return { cloudName, apiKey, apiSecret };
}

let cachedFirebaseWebApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  const envKey = (process.env.FIREBASE_WEB_API_KEY || '').trim();
  if (envKey) return envKey;
  if (cachedFirebaseWebApiKey) return cachedFirebaseWebApiKey;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { apiKey?: unknown };
      if (typeof raw.apiKey === 'string' && raw.apiKey.trim()) {
        cachedFirebaseWebApiKey = raw.apiKey.trim();
        return cachedFirebaseWebApiKey;
      }
    } catch {
      // Ignore unreadable candidate
    }
  }
  return null;
}

export function sanitizePhotoId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!ID_RE.test(trimmed)) return null;
  return trimmed;
}

export function sanitizePublicId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!PUBLIC_ID_RE.test(trimmed)) return null;
  return trimmed;
}

export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string,
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

export function sendJson(res: ServerResponse, statusCode: number, body: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.end(JSON.stringify(body));
}

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 8 * 1024,
): Promise<Record<string, unknown> | null> {
  const maybeExpressBody = (req as { body?: unknown }).body;
  if (maybeExpressBody && typeof maybeExpressBody === 'object' && !Array.isArray(maybeExpressBody)) {
    return maybeExpressBody as Record<string, unknown>;
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const finish = (val: Record<string, unknown> | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      total += buf.length;
      if (total > maxBytes) {
        finish(null);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        finish({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          finish(parsed as Record<string, unknown>);
        } else {
          finish(null);
        }
      } catch {
        finish(null);
      }
    });
    req.on('error', () => finish(null));
  });
}

function extractBearerToken(req: IncomingMessage): string {
  const header = req.headers.authorization || '';
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

/**
 * Verifies the caller is the authenticated store owner (amaizy1@gmail.com with verified email)
 * by checking their Firebase ID token directly against Google Identity Toolkit REST.
 */
export async function verifyOwnerFirebaseRequest(req: IncomingMessage): Promise<boolean> {
  const idToken = extractBearerToken(req);
  if (!idToken || idToken.length > 4096) return false;
  const webApiKey = getFirebaseWebApiKey();
  if (!webApiKey) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: controller.signal,
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as {
      users?: Array<{ email?: unknown; emailVerified?: unknown; disabled?: unknown }>;
    };
    const user = data.users?.[0];
    if (!user || user.disabled === true) return false;
    if (user.emailVerified !== true) return false;
    if (typeof user.email !== 'string') return false;
    return user.email.trim().toLowerCase() === OWNER_EMAIL;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
