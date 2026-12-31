import Dexie, { type Table } from 'dexie';
import type {
  AppMeta,
  DesignPhoto,
  DesignVariant,
  GarmentDetails,
  LanguageMode,
  MainDesign,
  OrderRecord,
  OrderStatus,
  ProductSeoData,
  SellerSettings,
} from '../types/catalogue';
import {
  compressImageFile,
  createId,
  formatWatermarkCode,
  generateUniqueShareCode,
  stampDesignNumberOnImage,
  type CompressedImageResult,
} from '../utils/imageUtils';

export class GarmentCatalogueDB extends Dexie {
  mainDesigns!: Table<MainDesign, string>;
  variants!: Table<DesignVariant, string>;
  photos!: Table<DesignPhoto, string>;
  meta!: Table<AppMeta, string>;
  orders!: Table<OrderRecord, string>;

  constructor() {
    super('GarmentCatalogueDB');
    // Versioned schema so future app updates never delete existing records
    this.version(1).stores({
      mainDesigns: 'id, mainDesignCode, createdAt, updatedAt',
      variants: 'id, mainDesignId, designNumber, colorName, createdAt',
      photos: 'id, variantId, mainDesignId, sortOrder, createdAt',
      meta: 'key',
    });
    this.version(2).stores({
      mainDesigns: 'id, mainDesignCode, createdAt, updatedAt',
      variants: 'id, mainDesignId, designNumber, colorName, createdAt',
      photos: 'id, variantId, mainDesignId, sortOrder, createdAt',
      meta: 'key',
      orders: 'id, createdAt, status, designNumber',
    });
  }
}

export const db = new GarmentCatalogueDB();

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported browsers
  }
  return false;
}

export async function ensureMissingShareCodes(): Promise<void> {
  const allVariants = await db.variants.toArray();
  if (allVariants.length === 0) return;

  const usedCodes = new Set<string>();
  const designNumbers = new Set<string>();
  for (const v of allVariants) {
    designNumbers.add(v.designNumber.trim().toLowerCase());
    if (v.shareCode && /^f-\S+/i.test(v.shareCode.trim())) {
      usedCodes.add(formatWatermarkCode(v.shareCode).toLowerCase());
    }
  }

  const updates: { id: string; shareCode: string }[] = [];
  for (const v of allVariants) {
    const cleanExisting = v.shareCode ? v.shareCode.trim() : '';
    const isValidFormat = /^f-\d{6,}$/i.test(cleanExisting);
    const sameAsDesignNo =
      cleanExisting.replace(/^f-/i, '').toLowerCase() === v.designNumber.trim().toLowerCase();
    if (!isValidFormat || sameAsDesignNo) {
      const shareCode = generateUniqueShareCode(usedCodes, designNumbers);
      updates.push({ id: v.id, shareCode });
    }
  }

  if (updates.length > 0) {
    await db.transaction('rw', db.variants, async () => {
      for (const item of updates) {
        await db.variants.update(item.id, { shareCode: item.shareCode });
      }
    });
  }
}

export async function ensureVariantShareCode(variantId: string): Promise<string> {
  const variant = await db.variants.get(variantId);
  if (!variant) throw new Error('Design variant not found.');
  if (variant.shareCode && /^f-\d{6,}$/i.test(variant.shareCode.trim())) {
    const clean = formatWatermarkCode(variant.shareCode);
    if (clean.replace(/^f-/i, '').toLowerCase() !== variant.designNumber.trim().toLowerCase()) {
      return clean;
    }
  }
  const allVariants = await db.variants.toArray();
  const usedCodes = new Set<string>();
  const designNos = new Set<string>();
  for (const v of allVariants) {
    designNos.add(v.designNumber.trim().toLowerCase());
    if (v.shareCode && /^f-\d{6,}$/i.test(v.shareCode.trim())) {
      usedCodes.add(formatWatermarkCode(v.shareCode).toLowerCase());
    }
  }
  const shareCode = generateUniqueShareCode(usedCodes, designNos);
  await db.variants.update(variantId, { shareCode });
  return shareCode;
}

