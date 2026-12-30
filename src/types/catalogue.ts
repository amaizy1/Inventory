export type LanguageMode = 'en' | 'hi' | 'both';

export type NavTab = 'home' | 'categories' | 'designs' | 'search' | 'settings';

export type DesignsViewMode = 'numbers' | 'grouped';

export type SortOption =
  | 'newest'
  | 'oldest'
  | 'designNoAsc'
  | 'designNoDesc'
  | 'mainIdAsc'
  | 'priceAsc'
  | 'priceDesc';

export interface MainDesign {
  id: string;
  mainDesignCode: string;
  title: string;
  description: string;
  category?: string;
  price?: number;
  coverVariantId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DesignVariant {
  id: string;
  mainDesignId: string;
  designNumber: string;
  shareCode?: string;
  colorName: string;
  colorHex: string;
  price?: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DesignPhoto {
  id: string;
  variantId: string;
  mainDesignId: string;
  blob?: Blob;
  bytes?: ArrayBuffer;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  sortOrder: number;
  watermarkedCode?: string;
  createdAt: string;
}

export interface AppMeta {
  key: string;
  value: string;
}

export interface VariantWithDetails extends DesignVariant {
  mainDesign: MainDesign;
  photos: DesignPhoto[];
  coverPhoto: DesignPhoto | null;
}

export interface MainDesignWithDetails extends MainDesign {
  variants: VariantWithDetails[];
  totalPhotos: number;
}

export interface BackupManifestPhoto {
  id: string;
  variantId: string;
  mainDesignId: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  sortOrder: number;
  watermarkedCode?: string;
  createdAt: string;
  path?: string;
  dataUrl?: string;
}

export interface BackupPayload {
  format: 'garment-design-catalogue-backup';
  version: 1;
  exportedAt: string;
  categories?: string[];
  mainDesigns: MainDesign[];
  variants: DesignVariant[];
  photos: BackupManifestPhoto[];
}

export interface RestoreSummary {
  mainDesignsAdded: number;
  variantsAdded: number;
  variantsSkipped: number;
  photosAdded: number;
  mode: 'merge' | 'replace';
}

export interface ColorPreset {
  name: string;
  hi: string;
  hex: string;
}
