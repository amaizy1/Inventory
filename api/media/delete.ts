import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getCloudinaryConfig,
  readJsonBody,
  sanitizePublicId,
  sendJson,
  signCloudinaryParams,
  verifyOwnerFirebaseRequest,
} from './_utils.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const cfg = getCloudinaryConfig();
  if (!cfg) {
    sendJson(res, 503, { ok: false, configured: false, error: 'Cloudinary is not configured.' });
    return;
  }

  const isOwner = await verifyOwnerFirebaseRequest(req);
  if (!isOwner) {
    sendJson(res, 401, { ok: false, error: 'Owner Google sign-in required.' });
    return;
  }

  const body = await readJsonBody(req);
  const publicId = sanitizePublicId(body?.publicId);
  if (!publicId) {
    sendJson(res, 400, { ok: false, error: 'Invalid Cloudinary public ID.' });
    return;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ invalidate: 'true', public_id: publicId, timestamp }, cfg.apiSecret);

  const form = new URLSearchParams();
  form.set('public_id', publicId);
  form.set('invalidate', 'true');
  form.set('timestamp', String(timestamp));
  form.set('api_key', cfg.apiKey);
  form.set('signature', signature);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/destroy`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => ({}))) as { result?: unknown };
    if (!resp.ok) {
      sendJson(res, 502, { ok: false, error: 'Cloudinary delete request failed.' });
      return;
    }
    sendJson(res, 200, { ok: true, result: typeof payload.result === 'string' ? payload.result : 'ok' });
  } catch {
    sendJson(res, 502, { ok: false, error: 'Could not reach Cloudinary.' });
  } finally {
    clearTimeout(timer);
  }
}
