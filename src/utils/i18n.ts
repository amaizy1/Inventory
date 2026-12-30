import type { LanguageMode } from '../types/catalogue';

type DictEntry = {
  en: string;
  hi: string;
};

const DICT = {
  appName: { en: 'Garment Design Catalogue', hi: 'गारमेंट डिज़ाइन कैटलॉग' },
  shortBrand: { en: 'Design Catalogue', hi: 'डिज़ाइन कैटलॉग' },
  offlineBadge: { en: 'Saved on Device', hi: 'डिवाइस में सेव' },
  offlineBanner: { en: 'Offline Mode — Using locally saved catalogue', hi: 'ऑफ़लाइन मोड — लोकल डेटा चालू है' },

  // Navigation
  navHome: { en: 'Home', hi: 'होम' },
  navCategories: { en: 'Categories', hi: 'कैटेगरी' },
  navDesigns: { en: 'Designs', hi: 'डिज़ाइन' },
  navSearch: { en: 'Search', hi: 'खोजें' },
  navSettings: { en: 'Settings', hi: 'सेटिंग्स' },

  // Home
  addNewDesign: { en: 'Add Design', hi: 'नया डिज़ाइन जोड़ें' },
  addColorExisting: { en: 'Add Color', hi: 'रंग जोड़ें' },
  totalMainDesigns: { en: 'Main Designs', hi: 'मुख्य डिज़ाइन' },
  totalDesignNumbers: { en: 'Design Nos.', hi: 'डिज़ाइन नं.' },
  totalPhotos: { en: 'Photos', hi: 'फ़ोटो' },
  storageUsed: { en: 'Storage', hi: 'स्टोरेज' },
  browseByColor: { en: 'Browse by Color', hi: 'रंग के अनुसार देखें' },
  recentMainDesigns: { en: 'Main Designs', hi: 'मुख्य डिज़ाइन' },
  recentNumbers: { en: 'Recent Design Numbers', hi: 'हाल के डिज़ाइन नं.' },
  viewAll: { en: 'View all', hi: 'सभी देखें' },
  colorsCount: { en: 'colors', hi: 'रंग' },
  colorCount: { en: 'color', hi: 'रंग' },
  photosLabel: { en: 'photos', hi: 'फ़ोटो' },
  photoLabel: { en: 'photo', hi: 'फ़ोटो' },
  noDesignsYet: { en: 'No designs saved yet', hi: 'अभी कोई डिज़ाइन नहीं है' },
  noDesignsHint: {
    en: 'Tap Add Design to save your first main design, color numbers, and garment photos offline.',
    hi: 'पहला मुख्य डिज़ाइन, रंग नंबर और फ़ोटो सेव करने के लिए नया डिज़ाइन जोड़ें दबाएँ।',
  },

  // Designs View
  viewByNumber: { en: 'Design Nos.', hi: 'डिज़ाइन नं.' },
  viewByMain: { en: 'Main Designs', hi: 'मुख्य डिज़ाइन' },
  allColors: { en: 'All', hi: 'सभी' },
  sortNewest: { en: 'Newest', hi: 'नया पहले' },
  sortOldest: { en: 'Oldest', hi: 'पुराना पहले' },
  sortNoAsc: { en: 'Design No. ↑', hi: 'डिज़ाइन नं. ↑' },
  sortNoDesc: { en: 'Design No. ↓', hi: 'डिज़ाइन नं. ↓' },
  sortMainId: { en: 'Main ID ↑', hi: 'मुख्य आईडी ↑' },
  sortPriceAsc: { en: 'Price ↑', hi: 'कीमत ↑' },
  sortPriceDesc: { en: 'Price ↓', hi: 'कीमत ↓' },

  // Search
  searchPlaceholder: {
    en: 'Search Code (f-...), Design No., or Color...',
    hi: 'कोड (f-...), डिज़ाइन नं. या रंग खोजें...',
  },
  searchResults: { en: 'Results', hi: 'परिणाम' },
  searchEmptyTitle: { en: 'No matching designs', hi: 'कोई मिलता डिज़ाइन नहीं मिला' },
  searchEmptyHint: {
    en: 'Try a photo code (e.g. f-482913), design number (e.g. 501), main ID, or color.',
    hi: 'फ़ोटो कोड (जैसे f-482913), डिज़ाइन नं. (जैसे 501), मुख्य आईडी या रंग लिखें।',
  },
  scopeAll: { en: 'All', hi: 'सभी' },
  scopeNumbers: { en: 'Design Nos.', hi: 'डिज़ाइन नं.' },
  scopeMain: { en: 'Main Designs', hi: 'मुख्य डिज़ाइन' },

  // Forms
  modeNewMain: { en: 'New Main Design', hi: 'नया मुख्य डिज़ाइन' },
  modeAddToExisting: { en: 'Add Color to Existing', hi: 'पुराने में रंग जोड़ें' },
  mainDesignIdLabel: { en: 'Main Design ID', hi: 'मुख्य डिज़ाइन आईडी' },
  mainDesignTitleLabel: { en: 'Design Name (optional)', hi: 'डिज़ाइन का नाम (वैकल्पिक)' },
  categoryLabel: { en: 'Category (optional)', hi: 'कैटेगरी (वैकल्पिक)' },
  descriptionLabel: { en: 'Description (optional)', hi: 'विवरण (वैकल्पिक)' },
  selectMainDesign: { en: 'Select Main Design', hi: 'मुख्य डिज़ाइन चुनें' },
  designNumberLabel: { en: 'Design No.', hi: 'डिज़ाइन नं.' },
  colorNameLabel: { en: 'Color Name', hi: 'रंग का नाम' },
  priceLabel: { en: 'Price (₹)', hi: 'कीमत (₹)' },
  variantNotesLabel: { en: 'Notes (optional)', hi: 'नोट्स (वैकल्पिक)' },
  addAnotherColor: { en: 'Add Another Color & Design No.', hi: 'एक और रंग व डिज़ाइन नं. जोड़ें' },
  uploadPhotos: { en: 'Gallery Photos', hi: 'गैलरी से फ़ोटो' },
  takePhoto: { en: 'Camera', hi: 'कैमरा' },
  saveDesign: { en: 'Save Design', hi: 'डिज़ाइन सेव करें' },
  saveChanges: { en: 'Save Changes', hi: 'बदलाव सेव करें' },
  saving: { en: 'Saving...', hi: 'सेव हो रहा है...' },
  cancel: { en: 'Cancel', hi: 'रद्द करें' },
  edit: { en: 'Edit', hi: 'बदलें' },
  delete: { en: 'Delete', hi: 'हटाएँ' },
  close: { en: 'Close', hi: 'बंद करें' },
  otherColorsIn: { en: 'Other colors in', hi: 'अन्य रंग —' },
  allColorsUnder: { en: 'Colors under this Main Design', hi: 'इस मुख्य डिज़ाइन के सभी रंग' },
  dateAdded: { en: 'Date added', hi: 'जोड़ने की तारीख' },
  setCover: { en: 'Set cover', hi: 'मुख्य फ़ोटो' },
  coverPhoto: { en: 'Cover', hi: 'मुख्य' },
  addPhotos: { en: 'Add Photos', hi: 'फ़ोटो जोड़ें' },

  // Settings
  languageSetting: { en: 'Language', hi: 'भाषा' },
  storageSection: { en: 'Local Device Storage', hi: 'लोकल डिवाइस स्टोरेज' },
  backupSection: { en: 'Backup & Restore', hi: 'बैकअप और रीस्टोर' },
  exportZip: { en: 'Export Backup (ZIP + Images)', hi: 'बैकअप डाउनलोड (ZIP + फ़ोटो)' },
  exportJson: { en: 'Export Single File (JSON)', hi: 'एक फ़ाइल बैकअप (JSON)' },
  importBackup: { en: 'Restore Backup (ZIP / JSON)', hi: 'बैकअप रीस्टोर (ZIP / JSON)' },
  installSection: { en: 'Install App on Phone', hi: 'फ़ोन में ऐप इंस्टॉल करें' },
  installApp: { en: 'Install App', hi: 'ऐप इंस्टॉल करें' },
  installed: { en: 'Installed on this device', hi: 'इस डिवाइस पर इंस्टॉल है' },
  dataSafetySection: { en: 'Data Management', hi: 'डेटा प्रबंधन' },
  clearAllData: { en: 'Delete All Catalogue Data', hi: 'सारा डेटा हटाएँ' },
} as const satisfies Record<string, DictEntry>;

export type TranslationKey = keyof typeof DICT;

export function t(key: TranslationKey, lang: LanguageMode, compact = false): string {
  const entry: DictEntry = DICT[key];
  if (lang === 'hi') return entry.hi;
  if (lang === 'en') return entry.en;
  if (compact) return entry.en;
  if (entry.en === entry.hi) return entry.en;
  return `${entry.en} · ${entry.hi}`;
}

export function tPair(key: TranslationKey, lang: LanguageMode): { primary: string; secondary?: string } {
  const entry = DICT[key];
  if (lang === 'hi') return { primary: entry.hi };
  if (lang === 'en') return { primary: entry.en };
  return { primary: entry.en, secondary: entry.hi };
}
