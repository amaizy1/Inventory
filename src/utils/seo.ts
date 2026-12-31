import type {
  DesignVariant,
  GarmentDetails,
  MainDesign,
  MainDesignWithDetails,
  ProductSeoData,
} from '../types/catalogue';

export interface SeoCheckItem {
  score: number;
  max: number;
  status: 'good' | 'warn' | 'missing';
  message: string;
}

export interface SeoScoreFlags {
  missingKeywords: boolean;
  missingAlt: boolean;
  missingSlug: boolean;
  duplicateTitle: boolean;
  duplicateDescription: boolean;
  keywordStuffing: boolean;
  shortTitle: boolean;
  shortDescription: boolean;
}

export interface SeoScoreResult {
  score: number;
  grade: 'good' | 'fair' | 'poor';
  breakdown: {
    title: SeoCheckItem;
    description: SeoCheckItem;
    keywords: SeoCheckItem;
    imageAlt: SeoCheckItem;
    uniqueness: SeoCheckItem;
    url: SeoCheckItem;
  };
  suggestions: string[];
  flags: SeoScoreFlags;
}

export interface SeoDashboardItem {
  group: MainDesignWithDetails;
  effectiveSeo: ProductSeoData;
  result: SeoScoreResult;
}

export interface SeoDashboardStats {
  totalProducts: number;
  optimizedCount: number;
  needsImprovementCount: number;
  missingKeywordsCount: number;
  missingAltCount: number;
  duplicateTitlesCount: number;
  duplicateDescriptionsCount: number;
  averageScore: number;
  items: SeoDashboardItem[];
}

export const SEO_LIMITS = {
  metaTitle: 120,
  metaDescription: 320,
  focusKeyword: 80,
  secondaryKeywordsMax: 10,
  secondaryKeywordsRuleMax: 15,
  secondaryKeywordLen: 60,
  slug: 120,
  imageAlt: 200,
  tagsMax: 12,
  tagsRuleMax: 20,
  tagLen: 40,
} as const;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'our', 'are', 'was',
  'were', 'in', 'on', 'of', 'to', 'a', 'an', 'by', 'at', 'is', 'it', 'as', 'or',
  'no', 'all', 'best', 'shop', 'buy', 'online', 'direct', 'order', 'new', 'available',
]);

function normalizeSpace(raw?: string): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim();
}

function titleCaseWord(raw: string): string {
  const clean = normalizeSpace(raw);
  if (!clean) return '';
  return clean
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function truncateAtWord(text: string, maxLen: number): string {
  const clean = normalizeSpace(text);
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > maxLen * 0.65) {
    return sliced.slice(0, lastSpace).replace(/[,;|–—-]+$/, '').trim();
  }
  return sliced.replace(/[,;|–—-]+$/, '').trim();
}

function countOccurrences(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.trim().toLowerCase();
  if (!n || n.length < 2) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = h.indexOf(n, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + n.length;
  }
  return count;
}