export async function ensureInitialSeed(): Promise<void> {
  if (!db.isOpen()) {
    await db.open();
  }
  void requestPersistentStorage();
  const existing = await db.meta.get('initialized_v1');
  if (!existing) {
    await db.meta.put({ key: 'initialized_v1', value: 'true' });
  }
  await ensureMissingShareCodes();
}

export async function findDuplicateDesignNumber(
  designNumber: string,
  excludeVariantId?: string,
): Promise<{ variant: DesignVariant; mainDesign?: MainDesign } | null> {
  const normalized = designNumber.trim().toLowerCase();
  if (!normalized) return null;

  const all = await db.variants.toArray();
  const match = all.find(
    (v) => v.id !== excludeVariantId && v.designNumber.trim().toLowerCase() === normalized,
  );
  if (!match) return null;
  const mainDesign = await db.mainDesigns.get(match.mainDesignId);
  return { variant: match, mainDesign };
}

export async function findDuplicateMainDesignCode(
  code: string,
  excludeMainDesignId?: string,
): Promise<MainDesign | null> {
  const normalized = code.trim().toLowerCase();
  if (!normalized) return null;

  const all = await db.mainDesigns.toArray();
  return (
    all.find(
      (m) => m.id !== excludeMainDesignId && m.mainDesignCode.trim().toLowerCase() === normalized,
    ) ?? null
  );
}

export interface ReadyPhotoInput {
  fileName: string;
  compressed: CompressedImageResult;
}

export interface NewVariantInput {
  designNumber: string;
  colorName: string;
  colorHex: string;
  price?: number;
  notes?: string;
  files: File[];
  readyPhotos?: ReadyPhotoInput[];
}

async function resolveVariantPhotos(
  vInput: NewVariantInput,
  variantId: string,
  mainDesignId: string,
  shareCode: string,
  baseTs: number,
): Promise<DesignPhoto[]> {
  let items: (ReadyPhotoInput & { originalBytes?: ArrayBuffer; originalMimeType?: string })[];
  if (vInput.readyPhotos && vInput.readyPhotos.length > 0) {
    items = vInput.readyPhotos.map((rp) => ({
      ...rp,
      originalBytes: rp.compressed.bytes,
      originalMimeType: rp.compressed.mimeType,
    }));
  } else {
    items = await Promise.all(
      vInput.files.map(async (file, idx) => {
        let originalBytes: ArrayBuffer | undefined;
        let originalMimeType: string | undefined;
        try {
          if (file.size > 0 && file.size <= 15 * 1024 * 1024) {
            originalBytes = await file.arrayBuffer();
            originalMimeType = file.type || 'image/jpeg';
          }
        } catch {
          // Ignore if browser refuses raw buffer read
        }
        return {
          fileName: file.name || `${vInput.designNumber.trim()}_${idx + 1}.jpg`,
          compressed: await compressImageFile(file),
          originalBytes,
          originalMimeType,
        };
      }),
    );
  }

  const designNumber = vInput.designNumber.trim();
  const formattedCode = formatWatermarkCode(shareCode);
  const stampedItems = await Promise.all(
    items.map(async (item) => {
      try {
        const stamped = await stampDesignNumberOnImage(item.compressed, formattedCode);
        return {
          fileName: item.fileName,
          compressed: stamped,
          watermarkedCode: formattedCode,
          originalBytes: item.originalBytes,
          originalMimeType: item.originalMimeType,
        };
      } catch {
        return {
          fileName: item.fileName,
          compressed: item.compressed,
          watermarkedCode: undefined,
          originalBytes: item.originalBytes,
          originalMimeType: item.originalMimeType,
        };
      }
    }),
  );

  return stampedItems.map((item, pIdx) => ({
    id: createId(),
    variantId,
    mainDesignId,
    bytes: item.compressed.bytes,
    mimeType: item.compressed.mimeType,
    originalBytes: item.originalBytes,
    originalMimeType: item.originalMimeType,
    fileName: item.fileName || `${formattedCode || designNumber}_${pIdx + 1}.jpg`,
    sizeBytes: item.compressed.sizeBytes,
    width: item.compressed.width,
    height: item.compressed.height,
    sortOrder: pIdx,
    watermarkedCode: item.watermarkedCode,
    createdAt: new Date(baseTs + pIdx).toISOString(),
  }));
}

