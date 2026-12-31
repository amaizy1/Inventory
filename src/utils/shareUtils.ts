import type { PaymentMethodConfig, SellerSettings, VariantWithDetails } from '../types/catalogue';
import { guessColorHex } from './colors';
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
 * NEVER include customer personal information or transaction IDs here.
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
  /** Whether Cash on Delivery is allowed (default true) */
  cod?: boolean;
  /** Whether Online Payment (UPI/Bank) is allowed (default true) */
  on?: boolean;
  /** Seller's enabled UPI / Bank accounts for receiving payment */
  pm?: PaymentMethodConfig[];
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

/**
 * Encodes a text segment into a short, readable, WhatsApp-linkable token.
 * Spaces become '+', '~' is replaced by '-' so the '~' field separator stays unambiguous.
 */
function encodeShortSeg(raw: string): string {
  const cleaned = raw.trim().replace(/~/g, '-');
  if (!cleaned) return '';
  return encodeURIComponent(cleaned).replace(/%20/g, '+');
}

function decodeShortSeg(encoded: string): string {
  if (!encoded) return '';
  try {
    return decodeURIComponent(encoded.replace(/\+/g, ' '));
  } catch {
    return encoded.replace(/\+/g, ' ');
  }
}

function normalizeHex6(hex?: string): string {
  if (!hex) return '';
  const clean = hex.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(clean)) {
    return clean
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  return /^[0-9a-f]{6}$/.test(clean) ? clean : '';
}

function stripPrintPrefix(pn: string): string {
  return pn.trim().replace(/^f-/i, '').toUpperCase();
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
  if (settings.codEnabled === false) payload.cod = false;
  if (settings.onlinePaymentEnabled === false) payload.on = false;
  if (settings.includePaymentsInLink !== false && settings.onlinePaymentEnabled !== false) {
    const activeMethods = (settings.paymentMethods ?? []).filter((m) => m.enabled).slice(0, 6);
    if (activeMethods.length > 0) {
      payload.pm = activeMethods;
    }
  }
  return payload;
}

/**
 * Legacy base64url JSON encoder (kept for compatibility).
 */
export function encodeOrderLinkPayload(payload: PublicOrderLinkPayload): string {
  return utf8ToBase64Url(JSON.stringify(payload));
}

function encodePaySeg(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[~|!]/g, ' ');
  if (!cleaned) return '';
  return encodeURIComponent(cleaned).replace(/%20/g, '+');
}

function encodePaymentSegment(payload: PublicOrderLinkPayload): string {
  const codFlag = payload.cod === false ? '0' : '1';
  const onFlag = payload.on === false ? '0' : '1';
  const methods = (payload.pm ?? []).filter((m) => m.enabled).slice(0, 6);

  if (codFlag === '1' && onFlag === '1' && methods.length === 0) {
    return '';
  }

  const tokens: string[] = [`c${codFlag}o${onFlag}`];
  for (const m of methods) {
    if (m.type === 'upi' && m.upiId?.trim()) {
      const fields = [
        'u',
        encodePaySeg(m.label),
        encodePaySeg(m.upiId),
        encodePaySeg(m.accountHolder),
        encodePaySeg(m.note),
      ];
      while (fields.length > 3 && !fields[fields.length - 1]) fields.pop();
      tokens.push(fields.join('!'));
    } else if (m.type === 'bank' && m.accountNumber?.trim()) {
      const fields = [
        'b',
        encodePaySeg(m.label),
        encodePaySeg(m.bankName),
        encodePaySeg(m.accountHolder),
        encodePaySeg(m.accountNumber),
        encodePaySeg(m.ifscCode),
        encodePaySeg(m.branch),
        encodePaySeg(m.note),
      ];
      while (fields.length > 5 && !fields[fields.length - 1]) fields.pop();
      tokens.push(fields.join('!'));
    }
  }
  return tokens.join('|');
}

