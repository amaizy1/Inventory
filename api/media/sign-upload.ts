import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CLOUDINARY_FOLDER,
  getCloudinaryConfig,
  readJsonBody,
  sanitizePhotoId,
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
    sendJson(res, 503, {
      ok: false,
      configured: false,
      error: 'Cloudinary is not configured on the server yet.',
    });
    return;
  }

  const isOwner = await verifyOwnerFirebaseRequest(req);
  if (!isOwner) {
    sendJson(res, 401, {
      ok: false,
      error: 'Owner Google sign-in required to upload product images.',
    });
    return;
  }

  const body = await readJsonBody(req);
  const photoId = sanitizePhotoId(body?.photoId);
  if (!photoId) {
    sendJson(res, 400, { ok: false, error: 'Invalid photo ID.' });
    return;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign: Record<string, string | number> = {
    folder: CLOUDINARY_FOLDER,
    invalidate: 'true',
    overwrite: 'true',
    public_id: photoId,
    timestamp,
  };
  const signature = signCloudinaryParams(paramsToSign, cfg.apiSecret);

  sendJson(res, 200, {
    ok: true,
    cloudName: cfg.cloudName,
    apiKey: cfg.apiKey,
    timestamp,
    signature,
    folder: CLOUDINARY_FOLDER,
    publicId: photoId,
    overwrite: 'true',
    invalidate: 'true',
  });
}