export async function createMainDesignWithVariants(input: {
  mainDesignCode: string;
  title?: string;
  description?: string;
  category?: string;
  price?: number;
  details?: GarmentDetails;
  seo?: ProductSeoData;
  variants: NewVariantInput[];
}): Promise<string> {
  const code = input.mainDesignCode.trim();
  if (!code) throw new Error('Main Design ID is required.');

  // Single fast parallel read for duplicate checking
  const [allMains, allVariants] = await Promise.all([
    db.mainDesigns.toArray(),
    db.variants.toArray(),
  ]);

  if (allMains.some((m) => m.mainDesignCode.trim().toLowerCase() === code.toLowerCase())) {
    throw new Error(`Main Design ID "${code}" already exists.`);
  }

  const mainById = new Map(allMains.map((m) => [m.id, m]));
  const existingByNo = new Map(
    allVariants.map((v) => [v.designNumber.trim().toLowerCase(), v]),
  );

  const seenInBatch = new Set<string>();
  for (const v of input.variants) {
    const num = v.designNumber.trim();
    if (!num) throw new Error('Every color row must have a Design Number.');
    const key = num.toLowerCase();
    if (seenInBatch.has(key)) {
      throw new Error(`Duplicate Design Number "${num}" entered more than once.`);
    }
    seenInBatch.add(key);

    const existing = existingByNo.get(key);
    if (existing) {
      throw new Error(
        `Design No. ${num} already exists under ${mainById.get(existing.mainDesignId)?.mainDesignCode ?? 'another design'} (${existing.colorName}).`,
      );
    }
  }

  const mainDesignId = createId();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  const mainDesign: MainDesign = {
    id: mainDesignId,
    mainDesignCode: code,
    title: (input.title ?? '').trim(),
    description: (input.description ?? '').trim(),
    category: (input.category ?? '').trim() || undefined,
    price: input.price,
    details: input.details,
    seo: input.seo,
    createdAt: now,
    updatedAt: now,
  };

  // Resolve unique share codes (f-XXXXXX) separate from internal design numbers
  const usedShareCodes = new Set<string>();
  const avoidDesignNumbers = new Set<string>();
  for (const v of allVariants) {
    avoidDesignNumbers.add(v.designNumber.trim().toLowerCase());
    if (v.shareCode) usedShareCodes.add(formatWatermarkCode(v.shareCode).toLowerCase());
  }
  for (const v of input.variants) {
    avoidDesignNumbers.add(v.designNumber.trim().toLowerCase());
  }

  const variantsToAdd: DesignVariant[] = input.variants.map((vInput, i) => {
    const ts = new Date(nowMs + i).toISOString();
    const shareCode = generateUniqueShareCode(usedShareCodes, avoidDesignNumbers);
    return {
      id: createId(),
      mainDesignId,
      designNumber: vInput.designNumber.trim(),
      shareCode,
      colorName: vInput.colorName.trim() || 'Unspecified',
      colorHex: vInput.colorHex || '#64748B',
      price: vInput.price ?? input.price,
      notes: (vInput.notes ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    };
  });

  // Resolve/compress all variants' photos in parallel!
  const photoBatches = await Promise.all(
    input.variants.map((vInput, i) =>
      resolveVariantPhotos(
        vInput,
        variantsToAdd[i].id,
        mainDesignId,
        variantsToAdd[i].shareCode ?? '',
        nowMs + i * 10,
      ),
    ),
  );
  const photosToAdd = photoBatches.flat();

  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    await db.mainDesigns.put(mainDesign);
    if (variantsToAdd.length) await db.variants.bulkPut(variantsToAdd);
    if (photosToAdd.length) await db.photos.bulkPut(photosToAdd);
  });

  const savedCheck = await db.mainDesigns.get(mainDesignId);
  if (!savedCheck) {
    throw new Error(
      'Device storage did not save this design. Check browser storage permission or exit Private/Incognito mode.',
    );
  }
  void requestPersistentStorage();

  return mainDesignId;
}