function extractCoreTokens(phrase: string): string[] {
  return phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function uniqueCaseInsensitive(items: string[], maxCount: number, maxLen: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const clean = normalizeSpace(raw).slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function slugifySeo(raw: string, maxLen = 80): string {
  const ascii = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!ascii) return '';
  if (ascii.length <= maxLen) return ascii;
  const cut = ascii.slice(0, maxLen);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > maxLen * 0.6 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
}

export function isValidSeoSlug(slug?: string): boolean {
  const clean = normalizeSpace(slug);
  if (!clean || clean.length > SEO_LIMITS.slug) return false;
  return SLUG_RE.test(clean);
}

/**
 * Sanitizes SEO object strictly matching firebase-blueprint.json & firestore.rules constraints.
 */
export function cleanProductSeo(raw?: ProductSeoData | null): ProductSeoData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const metaTitle = normalizeSpace(raw.metaTitle).slice(0, SEO_LIMITS.metaTitle);
  const metaDescription = normalizeSpace(raw.metaDescription).slice(0, SEO_LIMITS.metaDescription);
  const focusKeyword = normalizeSpace(raw.focusKeyword).slice(0, SEO_LIMITS.focusKeyword);
  const slug = slugifySeo(raw.slug ?? '', SEO_LIMITS.slug);
  const imageAlt = normalizeSpace(raw.imageAlt).slice(0, SEO_LIMITS.imageAlt);
  const secondaryKeywords = Array.isArray(raw.secondaryKeywords)
    ? uniqueCaseInsensitive(
        raw.secondaryKeywords.filter((k): k is string => typeof k === 'string'),
        SEO_LIMITS.secondaryKeywordsRuleMax,
        SEO_LIMITS.secondaryKeywordLen,
      )
    : [];
  const tags = Array.isArray(raw.tags)
    ? uniqueCaseInsensitive(
        raw.tags.filter((t): t is string => typeof t === 'string'),
        SEO_LIMITS.tagsRuleMax,
        SEO_LIMITS.tagLen,
      )
    : [];

  if (
    !metaTitle &&
    !metaDescription &&
    !focusKeyword &&
    secondaryKeywords.length === 0 &&
    !slug &&
    !imageAlt &&
    tags.length === 0
  ) {
    return undefined;
  }

  const out: ProductSeoData = {};
  if (metaTitle) out.metaTitle = metaTitle;
  if (metaDescription) out.metaDescription = metaDescription;
  if (focusKeyword) out.focusKeyword = focusKeyword;
  if (secondaryKeywords.length > 0) out.secondaryKeywords = secondaryKeywords;
  if (slug) out.slug = slug;
  if (imageAlt) out.imageAlt = imageAlt;
  if (tags.length > 0) out.tags = tags;
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) {
    out.updatedAt = raw.updatedAt.trim().slice(0, 40);
  }
  return out;
}

export function getDisplayAltText(
  mainDesign: MainDesign,
  variant?: Pick<DesignVariant, 'colorName' | 'designNumber' | 'shareCode'> | null,
): string {
  const customAlt = normalizeSpace(mainDesign.seo?.imageAlt);
  if (customAlt) {
    if (variant?.colorName && !customAlt.toLowerCase().includes(variant.colorName.trim().toLowerCase())) {
      return `${customAlt} – ${variant.colorName.trim()}`.slice(0, SEO_LIMITS.imageAlt);
    }
    return customAlt;
  }
  const d: GarmentDetails = mainDesign.details ?? {};
  const parts = [
    variant?.colorName,
    d.fabric,
    d.pattern && d.pattern.toLowerCase() !== 'solid' ? d.pattern : '',
    d.fitShape,
    mainDesign.title || mainDesign.category || mainDesign.mainDesignCode,
  ]
    .map((p) => normalizeSpace(p))
    .filter(Boolean);
  return parts.join(' ').slice(0, SEO_LIMITS.imageAlt) || mainDesign.mainDesignCode;
}

export interface GenerateSeoInput {
  mainDesignCode: string;
  title?: string;
  description?: string;
  category?: string;
  details?: GarmentDetails;
  price?: number;
  variants?: Array<Pick<DesignVariant, 'colorName' | 'designNumber' | 'shareCode'>>;
  storeName?: string;
  existingDesigns?: Array<Pick<MainDesign, 'id' | 'seo'>>;
  excludeDesignId?: string;
}

function inferGarmentType(title: string, category: string): string {
  const combined = `${title} ${category}`.toLowerCase();
  if (combined.includes('kurti set') || combined.includes('kurta set')) return 'Kurta Set';
  if (combined.includes('anarkali')) return 'Anarkali Kurti';
  if (combined.includes('sharara')) return 'Sharara Suit';
  if (combined.includes('gharara')) return 'Gharara Suit';
  if (combined.includes('lehenga')) return 'Lehenga';
  if (combined.includes('saree') || combined.includes('sari')) return 'Saree';
  if (combined.includes('co-ord') || combined.includes('coord')) return 'Co-ord Set';
  if (combined.includes('gown')) return 'Gown';
  if (combined.includes('palazzo')) return 'Kurti Palazzo Set';
  if (combined.includes('suit')) return 'Suit Set';
  if (combined.includes('kurti') || combined.includes('kurta')) return 'Kurti';
  if (combined.includes('top')) return 'Top';
  if (combined.includes('dress')) return 'Dress';
  return category ? titleCaseWord(category) : 'Ladies Garment';
}

function deduplicatePartList(parts: string[]): string[] {
  const result: string[] = [];
  const lowerJoined = () => result.join(' ').toLowerCase();
  for (const raw of parts) {
    const clean = normalizeSpace(raw);
    if (!clean) continue;
    const lc = clean.toLowerCase();
    if (lowerJoined().includes(lc)) continue;
    result.push(clean);
  }
  return result;
}

