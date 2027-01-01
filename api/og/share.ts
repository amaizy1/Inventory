import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface FirestoreProjectConfig {
  projectId: string;
  databaseId: string;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const CODE_RE = /^[a-zA-Z0-9_-]{1,120}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HOST_RE = /^[a-zA-Z0-9.:-]+$/;
const CLOUDINARY_UPLOAD_RE = /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i;

function getCloudinaryOgUrl(raw: string, maxWidth = 1200): string | null {
  const clean = raw.trim();
  if (!CLOUDINARY_UPLOAD_RE.test(clean)) return null;
  const marker = '/image/upload/';
  const idx = clean.indexOf(marker);
  if (idx === -1) return null;
  const prefix = clean.slice(0, idx + marker.length);
  const rest = clean.slice(idx + marker.length);
  if (/^(?:f_|q_|w_|c_|dpr_)/.test(rest)) return clean;
  return `${prefix}f_auto,q_auto:best,c_limit,w_${maxWidth}/${rest}`;
}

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

function getMapFields(
  fields: Record<string, unknown> | undefined,
  key: string,
): Record<string, unknown> | undefined {
  const entry = fields?.[key] as { mapValue?: { fields?: Record<string, unknown> } } | undefined;
  return entry?.mapValue?.fields;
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

function getArrayStrings(fields: Record<string, unknown> | undefined, key: string): string[] {
  const entry = fields?.[key] as
    | { arrayValue?: { values?: Array<{ stringValue?: unknown }> } }
    | undefined;
  const values = entry?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  for (const v of values) {
    if (typeof v?.stringValue === 'string' && v.stringValue.trim()) {
      out.push(v.stringValue.trim());
    }
  }
  return out;
}

function getFirstArrayString(fields: Record<string, unknown> | undefined, key: string): string {
  return getArrayStrings(fields, key)[0] ?? '';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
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

async function runEqualQuery(
  cfg: FirestoreProjectConfig,
  collectionId: string,
  fieldPath: string,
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
          from: [{ collectionId }],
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

async function fetchAggregateRating(
  cfg: FirestoreProjectConfig,
  mainDesignId: string,
): Promise<{ ratingValue: number; reviewCount: number } | null> {
  if (!ID_RE.test(mainDesignId)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents:runQuery`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'product_reviews' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'mainDesignId' },
              op: 'EQUAL',
              value: { stringValue: mainDesignId },
            },
          },
          select: {
            fields: [{ fieldPath: 'rating' }, { fieldPath: 'verifiedPurchase' }],
          },
          limit: 200,
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      document?: { fields?: Record<string, unknown> };
    }>;
    let sum = 0;
    let count = 0;
    for (const row of rows) {
      const vp = row.document?.fields?.verifiedPurchase as { booleanValue?: unknown } | undefined;
      if (vp?.booleanValue !== true) continue;
      const val = Math.round(getNumberField(row.document?.fields, 'rating'));
      if (val >= 1 && val <= 5) {
        sum += val;
        count += 1;
      }
    }
    if (count === 0) return null;
    return {
      ratingValue: Math.round((sum / count) * 10) / 10,
      reviewCount: count,
    };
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
  const rawCode = (
    reqUrl.searchParams.get('code') || (pathMatch ? decodeURIComponent(pathMatch[1]) : '')
  ).trim();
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
  let seoMetaTitle = '';
  let seoMetaDescription = '';
  let seoSlug = '';
  let seoImageAlt = '';
  let seoKeywords: string[] = [];
  let seoTags: string[] = [];
  let category = '';
  let fabric = '';
  let pattern = '';
  let printCode = shortCode && !shortCode.includes('-') ? shortCode.toUpperCase() : '';
  let colorName = '';
  let price = 0;
  let description =
    'Browse live garment designs, view full-resolution photos, pick color & size, and order directly or on WhatsApp.';
  let imageUrl = `${origin}/pwa-512x512.png`;
  let imageMime = 'image/png';
  let imageWidth = 512;
  let imageHeight = 512;
  let resolvedPhotoId = photoId;
  let resolvedMainDesignId = '';
  let aggregateRating: { ratingValue: number; reviewCount: number } | null = null;
  let hasResolvedDesign = false;

  if (cfg) {
    const storePromise = fetchPublicDoc(cfg, 'store/public_config');

    let resolvedVariant: { id: string; fields: Record<string, unknown> } | null = null;
    let prefetchedDesign: { id: string; fields: Record<string, unknown> } | null = null;

    if (variantId) {
      const vDoc = await fetchPublicDoc(cfg, `catalogue_variants/${encodeURIComponent(variantId)}`);
      if (vDoc?.fields) resolvedVariant = { id: variantId, fields: vDoc.fields };
    }

    if (!resolvedVariant && shortCode) {
      const lower = shortCode.toLowerCase();
      const upper = shortCode.toUpperCase();
      const trailingMatch = /-(f-[a-z0-9]+)$/i.exec(lower);
      const trailingCode = trailingMatch ? trailingMatch[1].toLowerCase() : '';
      const codeCandidates = Array.from(
        new Set([lower, upper, shortCode, trailingCode].filter(Boolean)),
      );

      for (const candidate of codeCandidates) {
        resolvedVariant = await runEqualQuery(cfg, 'catalogue_variants', 'shareCode', candidate);
        if (resolvedVariant) break;
      }

      if (!resolvedVariant && SLUG_RE.test(lower)) {
        prefetchedDesign = await runEqualQuery(cfg, 'catalogue_designs', 'seo.slug', lower);
        if (prefetchedDesign) {
          const coverVid = getStringField(prefetchedDesign.fields, 'coverVariantId');
          if (coverVid && ID_RE.test(coverVid)) {
            const vDoc = await fetchPublicDoc(
              cfg,
              `catalogue_variants/${encodeURIComponent(coverVid)}`,
            );
            if (vDoc?.fields) resolvedVariant = { id: coverVid, fields: vDoc.fields };
          }
          if (!resolvedVariant) {
            resolvedVariant = await runEqualQuery(
              cfg,
              'catalogue_variants',
              'mainDesignId',
              prefetchedDesign.id,
            );
          }
        }
      }

      if (!resolvedVariant) {
        for (const candidate of codeCandidates) {
          resolvedVariant = await runEqualQuery(
            cfg,
            'catalogue_variants',
            'designNumber',
            candidate,
          );
          if (resolvedVariant) break;
        }
      }

      if (!resolvedVariant && ID_RE.test(shortCode)) {
        const directDoc = await fetchPublicDoc(
          cfg,
          `catalogue_variants/${encodeURIComponent(shortCode)}`,
        );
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
      if (mainDesignId && ID_RE.test(mainDesignId)) resolvedMainDesignId = mainDesignId;
      printCode =
        getStringField(vFields, 'shareCode').trim().toUpperCase() ||
        getStringField(vFields, 'designNumber').trim().toUpperCase() ||
        printCode;
      colorName = getStringField(vFields, 'colorName').trim();
      price = getNumberField(vFields, 'price');
      if (!resolvedPhotoId) {
        const firstPid = getFirstArrayString(vFields, 'photoIds');
        if (firstPid && ID_RE.test(firstPid)) resolvedPhotoId = firstPid;
      }

      const [designDoc, photoDoc] = await Promise.all([
        prefetchedDesign && prefetchedDesign.id === mainDesignId
          ? Promise.resolve(prefetchedDesign)
          : mainDesignId && ID_RE.test(mainDesignId)
            ? fetchPublicDoc(cfg, `catalogue_designs/${encodeURIComponent(mainDesignId)}`)
            : Promise.resolve(null),
        resolvedPhotoId && ID_RE.test(resolvedPhotoId)
          ? fetchPublicDoc(cfg, `catalogue_photos/${encodeURIComponent(resolvedPhotoId)}`)
          : Promise.resolve(null),
      ]);

      if (designDoc?.fields) {
        hasResolvedDesign = true;
        const dFields = designDoc.fields;
        const dTitle =
          getStringField(dFields, 'title').trim() ||
          getStringField(dFields, 'mainDesignCode').trim();
        if (dTitle) productName = dTitle;
        if (!price) price = getNumberField(dFields, 'price');
        const dDesc = getStringField(dFields, 'description').trim();
        if (dDesc) description = dDesc;
        category = getStringField(dFields, 'category').trim();

        const detailFields = getMapFields(dFields, 'details');
        fabric = getStringField(detailFields, 'fabric').trim();
        pattern = getStringField(detailFields, 'pattern').trim();

        const seoFields = getMapFields(dFields, 'seo');
        seoMetaTitle = getStringField(seoFields, 'metaTitle').trim();
        seoMetaDescription = getStringField(seoFields, 'metaDescription').trim();
        const rawSlug = getStringField(seoFields, 'slug').trim().toLowerCase();
        if (rawSlug && SLUG_RE.test(rawSlug)) seoSlug = rawSlug;
        seoImageAlt = getStringField(seoFields, 'imageAlt').trim();
        const focusKw = getStringField(seoFields, 'focusKeyword').trim();
        const secondaryKws = getArrayStrings(seoFields, 'secondaryKeywords');
        seoTags = getArrayStrings(seoFields, 'tags');
        seoKeywords = Array.from(
          new Set([focusKw, ...secondaryKws, ...seoTags].filter(Boolean)),
        );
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

      const directCloudinaryUrl =
        getCloudinaryOgUrl(getStringField(photoDoc?.fields, 'imageUrl'), 1200) ||
        getCloudinaryOgUrl(getStringField(vFields, 'coverImageUrl'), 1200);
      if (directCloudinaryUrl) {
        imageUrl = directCloudinaryUrl;
      } else {
        const imgParams = new URLSearchParams();
        if (variantId) imgParams.set('v', variantId);
        if (resolvedPhotoId) imgParams.set('p', resolvedPhotoId);
        imageUrl = `${origin}/api/og/image?${imgParams.toString()}`;
      }
    } else if (prefetchedDesign?.fields) {
      hasResolvedDesign = true;
      resolvedMainDesignId = prefetchedDesign.id;
      const dFields = prefetchedDesign.fields;
      const dTitle =
        getStringField(dFields, 'title').trim() ||
        getStringField(dFields, 'mainDesignCode').trim();
      if (dTitle) productName = dTitle;
      price = getNumberField(dFields, 'price');
      const dDesc = getStringField(dFields, 'description').trim();
      if (dDesc) description = dDesc;
      category = getStringField(dFields, 'category').trim();

      const seoFields = getMapFields(dFields, 'seo');
      seoMetaTitle = getStringField(seoFields, 'metaTitle').trim();
      seoMetaDescription = getStringField(seoFields, 'metaDescription').trim();
      const rawSlug = getStringField(seoFields, 'slug').trim().toLowerCase();
      if (rawSlug && SLUG_RE.test(rawSlug)) seoSlug = rawSlug;
      seoImageAlt = getStringField(seoFields, 'imageAlt').trim();
      const focusKw = getStringField(seoFields, 'focusKeyword').trim();
      const secondaryKws = getArrayStrings(seoFields, 'secondaryKeywords');
      seoTags = getArrayStrings(seoFields, 'tags');
      seoKeywords = Array.from(new Set([focusKw, ...secondaryKws, ...seoTags].filter(Boolean)));
    } else if (resolvedPhotoId) {
      imageUrl = `${origin}/api/og/image?p=${encodeURIComponent(resolvedPhotoId)}`;
    }

    if (resolvedMainDesignId) {
      aggregateRating = await fetchAggregateRating(cfg, resolvedMainDesignId);
    }
  }

  const fallbackTitleParts = [productName];
  if (printCode && printCode !== productName) fallbackTitleParts.push(`(${printCode})`);
  const fallbackTitle =
    businessName && businessName !== productName
      ? `${fallbackTitleParts.join(' ')} – ${businessName}`
      : fallbackTitleParts.join(' ');
  const titleText = seoMetaTitle || fallbackTitle;

  const formattedPrice = formatPrice(price, currency);
  let descText = seoMetaDescription;
  if (!descText) {
    const summaryBits: string[] = [];
    if (printCode) summaryBits.push(`Print: ${printCode}`);
    if (colorName) summaryBits.push(`Color: ${colorName}`);
    if (formattedPrice) summaryBits.push(`Price: ${formattedPrice}`);
    descText = [summaryBits.join(' · '), description].filter(Boolean).join(' — ').slice(0, 260);
  }

  const canonicalPath = seoSlug
    ? `/p/${encodeURIComponent(seoSlug)}`
    : shortCode
      ? `/p/${encodeURIComponent(shortCode)}`
      : variantId
        ? `/share?v=${encodeURIComponent(variantId)}`
        : '/share';
  const canonicalUrl = `${origin}${canonicalPath}`;

  const imageAltText =
    seoImageAlt ||
    [productName, colorName, fabric, businessName].filter(Boolean).join(' - ') ||
    titleText;

  // Strictly truthful Schema.org Product markup — NEVER add fake ratings, reviews, or prices
  const jsonLdPayload: Record<string, unknown> =
    variantId || hasResolvedDesign
      ? {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: titleText,
          description: descText,
          url: canonicalUrl,
          image: imageUrl,
          brand: {
            '@type': 'Brand',
            name: businessName,
          },
          ...(printCode ? { sku: printCode } : {}),
          ...(category ? { category } : {}),
          ...(colorName ? { color: colorName } : {}),
          ...(fabric ? { material: fabric } : {}),
          ...(pattern ? { pattern } : {}),
          ...(seoTags.length > 0 ? { keywords: seoTags.join(', ') } : {}),
          ...(price > 0
            ? {
                offers: {
                  '@type': 'Offer',
                  url: canonicalUrl,
                  priceCurrency: (currency || 'INR').toUpperCase(),
                  price: String(price),
                  availability: 'https://schema.org/InStock',
                },
              }
            : {}),
          ...(aggregateRating && aggregateRating.reviewCount > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: aggregateRating.ratingValue.toFixed(1),
                  reviewCount: aggregateRating.reviewCount,
                  bestRating: '5',
                  worstRating: '1',
                },
              }
            : {}),
        }
      : {
          '@context': 'https://schema.org',
          '@type': 'ClothingStore',
          name: businessName,
          url: origin,
          description: descText,
        };

  const safeTitle = escapeHtml(titleText);
  const safeDesc = escapeHtml(descText);
  const safeBrand = escapeHtml(businessName);
  const safeImage = escapeHtml(imageUrl);
  const safeImageAlt = escapeHtml(imageAltText);
  const safeMime = escapeHtml(imageMime);
  const safeCanonical = escapeHtml(canonicalUrl);
  const safePriceText = escapeHtml(formattedPrice);
  const safeKeywords = seoKeywords.length > 0 ? escapeHtml(seoKeywords.join(', ')) : '';

  const priceMetaTags =
    price > 0
      ? `\n  <meta property="product:price:amount" content="${escapeHtml(String(price))}" />\n  <meta property="product:price:currency" content="${escapeHtml((currency || 'INR').toUpperCase())}" />`
      : '';
  const keywordsMetaTag = safeKeywords
    ? `\n  <meta name="keywords" content="${safeKeywords}" />`
    : '';

  const detailBits = [colorName, fabric, pattern, category].filter(Boolean);
  const safeDetailsLine = detailBits.length > 0 ? escapeHtml(detailBits.join(' · ')) : '';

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
  <meta name="robots" content="index, follow" />${keywordsMetaTag}
  <link rel="canonical" href="${safeCanonical}" />
  <meta property="og:site_name" content="${safeBrand}" />
  <meta property="og:type" content="${variantId || hasResolvedDesign ? 'product' : 'website'}" />
  <meta property="og:url" content="${safeCanonical}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:image" content="${safeImage}" />
  <meta property="og:image:secure_url" content="${safeImage}" />
  <meta property="og:image:type" content="${safeMime}" />
  <meta property="og:image:width" content="${imageWidth}" />
  <meta property="og:image:height" content="${imageHeight}" />
  <meta property="og:image:alt" content="${safeImageAlt}" />${priceMetaTags}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${safeImage}" />
  <script type="application/ld+json">${safeJsonLd(jsonLdPayload)}</script>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F8F8FA;color:#14161A;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #E4E5EB;border-radius:20px;overflow:hidden;box-shadow:0 8px 30px rgba(20,22,26,.06);text-align:center}
    .img-wrap{background:#F1F2F6;padding:12px;display:flex;align-items:center;justify-content:center}
    img{max-width:100%;max-height:460px;width:auto;height:auto;border-radius:12px;display:block;object-fit:contain}
    .body{padding:18px 20px 22px}
    h1{font-size:18px;margin:0 0 6px;line-height:1.35}
    .details{font-size:12px;color:#6B7280;margin:0 0 8px}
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
      var m = /^\\/p\\/([a-zA-Z0-9_-]{1,120})/.exec(window.location.pathname || '');
      if (m && m[1]) {
        window.location.replace('/?p=' + encodeURIComponent(m[1]));
        return;
      }
      var params = new URLSearchParams(window.location.search);
      var code = params.get('code') || '';
      if (/^[a-zA-Z0-9_-]{1,120}$/.test(code)) {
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
      <img src="${safeImage}" alt="${safeImageAlt}" />
    </div>
    <div class="body">
      <h1>${safeTitle}</h1>
      ${safeDetailsLine ? `<p class="details">${safeDetailsLine}</p>` : ''}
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