export async function addVariantsToMainDesign(
  mainDesignId: string,
  variants: NewVariantInput[],
): Promise<string[]> {
  const [parent, allVariants] = await Promise.all([
    db.mainDesigns.get(mainDesignId),
    db.variants.toArray(),
  ]);
  if (!parent) throw new Error('Selected Main Design was not found.');

  const existingByNo = new Map(
    allVariants.map((v) => [v.designNumber.trim().toLowerCase(), v]),
  );

  const seenInBatch = new Set<string>();
  for (const v of variants) {
    const num = v.designNumber.trim();
    if (!num) throw new Error('Every color row must have a Design Number.');
    const key = num.toLowerCase();
    if (seenInBatch.has(key)) {
      throw new Error(`Duplicate Design Number "${num}" entered more than once.`);
    }
    seenInBatch.add(key);

    const existing = existingByNo.get(key);
    if (existing) {
      throw new Error(
        `Design No. ${num} already exists under another design (${existing.colorName}).`,
      );
    }
  }

  const usedShareCodes = new Set<string>();
  const avoidDesignNumbers = new Set<string>();
  for (const v of allVariants) {
    avoidDesignNumbers.add(v.designNumber.trim().toLowerCase());
    if (v.shareCode) usedShareCodes.add(formatWatermarkCode(v.shareCode).toLowerCase());
  }
  for (const v of variants) {
    avoidDesignNumbers.add(v.designNumber.trim().toLowerCase());
  }

  const nowMs = Date.now();
  const variantsToAdd: DesignVariant[] = variants.map((vInput, i) => {
    const ts = new Date(nowMs + i).toISOString();
    const shareCode = generateUniqueShareCode(usedShareCodes, avoidDesignNumbers);
    return {
      id: createId(),
      mainDesignId,
      designNumber: vInput.designNumber.trim(),
      shareCode,
      colorName: vInput.colorName.trim() || 'Unspecified',
      colorHex: vInput.colorHex || '#64748B',
      price: vInput.price ?? parent.price,
      notes: (vInput.notes ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    };
  });

  const photoBatches = await Promise.all(
    variants.map((vInput, i) =>
      resolveVariantPhotos(
        vInput,
        variantsToAdd[i].id,
        mainDesignId,
        variantsToAdd[i].shareCode ?? '',
        nowMs + i * 10,
      ),
    ),
  );
  const photosToAdd = photoBatches.flat();
  const createdIds = variantsToAdd.map((v) => v.id);

  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    await db.variants.bulkPut(variantsToAdd);
    if (photosToAdd.length) await db.photos.bulkPut(photosToAdd);
    await db.mainDesigns.update(mainDesignId, { updatedAt: new Date().toISOString() });
  });

  if (createdIds[0]) {
    const savedCheck = await db.variants.get(createdIds[0]);
    if (!savedCheck) {
      throw new Error('Device storage did not save the new color. Check browser storage permission.');
    }
  }
  void requestPersistentStorage();

  return createdIds;
}

export async function updateMainDesign(
  id: string,
  updates: {
    mainDesignCode: string;
    title: string;
    description: string;
    category?: string;
    price?: number;
    details?: GarmentDetails;
    seo?: ProductSeoData;
  },
): Promise<void> {
  const code = updates.mainDesignCode.trim();
  if (!code) throw new Error('Main Design ID is required.');
  const dup = await findDuplicateMainDesignCode(code, id);
  if (dup) throw new Error(`Main Design ID "${code}" already exists.`);

  const patch: Partial<MainDesign> = {
    mainDesignCode: code,
    title: updates.title.trim(),
    description: updates.description.trim(),
    category: (updates.category ?? '').trim() || undefined,
    price: updates.price,
    details: updates.details,
    updatedAt: new Date().toISOString(),
  };
  if ('seo' in updates) {
    patch.seo = updates.seo;
  }
  await db.mainDesigns.update(id, patch);
}

export async function updateMainDesignSeo(
  id: string,
  seo: ProductSeoData | undefined,
): Promise<void> {
  await db.mainDesigns.update(id, {
    seo,
    updatedAt: new Date().toISOString(),
  });
}

