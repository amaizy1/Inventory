import type { MainDesign, VariantWithDetails } from '../types/catalogue';
import { hasPhotoMedia } from './cloudinary';

function getEffectivePrice(v: VariantWithDetails): number {
  return v.price ?? v.mainDesign.price ?? 0;
}

function scoreVariantSimilarity(
  candidate: VariantWithDetails,
  anchorCategory: string,
  anchorFabric: string,
  anchorColor: string,
  anchorPrice: number,
  anchorMainId: string,
): number {
  let score = 0;

  // Prefer cross-selling OTHER main designs first
  if (candidate.mainDesign.id !== anchorMainId) {
    score += 35;
  }

  // Always prefer products that have a photo
  if (hasPhotoMedia(candidate.coverPhoto)) {
    score += 20;
  }

  // Same category
  const candCat = (candidate.mainDesign.category ?? '').trim().toLowerCase();
  if (anchorCategory && candCat && candCat === anchorCategory) {
    score += 45;
  }

  // Same fabric
  const candFabric = (candidate.mainDesign.details?.fabric ?? '').trim().toLowerCase();
  if (anchorFabric && candFabric && candFabric === anchorFabric) {
    score += 20;
  }

  // Similar price range
  const candPrice = getEffectivePrice(candidate);
  if (anchorPrice > 0 && candPrice > 0) {
    const ratio = Math.abs(candPrice - anchorPrice) / anchorPrice;
    if (ratio <= 0.3) score += 25;
    else if (ratio <= 0.55) score += 12;
  } else if (candPrice > 0) {
    score += 6;
  }

  // Same color
  const candColor = candidate.colorName.trim().toLowerCase();
  if (anchorColor && candColor && candColor === anchorColor) {
    score += 12;
  }

  return score;
}

function pickDiverseRanked(
  ranked: { variant: VariantWithDetails; score: number }[],
  limitCount: number,
): VariantWithDetails[] {
  const picked: VariantWithDetails[] = [];
  const usedIds = new Set<string>();
  const usedMainIds = new Set<string>();

  // Pass 1: pick highest-scored item from distinct main designs for maximum discovery
  for (const item of ranked) {
    if (picked.length >= limitCount) break;
    const mid = item.variant.mainDesign.id;
    if (usedMainIds.has(mid)) continue;
    picked.push(item.variant);
    usedIds.add(item.variant.id);
    usedMainIds.add(mid);
  }

  // Pass 2: fill any remaining slots with next best variants
  if (picked.length < limitCount) {
    for (const item of ranked) {
      if (picked.length >= limitCount) break;
      if (usedIds.has(item.variant.id)) continue;
      picked.push(item.variant);
      usedIds.add(item.variant.id);
    }
  }

  return picked;
}

/** Suggests similar & complementary products for a Variant Detail view. */
export function getSuggestedVariantsForProduct(
  currentVariant: VariantWithDetails,
  allVariants: VariantWithDetails[],
  limitCount = 6,
): VariantWithDetails[] {
  const anchorCategory = (currentVariant.mainDesign.category ?? '').trim().toLowerCase();
  const anchorFabric = (currentVariant.mainDesign.details?.fabric ?? '').trim().toLowerCase();
  const anchorColor = currentVariant.colorName.trim().toLowerCase();
  const anchorPrice = getEffectivePrice(currentVariant);
  const anchorMainId = currentVariant.mainDesign.id;

  const ranked = allVariants
    .filter((v) => v.id !== currentVariant.id)
    .map((variant) => ({
      variant,
      score: scoreVariantSimilarity(
        variant,
        anchorCategory,
        anchorFabric,
        anchorColor,
        anchorPrice,
        anchorMainId,
      ),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.variant.createdAt.localeCompare(a.variant.createdAt);
    });

  return pickDiverseRanked(ranked, limitCount);
}

/** Suggests other designs when viewing a Main Design group sheet. */
export function getSuggestedVariantsForMainDesign(
  mainDesign: MainDesign,
  allVariants: VariantWithDetails[],
  limitCount = 6,
): VariantWithDetails[] {
  const anchorCategory = (mainDesign.category ?? '').trim().toLowerCase();
  const anchorFabric = (mainDesign.details?.fabric ?? '').trim().toLowerCase();
  const anchorPrice = mainDesign.price ?? 0;

  const ranked = allVariants
    .filter((v) => v.mainDesign.id !== mainDesign.id)
    .map((variant) => ({
      variant,
      score: scoreVariantSimilarity(
        variant,
        anchorCategory,
        anchorFabric,
        '',
        anchorPrice,
        mainDesign.id,
      ),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.variant.createdAt.localeCompare(a.variant.createdAt);
    });

  return pickDiverseRanked(ranked, limitCount);
}

/** Builds a diverse cross-category "Suggested For You" shelf on the Home screen. */
export function getHomeSuggestedVariants(
  allVariants: VariantWithDetails[],
  limitCount = 8,
): VariantWithDetails[] {
  if (allVariants.length === 0) return [];

  // Prefer variants with photos & prices, grouped by category for variety
  const sorted = [...allVariants].sort((a, b) => {
    const scoreA = (hasPhotoMedia(a.coverPhoto) ? 2 : 0) + (getEffectivePrice(a) > 0 ? 1 : 0);
    const scoreB = (hasPhotoMedia(b.coverPhoto) ? 2 : 0) + (getEffectivePrice(b) > 0 ? 1 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    // Slight variety order vs pure newest-first
    return b.mainDesign.updatedAt.localeCompare(a.mainDesign.updatedAt);
  });

  const buckets = new Map<string, VariantWithDetails[]>();
  const seenMainIds = new Set<string>();
  const leftovers: VariantWithDetails[] = [];

  for (const v of sorted) {
    const mid = v.mainDesign.id;
    if (seenMainIds.has(mid)) {
      leftovers.push(v);
      continue;
    }
    seenMainIds.add(mid);
    const catKey = (v.mainDesign.category ?? '').trim().toLowerCase() || '__general__';
    const list = buckets.get(catKey);
    if (list) list.push(v);
    else buckets.set(catKey, [v]);
  }

  // Round-robin pick across categories so customers discover broader range
  const picked: VariantWithDetails[] = [];
  const bucketLists = Array.from(buckets.values());
  let round = 0;
  let addedAny = true;
  while (picked.length < limitCount && addedAny) {
    addedAny = false;
    for (const list of bucketLists) {
      if (picked.length >= limitCount) break;
      if (round < list.length) {
        picked.push(list[round]);
        addedAny = true;
      }
    }
    round += 1;
  }

  // Fill remaining slots if catalogue has fewer main designs than limit
  if (picked.length < limitCount) {
    for (const v of leftovers) {
      if (picked.length >= limitCount) break;
      picked.push(v);
    }
  }

  return picked;
}
