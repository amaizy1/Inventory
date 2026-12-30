import type { LanguageMode } from '../types/catalogue';

export interface CategoryDefinition {
  name: string;
  hi: string;
  tint: string;
  accent: string;
  short: string;
  isCustom?: boolean;
}

export const DEFAULT_CATEGORIES: CategoryDefinition[] = [
  { name: 'Kurti', hi: 'कुर्ती', tint: '#EEF2FF', accent: '#3730A3', short: 'KT' },
  { name: 'Saree', hi: 'साड़ी', tint: '#FDF2F8', accent: '#9D174D', short: 'SR' },
  { name: 'Suit', hi: 'सूट', tint: '#ECFDF5', accent: '#047857', short: 'ST' },
  { name: 'Lehenga', hi: 'लहंगा', tint: '#FFFBEB', accent: '#B45309', short: 'LH' },
  { name: 'Gown', hi: 'गाउन', tint: '#F5F3FF', accent: '#6D28D9', short: 'GW' },
  { name: 'Western', hi: 'वेस्टर्न', tint: '#F0F9FF', accent: '#0369A1', short: 'WS' },
  { name: 'Dupatta', hi: 'दुपट्टा', tint: '#FFF1F2', accent: '#BE123C', short: 'DP' },
  { name: 'Bottomwear', hi: 'बॉटमवियर', tint: '#F1F5F9', accent: '#334155', short: 'BT' },
  { name: 'Men', hi: 'मेन्स', tint: '#EFF6FF', accent: '#1D4ED8', short: 'MN' },
  { name: 'Kids', hi: 'किड्स', tint: '#FEF3C7', accent: '#92400E', short: 'KD' },
];

const CUSTOM_PALETTES = [
  { tint: '#EEF2FF', accent: '#1D2B4F' },
  { tint: '#ECFDF5', accent: '#065F46' },
  { tint: '#FFF7ED', accent: '#9A3412' },
  { tint: '#FDF2F8', accent: '#9D174D' },
  { tint: '#F5F3FF', accent: '#5B21B6' },
  { tint: '#F0FDFA', accent: '#115E59' },
];

export function getCategoryDisplayLabel(cat: CategoryDefinition, lang: LanguageMode): string {
  if (lang === 'hi') return cat.hi;
  return cat.name;
}

export function buildCategoryList(
  customNames: string[],
  usedCategoryNames: string[],
): CategoryDefinition[] {
  const seen = new Set<string>();
  const list: CategoryDefinition[] = [];

  for (const def of DEFAULT_CATEGORIES) {
    seen.add(def.name.toLowerCase());
    list.push(def);
  }

  let paletteIdx = 0;
  for (const raw of [...customNames, ...usedCategoryNames]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const pal = CUSTOM_PALETTES[paletteIdx % CUSTOM_PALETTES.length];
    paletteIdx++;
    list.push({
      name: clean,
      hi: clean,
      tint: pal.tint,
      accent: pal.accent,
      short: clean.slice(0, 2).toUpperCase(),
      isCustom: true,
    });
  }

  return list;
}