export async function updateVariant(
  id: string,
  updates: {
    designNumber: string;
    colorName: string;
    colorHex: string;
    price?: number;
    notes: string;
  },
): Promise<void> {
  const num = updates.designNumber.trim();
  if (!num) throw new Error('Design Number is required.');

  const dup = await findDuplicateDesignNumber(num, id);
  if (dup) {
    throw new Error(
      `Design No. ${num} already exists under ${dup.mainDesign?.mainDesignCode ?? 'another design'} (${dup.variant.colorName}).`,
    );
  }

  await db.variants.update(id, {
    designNumber: num,
    colorName: updates.colorName.trim() || 'Unspecified',
    colorHex: updates.colorHex || '#64748B',
    price: updates.price,
    notes: updates.notes.trim(),
    updatedAt: new Date().toISOString(),
  });
}

export async function addPhotosToVariant(variantId: string, files: File[]): Promise<number> {
  const variant = await db.variants.get(variantId);
  if (!variant) throw new Error('Design variant not found.');

  let shareCode = variant.shareCode ? formatWatermarkCode(variant.shareCode) : '';
  if (!/^f-\d{6,}$/i.test(shareCode)) {
    const allVariants = await db.variants.toArray();
    const usedCodes = new Set<string>();
    const designNos = new Set<string>();
    for (const v of allVariants) {
      designNos.add(v.designNumber.trim().toLowerCase());
      if (v.shareCode) usedCodes.add(formatWatermarkCode(v.shareCode).toLowerCase());
    }
    shareCode = generateUniqueShareCode(usedCodes, designNos);
    await db.variants.update(variantId, { shareCode });
  }

  const existing = await db.photos.where('variantId').equals(variantId).toArray();
  const maxOrder = existing.reduce((max, p) => Math.max(max, p.sortOrder), -1);

  const compressedList = await Promise.all(
    files.map(async (file, i) => {
      let originalBytes: ArrayBuffer | undefined;
      let originalMimeType: string | undefined;
      try {
        if (file.size > 0 && file.size <= 15 * 1024 * 1024) {
          originalBytes = await file.arrayBuffer();
          originalMimeType = file.type || 'image/jpeg';
        }
      } catch {
        // Ignore raw read failure
      }
      const base = await compressImageFile(file);
      try {
        const stamped = await stampDesignNumberOnImage(base, shareCode);
        return {
          file,
          compressed: stamped,
          watermarkedCode: shareCode,
          originalBytes,
          originalMimeType,
          idx: i,
        };
      } catch {
        return {
          file,
          compressed: base,
          watermarkedCode: undefined,
          originalBytes,
          originalMimeType,
          idx: i,
        };
      }
    }),
  );

  const nowMs = Date.now();
  const newPhotos: DesignPhoto[] = compressedList.map(
    ({ file, compressed, watermarkedCode, originalBytes, originalMimeType, idx }) => ({
      id: createId(),
      variantId,
      mainDesignId: variant.mainDesignId,
      bytes: compressed.bytes,
      mimeType: compressed.mimeType,
      originalBytes,
      originalMimeType,
      fileName: file.name || `${shareCode}_${maxOrder + idx + 2}.jpg`,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
      sortOrder: maxOrder + idx + 1,
      watermarkedCode,
      createdAt: new Date(nowMs + idx).toISOString(),
    }),
  );

  await db.transaction('rw', db.photos, db.variants, async () => {
    await db.photos.bulkPut(newPhotos);
    await db.variants.update(variantId, { updatedAt: new Date().toISOString() });
  });
  void requestPersistentStorage();

  return newPhotos.length;
}

export async function setCoverPhoto(variantId: string, photoId: string): Promise<void> {
  const photos = await db.photos.where('variantId').equals(variantId).sortBy('sortOrder');
  const target = photos.find((p) => p.id === photoId);
  if (!target) return;

  const reordered = [target, ...photos.filter((p) => p.id !== photoId)];
  await db.transaction('rw', db.photos, async () => {
    for (let i = 0; i < reordered.length; i++) {
      await db.photos.update(reordered[i].id, { sortOrder: i });
    }
  });
}

