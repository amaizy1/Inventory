import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const g = globalThis as typeof globalThis & {
  __gdcRevokedTokens?: Set<string>;
};
const revokedTokens = g.__gdcRevokedTokens ?? (g.__gdcRevokedTokens = new Set<string>());

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.end(JSON.stringify(body));
}

function getConfiguredCredentials(): { username: string; password: string } | null {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!username || !password) return null;
  return { username, password };
}

function deriveSessionKey(creds: { username: string; password: string }): Buffer {
  const explicitSecret = process.env.SESSION_SECRET || '';
  if (explicitSecret.length >= 16) {
    return crypto.createHash('sha256').update(explicitSecret).digest();
  }
  return crypto
    .createHmac('sha256', creds.password)
    .update(`gdc-session:${creds.username.toLowerCase()}`)
    .digest();
}

function extractBearerToken(req: IncomingMessage): string {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

function verifySessionToken(token: string): { username: string; expiresAt: number } | null {
  if (!token || revokedTokens.has(token)) return null;
  const creds = getConfiguredCredentials();
  if (!creds) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', deriveSessionKey(creds))
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      e?: number;
    };
    if (typeof decoded.u !== 'string' || typeof decoded.e !== 'number') return null;
    if (Date.now() > decoded.e) return null;
    if (decoded.u.trim().toLowerCase() !== creds.username.toLowerCase()) return null;
    return { username: creds.username, expiresAt: decoded.e };
  } catch {
    return null;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { authenticated: false, error: 'Method not allowed' });
    return;
  }

  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    sendJson(res, 401, { authenticated: false });
    return;
  }
  sendJson(res, 200, {
    authenticated: true,
    username: session.username,
    expiresAt: session.expiresAt,
  });
}
