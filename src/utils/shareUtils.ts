import type { SellerSettings, VariantWithDetails } from '../types/catalogue';
import { formatCurrencyPrice, formatWatermarkCode } from './imageUtils';

export interface PublicOrderColorOption {
  /** Color name */
  n: string;
  /** Hex swatch */
  h: string;
  /** Print Number (e.g. F-452874) */
  pn: string;
  /** Optional internal design number (only if seller enabled sharing it) */
  dn?: string;
  /** Optional variant-specific price */
  p?: number;
  /** Variant ID for same-device full-resolution photo lookup */
  vid?: string;
}

/**
 * Strictly public product-only payload embedded in the reusable order link.
 * NEVER include customer personal information here.
 */
export interface PublicOrderLinkPayload {
  /** Schema version */
  v: 1;
  /** Primary Variant ID (used only to resolve full-res local photo if opened on seller device) */
  vid: string;
  /** Print Number (uppercase F-XXXXXX) */
  pn: string;
  /** Optional Design Number */
  dn?: string;
  /** Product Name */
  n: string;
  /** Short description */
  d?: string;
  /** Unit price */
  p?: number;
  /** Currency code */
  cu: string;
  /** Available colors */
  c: PublicOrderColorOption[];
  /** Available sizes */
  s: string[];
  /** Business name */
  bn?: string;
  /** Business WhatsApp number for order routing */
  wa?: string;
}

export function formatDisplayPrintNumber(rawCode?: string, fallback?: string): string {
  const clean = (rawCode || fallback || '').trim();
  if (!clean) return '';
  if (/^f-/i.test(clean)) {
    return `F-${clean.slice(2).trim().toUpperCase()}`;
  }
  return `F-${clean.toUpperCase()}`;
}

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64url: string): string {
  const clean = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildPublicOrderPayload(
  variant: VariantWithDetails,
  siblingVariants: VariantWithDetails[],
  settings: SellerSettings,
): PublicOrderLinkPayload {
  const rawPrintCode = variant.shareCode || formatWatermarkCode(variant.designNumber);
  const printNumber = formatDisplayPrintNumber(rawPrintCode);
  const productName =
    variant.mainDesign.title?.trim() || variant.mainDesign.mainDesignCode || variant.designNumber;
  const price = variant.price ?? variant.mainDesign.price;
  const desc = (variant.mainDesign.description || '').trim().slice(0, 180);
  const sizes = (variant.mainDesign.details?.sizes ?? []).filter(Boolean);

  const sourceList = siblingVariants.length > 0 ? siblingVariants : [variant];
  const colors: PublicOrderColorOption[] = sourceList.slice(0, 12).map((item) => {
    const itemPrint = formatDisplayPrintNumber(
      item.shareCode || formatWatermarkCode(item.designNumber),
    );
    const opt: PublicOrderColorOption = {
      n: item.colorName.trim() || 'Standard',
      h: item.colorHex || '#64748B',
      pn: itemPrint,
      vid: item.id,
    };
    if (settings.includeDesignNoInShare) {
      opt.dn = item.designNumber.trim();
    }
    const itemPrice = item.price ?? variant.mainDesign.price;
    if (itemPrice && itemPrice > 0) {
      opt.p = itemPrice;
    }
    return opt;
  });

  const payload: PublicOrderLinkPayload = {
    v: 1,
    vid: variant.id,
    pn: printNumber,
    n: productName,
    cu: settings.currency || 'INR',
    c: colors,
    s: sizes,
  };
  if (settings.includeDesignNoInShare && variant.designNumber.trim()) {
    payload.dn = variant.designNumber.trim();
  }
  if (desc) payload.d = desc;
  if (price && price > 0) payload.p = price;
  if (settings.businessName.trim()) payload.bn = settings.businessName.trim().slice(0, 60);
  if (settings.whatsappNumber.trim()) payload.wa = settings.whatsappNumber.replace(/\D/g, '');
  return payload;
}

export function encodeOrderLinkPayload(payload: PublicOrderLinkPayload): string {
  return utf8ToBase64Url(JSON.stringify(payload));
}

export function decodeOrderLinkPayload(encoded: string): PublicOrderLinkPayload | null {
  try {
    if (!encoded || encoded.length > 16000) return null;
    const raw = JSON.parse(base64UrlToUtf8(encoded)) as Partial<PublicOrderLinkPayload>;
    if (!raw || raw.v !== 1 || typeof raw.pn !== 'string' || typeof raw.n !== 'string') {
      return null;
    }
    const safeColors: PublicOrderColorOption[] = Array.isArray(raw.c)
      ? raw.c
          .filter((item): item is PublicOrderColorOption => Boolean(item && typeof item.n === 'string'))
          .slice(0, 20)
          .map((item) => ({
            n: item.n.slice(0, 60),
            h: typeof item.h === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.h) ? item.h : '#64748B',
            pn: typeof item.pn === 'string' ? item.pn.slice(0, 40) : raw.pn!,
            dn: typeof item.dn === 'string' ? item.dn.slice(0, 40) : undefined,
            p: typeof item.p === 'number' && Number.isFinite(item.p) && item.p > 0 ? item.p : undefined,
            vid: typeof item.vid === 'string' ? item.vid.slice(0, 80) : undefined,
          }))
      : [];
    const safeSizes = Array.isArray(raw.s)
      ? raw.s.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 20)
      : [];

    return {
      v: 1,
      vid: typeof raw.vid === 'string' ? raw.vid.slice(0, 80) : '',
      pn: raw.pn.slice(0, 40),
      dn: typeof raw.dn === 'string' ? raw.dn.slice(0, 40) : undefined,
      n: raw.n.slice(0, 120),
      d: typeof raw.d === 'string' ? raw.d.slice(0, 240) : undefined,
      p: typeof raw.p === 'number' && Number.isFinite(raw.p) && raw.p > 0 ? raw.p : undefined,
      cu: typeof raw.cu === 'string' && raw.cu.length <= 6 ? raw.cu.toUpperCase() : 'INR',
      c: safeColors,
      s: safeSizes,
      bn: typeof raw.bn === 'string' ? raw.bn.slice(0, 60) : undefined,
      wa: typeof raw.wa === 'string' ? raw.wa.replace(/\D/g, '').slice(0, 15) : undefined,
    };
  } catch {
    return null;
  }
}