export async function setMainDesignCoverVariant(
  mainDesignId: string,
  variantId: string,
): Promise<void> {
  await db.mainDesigns.update(mainDesignId, {
    coverVariantId: variantId,
  });
}

export async function deletePhoto(photoId: string): Promise<void> {
  await db.photos.delete(photoId);
}

export async function deleteVariant(variantId: string): Promise<void> {
  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    const existing = await db.variants.get(variantId);
    await db.photos.where('variantId').equals(variantId).delete();
    await db.variants.delete(variantId);
    if (existing) {
      const parent = await db.mainDesigns.get(existing.mainDesignId);
      if (parent?.coverVariantId === variantId) {
        await db.mainDesigns.update(existing.mainDesignId, { coverVariantId: undefined });
      }
    }
  });
}

export async function deleteMainDesign(mainDesignId: string): Promise<void> {
  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    await db.photos.where('mainDesignId').equals(mainDesignId).delete();
    await db.variants.where('mainDesignId').equals(mainDesignId).delete();
    await db.mainDesigns.delete(mainDesignId);
  });
}

export async function clearAllCatalogueData(): Promise<void> {
  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, db.meta, async () => {
    await db.photos.clear();
    await db.variants.clear();
    await db.mainDesigns.clear();
    await db.meta.put({ key: 'initialized_v1', value: 'true' });
  });
}

export async function getLanguagePreference(): Promise<LanguageMode> {
  const entry = await db.meta.get('language');
  if (entry?.value === 'hi' || entry?.value === 'both' || entry?.value === 'en') {
    return entry.value;
  }
  return 'en';
}

export async function setLanguagePreference(mode: LanguageMode): Promise<void> {
  await db.meta.put({ key: 'language', value: mode });
}

export async function getLastBackupAt(): Promise<string | null> {
  const entry = await db.meta.get('lastBackupAt');
  return entry?.value ?? null;
}

export async function setLastBackupAt(iso: string): Promise<void> {
  await db.meta.put({ key: 'lastBackupAt', value: iso });
}

export async function getCustomCategories(): Promise<string[]> {
  try {
    const entry = await db.meta.get('custom_categories_v1');
    if (!entry?.value) return [];
    const parsed = JSON.parse(entry.value);
    if (Array.isArray(parsed)) {
      return parsed.filter((c): c is string => typeof c === 'string' && c.trim().length > 0);
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

export async function saveCustomCategories(categories: string[]): Promise<void> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of categories) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  await db.meta.put({ key: 'custom_categories_v1', value: JSON.stringify(unique) });
}

export const DEFAULT_SELLER_SETTINGS: SellerSettings = {
  whatsappNumber: '',
  businessName: '',
  currency: 'INR',
  defaultShareMessage: 'Order directly on WhatsApp! Fast dispatch & best quality.',
  includeDesignNoInShare: true,
  codEnabled: true,
  onlinePaymentEnabled: true,
  includePaymentsInLink: true,
  paymentMethods: [],
};

function normalizePaymentMethods(raw: unknown): SellerSettings['paymentMethods'] {
  if (!Array.isArray(raw)) return [];
  const out: SellerSettings['paymentMethods'] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = obj.type === 'bank' ? 'bank' : obj.type === 'upi' ? 'upi' : null;
    if (!type) continue;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : createId();
    out.push({
      id,
      type,
      label: typeof obj.label === 'string' ? obj.label.trim().slice(0, 50) : '',
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      upiId: typeof obj.upiId === 'string' ? obj.upiId.trim().slice(0, 80) : undefined,
      accountHolder:
        typeof obj.accountHolder === 'string' ? obj.accountHolder.trim().slice(0, 80) : undefined,
      bankName: typeof obj.bankName === 'string' ? obj.bankName.trim().slice(0, 80) : undefined,
      accountNumber:
        typeof obj.accountNumber === 'string' ? obj.accountNumber.trim().slice(0, 32) : undefined,
      ifscCode:
        typeof obj.ifscCode === 'string' ? obj.ifscCode.trim().toUpperCase().slice(0, 16) : undefined,
      branch: typeof obj.branch === 'string' ? obj.branch.trim().slice(0, 80) : undefined,
      note: typeof obj.note === 'string' ? obj.note.trim().slice(0, 140) : undefined,
    });
  }
  return out.slice(0, 20);
}

