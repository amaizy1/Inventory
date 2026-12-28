import Dexie, { type Table } from 'dexie';
import type {
  AppMeta,
  DesignPhoto,
  DesignVariant,
  LanguageMode,
  MainDesign,
} from '../types/catalogue';
import { compressImageFile, createId } from '../utils/imageUtils';

export class GarmentCatalogueDB extends Dexie {
  mainDesigns!: Table<MainDesign, string>;
  variants!: Table<DesignVariant, string>;
  photos!: Table<DesignPhoto, string>;
  meta!: Table<AppMeta, string>;

  constructor() {
    super('GarmentCatalogueDB');
    // Versioned schema so future app updates never delete existing records
    this.version(1).stores({
      mainDesigns: 'id, mainDesignCode, createdAt, updatedAt',
      variants: 'id, mainDesignId, designNumber, colorName, createdAt',
      photos: 'id, variantId, mainDesignId, sortOrder, createdAt',
      meta: 'key',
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

export async function ensureInitialSeed(): Promise<void> {
  await db.open();
  void requestPersistentStorage();
  // Keep catalogue completely empty by default (zero preloaded records or sample photos)
  const existing = await db.meta.get('initialized_v1');
  if (!existing) {
    await db.meta.put({ key: 'initialized_v1', value: 'true' });
  }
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

export interface NewVariantInput {
  designNumber: string;
  colorName: string;
  colorHex: string;
  notes?: string;
  files: File[];
}

export async function createMainDesignWithVariants(input: {
  mainDesignCode: string;
  title?: string;
  description?: string;
  variants: NewVariantInput[];
}): Promise<string> {
  const code = input.mainDesignCode.trim();
  if (!code) throw new Error('Main Design ID is required.');

  const existingCode = await findDuplicateMainDesignCode(code);
  if (existingCode) {
    throw new Error(`Main Design ID "${code}" already exists.`);
  }

  // Validate duplicates inside submission + against IndexedDB
  const seenInBatch = new Set<string>();
  for (const v of input.variants) {
    const num = v.designNumber.trim();
    if (!num) throw new Error('Every colour row must have a Design Number.');
    const key = num.toLowerCase();
    if (seenInBatch.has(key)) {
      throw new Error(`Duplicate Design Number "${num}" entered more than once.`);
    }
    seenInBatch.add(key);

    const existing = await findDuplicateDesignNumber(num);
    if (existing) {
      throw new Error(
        `Design No. ${num} already exists under ${existing.mainDesign?.mainDesignCode ?? 'another design'} (${existing.variant.colorName}).`,
      );
    }
  }

  // Compress images before transaction
  const mainDesignId = createId();
  const now = new Date().toISOString();

  const mainDesign: MainDesign = {
    id: mainDesignId,
    mainDesignCode: code,
    title: (input.title ?? '').trim(),
    description: (input.description ?? '').trim(),
    createdAt: now,
    updatedAt: now,
  };

  const variantsToAdd: DesignVariant[] = [];
  const photosToAdd: DesignPhoto[] = [];

  for (let i = 0; i < input.variants.length; i++) {
    const vInput = input.variants[i];
    const variantId = createId();
    const ts = new Date(Date.now() + i).toISOString();

    variantsToAdd.push({
      id: variantId,
      mainDesignId,
      designNumber: vInput.designNumber.trim(),
      colorName: vInput.colorName.trim() || 'Unspecified',
      colorHex: vInput.colorHex || '#64748B',
      notes: (vInput.notes ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    });

    for (let pIdx = 0; pIdx < vInput.files.length; pIdx++) {
      const file = vInput.files[pIdx];
      const compressed = await compressImageFile(file);
      photosToAdd.push({
        id: createId(),
        variantId,
        mainDesignId,
        bytes: compressed.bytes,
        mimeType: compressed.mimeType,
        fileName: file.name || `${vInput.designNumber.trim()}_${pIdx + 1}.jpg`,
        sizeBytes: compressed.sizeBytes,
        width: compressed.width,
        height: compressed.height,
        sortOrder: pIdx,
        createdAt: new Date(Date.now() + i * 10 + pIdx).toISOString(),
      });
    }
  }

  await db.open();
  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    await db.mainDesigns.put(mainDesign);
    if (variantsToAdd.length) await db.variants.bulkPut(variantsToAdd);
    if (photosToAdd.length) await db.photos.bulkPut(photosToAdd);
  });

  // Verify the record actually committed to IndexedDB before reporting success
  const savedCheck = await db.mainDesigns.get(mainDesignId);
  if (!savedCheck) {
    throw new Error('Device storage did not save this design. Check browser storage permission or exit Private/Incognito mode.');
  }
  void requestPersistentStorage();

  return mainDesignId;
}

export async function addVariantsToMainDesign(
  mainDesignId: string,
  variants: NewVariantInput[],
): Promise<string[]> {
  const parent = await db.mainDesigns.get(mainDesignId);
  if (!parent) throw new Error('Selected Main Design was not found.');

  const seenInBatch = new Set<string>();
  for (const v of variants) {
    const num = v.designNumber.trim();
    if (!num) throw new Error('Every colour row must have a Design Number.');
    const key = num.toLowerCase();
    if (seenInBatch.has(key)) {
      throw new Error(`Duplicate Design Number "${num}" entered more than once.`);
    }
    seenInBatch.add(key);

    const existing = await findDuplicateDesignNumber(num);
    if (existing) {
      throw new Error(
        `Design No. ${num} already exists under ${existing.mainDesign?.mainDesignCode ?? 'another design'} (${existing.variant.colorName}).`,
      );
    }
  }

  const createdIds: string[] = [];
  const variantsToAdd: DesignVariant[] = [];
  const photosToAdd: DesignPhoto[] = [];

  for (let i = 0; i < variants.length; i++) {
    const vInput = variants[i];
    const variantId = createId();
    const ts = new Date(Date.now() + i).toISOString();
    createdIds.push(variantId);

    variantsToAdd.push({
      id: variantId,
      mainDesignId,
      designNumber: vInput.designNumber.trim(),
      colorName: vInput.colorName.trim() || 'Unspecified',
      colorHex: vInput.colorHex || '#64748B',
      notes: (vInput.notes ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    });

    for (let pIdx = 0; pIdx < vInput.files.length; pIdx++) {
      const file = vInput.files[pIdx];
      const compressed = await compressImageFile(file);
      photosToAdd.push({
        id: createId(),
        variantId,
        mainDesignId,
        bytes: compressed.bytes,
        mimeType: compressed.mimeType,
        fileName: file.name || `${vInput.designNumber.trim()}_${pIdx + 1}.jpg`,
        sizeBytes: compressed.sizeBytes,
        width: compressed.width,
        height: compressed.height,
        sortOrder: pIdx,
        createdAt: new Date(Date.now() + i * 10 + pIdx).toISOString(),
      });
    }
  }

  await db.open();
  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, async () => {
    await db.variants.bulkPut(variantsToAdd);
    if (photosToAdd.length) await db.photos.bulkPut(photosToAdd);
    await db.mainDesigns.update(mainDesignId, { updatedAt: new Date().toISOString() });
  });

  // Verify at least the first added variant persisted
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
  updates: { mainDesignCode: string; title: string; description: string },
): Promise<void> {
  const code = updates.mainDesignCode.trim();
  if (!code) throw new Error('Main Design ID is required.');
  const dup = await findDuplicateMainDesignCode(code, id);
  if (dup) throw new Error(`Main Design ID "${code}" already exists.`);

  await db.mainDesigns.update(id, {
    mainDesignCode: code,
    title: updates.title.trim(),
    description: updates.description.trim(),
    updatedAt: new Date().toISOString(),
  });
}

export async function updateVariant(
  id: string,
  updates: { designNumber: string; colorName: string; colorHex: string; notes: string },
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
    notes: updates.notes.trim(),
    updatedAt: new Date().toISOString(),
  });
}

export async function addPhotosToVariant(variantId: string, files: File[]): Promise<number> {
  const variant = await db.variants.get(variantId);
  if (!variant) throw new Error('Design variant not found.');

  const existing = await db.photos.where('variantId').equals(variantId).toArray();
  const maxOrder = existing.reduce((max, p) => Math.max(max, p.sortOrder), -1);

  const newPhotos: DesignPhoto[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const compressed = await compressImageFile(file);
    newPhotos.push({
      id: createId(),
      variantId,
      mainDesignId: variant.mainDesignId,
      bytes: compressed.bytes,
      mimeType: compressed.mimeType,
      fileName: file.name || `${variant.designNumber}_${maxOrder + i + 2}.jpg`,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
      sortOrder: maxOrder + i + 1,
      createdAt: new Date(Date.now() + i).toISOString(),
    });
  }

  await db.open();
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

export async function deletePhoto(photoId: string): Promise<void> {
  await db.photos.delete(photoId);
}

export async function deleteVariant(variantId: string): Promise<void> {
  await db.transaction('rw', db.variants, db.photos, async () => {
    await db.photos.where('variantId').equals(variantId).delete();
    await db.variants.delete(variantId);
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
    await db.meta.put({ key: 'seeded_v1', value: 'true' });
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