/**
 * Generates accurate, non-misleading, unique SEO metadata strictly from actual product attributes.
 */
export function generateProductSeo(input: GenerateSeoInput): ProductSeoData {
  const d: GarmentDetails = input.details ?? {};
  const rawTitle = normalizeSpace(input.title);
  const rawCategory = normalizeSpace(input.category);
  const rawDesc = normalizeSpace(input.description);
  const rawCode = normalizeSpace(input.mainDesignCode);
  const storeName = normalizeSpace(input.storeName);

  const fabric = normalizeSpace(d.fabric);
  const pattern = normalizeSpace(d.pattern);
  const fitShape = normalizeSpace(d.fitShape);
  const neck = normalizeSpace(d.neck);
  const sleeveLength = normalizeSpace(d.sleeveLength);
  const length = normalizeSpace(d.length);
  const bottomType = normalizeSpace(d.bottomType);
  const bottomFabric = normalizeSpace(d.bottomFabric);
  const dupattaFabric = normalizeSpace(d.dupattaFabric);
  const stitchType = normalizeSpace(d.stitchType);
  const sizes = (d.sizes ?? []).map((s) => normalizeSpace(s)).filter(Boolean);

  const colorList = uniqueCaseInsensitive(
    (input.variants ?? [])
      .map((v) => v.colorName)
      .filter((c) => c && c.toLowerCase() !== 'unspecified' && c.toLowerCase() !== 'standard'),
    6,
    40,
  );
  const primaryColor = colorList[0] ?? '';
  const garmentType = inferGarmentType(rawTitle, rawCategory);
  const baseLabel = rawTitle || garmentType;

  // Determine existing titles/descriptions/slugs to keep every product unique
  const otherTitles = new Set<string>();
  const otherDescriptions = new Set<string>();
  const otherSlugs = new Set<string>();
  for (const item of input.existingDesigns ?? []) {
    if (input.excludeDesignId && item.id === input.excludeDesignId) continue;
    if (item.seo?.metaTitle) otherTitles.add(item.seo.metaTitle.trim().toLowerCase());
    if (item.seo?.metaDescription) otherDescriptions.add(item.seo.metaDescription.trim().toLowerCase());
    if (item.seo?.slug) otherSlugs.add(item.seo.slug.trim().toLowerCase());
  }

  // 1. Focus Keyword (natural, 2-4 words grounded in real attributes)
  const focusParts = deduplicatePartList([
    primaryColor && colorList.length <= 2 ? primaryColor : '',
    fabric,
    pattern && pattern.toLowerCase() !== 'solid' ? pattern : '',
    rawTitle || garmentType,
  ]);
  const focusKeyword = truncateAtWord(
    focusParts.slice(0, 4).join(' ') || `Women ${garmentType}`,
    SEO_LIMITS.focusKeyword,
  );

  // 2. SEO Title (30-60 chars ideal, unique across catalogue)
  const titleParts = deduplicatePartList([
    primaryColor && colorList.length <= 2 ? titleCaseWord(primaryColor) : '',
    fabric ? titleCaseWord(fabric) : '',
    pattern && pattern.toLowerCase() !== 'solid' ? titleCaseWord(pattern) : '',
    fitShape ? titleCaseWord(fitShape) : '',
    baseLabel,
    bottomType && bottomType.toLowerCase() !== 'no bottom' ? `with ${titleCaseWord(bottomType)}` : '',
  ]);
  let candidateTitle = truncateAtWord(titleParts.join(' '), 58);
  if (candidateTitle.length < 32) {
    const withAudience = `${candidateTitle} for Women`;
    if (withAudience.length <= 60) candidateTitle = withAudience;
  }
  if (candidateTitle.length < 32 && rawCode) {
    const withCode = `${candidateTitle} (${rawCode})`;
    if (withCode.length <= 60) candidateTitle = withCode;
  }
  if (candidateTitle.length < 32 && storeName) {
    const withBrand = `${candidateTitle} | ${storeName}`;
    if (withBrand.length <= 60) candidateTitle = withBrand;
  }
  if (otherTitles.has(candidateTitle.toLowerCase()) && rawCode) {
    candidateTitle = truncateAtWord(`${candidateTitle} – ${rawCode}`, 60);
  }
  if (otherTitles.has(candidateTitle.toLowerCase()) && primaryColor) {
    candidateTitle = truncateAtWord(`${candidateTitle} ${primaryColor} ${rawCode}`, 60);
  }
  if (otherTitles.has(candidateTitle.toLowerCase())) {
    let idx = 2;
    while (idx < 50 && otherTitles.has(`${truncateAtWord(candidateTitle, 54)} #${idx}`.toLowerCase())) {
      idx += 1;
    }
    candidateTitle = `${truncateAtWord(candidateTitle, 54)} #${idx}`;
  }

  // 3. SEO Meta Description (120-160 chars ideal, factual, unique, CTA included)
  const specPhrases: string[] = [];
  if (fabric) specPhrases.push(`${fabric} fabric`);
  if (pattern) specPhrases.push(`${pattern} pattern`);
  if (fitShape) specPhrases.push(`${fitShape} fit`);
  if (neck) specPhrases.push(`${neck} neck`);
  if (sleeveLength) specPhrases.push(sleeveLength.toLowerCase());
  if (length) specPhrases.push(length.toLowerCase());
  if (bottomType && bottomType.toLowerCase() !== 'no bottom') {
    specPhrases.push(
      bottomFabric ? `${bottomFabric} ${bottomType.toLowerCase()}` : bottomType.toLowerCase(),
    );
  }
  if (dupattaFabric && dupattaFabric.toLowerCase() !== 'no dupatta') {
    specPhrases.push(`${dupattaFabric} dupatta`);
  }
  if (stitchType) specPhrases.push(stitchType.toLowerCase());

  const opening = `Shop ${focusKeyword}`;
  const detailSnippet =
    specPhrases.length > 0
      ? ` crafted with ${specPhrases.slice(0, 4).join(', ')}`
      : rawDesc
        ? ` – ${truncateAtWord(rawDesc, 68)}`
        : '';
  const colorSnippet =
    colorList.length > 1
      ? ` in ${colorList.slice(0, 3).join(', ')}${colorList.length > 3 ? ' & more' : ''} colors`
      : colorList.length === 1 && !focusKeyword.toLowerCase().includes(colorList[0].toLowerCase())
        ? ` in ${colorList[0]}`
        : '';
  const sizeSnippet =
    sizes.length > 0
      ? ` (Sizes: ${sizes.slice(0, 5).join(', ')})`
      : '';
  const cta = rawCode
    ? ` Design ${rawCode}. Order directly online or on WhatsApp.`
    : ' Order directly online or on WhatsApp.';

  let candidateDesc = normalizeSpace(`${opening}${detailSnippet}${colorSnippet}${sizeSnippet}.${cta}`);
  if (candidateDesc.length > 160) {
    candidateDesc = normalizeSpace(`${opening}${detailSnippet}${colorSnippet}.${cta}`);
  }
  if (candidateDesc.length > 160) {
    candidateDesc = truncateAtWord(`${opening}${detailSnippet}.${cta}`, 158);
    if (!candidateDesc.endsWith('.')) candidateDesc += '.';
  }
  if (candidateDesc.length < 115) {
    const extra = rawDesc
      ? ` ${truncateAtWord(rawDesc, 150 - candidateDesc.length)}`
      : ' View full-resolution photos and pick your preferred size today.';
    candidateDesc = truncateAtWord(`${candidateDesc}${extra}`, 158);
    if (!candidateDesc.endsWith('.')) candidateDesc += '.';
  }
  if (otherDescriptions.has(candidateDesc.toLowerCase()) && rawCode) {
    candidateDesc = truncateAtWord(`Design ${rawCode}: ${candidateDesc}`, 158);
    if (!candidateDesc.endsWith('.')) candidateDesc += '.';
  }

  // 4. Secondary Keywords (5-10 relevant, grounded keywords — never misleading)
  const kwPool: string[] = [];
  const lowerType = garmentType.toLowerCase();
  if (fabric) {
    kwPool.push(`${fabric.toLowerCase()} ${lowerType}`);
    kwPool.push(`women ${fabric.toLowerCase()} ${lowerType}`);
  }
  if (primaryColor) {
    kwPool.push(`${primaryColor.toLowerCase()} ${lowerType}`);
    if (fabric) kwPool.push(`${primaryColor.toLowerCase()} ${fabric.toLowerCase()} ${lowerType}`);
  }
  if (pattern && pattern.toLowerCase() !== 'solid') {
    kwPool.push(`${pattern.toLowerCase()} ${lowerType}`);
  }
  if (fitShape) {
    kwPool.push(`${fitShape.toLowerCase()} ${lowerType}`);
  }
  if (bottomType && bottomType.toLowerCase() !== 'no bottom') {
    kwPool.push(`${lowerType} with ${bottomType.toLowerCase()}`);
  }
  if (dupattaFabric && dupattaFabric.toLowerCase() !== 'no dupatta') {
    kwPool.push(`${dupattaFabric.toLowerCase()} dupatta ${lowerType}`);
  }
  if (neck) {
    kwPool.push(`${neck.toLowerCase()} neck ${lowerType}`);
  }
  if (length) {
    kwPool.push(`${length.toLowerCase()} ${lowerType}`);
  }
  if (rawCategory && rawCategory.toLowerCase() !== lowerType) {
    kwPool.push(`ladies ${rawCategory.toLowerCase()}`);
  }
  kwPool.push(`ladies ${lowerType} online`);
  kwPool.push(`${lowerType} for women`);
  kwPool.push(`latest ${lowerType} design`);
  kwPool.push(`ethnic wear for women`);
  if (rawTitle && rawTitle.toLowerCase() !== focusKeyword.toLowerCase()) {
    kwPool.push(rawTitle.toLowerCase());
  }

  const secondaryKeywords = uniqueCaseInsensitive(
    kwPool.filter((kw) => kw.toLowerCase() !== focusKeyword.toLowerCase()),
    8,
    SEO_LIMITS.secondaryKeywordLen,
  );

  // 5. Image ALT Text (natural, descriptive, <= 125 chars ideal)
  const altParts = deduplicatePartList([
    primaryColor ? titleCaseWord(primaryColor) : '',
    fabric ? titleCaseWord(fabric) : '',
    pattern && pattern.toLowerCase() !== 'solid' ? titleCaseWord(pattern) : '',
    fitShape ? titleCaseWord(fitShape) : '',
    rawTitle || garmentType,
    neck ? `with ${neck} neck` : '',
    sleeveLength ? `and ${sleeveLength.toLowerCase()}` : '',
  ]);
  let imageAlt = truncateAtWord(altParts.join(' '), 125);
  if (imageAlt.length < 22) {
    imageAlt = truncateAtWord(`${imageAlt || garmentType} design photo ${rawCode}`.trim(), 125);
  }

  // 6. SEO URL Slug (unique, keyword-rich, lowercase kebab-case)
  const slugBase = slugifySeo(
    [focusKeyword, rawCode].filter(Boolean).join(' '),
    72,
  );
  let slug = slugBase || slugifySeo(rawCode || 'garment-design', 40) || 'product';
  if (otherSlugs.has(slug)) {
    let n = 2;
    while (n < 100 && otherSlugs.has(`${slug}-${n}`)) n += 1;
    slug = `${slug}-${n}`;
  }

  // 7. Product Tags (short real attributes for catalogue & SEO)
  const tagPool: string[] = [
    rawCategory || garmentType,
    fabric,
    pattern,
    fitShape,
    stitchType,
    bottomType && bottomType.toLowerCase() !== 'no bottom' ? bottomType : '',
    neck,
    ...colorList.slice(0, 4),
    sizes.length > 0 ? 'Multi Size' : '',
  ];
  const tags = uniqueCaseInsensitive(tagPool, 10, SEO_LIMITS.tagLen);

  return cleanProductSeo({
    metaTitle: candidateTitle,
    metaDescription: candidateDesc,
    focusKeyword,
    secondaryKeywords,
    slug,
    imageAlt,
    tags,
    updatedAt: new Date().toISOString(),
  }) ?? {
    metaTitle: candidateTitle,
    metaDescription: candidateDesc,
    focusKeyword,
    secondaryKeywords,
    slug,
    imageAlt,
    tags,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Computes a transparent 0-100 SEO score with breakdown and practical improvement tips.
 */
export function scoreProductSeo(
  mainDesign: Pick<MainDesign, 'id' | 'mainDesignCode' | 'title' | 'description' | 'category' | 'seo'>,
  allMainDesigns: Array<Pick<MainDesign, 'id' | 'title' | 'description' | 'seo'>>,
): SeoScoreResult {
  const seo = mainDesign.seo;
  const metaTitle = normalizeSpace(seo?.metaTitle);
  const metaDesc = normalizeSpace(seo?.metaDescription);
  const focusKw = normalizeSpace(seo?.focusKeyword);
  const secondaryKws = (seo?.secondaryKeywords ?? []).map((k) => normalizeSpace(k)).filter(Boolean);
  const slug = normalizeSpace(seo?.slug);
  const imageAlt = normalizeSpace(seo?.imageAlt);
  const tags = (seo?.tags ?? []).map((t) => normalizeSpace(t)).filter(Boolean);

  const suggestions: string[] = [];
  const coreTokens = extractCoreTokens(focusKw || mainDesign.title || mainDesign.category || '');

  // Keyword stuffing detection
  const titleKwCount = focusKw ? countOccurrences(metaTitle, focusKw) : 0;
  const descKwCount = focusKw ? countOccurrences(metaDesc, focusKw) : 0;
  const keywordStuffing =
    Boolean(focusKw) && (titleKwCount > 2 || descKwCount > 3 || titleKwCount + descKwCount > 4);

  // 1. Title Optimization (20 pts)
  let titleScore = 0;
  const shortTitle = metaTitle.length > 0 && metaTitle.length < 30;
  if (!metaTitle) {
    suggestions.push('Add an SEO-friendly Product Title (30–60 characters).');
  } else {
    titleScore += 8;
    if (metaTitle.length >= 30 && metaTitle.length <= 65) {
      titleScore += 6;
    } else if (metaTitle.length >= 18 && metaTitle.length <= 80) {
      titleScore += 3;
      suggestions.push(
        metaTitle.length < 30
          ? 'Lengthen SEO title to 30–60 characters with fabric or color.'
          : 'Shorten SEO title under 60 characters so Google does not cut it off.',
      );
    } else {
      suggestions.push('Aim for an SEO title between 30 and 60 characters.');
    }
    const lowerTitle = metaTitle.toLowerCase();
    const hasCoreInTitle =
      (focusKw && lowerTitle.includes(focusKw.toLowerCase())) ||
      coreTokens.some((tok) => lowerTitle.includes(tok));
    if (hasCoreInTitle) {
      titleScore += 4;
    } else if (focusKw) {
      suggestions.push(`Include focus keyword "${focusKw}" inside the SEO title.`);
    }
    if (titleKwCount <= 1) {
      titleScore += 2;
    } else {
      suggestions.push('Avoid repeating the focus keyword multiple times in the title.');
    }
  }
  const titleCheck: SeoCheckItem = {
    score: titleScore,
    max: 20,
    status: titleScore >= 16 ? 'good' : titleScore > 0 ? 'warn' : 'missing',
    message: !metaTitle
      ? 'Missing SEO title'
      : `${metaTitle.length} chars (ideal: 30–60)`,
  };

  // 2. Description Quality (20 pts)
  let descScore = 0;
  const shortDescription = metaDesc.length > 0 && metaDesc.length < 90;
  if (!metaDesc) {
    suggestions.push('Add a unique SEO Meta Description (120–160 characters).');
  } else {
    descScore += 8;
    if (metaDesc.length >= 110 && metaDesc.length <= 165) {
      descScore += 6;
    } else if (metaDesc.length >= 70 && metaDesc.length <= 220) {
      descScore += 3;
      suggestions.push(
        metaDesc.length < 110
          ? 'Expand meta description to 120–160 characters with fabric, fit, and call-to-action.'
          : 'Trim meta description to 160 characters for cleaner Google snippets.',
      );
    } else {
      suggestions.push('Write a meta description between 120 and 160 characters.');
    }
    const lowerDesc = metaDesc.toLowerCase();
    const hasCoreInDesc =
      (focusKw && lowerDesc.includes(focusKw.toLowerCase())) ||
      coreTokens.some((tok) => lowerDesc.includes(tok));
    if (hasCoreInDesc) {
      descScore += 4;
    } else if (focusKw) {
      suggestions.push(`Mention "${focusKw}" naturally in the meta description.`);
    }
    if (!keywordStuffing) {
      descScore += 2;
    }
  }
  const descCheck: SeoCheckItem = {
    score: descScore,
    max: 20,
    status: descScore >= 16 ? 'good' : descScore > 0 ? 'warn' : 'missing',
    message: !metaDesc
      ? 'Missing meta description'
      : `${metaDesc.length} chars (ideal: 120–160)`,
  };

  // 3. Keyword Relevance (20 pts)
  let kwScore = 0;
  const missingKeywords = !focusKw || secondaryKws.length === 0;
  if (focusKw) {
    kwScore += 7;
  } else {
    suggestions.push('Set a clear Focus Keyword (e.g. "Cotton A-line Kurti").');
  }
  if (secondaryKws.length >= 5 && secondaryKws.length <= 10) {
    kwScore += 8;
  } else if (secondaryKws.length >= 3) {
    kwScore += 4;
    suggestions.push(
      secondaryKws.length < 5
        ? `Add ${5 - secondaryKws.length} more secondary keywords (target 5–10).`
        : 'Keep secondary keywords focused to 5–10 terms.',
    );
  } else if (secondaryKws.length > 0) {
    kwScore += 2;
    suggestions.push('Add at least 5 relevant secondary search keywords.');
  } else {
    suggestions.push('Add 5–10 relevant secondary keywords based on fabric, color & pattern.');
  }
  if (tags.length >= 2) {
    kwScore += 3;
  } else {
    suggestions.push('Add product tags (category, fabric, color, style).');
  }
  if (!keywordStuffing) {
    kwScore += 2;
  } else {
    kwScore = Math.max(0, kwScore - 6);
    suggestions.push('Keyword stuffing detected: reduce repeated uses of your focus keyword.');
  }
  const kwCheck: SeoCheckItem = {
    score: kwScore,
    max: 20,
    status: kwScore >= 16 && !keywordStuffing ? 'good' : kwScore > 0 ? 'warn' : 'missing',
    message: !focusKw
      ? 'No focus keyword'
      : `${secondaryKws.length} secondary keywords · ${tags.length} tags`,
  };

  // 4. Image ALT Text (15 pts)
  let altScore = 0;
  const missingAlt = !imageAlt;
  if (missingAlt) {
    suggestions.push('Add descriptive Image ALT Text describing the garment color, fabric & style.');
  } else {
    altScore += 7;
    if (imageAlt.length >= 20 && imageAlt.length <= 130) {
      altScore += 5;
    } else {
      altScore += 2;
      suggestions.push('Keep Image ALT Text between 20 and 125 characters.');
    }
    const lowerAlt = imageAlt.toLowerCase();
    if (coreTokens.length === 0 || coreTokens.some((tok) => lowerAlt.includes(tok))) {
      altScore += 3;
    } else {
      suggestions.push('Include the main product name or fabric inside Image ALT Text.');
    }
  }
  const altCheck: SeoCheckItem = {
    score: altScore,
    max: 15,
    status: altScore >= 12 ? 'good' : altScore > 0 ? 'warn' : 'missing',
    message: missingAlt ? 'Missing image ALT text' : `${imageAlt.length} chars`,
  };

  // 5. Duplicate Content Check (15 pts)
  let dupTitle = false;
  let dupDesc = false;
  const titleNorm = metaTitle.toLowerCase();
  const descNorm = metaDesc.toLowerCase();
  if (titleNorm || descNorm) {
    for (const other of allMainDesigns) {
      if (other.id === mainDesign.id) continue;
      if (titleNorm && normalizeSpace(other.seo?.metaTitle).toLowerCase() === titleNorm) {
        dupTitle = true;
      }
      if (descNorm && normalizeSpace(other.seo?.metaDescription).toLowerCase() === descNorm) {
        dupDesc = true;
      }
      if (dupTitle && dupDesc) break;
    }
  }
  let uniqScore = 0;
  if (metaTitle && !dupTitle) uniqScore += 8;
  else if (dupTitle) suggestions.push('Duplicate SEO title detected — make this title unique.');
  if (metaDesc && !dupDesc) uniqScore += 7;
  else if (dupDesc) suggestions.push('Duplicate meta description detected — customize this product description.');
  const uniqCheck: SeoCheckItem = {
    score: uniqScore,
    max: 15,
    status:
      dupTitle || dupDesc ? 'missing' : metaTitle && metaDesc ? 'good' : 'warn',
    message:
      dupTitle && dupDesc
        ? 'Duplicate title & description'
        : dupTitle
          ? 'Duplicate SEO title'
          : dupDesc
            ? 'Duplicate description'
            : metaTitle && metaDesc
              ? 'Unique title & description'
              : 'Needs unique title & description',
  };

  // 6. URL Structure / Slug (10 pts)
  let urlScore = 0;
  const missingSlug = !slug;
  if (missingSlug) {
    suggestions.push('Add a clean SEO URL slug (e.g. maroon-cotton-kurti-md-001).');
  } else {
    urlScore += 4;
    if (isValidSeoSlug(slug) && slug.length <= 80) {
      urlScore += 3;
    } else {
      suggestions.push('Use only lowercase letters, numbers, and hyphens in the URL slug (under 80 chars).');
    }
    if (coreTokens.length === 0 || coreTokens.some((tok) => slug.toLowerCase().includes(tok))) {
      urlScore += 3;
    } else {
      suggestions.push('Include a product keyword inside the URL slug.');
    }
  }
  const urlCheck: SeoCheckItem = {
    score: urlScore,
    max: 10,
    status: urlScore >= 8 ? 'good' : urlScore > 0 ? 'warn' : 'missing',
    message: missingSlug ? 'Missing URL slug' : `/p/${slug}`,
  };

  const total = Math.min(
    100,
    Math.max(0, titleScore + descScore + kwScore + altScore + uniqScore + urlScore),
  );

  return {
    score: total,
    grade: total >= 80 ? 'good' : total >= 50 ? 'fair' : 'poor',
    breakdown: {
      title: titleCheck,
      description: descCheck,
      keywords: kwCheck,
      imageAlt: altCheck,
      uniqueness: uniqCheck,
      url: urlCheck,
    },
    suggestions: suggestions.slice(0, 6),
    flags: {
      missingKeywords,
      missingAlt,
      missingSlug,
      duplicateTitle: dupTitle,
      duplicateDescription: dupDesc,
      keywordStuffing,
      shortTitle,
      shortDescription,
    },
  };
}

export function computeSeoDashboardStats(mainGroups: MainDesignWithDetails[]): SeoDashboardStats {
  const allMains = mainGroups.map((g) => ({
    id: g.id,
    title: g.title,
    description: g.description,
    seo: g.seo,
  }));

  let optimizedCount = 0;
  let missingKeywordsCount = 0;
  let missingAltCount = 0;
  let duplicateTitlesCount = 0;
  let duplicateDescriptionsCount = 0;
  let scoreSum = 0;

  const items: SeoDashboardItem[] = mainGroups.map((group) => {
    const result = scoreProductSeo(group, allMains);
    scoreSum += result.score;
    if (result.score >= 80) optimizedCount += 1;
    if (result.flags.missingKeywords) missingKeywordsCount += 1;
    if (result.flags.missingAlt) missingAltCount += 1;
    if (result.flags.duplicateTitle) duplicateTitlesCount += 1;
    if (result.flags.duplicateDescription) duplicateDescriptionsCount += 1;
    return {
      group,
      effectiveSeo: group.seo ?? {},
      result,
    };
  });

  // Sort weakest SEO scores first so owner can prioritize fixes easily
  items.sort((a, b) => a.result.score - b.result.score);

  return {
    totalProducts: mainGroups.length,
    optimizedCount,
    needsImprovementCount: mainGroups.length - optimizedCount,
    missingKeywordsCount,
    missingAltCount,
    duplicateTitlesCount,
    duplicateDescriptionsCount,
    averageScore: mainGroups.length > 0 ? Math.round(scoreSum / mainGroups.length) : 0,
    items,
  };
}

export function buildProductCanonicalPath(
  mainDesign: Pick<MainDesign, 'seo' | 'mainDesignCode'>,
  variant?: Pick<DesignVariant, 'shareCode' | 'id'> | null,
): string {
  const slug = slugifySeo(mainDesign.seo?.slug ?? '', 80);
  if (slug) return `/p/${encodeURIComponent(slug)}`;
  const code = (variant?.shareCode || '').trim().toUpperCase();
  if (code) return `/p/${encodeURIComponent(code)}`;
  if (variant?.id) return `/p/${encodeURIComponent(variant.id)}`;
  return '/';
}