export async function getSellerSettings(): Promise<SellerSettings> {
  try {
    const [rawSettings, legacyWa] = await Promise.all([
      db.meta.get('seller_settings_v1'),
      db.meta.get('seller_whatsapp_v1'),
    ]);
    if (rawSettings?.value) {
      const parsed = JSON.parse(rawSettings.value) as Partial<SellerSettings>;
      return {
        whatsappNumber: typeof parsed.whatsappNumber === 'string' ? parsed.whatsappNumber : (legacyWa?.value ?? ''),
        businessName: typeof parsed.businessName === 'string' ? parsed.businessName : '',
        currency: typeof parsed.currency === 'string' && parsed.currency ? parsed.currency.toUpperCase() : 'INR',
        defaultShareMessage:
          typeof parsed.defaultShareMessage === 'string'
            ? parsed.defaultShareMessage
            : DEFAULT_SELLER_SETTINGS.defaultShareMessage,
        includeDesignNoInShare:
          typeof parsed.includeDesignNoInShare === 'boolean' ? parsed.includeDesignNoInShare : true,
        codEnabled: typeof parsed.codEnabled === 'boolean' ? parsed.codEnabled : true,
        onlinePaymentEnabled:
          typeof parsed.onlinePaymentEnabled === 'boolean' ? parsed.onlinePaymentEnabled : true,
        includePaymentsInLink:
          typeof parsed.includePaymentsInLink === 'boolean' ? parsed.includePaymentsInLink : true,
        paymentMethods: normalizePaymentMethods(parsed.paymentMethods),
      };
    }
    return {
      ...DEFAULT_SELLER_SETTINGS,
      whatsappNumber: legacyWa?.value ?? '',
    };
  } catch {
    return { ...DEFAULT_SELLER_SETTINGS };
  }
}

export async function saveSellerSettings(settings: SellerSettings): Promise<void> {
  const clean: SellerSettings = {
    whatsappNumber: settings.whatsappNumber.trim(),
    businessName: settings.businessName.trim(),
    currency: (settings.currency || 'INR').toUpperCase(),
    defaultShareMessage: settings.defaultShareMessage.trim(),
    includeDesignNoInShare: Boolean(settings.includeDesignNoInShare),
    codEnabled: Boolean(settings.codEnabled),
    onlinePaymentEnabled: Boolean(settings.onlinePaymentEnabled),
    includePaymentsInLink: Boolean(settings.includePaymentsInLink),
    paymentMethods: normalizePaymentMethods(settings.paymentMethods),
  };
  await db.transaction('rw', db.meta, async () => {
    await db.meta.put({ key: 'seller_settings_v1', value: JSON.stringify(clean) });
    await db.meta.put({ key: 'seller_whatsapp_v1', value: clean.whatsappNumber });
  });
}

export async function getSellerWhatsappNumber(): Promise<string> {
  const settings = await getSellerSettings();
  return settings.whatsappNumber;
}

export async function setSellerWhatsappNumber(rawNumber: string): Promise<void> {
  const current = await getSellerSettings();
  await saveSellerSettings({ ...current, whatsappNumber: rawNumber.trim() });
}

export async function saveOrderRecord(order: Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt' | 'status'>): Promise<OrderRecord> {
  if (!db.isOpen()) await db.open();
  const now = new Date().toISOString();
  const record: OrderRecord = {
    ...order,
    id: createId(),
    status: 'pending_confirmation',
    createdAt: now,
    updatedAt: now,
  };
  await db.orders.put(record);
  return record;
}

export async function updateOrderRecord(
  id: string,
  patch: Partial<Omit<OrderRecord, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.orders.update(id, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<void> {
  await db.orders.update(id, {
    status,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteOrderRecord(id: string): Promise<void> {
  await db.orders.delete(id);
}

export async function getAllOrders(): Promise<OrderRecord[]> {
  if (!db.isOpen()) await db.open();
  const list = await db.orders.toArray();
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