function decodePaymentSegment(raw?: string): {
  cod?: boolean;
  on?: boolean;
  pm?: PaymentMethodConfig[];
} {
  if (!raw || !raw.trim()) return {};
  const tokens = raw.split('|').filter(Boolean);
  if (tokens.length === 0) return {};

  let cod: boolean | undefined;
  let on: boolean | undefined;
  const pm: PaymentMethodConfig[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (i === 0 && /^c[01]o[01]$/.test(tok)) {
      if (tok[1] === '0') cod = false;
      if (tok[3] === '0') on = false;
      continue;
    }
    const parts = tok.split('!');
    const kind = parts[0];
    if (kind === 'u') {
      const upiId = decodeShortSeg(parts[2] ?? '').trim().slice(0, 80);
      if (!upiId) continue;
      pm.push({
        id: `link-upi-${pm.length}`,
        type: 'upi',
        label: decodeShortSeg(parts[1] ?? '').trim().slice(0, 50),
        enabled: true,
        upiId,
        accountHolder: decodeShortSeg(parts[3] ?? '').trim().slice(0, 80) || undefined,
        note: decodeShortSeg(parts[4] ?? '').trim().slice(0, 140) || undefined,
      });
    } else if (kind === 'b') {
      const accountNumber = decodeShortSeg(parts[4] ?? '').trim().slice(0, 32);
      if (!accountNumber) continue;
      pm.push({
        id: `link-bank-${pm.length}`,
        type: 'bank',
        label: decodeShortSeg(parts[1] ?? '').trim().slice(0, 50),
        enabled: true,
        bankName: decodeShortSeg(parts[2] ?? '').trim().slice(0, 80) || undefined,
        accountHolder: decodeShortSeg(parts[3] ?? '').trim().slice(0, 80) || undefined,
        accountNumber,
        ifscCode: decodeShortSeg(parts[5] ?? '').trim().toUpperCase().slice(0, 16) || undefined,
        branch: decodeShortSeg(parts[6] ?? '').trim().slice(0, 80) || undefined,
        note: decodeShortSeg(parts[7] ?? '').trim().slice(0, 140) || undefined,
      });
    }
  }

  return {
    ...(cod === false ? { cod: false } : {}),
    ...(on === false ? { on: false } : {}),
    ...(pm.length > 0 ? { pm: pm.slice(0, 6) } : {}),
  };
}

/**
 * Ultra-compact database-free URL encoder.
 * Format: <pn>~<name>~<colors>~<price>~<sizes>~<wa>~<dn>~<bn>~<cu>~<payments>
 * Trailing empty fields are omitted so links stay very short & readable in WhatsApp.
 */
export function encodeShortOrderPayload(payload: PublicOrderLinkPayload): string {
  const basePrice = payload.p && payload.p > 0 ? payload.p : undefined;
  const basePn = formatDisplayPrintNumber(payload.pn);
  const basePnStripped = stripPrintPrefix(basePn);

  const colorTokens = payload.c.slice(0, 12).map((c) => {
    const safeName = encodeShortSeg(c.n.replace(/[:,]/g, ' '));
    const extras: string[] = [];

    if (c.p && c.p > 0 && c.p !== basePrice) {
      extras.push(`p${c.p}`);
    }
    const itemPnStripped = stripPrintPrefix(c.pn || basePn);
    if (itemPnStripped && itemPnStripped !== basePnStripped) {
      extras.push(`f${encodeShortSeg(itemPnStripped)}`);
    }
    const hex6 = normalizeHex6(c.h);
    const guessed6 = normalizeHex6(guessColorHex(c.n) ?? undefined);
    if (hex6 && hex6 !== '64748b' && hex6 !== guessed6) {
      extras.push(`h${hex6}`);
    }
    return extras.length > 0 ? `${safeName}:${extras.join(':')}` : safeName;
  });

  const sizesToken = payload.s
    .slice(0, 16)
    .map((sz) => encodeShortSeg(sz.replace(/,/g, ' ')))
    .filter(Boolean)
    .join(',');

  const waToken = (payload.wa || '').replace(/\D/g, '').slice(0, 15);
  const dnClean = (payload.dn || '').trim();
  const dnToken =
    dnClean &&
    dnClean.toLowerCase() !== payload.n.trim().toLowerCase() &&
    dnClean.toLowerCase() !== basePn.toLowerCase()
      ? encodeShortSeg(dnClean)
      : '';
  const bnToken = encodeShortSeg((payload.bn || '').slice(0, 40));
  const cuRaw = (payload.cu || 'INR').trim().toUpperCase();
  const cuToken = cuRaw && cuRaw !== 'INR' ? encodeShortSeg(cuRaw.slice(0, 5)) : '';
  const payToken = encodePaymentSegment(payload);

  const segments = [
    encodeShortSeg(basePn),
    encodeShortSeg(payload.n.slice(0, 80)),
    colorTokens.join(','),
    basePrice ? String(basePrice) : '',
    sizesToken,
    waToken,
    dnToken,
    bnToken,
    cuToken,
    payToken,
  ];

  while (segments.length > 1 && !segments[segments.length - 1]) {
    segments.pop();
  }
  return segments.join('~');
}

