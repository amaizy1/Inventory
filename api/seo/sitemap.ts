import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface FirestoreProjectConfig {
  projectId: string;
  databaseId: string;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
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

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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

function getFirstArrayString(fields: Record<string, unknown> | undefined, key: string): string {
  const entry = fields?.[key] as
    | { arrayValue?: { values?: Array<{ stringValue?: unknown }> } }
    | undefined;
  const first = entry?.arrayValue?.values?.[0];
  return typeof first?.stringValue === 'string' ? first.stringValue : '';
}

function toIsoDate(raw: string): string {
  if (!raw) return '';
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toISOString().slice(0, 10);
}

interface QueryDoc {
  id: string;
  fields: Record<string, unknown>;
}

async function runCollectionQuery(
  cfg: FirestoreProjectConfig,
  collectionId: string,
  limit: number,
): Promise<QueryDoc[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents:runQuery`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit,
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;
    const docs: QueryDoc[] = [];
    for (const row of rows) {
      const doc = row?.document;
      if (!doc?.name || !doc.fields) continue;
      const parts = doc.name.split('/');
      const id = parts[parts.length - 1] || '';
      if (!ID_RE.test(id)) continue;
      docs.push({ id, fields: doc.fields });
    }
    return docs;
  } catch {
    return [];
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

  const origin = resolveOrigin(req);
  const cfg = getFirestoreConfig();
  const today = new Date().toISOString().slice(0, 10);

  const urlEntries: string[] = [
    [
      '  <url>',
      `    <loc>${escapeXml(`${origin}/`)}</loc>`,
      `    <lastmod>${today}</lastmod>`,
      '    <changefreq>daily</changefreq>',
      '    <priority>1.0</priority>',
      '  </url>',
    ].join('\n'),
  ];

  if (cfg) {
    const [designs, variants] = await Promise.all([
      runCollectionQuery(cfg, 'catalogue_designs', 500),
      runCollectionQuery(cfg, 'catalogue_variants', 1000),
    ]);

    const variantsByMain = new Map<string, QueryDoc[]>();
    for (const v of variants) {
      const mainId = getStringField(v.fields, 'mainDesignId');
      if (!mainId) continue;
      const bucket = variantsByMain.get(mainId);
      if (bucket) bucket.push(v);
      else variantsByMain.set(mainId, [v]);
    }

    const seenLocs = new Set<string>([`${origin}/`]);

    for (const design of designs) {
      const dVariants = variantsByMain.get(design.id) ?? [];
      const coverVariantId = getStringField(design.fields, 'coverVariantId');
      const primaryVariant =
        (coverVariantId ? dVariants.find((v) => v.id === coverVariantId) : undefined) ??
        dVariants[0];

      const seoFields = getMapFields(design.fields, 'seo');
      const rawSlug = getStringField(seoFields, 'slug').trim().toLowerCase();
      const shareCode = primaryVariant
        ? (
            getStringField(primaryVariant.fields, 'shareCode').trim() ||
            getStringField(primaryVariant.fields, 'designNumber').trim()
          ).toUpperCase()
        : '';

      const slugOrCode =
        rawSlug && SLUG_RE.test(rawSlug)
          ? rawSlug
          : shareCode
            ? shareCode
            : '';

      if (!slugOrCode) continue;

      const loc = `${origin}/p/${encodeURIComponent(slugOrCode)}`;
      if (seenLocs.has(loc)) continue;
      seenLocs.add(loc);

      const lastmod =
        toIsoDate(getStringField(seoFields, 'updatedAt')) ||
        toIsoDate(getStringField(design.fields, 'updatedAt')) ||
        toIsoDate(getStringField(design.fields, 'createdAt')) ||
        today;

      const title =
        getStringField(seoFields, 'metaTitle').trim() ||
        getStringField(design.fields, 'title').trim() ||
        getStringField(design.fields, 'mainDesignCode').trim();

      const imageTags: string[] = [];
      for (const v of dVariants) {
        if (imageTags.length >= 3) break;
        const directCloudinaryUrl = getCloudinaryOgUrl(
          getStringField(v.fields, 'coverImageUrl'),
          1200,
        );
        const firstPid = getFirstArrayString(v.fields, 'photoIds');
        let imgUrl = directCloudinaryUrl || '';
        if (!imgUrl) {
          if (!firstPid || !ID_RE.test(firstPid)) continue;
          imgUrl = `${origin}/api/og/image?v=${encodeURIComponent(v.id)}&p=${encodeURIComponent(firstPid)}`;
        }
        const colorName = getStringField(v.fields, 'colorName').trim();
        const imgTitle = [title, colorName].filter(Boolean).join(' - ');
        imageTags.push(
          [
            '    <image:image>',
            `      <image:loc>${escapeXml(imgUrl)}</image:loc>`,
            imgTitle ? `      <image:title>${escapeXml(imgTitle.slice(0, 140))}</image:title>` : '',
            '    </image:image>',
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }

      urlEntries.push(
        [
          '  <url>',
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${lastmod}</lastmod>`,
          '    <changefreq>weekly</changefreq>',
          '    <priority>0.8</priority>',
          ...imageTags,
          '  </url>',
        ].join('\n'),
      );
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urlEntries,
    '</urlset>',
    '',
  ].join('\n');

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.end(xml);
}
