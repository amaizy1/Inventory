import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface FirestoreProjectConfig {
  projectId: string;
  databaseId: string;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const CODE_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const HOST_RE = /^[a-zA-Z0-9.:-]+$/;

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
      // Ignore unreadable candidate
    }
  }
  return null;
}

function getStringField(fields: Record<string, unknown> | undefined, key: string): string {
  const entry = fields?.[key] as { stringValue?: unknown } | undefined;
  return typeof entry?.stringValue === 'string' ? entry.stringValue : '';
}

function getNumberField(fields: Record<string, unknown> | undefined, key: string): number {
  const entry = fields?.[key] as { integerValue?: unknown; doubleValue?: unknown } | undefined;
  if (typeof entry?.doubleValue === 'number' && Number.isFinite(entry.doubleValue)) {
    return entry.doubleValue;
  }
  if (typeof entry?.integerValue === 'string') {
    const parsed = Number(entry.integerValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof entry?.integerValue === 'number' && Number.isFinite(entry.integerValue)) {
    return entry.integerValue;
  }
  return 0;
}

function getFirstArrayString(fields: Record<string, unknown> | undefined, key: string): string {
  const entry = fields?.[key] as
    | { arrayValue?: { values?: Array<{ stringValue?: unknown }> } }
    | undefined;
  const first = entry?.arrayValue?.values?.[0];
  return typeof first?.stringValue === 'string' ? first.stringValue : '';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPrice(amount: number, currency: string): string {
  if (!amount || amount <= 0) return '';
  const code = (currency || 'INR').toUpperCase();
  const sym = code === 'INR' ? '₹' : code === 'USD' ? '$' : code === 'EUR' ? '€' : `${code} `;
  return `${sym}${amount.toLocaleString('en-IN')}`;
}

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

async function fetchPublicDoc(
  cfg: FirestoreProjectConfig,
  docPath: string,
): Promise<{ name?: string; fields?: Record<string, unknown> } | null> {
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
    return (await resp.json()) as { name?: string; fields?: Record<string, unknown> };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function findVariantByField(
  cfg: FirestoreProjectConfig,
  fieldPath: 'shareCode' | 'designNumber',
  value: string,
): Promise<{ id: string; fields: Record<string, unknown> } | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents:runQuery`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'catalogue_variants' }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: value },
            },
          },
          limit: 1,
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;
    const doc = rows?.[0]?.document;
    if (!doc?.fields || !doc.name) return null;
    const parts = doc.name.split('/');
    const docId = parts[parts.length - 1] || '';
    if (!ID_RE.test(docId)) return null;
    return { id: docId, fields: doc.fields };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method not allowed');
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const pathMatch = /^\/p\/([^/?#]+)$/i.exec(reqUrl.pathname);
  const rawCode = (reqUrl.searchParams.get('code') || (pathMatch ? decodeURIComponent(pathMatch[1]) : '')).trim();
  const rawVariantId = (reqUrl.searchParams.get('v') || '').trim();
  const rawPhotoId = (reqUrl.searchParams.get('p') || '').trim();

  const shortCode = CODE_RE.test(rawCode) ? rawCode : '';
  let variantId = ID_RE.test(rawVariantId) ? rawVariantId : '';
  const photoId = ID_RE.test(rawPhotoId) ? rawPhotoId : '';

  const origin = resolveOrigin(req);
  const cfg = getFirestoreConfig();

  let businessName = 'Garment Design Catalogue';
  let currency = 'INR';
  let productName = 'Garment Design Catalogue';
  let printCode = shortCode ? shortCode.toUpperCase() : '';
  let colorName = '';
  let price = 0;
  let description =
    'Browse live garment designs, view full-resolution photos, pick color & size, and order directly or on WhatsApp.';
  let imageUrl = `${origin}/pwa-512x512.png`;
  let imageMime = 'image/png';
  let imageWidth = 512;
  let imageHeight = 512;
  let resolvedPhotoId = photoId;

  if (cfg) {
    const storePromise = fetchPublicDoc(cfg, 'store/public_config');

    let resolvedVariant: { id: string; fields: Record<string, unknown> } | null = null;
    if (variantId) {
      const vDoc = await fetchPublicDoc(cfg, `catalogue_variants/${encodeURIComponent(variantId)}`);
      if (vDoc?.fields) resolvedVariant = { id: variantId, fields: vDoc.fields };
    }
    if (!resolvedVariant && shortCode) {
      const lower = shortCode.toLowerCase();
      const upper = shortCode.toUpperCase();
      const candidates = Array.from(new Set([lower, upper, shortCode]));
      for (const candidate of candidates) {
        resolvedVariant = await findVariantByField(cfg, 'shareCode', candidate);
        if (resolvedVariant) break;
      }
      if (!resolvedVariant) {
        for (const candidate of candidates) {
          resolvedVariant = await findVariantByField(cfg, 'designNumber', candidate);
          if (resolvedVariant) break;
        }
      }
      if (!resolvedVariant && ID_RE.test(shortCode)) {
        const directDoc = await fetchPublicDoc(cfg, `catalogue_variants/${encodeURIComponent(shortCode)}`);
        if (directDoc?.fields) resolvedVariant = { id: shortCode, fields: directDoc.fields };
      }
    }

    const storeDoc = await storePromise;
    const cfgBrand = getStringField(storeDoc?.fields, 'businessName').trim();
    if (cfgBrand) businessName = cfgBrand;
    const cfgCur = getStringField(storeDoc?.fields, 'currency').trim();
    if (cfgCur) currency = cfgCur;

    if (resolvedVariant) {
      variantId = resolvedVariant.id;
      const vFields = resolvedVariant.fields;
      const mainDesignId = getStringField(vFields, 'mainDesignId');
      printCode =
        getStringField(vFields, 'shareCode').trim() ||
        getStringField(vFields, 'designNumber').trim() ||
        printCode;
      colorName = getStringField(vFields, 'colorName').trim();
      price = getNumberField(vFields, 'price');
      if (!resolvedPhotoId) {
        const firstPid = getFirstArrayString(vFields, 'photoIds');
        if (firstPid && ID_RE.test(firstPid)) resolvedPhotoId = firstPid;
      }

      const [designDoc, photoDoc] = await Promise.all([
        mainDesignId && ID_RE.test(mainDesignId)
          ? fetchPublicDoc(cfg, `catalogue_designs/${encodeURIComponent(mainDesignId)}`)
          : Promise.resolve(null),
        resolvedPhotoId && ID_RE.test(resolvedPhotoId)
          ? fetchPublicDoc(cfg, `catalogue_photos/${encodeURIComponent(resolvedPhotoId)}`)
          : Promise.resolve(null),
      ]);

      if (designDoc?.fields) {
        const dTitle =
          getStringField(designDoc.fields, 'title').trim() ||
          getStringField(designDoc.fields, 'mainDesignCode').trim();
        if (dTitle) productName = dTitle;
        if (!price) price = getNumberField(designDoc.fields, 'price');
        const dDesc = getStringField(designDoc.fields, 'description').trim();
        if (dDesc) description = dDesc;
      } else if (printCode) {
        productName = printCode;
      }

      if (photoDoc?.fields) {
        const mime = getStringField(photoDoc.fields, 'mimeType');
        if (mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/png') {
          imageMime = mime;
        }
        const pw = getNumberField(photoDoc.fields, 'width');
        const ph = getNumberField(photoDoc.fields, 'height');
        if (pw > 0 && ph > 0) {
          imageWidth = Math.round(pw);
          imageHeight = Math.round(ph);
        }
      }

      const imgParams = new URLSearchParams();
      if (variantId) imgParams.set('v', variantId);
      if (resolvedPhotoId) imgParams.set('p', resolvedPhotoId);
      imageUrl = `${origin}/api/og/image?${imgParams.toString()}`;
    } else if (resolvedPhotoId) {
      imageUrl = `${origin}/api/og/image?p=${encodeURIComponent(resolvedPhotoId)}`;
    }
  }

  const titleParts = [productName];
  if (printCode && printCode !== productName) titleParts.push(`(${printCode})`);
  const titleText =
    businessName && businessName !== productName
      ? `${titleParts.join(' ')} – ${businessName}`
      : titleParts.join(' ');

  const summaryBits: string[] = [];
  if (printCode) summaryBits.push(`Print: ${printCode}`);
  if (colorName) summaryBits.push(`Color: ${colorName}`);
  const formattedPrice = formatPrice(price, currency);
  if (formattedPrice) summaryBits.push(`Price: ${formattedPrice}`);
  const descText = [summaryBits.join(' · '), description].filter(Boolean).join(' — ').slice(0, 260);

  const canonicalUrl = shortCode
    ? `${origin}/p/${encodeURIComponent(shortCode)}`
    : variantId
      ? `${origin}/share?v=${encodeURIComponent(variantId)}`
      : `${origin}/share`;

  const safeTitle = escapeHtml(titleText);
  const safeDesc = escapeHtml(descText);
  const safeBrand = escapeHtml(businessName);
  const safeImage = escapeHtml(imageUrl);
  const safeMime = escapeHtml(imageMime);
  const safeCanonical = escapeHtml(canonicalUrl);
  const safePriceText = escapeHtml(formattedPrice);

  const fallbackHref = shortCode
    ? `/?p=${encodeURIComponent(shortCode)}`
    : variantId
      ? `/?v=${encodeURIComponent(variantId)}`
      : '/';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <link rel="canonical" href="${safeCanonical}" />
  <meta property="og:site_name" content="${safeBrand}" />
  <meta property="og:type" content="${variantId ? 'product' : 'website'}" />
  <meta property="og:url" content="${safeCanonical}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:image" content="${safeImage}" />
  <meta property="og:image:secure_url" content="${safeImage}" />
  <meta property="og:image:type" content="${safeMime}" />
  <meta property="og:image:width" content="${imageWidth}" />
  <meta property="og:image:height" content="${imageHeight}" />
  <meta property="og:image:alt" content="${safeTitle}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${safeImage}" />
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F8F8FA;color:#14161A;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #E4E5EB;border-radius:20px;overflow:hidden;box-shadow:0 8px 30px rgba(20,22,26,.06);text-align:center}
    .img-wrap{background:#F1F2F6;padding:12px;display:flex;align-items:center;justify-content:center}
    img{max-width:100%;max-height:460px;width:auto;height:auto;border-radius:12px;display:block;object-fit:contain}
    .body{padding:18px 20px 22px}
    h1{font-size:18px;margin:0 0 6px;line-height:1.35}
    .meta{font-size:13px;color:#555963;margin:0 0 14px}
    .btn{display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px}
  </style>
  <script>
    (function(){
      var h = window.location.hash || '';
      if (h.indexOf('#o=') === 0 || h.indexOf('#order=') === 0) {
        window.location.replace('/' + h);
        return;
      }
      var m = /^\\/p\\/([a-zA-Z0-9_-]{1,40})/.exec(window.location.pathname || '');
      if (m && m[1]) {
        window.location.replace('/?p=' + encodeURIComponent(m[1]));
        return;
      }
      var params = new URLSearchParams(window.location.search);
      var code = params.get('code') || '';
      if (/^[a-zA-Z0-9_-]{1,40}$/.test(code)) {
        window.location.replace('/?p=' + encodeURIComponent(code));
        return;
      }
      var v = params.get('v') || '';
      if (/^[a-zA-Z0-9_-]{1,128}$/.test(v)) {
        window.location.replace('/?v=' + encodeURIComponent(v));
        return;
      }
      window.location.replace('/');
    })();
  </script>
</head>
<body>
  <div class="card">
    <div class="img-wrap">
      <img src="${safeImage}" alt="${safeTitle}" />
    </div>
    <div class="body">
      <h1>${safeTitle}</h1>
      <p class="meta">${safePriceText ? safePriceText + ' · ' : ''}${safeDesc}</p>
      <a class="btn" href="${escapeHtml(fallbackHref)}">Open Product</a>
    </div>
  </div>
</body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.end(html);
}
