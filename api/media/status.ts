import type { IncomingMessage, ServerResponse } from 'node:http';
import { getCloudinaryConfig, sendJson } from './_utils.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }
  const configured = Boolean(getCloudinaryConfig());
  sendJson(res, 200, { configured });
}
