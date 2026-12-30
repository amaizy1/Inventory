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

function extractBearerToken(req: IncomingMessage): string {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const token = extractBearerToken(req);
  if (token) {
    revokedTokens.add(token);
    if (revokedTokens.size > 5000) {
      revokedTokens.clear();
    }
  }
  sendJson(res, 200, { ok: true });
}
