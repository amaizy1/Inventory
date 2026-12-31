import type { MainDesign, MainDesignWithDetails, VariantWithDetails } from '../types/catalogue';
import { getPublicStoreOrigin } from './shareUtils';
import { getDisplayAltText, slugifySeo } from './seo';

const JSON_LD_SCRIPT_ID = 'gdc-dynamic-jsonld';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function setDynamicJsonLd(payload: Record<string, unknown> | null): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(JSON_LD_SCRIPT_ID);
  if (!payload) {
    existing?.remove();
    return;
  }
  const script =
    existing instanceof HTMLScriptElement
      ? existing
      : (() => {
          const el = document.createElement('script');
          el.id = JSON_LD_SCRIPT_ID;
          el.type = 'application/ld+json';
          document.head.appendChild(el);
          return el;
        })();
  script.textContent = JSON.stringify(payload);
}

export function applyStoreSeoHead(params: {
  storeName?: string;
  productCount?: number;
}): void {
  if (typeof document === 'undefined') return;
  const brand = (params.storeName || '').trim() || 'Garment Design Catalogue';
  const origin = getPublicStoreOrigin();
  const title = `${brand} – Ladies Kurtis & Live Garment Catalogue`;
  const description =
    `Browse live ladies' kurtis and garment designs from ${brand}. View full-resolution photos, check sizes & colors, and order online or on WhatsApp.`;
  const canonical = `${origin}/`;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', 'index, follow');
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', brand);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonical);
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertCanonical(canonical);

  setDynamicJsonLd({
    '@context': 'https://schema.org',
    '@type': 'ClothingStore',
    name: brand,
    url: canonical,
    description,
  });
}

function buildProductJsonLd(params: {
  mainDesign: MainDesign;
  brand: string;
  currency: string;
  canonicalUrl: string;
  imageUrl: string;
  price?: number;
  colorName?: string;
  sku?: string;
}): Record<string, unknown> {
  const { mainDesign, brand, currency, canonicalUrl, imageUrl, price, colorName, sku } = params;
  const name = mainDesign.seo?.metaTitle?.trim() || mainDesign.title?.trim() || mainDesign.mainDesignCode;
  const description =
    mainDesign.seo?.metaDescription?.trim() ||
    mainDesign.description?.trim() ||
    `${name} available at ${brand}.`;

  // Strictly truthful Schema.org Product data — NEVER add fake ratings, reviews, or prices
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description,
    url: canonicalUrl,
    image: imageUrl,
    brand: {
      '@type': 'Brand',
      name: brand,
    },
  };

  if (sku) schema.sku = sku;
  if (mainDesign.category?.trim()) schema.category = mainDesign.category.trim();
  if (colorName?.trim()) schema.color = colorName.trim();
  if (mainDesign.details?.fabric?.trim()) schema.material = mainDesign.details.fabric.trim();
  if (mainDesign.details?.pattern?.trim()) schema.pattern = mainDesign.details.pattern.trim();
  if (mainDesign.seo?.tags?.length) schema.keywords = mainDesign.seo.tags.join(', ');

  if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
    schema.offers = {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: (currency || 'INR').toUpperCase(),
      price: String(price),
      availability: 'https://schema.org/InStock',
    };
  }

  return schema;
}

export function applyVariantSeoHead(params: {
  variant: VariantWithDetails;
  storeName?: string;
  currency?: string;
}): void {
  if (typeof document === 'undefined') return;
  const { variant } = params;
  const main = variant.mainDesign;
  const brand = (params.storeName || '').trim() || 'Garment Design Catalogue';
  const currency = (params.currency || 'INR').toUpperCase();
  const origin = getPublicStoreOrigin();

  const printCode = (variant.shareCode || variant.designNumber || '').trim().toUpperCase();
  const slug = slugifySeo(main.seo?.slug ?? '', 80);
  const canonicalUrl = slug
    ? `${origin}/p/${encodeURIComponent(slug)}`
    : printCode
      ? `${origin}/p/${encodeURIComponent(printCode)}`
      : `${origin}/?v=${encodeURIComponent(variant.id)}`;

  const title =
    main.seo?.metaTitle?.trim() ||
    `${main.title || main.mainDesignCode}${variant.colorName ? ` – ${variant.colorName}` : ''} | ${brand}`;
  const description =
    main.seo?.metaDescription?.trim() ||
    main.description?.trim() ||
    `View ${main.title || main.mainDesignCode} in ${variant.colorName}. Check sizes, fabric details, and order directly.`;
  const keywords = [
    main.seo?.focusKeyword,
    ...(main.seo?.secondaryKeywords ?? []),
    ...(main.seo?.tags ?? []),
  ]
    .filter((x): x is string => Boolean(x && x.trim()))
    .join(', ');
  const imageAlt = getDisplayAltText(main, variant);
  const firstPhotoId = variant.coverPhoto?.id || '';
  const imageParams = new URLSearchParams();
  if (variant.id) imageParams.set('v', variant.id);
  if (firstPhotoId) imageParams.set('p', firstPhotoId);
  const imageUrl =
    variant.id || firstPhotoId
      ? `${origin}/api/og/image?${imageParams.toString()}`
      : `${origin}/pwa-512x512.png`;
  const effectivePrice = variant.price ?? main.price;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', 'index, follow');
  if (keywords) upsertMeta('name', 'keywords', keywords);
  upsertMeta('property', 'og:type', 'product');
  upsertMeta('property', 'og:site_name', brand);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', imageUrl);
  upsertMeta('property', 'og:image:alt', imageAlt);
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', imageUrl);
  upsertCanonical(canonicalUrl);

  setDynamicJsonLd(
    buildProductJsonLd({
      mainDesign: main,
      brand,
      currency,
      canonicalUrl,
      imageUrl,
      price: effectivePrice,
      colorName: variant.colorName,
      sku: printCode || variant.designNumber,
    }),
  );
}

export function applyMainDesignSeoHead(params: {
  group: MainDesignWithDetails;
  storeName?: string;
  currency?: string;
}): void {
  if (typeof document === 'undefined') return;
  const { group } = params;
  const coverVariant =
    (group.coverVariantId
      ? group.variants.find((v) => v.id === group.coverVariantId)
      : undefined) ??
    group.variants.find((v) => Boolean(v.coverPhoto)) ??
    group.variants[0];

  if (coverVariant) {
    applyVariantSeoHead({
      variant: coverVariant,
      storeName: params.storeName,
      currency: params.currency,
    });
    return;
  }

  const brand = (params.storeName || '').trim() || 'Garment Design Catalogue';
  const origin = getPublicStoreOrigin();
  const slug = slugifySeo(group.seo?.slug ?? '', 80);
  const canonicalUrl = slug
    ? `${origin}/p/${encodeURIComponent(slug)}`
    : `${origin}/`;
  const title = group.seo?.metaTitle?.trim() || `${group.title || group.mainDesignCode} | ${brand}`;
  const description =
    group.seo?.metaDescription?.trim() ||
    group.description?.trim() ||
    `Explore ${group.title || group.mainDesignCode} at ${brand}.`;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertCanonical(canonicalUrl);
  setDynamicJsonLd(
    buildProductJsonLd({
      mainDesign: group,
      brand,
      currency: (params.currency || 'INR').toUpperCase(),
      canonicalUrl,
      imageUrl: `${origin}/pwa-512x512.png`,
      price: group.price,
      sku: group.mainDesignCode,
    }),
  );
}