export function buildProductOrderUrl(payload: PublicOrderLinkPayload): string {
  const encoded = encodeOrderLinkPayload(payload);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#order=${encoded}`;
}

export function readOrderLinkFromHash(hash?: string): PublicOrderLinkPayload | null {
  const rawHash = (hash ?? window.location.hash ?? '').trim();
  if (!rawHash.startsWith('#order=')) return null;
  const encoded = rawHash.slice('#order='.length).trim();
  return decodeOrderLinkPayload(encoded);
}

export function buildSocialCaption(params: {
  productName: string;
  printNumber: string;
  designNumber?: string;
  price?: number;
  currency?: string;
  colors: string[];
  sizes: string[];
  description?: string;
  defaultShareMessage?: string;
  businessName?: string;
  orderUrl?: string;
  includeDesignNo?: boolean;
}): string {
  const lines: string[] = [];
  if (params.businessName?.trim()) {
    lines.push(params.businessName.trim());
    lines.push('');
  }
  lines.push(params.productName.trim());
  lines.push(`Print Number: ${params.printNumber}`);
  if (params.includeDesignNo && params.designNumber?.trim()) {
    lines.push(`Design Number: ${params.designNumber.trim()}`);
  }
  const priceText = formatCurrencyPrice(params.price, params.currency || 'INR');
  if (priceText) {
    lines.push(`Price: ${priceText}`);
  }
  if (params.colors.length > 0) {
    lines.push(`Available Colors: ${params.colors.join(', ')}`);
  }
  if (params.sizes.length > 0) {
    lines.push(`Available Sizes: ${params.sizes.join(', ')}`);
  }
  const promo = params.description?.trim() || params.defaultShareMessage?.trim();
  if (promo) {
    lines.push('');
    lines.push(promo);
  }
  if (params.orderUrl) {
    lines.push('');
    lines.push('Order Now:');
    lines.push(params.orderUrl);
  }
  return lines.join('\n');
}

export function buildPlatformShareUrls(params: { url: string; text: string }) {
  const encText = encodeURIComponent(params.text);
  const encUrl = encodeURIComponent(params.url);
  return {
    whatsapp: `https://wa.me/?text=${encText}`,
    telegram: `https://t.me/share/url?url=${encUrl}&text=${encText}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}&quote=${encText}`,
  };
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function canShareFilesNatively(sampleFile?: File): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const probe =
      sampleFile ?? new File([new Uint8Array([0xff, 0xd8, 0xff])], 'test.jpg', { type: 'image/jpeg' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export type NativeShareResult = 'shared' | 'shared_text' | 'cancelled' | 'unsupported' | 'failed';

export async function shareFullPhotoNative(params: {
  file?: File | null;
  title?: string;
  text?: string;
  url?: string;
}): Promise<NativeShareResult> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return 'unsupported';
  }

  // Try sharing actual full-resolution image file (+ caption if supported)
  if (params.file && navigator.canShare) {
    const shareWithText: ShareData = {
      files: [params.file],
      ...(params.title ? { title: params.title } : {}),
      ...(params.text ? { text: params.text } : {}),
    };
    try {
      if (navigator.canShare(shareWithText)) {
        await navigator.share(shareWithText);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }

    // Retry file-only (some Android targets reject files + text together)
    const fileOnly: ShareData = { files: [params.file] };
    try {
      if (navigator.canShare(fileOnly)) {
        await navigator.share(fileOnly);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      return 'failed';
    }
  }

  // Fallback to text/URL share if file sharing isn't supported
  if (params.text || params.url) {
    try {
      await navigator.share({
        ...(params.title ? { title: params.title } : {}),
        ...(params.text ? { text: params.text } : {}),
        ...(params.url ? { url: params.url } : {}),
      });
      return 'shared_text';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      return 'failed';
    }
  }

  return 'unsupported';
}
