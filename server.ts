import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import ogImageHandler from './api/og/image.ts';
import ogShareHandler from './api/og/share.ts';
import sitemapHandler from './api/seo/sitemap.ts';
import robotsHandler from './api/seo/robots.ts';
import mediaStatusHandler from './api/media/status.ts';
import mediaSignUploadHandler from './api/media/sign-upload.ts';
import mediaDeleteHandler from './api/media/delete.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

// In-memory revocation set & IP rate-limit tracker
const revokedTokens = new Set<string>();
const ipAttempts = new Map<string, { count: number; lockedUntil: number }>();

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

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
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

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '16kb' }));

  // Public auth readiness check (never reveals credentials)
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const configured = Boolean(getConfiguredCredentials());
    res.json({ configured });
  });

  // Server-verified owner login (no public signup allowed)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const creds = getConfiguredCredentials();
    if (!creds) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'Owner login is not configured yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in Secrets.',
      });
      return;
    }

    const ip = getClientIp(req);
    const now = Date.now();
    const record = ipAttempts.get(ip) ?? { count: 0, lockedUntil: 0 };
    if (record.lockedUntil > now) {
      res.status(429).json({
        ok: false,
        lockedUntil: record.lockedUntil,
        error: `Too many failed attempts. Try again in ${Math.ceil((record.lockedUntil - now) / 1000)}s.`,
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const inputUser = typeof body?.username === 'string' ? body.username.trim() : '';
    const inputPass = typeof body?.password === 'string' ? body.password : '';
    if (!inputUser || !inputPass || inputUser.length > 64 || inputPass.length > 256) {
      res.status(400).json({ ok: false, error: 'Enter a valid username and password.' });
      return;
    }

    const userOk = safeEqualText(inputUser.toLowerCase(), creds.username.toLowerCase());
    const passOk = safeEqualText(inputPass, creds.password);

    if (!userOk || !passOk) {
      const nextCount = record.count + 1;
      const lockMs = getLockDurationMs(nextCount);
      const lockedUntil = lockMs > 0 ? now + lockMs : 0;
      ipAttempts.set(ip, { count: nextCount, lockedUntil });
      if (lockedUntil > 0) {
        res.status(429).json({
          ok: false,
          lockedUntil,
          error: `Too many failed attempts. Locked for ${Math.ceil(lockMs / 1000)}s.`,
        });
        return;
      }
      const left = Math.max(0, 5 - nextCount);
      res.status(401).json({
        ok: false,
        error: `Invalid username or password.${left > 0 ? ` (${left} attempts left)` : ''}`,
      });
      return;
    }

    ipAttempts.delete(ip);
    const { token, expiresAt } = signSessionToken(creds);
    res.json({ ok: true, token, username: creds.username, expiresAt });
  });

  // Verify Bearer session token
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: session.username, expiresAt: session.expiresAt });
  });

  // Server-side logout (revokes token immediately)
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      revokedTokens.add(token);
      if (revokedTokens.size > 5000) {
        revokedTokens.clear();
      }
    }
    res.json({ ok: true });
  });

  // Public OpenGraph product photo & social preview endpoints (read-only)
  app.get('/api/og/image', (req: Request, res: Response) => {
    void ogImageHandler(req, res);
  });
  app.get('/api/og/share', (req: Request, res: Response) => {
    void ogShareHandler(req, res);
  });
  // Cloudinary media storage endpoints (signing & delete strictly require verified owner Google sign-in)
  app.get('/api/media/status', (req: Request, res: Response) => {
    mediaStatusHandler(req, res);
  });
  app.post('/api/media/sign-upload', (req: Request, res: Response) => {
    void mediaSignUploadHandler(req, res);
  });
  app.post('/api/media/delete', (req: Request, res: Response) => {
    void mediaDeleteHandler(req, res);
  });
  app.get('/share', (req: Request, res: Response) => {
    void ogShareHandler(req, res);
  });
  // Public SEO sitemap & robots endpoints
  app.get('/sitemap.xml', (req: Request, res: Response) => {
    void sitemapHandler(req, res);
  });
  app.get('/robots.txt', (req: Request, res: Response) => {
    robotsHandler(req, res);
  });

  app.get('/p/:code', (req: Request, res: Response) => {
    const code = typeof req.params.code === 'string' ? req.params.code : '';
    req.url = `/api/og/share?code=${encodeURIComponent(code)}`;
    void ogShareHandler(req, res);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(500).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
