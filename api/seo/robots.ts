import type { IncomingMessage, ServerResponse } from 'node:http';

const HOST_RE = /^[a-zA-Z0-9.:-]+$/;

function resolveOrigin(req: IncomingMessage): string {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const fwdHost = req.headers['x-forwarded-host'];
  const rawHost =
    (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost) || req.headers.host || '';
  const cleanHost = rawHost.split(',')[0].trim();

  if (cleanHost && HOST_RE.test(cleanHost)) {
    const fwdProto = req.headers['x-forwarded-proto'];
    const rawProto = (Array.isArray(fwdProto) ? fwdProto[0] : fwdProto) || '';
    const isLocal = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1');
    const proto = rawProto.split(',')[0].trim() === 'http' || isLocal ? 'http' : 'https';
    return `${proto}://${cleanHost}`;
  }
  if (/^https?:\/\//i.test(envAppUrl)) return envAppUrl;
  return 'https://inventory-swart-xi.vercel.app';
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method not allowed');
    return;
  }

  const origin = resolveOrigin(req);
  const body = [
    'User-agent: *',
    'Allow: /',
    'Allow: /p/',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.end(body);
}
