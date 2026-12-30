import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_BODY_BYTES = 16 * 1024;

interface AttemptRecord {
  count: number;
  lockedUntil: number;
}

const g = globalThis as typeof globalThis & {
  __gdcIpAttempts?: Map<string, AttemptRecord>;
};
const ipAttempts = g.__gdcIpAttempts ?? (g.__gdcIpAttempts = new Map<string, AttemptRecord>());

interface NodeReq extends IncomingMessage {
  body?: unknown;
}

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

function safeEqualText(a: string, b: string): boolean {
  const salt = crypto.randomBytes(16);
  const hashA = crypto.scryptSync(a, salt, 32);
  const hashB = crypto.scryptSync(b, salt, 32);
  return crypto.timingSafeEqual(hashA, hashB);
}

function getLockDurationMs(failedAttempts: number): number {
  if (failedAttempts >= 10) return 10 * 60 * 1000;
  if (failedAttempts >= 8) return 2 * 60 * 1000;
  if (failedAttempts >= 5) return 30 * 1000;
  return 0;
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function signSessionToken(creds: { username: string; password: string }): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ u: creds.username, e: expiresAt, n: nonce }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', deriveSessionKey(creds))
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

async function readJsonBody(req: NodeReq): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString('utf8')) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  return await new Promise<Record<string, unknown> | null>((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const finish = (val: Record<string, unknown> | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        finish(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) {
          finish(null);
          return;
        }
        const parsed = JSON.parse(raw) as unknown;
        finish(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        finish(null);
      }
    });
    req.on('error', () => finish(null));
  });
}

export default async function handler(req: NodeReq, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const creds = getConfiguredCredentials();
  if (!creds) {
    sendJson(res, 503, {
      ok: false,
      configured: false,
      error:
        'Owner login is not configured yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in Vercel Environment Variables and redeploy.',
    });
    return;
  }

  const ip = getClientIp(req);
  const now = Date.now();
  const record = ipAttempts.get(ip) ?? { count: 0, lockedUntil: 0 };
  if (record.lockedUntil > now) {
    sendJson(res, 429, {
      ok: false,
      lockedUntil: record.lockedUntil,
      error: `Too many failed attempts. Try again in ${Math.ceil((record.lockedUntil - now) / 1000)}s.`,
    });
    return;
  }

  const body = await readJsonBody(req);
  const inputUser = typeof body?.username === 'string' ? body.username.trim() : '';
  const inputPass = typeof body?.password === 'string' ? body.password : '';
  if (!inputUser || !inputPass || inputUser.length > 64 || inputPass.length > 256) {
    sendJson(res, 400, { ok: false, error: 'Enter a valid username and password.' });
    return;
  }

  const userOk = safeEqualText(inputUser.toLowerCase(), creds.username.toLowerCase());
  const passOk = safeEqualText(inputPass, creds.password);

  if (!userOk || !passOk) {
    const nextCount = record.count + 1;
    const lockMs = getLockDurationMs(nextCount);
    const lockedUntil = lockMs > 0 ? now + lockMs : 0;
    ipAttempts.set(ip, { count: nextCount, lockedUntil });
    if (ipAttempts.size > 5000) {
      ipAttempts.clear();
    }
    if (lockedUntil > 0) {
      sendJson(res, 429, {
        ok: false,
        lockedUntil,
        error: `Too many failed attempts. Locked for ${Math.ceil(lockMs / 1000)}s.`,
      });
      return;
    }
    const left = Math.max(0, 5 - nextCount);
    sendJson(res, 401, {
      ok: false,
      error: `Invalid username or password.${left > 0 ? ` (${left} attempts left)` : ''}`,
    });
    return;
  }

  ipAttempts.delete(ip);
  const { token, expiresAt } = signSessionToken(creds);
  sendJson(res, 200, { ok: true, token, username: creds.username, expiresAt });
}