export function decodeShortOrderPayload(encoded: string): PublicOrderLinkPayload | null {
  try {
    if (!encoded || encoded.length > 6000) return null;
    const parts = encoded.split('~');
    const rawPn = decodeShortSeg(parts[0] ?? '').trim();
    const rawName = decodeShortSeg(parts[1] ?? '').trim();
    if (!rawPn && !rawName) return null;

    const pn = formatDisplayPrintNumber(rawPn || rawName);
    const name = (rawName || pn).slice(0, 120);

    const rawPrice = Number((parts[3] ?? '').trim());
    const basePrice = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : undefined;

    const rawSizes = (parts[4] ?? '').trim();
    const sizes = rawSizes
      ? rawSizes
          .split(',')
          .map((s) => decodeShortSeg(s).trim())
          .filter(Boolean)
          .slice(0, 20)
      : [];

    const wa = (parts[5] ?? '').replace(/\D/g, '').slice(0, 15) || undefined;
    const dn = decodeShortSeg(parts[6] ?? '').trim().slice(0, 40) || undefined;
    const bn = decodeShortSeg(parts[7] ?? '').trim().slice(0, 60) || undefined;
    const cuRaw = decodeShortSeg(parts[8] ?? '').trim().toUpperCase();
    const cu = cuRaw && cuRaw.length <= 6 ? cuRaw : 'INR';

    const rawColors = (parts[2] ?? '').trim();
    const colors: PublicOrderColorOption[] = rawColors
      ? rawColors
          .split(',')
          .map((token) => {
            const sub = token.split(':');
            const cName = decodeShortSeg(sub[0] ?? '').trim().slice(0, 60);
            if (!cName) return null;

            let cPrice = basePrice;
            let cPn = pn;
            let cHex = guessColorHex(cName) ?? '#64748B';

            for (let i = 1; i < sub.length; i++) {
              const tag = sub[i];
              if (!tag) continue;
              if (tag.startsWith('p')) {
                const parsed = Number(tag.slice(1));
                if (Number.isFinite(parsed) && parsed > 0) cPrice = parsed;
              } else if (tag.startsWith('f')) {
                const code = decodeShortSeg(tag.slice(1)).trim();
                if (code) cPn = formatDisplayPrintNumber(code);
              } else if (tag.startsWith('h')) {
                const hex = normalizeHex6(tag.slice(1));
                if (hex) cHex = `#${hex}`;
              }
            }

            const opt: PublicOrderColorOption = { n: cName, h: cHex, pn: cPn };
            if (dn) opt.dn = dn;
            if (cPrice) opt.p = cPrice;
            return opt;
          })
          .filter((item): item is PublicOrderColorOption => item !== null)
          .slice(0, 20)
      : [];

    const paymentDecoded = decodePaymentSegment(parts[9]);

    return {
      v: 1,
      vid: '',
      pn: pn.slice(0, 40),
      dn,
      n: name,
      p: basePrice,
      cu,
      c: colors,
      s: sizes,
      bn,
      wa,
      ...paymentDecoded,
    };
  } catch {
    return null;
  }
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

const SAFE_SHARE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_SHORT_CODE_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const LIVE_STORE_FALLBACK_ORIGIN = 'https://inventory-swart-xi.vercel.app';

export function getPublicStoreOrigin(): string {
  if (typeof window === 'undefined') return LIVE_STORE_FALLBACK_ORIGIN;
  const host = window.location.hostname.toLowerCase();
  // AI Studio preview domains (*.run.app) are long, internal, and require login.
  // Use the live public storefront domain so shared links look clean & trustworthy.
  if (host.endsWith('.run.app') || host.endsWith('.aistudio.google.com')) {
    return LIVE_STORE_FALLBACK_ORIGIN;
  }
  return window.location.origin;
}

export function buildShortProductUrl(printCode?: string, fallbackVariantId?: string): string {
  const origin = getPublicStoreOrigin();
  const rawCode = (printCode || '').trim().replace(/\s+/g, '-');
  if (rawCode && SAFE_SHORT_CODE_RE.test(rawCode)) {
    return `${origin}/p/${encodeURIComponent(rawCode.toUpperCase())}`;
  }
  const cleanVid = (fallbackVariantId || '').trim();
  if (cleanVid && SAFE_SHARE_ID_RE.test(cleanVid)) {
    return `${origin}/p/${encodeURIComponent(cleanVid)}`;
  }
  return origin;
}

export function buildProductOrderUrl(
  payload: PublicOrderLinkPayload,
  photoId?: string,
): string {
  const encoded = encodeShortOrderPayload(payload);
  const origin = window.location.origin;
  const cleanVid = (payload.vid || '').trim();
  const cleanPid = (photoId || '').trim();

  if (cleanVid && SAFE_SHARE_ID_RE.test(cleanVid)) {
    const params = new URLSearchParams();
    params.set('v', cleanVid);
    if (cleanPid && SAFE_SHARE_ID_RE.test(cleanPid)) {
      params.set('p', cleanPid);
    }
    return `${origin}/share?${params.toString()}#o=${encoded}`;
  }

  const base = `${origin}${window.location.pathname}`;
  return `${base}#o=${encoded}`;
}

export function readOrderLinkFromHash(hash?: string): PublicOrderLinkPayload | null {
  const rawHash = (hash ?? window.location.hash ?? '').trim();
  if (rawHash.startsWith('#o=')) {
    return decodeShortOrderPayload(rawHash.slice('#o='.length).trim());
  }
  if (rawHash.startsWith('#order=')) {
    return decodeOrderLinkPayload(rawHash.slice('#order='.length).trim());
  }
  return null;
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
