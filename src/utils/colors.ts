import type { ColorPreset } from '../types/catalogue';

export const COLOR_PRESETS: ColorPreset[] = [
  { name: 'Red', hi: 'लाल', hex: '#B91C1C' },
  { name: 'Blue', hi: 'नीला', hex: '#1D4ED8' },
  { name: 'Black', hi: 'काला', hex: '#18181B' },
  { name: 'Green', hi: 'हरा', hex: '#047857' },
  { name: 'Mustard', hi: 'मस्टर्ड / सरसों', hex: '#C69214' },
  { name: 'Maroon', hi: 'मैरून', hex: '#6B1D2A' },
  { name: 'Navy', hi: 'नेवी ब्लू', hex: '#1E293B' },
  { name: 'White', hi: 'सफ़ेद', hex: '#F4F4F5' },
  { name: 'Pink', hi: 'गुलाबी', hex: '#DB2777' },
  { name: 'Yellow', hi: 'पीला', hex: '#EAB308' },
  { name: 'Orange', hi: 'नारंगी', hex: '#EA580C' },
  { name: 'Purple', hi: 'बैंगनी', hex: '#6D28D9' },
  { name: 'Beige', hi: 'बेज / क्रीम', hex: '#D6C7B2' },
  { name: 'Grey', hi: 'ग्रे / स्लेटी', hex: '#64748B' },
  { name: 'Teal', hi: 'टील / मोरपंखी', hex: '#0F766E' },
  { name: 'Brown', hi: 'भूरा', hex: '#78350F' },
];

export function guessColorHex(colorName: string): string | null {
  const clean = colorName.trim().toLowerCase();
  if (!clean) return null;

  for (const preset of COLOR_PRESETS) {
    if (
      clean === preset.name.toLowerCase() ||
      clean.includes(preset.name.toLowerCase()) ||
      preset.hi.toLowerCase().includes(clean) ||
      clean.includes(preset.hi.split('/')[0].trim().toLowerCase())
    ) {
      return preset.hex;
    }
  }

  const extras: Record<string, string> = {
    crimson: '#9F1239',
    wine: '#581C2E',
    royal: '#1D4ED8',
    sky: '#0284C7',
    turquoise: '#0891B2',
    mint: '#10B981',
    olive: '#4D7C0F',
    emerald: '#047857',
    sage: '#6B8E78',
    gold: '#CA8A04',
    golden: '#CA8A04',
    cream: '#EDE4D3',
    ivory: '#F5F0E6',
    offwhite: '#F3F4F6',
    peach: '#FDBA74',
    coral: '#F43F5E',
    magenta: '#C026D3',
    lavender: '#A78BFA',
    rust: '#B45309',
    chocolate: '#451A03',
    coffee: '#5C3A21',
    charcoal: '#27272A',
    silver: '#94A3B8',
    khaki: '#A39773',
    rani: '#BE185D',
    mehndi: '#657A32',
    haldi: '#D97706',
    firozi: '#06B6D4',
    jamuni: '#581C87',
    gajri: '#FB7185',
    peela: '#EAB308',
    safed: '#F4F4F5',
    lal: '#B91C1C',
    neela: '#1D4ED8',
    kala: '#18181B',
    hara: '#047857',
    gulabi: '#DB2777',
    bhoora: '#78350F',
  };

  for (const [token, hex] of Object.entries(extras)) {
    if (clean.includes(token)) return hex;
  }

  return null;
}

export function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.78;
}
