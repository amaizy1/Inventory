import JSZip from 'jszip';
import {
  db,
  getAllOrders,
  getCustomCategories,
  getSellerSettings,
  getSellerWhatsappNumber,
  requestPersistentStorage,
  saveCustomCategories,
  saveSellerSettings,
  setLastBackupAt,
  setSellerWhatsappNumber,
} from '../db/catalogueDb';
import type {
  BackupManifestPhoto,
  BackupPayload,
  DesignPhoto,
  RestoreSummary,
} from '../types/catalogue';
import {
  blobToDataUrl,
  formatWatermarkCode,
  generateUniqueShareCode,
  getPhotoBlob,
  triggerBlobDownload,
} from './imageUtils';

function safeSegment(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'item';
}

function getBackupDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Decode base64 DataURL directly in memory (zero fetch/CSP issues on Android WebViews) */
function dataUrlToArrayBuffer(dataUrl: string, fallbackMime = 'image/jpeg'): {
  bytes: ArrayBuffer;
  mimeType: string;
} {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    throw new Error('Invalid image data inside JSON backup.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch?.[1] || fallbackMime;
  const base64 = dataUrl.slice(commaIdx + 1).trim();
  const binary = atob(base64);
  const u8 = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    u8[i] = binary.charCodeAt(i);
  }
  return {
    bytes: u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer,
    mimeType,
  };
}

/** Check ZIP magic bytes: PK\x03\x04 (works even if WhatsApp/Android strips .zip extension) */
async function isZipFile(file: File): Promise<boolean> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip')) return true;
  if (
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  ) {
    return true;
  }
  try {
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    return (
      header.length >= 4 &&
      header[0] === 0x50 &&
      header[1] === 0x4b &&
      (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07)
    );
  } catch {
    return false;
  }
}

export async function canShareBackupFiles(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const probe = new File(['ok'], 'test.json', { type: 'application/json' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

async function deliverBackupBlob(
  blob: Blob,
  fileName: string,
  mimeType: string,
  preferShare: boolean,
): Promise<'shared' | 'downloaded'> {
  if (preferShare && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Garment Design Catalogue Backup',
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      // User cancelled share sheet — don't trigger unexpected second download
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Share cancelled.');
      }
      // Fall back to regular download if share isn't supported for this file
    }
  }
  triggerBlobDownload(blob, fileName);
  return 'downloaded';
}

/** Export complete backup as a ZIP containing catalogue.json + images/<designNumber>/<photo>.jpg */
export async function exportZipBackup(
  onProgress?: (label: string) => void,
  preferShare = false,
): Promise<{
  fileName: string;
  totalPhotos: number;
  totalDesigns: number;
  method: 'shared' | 'downloaded';
}> {
  onProgress?.('Reading catalogue records...');
  const [mainDesigns, variants, photos, categories, orders, sellerSettings] = await Promise.all([
    db.mainDesigns.toArray(),
    db.variants.toArray(),
    db.photos.toArray(),
    getCustomCategories(),
    getAllOrders(),
    getSellerSettings(),
  ]);

  const variantMap = new Map(variants.map((v) => [v.id, v]));
  const zip = new JSZip();
  const imagesFolder = zip.folder('images');
  const manifestPhotos: BackupManifestPhoto[] = [];

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const variant = variantMap.get(p.variantId);
    const folderName = safeSegment(variant?.designNumber ?? p.variantId);
    const ext = p.mimeType === 'image/png' ? 'png' : p.mimeType === 'image/webp' ? 'webp' : 'jpg';
    const relativePath = `images/${folderName}/${p.id}.${ext}`;

    const photoBlob = getPhotoBlob(p);
    if (!photoBlob) continue;
    onProgress?.(`Packing photo ${i + 1} of ${photos.length}...`);
    const rawBytes = await photoBlob.arrayBuffer();
    if (imagesFolder) {
      imagesFolder.file(`${folderName}/${p.id}.${ext}`, rawBytes);
    }

    manifestPhotos.push({
      id: p.id,
      variantId: p.variantId,
      mainDesignId: p.mainDesignId,
      mimeType: p.mimeType || 'image/jpeg',
      fileName: p.fileName || `${p.id}.${ext}`,
      sizeBytes: rawBytes.byteLength,
      width: p.width || 0,
      height: p.height || 0,
      sortOrder: p.sortOrder ?? 0,
      watermarkedCode: p.watermarkedCode,
      createdAt: p.createdAt,
      path: relativePath,
    });
  }

  const now = new Date().toISOString();
  const payload: BackupPayload = {
    format: 'garment-design-catalogue-backup',
    version: 1,
    exportedAt: now,
    categories,
    sellerWhatsapp: sellerSettings.whatsappNumber || undefined,
    sellerSettings,
    orders: orders.length > 0 ? orders : undefined,
    mainDesigns,
    variants,
    photos: manifestPhotos,
  };

  zip.file('catalogue.json', JSON.stringify(payload, null, 2));

  onProgress?.('Creating ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const fileName = `garment-catalogue-backup-${getBackupDateStamp()}.zip`;
  const method = await deliverBackupBlob(zipBlob, fileName, 'application/zip', preferShare);
  await setLastBackupAt(now);

  return { fileName, totalPhotos: manifestPhotos.length, totalDesigns: variants.length, method };
}

/** Export portable single-file JSON backup with embedded base64 images */
export async function exportJsonBackup(
  onProgress?: (label: string) => void,
  preferShare = false,
): Promise<{
  fileName: string;
  totalPhotos: number;
  totalDesigns: number;
  method: 'shared' | 'downloaded';
}> {
  onProgress?.('Reading catalogue records...');
  const [mainDesigns, variants, photos, categories, orders, sellerSettings] = await Promise.all([
    db.mainDesigns.toArray(),
    db.variants.toArray(),
    db.photos.toArray(),
    getCustomCategories(),
    getAllOrders(),
    getSellerSettings(),
  ]);

  const manifestPhotos: BackupManifestPhoto[] = [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const photoBlob = getPhotoBlob(p);
    if (!photoBlob) continue;
    onProgress?.(`Encoding photo ${i + 1} of ${photos.length}...`);
    const dataUrl = await blobToDataUrl(photoBlob);
    manifestPhotos.push({
      id: p.id,
      variantId: p.variantId,
      mainDesignId: p.mainDesignId,
      mimeType: p.mimeType || 'image/jpeg',
      fileName: p.fileName || `${p.id}.jpg`,
      sizeBytes: p.sizeBytes || photoBlob.size,
      width: p.width || 0,
      height: p.height || 0,
      sortOrder: p.sortOrder ?? 0,
      watermarkedCode: p.watermarkedCode,
      createdAt: p.createdAt,
      dataUrl,
    });
  }

  const now = new Date().toISOString();
  const payload: BackupPayload = {
    format: 'garment-design-catalogue-backup',
    version: 1,
    exportedAt: now,
    categories,
    sellerWhatsapp: sellerSettings.whatsappNumber || undefined,
    sellerSettings,
    orders: orders.length > 0 ? orders : undefined,
    mainDesigns,
    variants,
    photos: manifestPhotos,
  };

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const fileName = `garment-catalogue-backup-${getBackupDateStamp()}.json`;
  const method = await deliverBackupBlob(jsonBlob, fileName, 'application/json', preferShare);
  await setLastBackupAt(now);

  return { fileName, totalPhotos: manifestPhotos.length, totalDesigns: variants.length, method };
}

export interface ParsedBackup {
  payload: BackupPayload;
  resolvePhotoBytes: (photo: BackupManifestPhoto) => Promise<{
    bytes: ArrayBuffer;
    mimeType: string;
  } | null>;
}

export async function parseBackupFile(file: File): Promise<ParsedBackup> {
  if (await isZipFile(file)) {
    const zip = await JSZip.loadAsync(file);
    const jsonEntry =
      zip.file('catalogue.json') ??
      zip.file(/catalogue\.json$/i)[0] ??
      null;
    if (!jsonEntry) {
      throw new Error('This ZIP file does not contain catalogue.json.');
    }
    const rawText = await jsonEntry.async('string');
    const payload = JSON.parse(rawText) as BackupPayload;
    validateBackupPayload(payload);

    return {
      payload,
      resolvePhotoBytes: async (photo) => {
        if (photo.path) {
          const entry = zip.file(photo.path) ?? zip.file(new RegExp(`${photo.id}\\.`, 'i'))[0];
          if (entry) {
            const bytes = await entry.async('arraybuffer');
            return { bytes, mimeType: photo.mimeType || 'image/jpeg' };
          }
        }
        if (photo.dataUrl) {
          return dataUrlToArrayBuffer(photo.dataUrl, photo.mimeType || 'image/jpeg');
        }
        return null;
      },
    };
  }

  // Otherwise parse JSON backup directly
  const text = await file.text();
  let payload: BackupPayload;
  try {
    payload = JSON.parse(text) as BackupPayload;
  } catch {
    throw new Error('Could not read backup file. Please choose a valid .zip or .json backup.');
  }
  validateBackupPayload(payload);

  return {
    payload,
    resolvePhotoBytes: async (photo) => {
      if (photo.dataUrl) {
        return dataUrlToArrayBuffer(photo.dataUrl, photo.mimeType || 'image/jpeg');
      }
      return null;
    },
  };
}

function validateBackupPayload(payload: BackupPayload): void {
  if (
    !payload ||
    !Array.isArray(payload.mainDesigns) ||
    !Array.isArray(payload.variants) ||
    !Array.isArray(payload.photos)
  ) {
    throw new Error('Invalid backup format. Please select a valid catalogue ZIP or JSON backup.');
  }
}

export async function restoreFromParsedBackup(
  parsed: ParsedBackup,
  mode: 'merge' | 'replace',
  onProgress?: (label: string) => void,
): Promise<RestoreSummary> {
  const { payload, resolvePhotoBytes } = parsed;

  // CRITICAL: Decode ALL photo ArrayBuffers BEFORE starting the IndexedDB transaction
  // so the transaction never goes inactive (TransactionInactiveError) during async work!
  onProgress?.('Preparing image files...');
  const resolvedBytes = new Map<string, { bytes: ArrayBuffer; mimeType: string }>();
  for (let i = 0; i < payload.photos.length; i++) {
    const p = payload.photos[i];
    onProgress?.(`Reading photo ${i + 1} of ${payload.photos.length}...`);
    const decoded = await resolvePhotoBytes(p);
    if (decoded && decoded.bytes.byteLength > 0) {
      resolvedBytes.set(p.id, decoded);
    }
  }

  onProgress?.('Saving records to device...');
  if (!db.isOpen()) {
    await db.open();
  }

  let mainDesignsAdded = 0;
  let variantsAdded = 0;
  let variantsSkipped = 0;
  let photosAdded = 0;

  await db.transaction('rw', db.mainDesigns, db.variants, db.photos, db.meta, async () => {
    if (mode === 'replace') {
      await db.photos.clear();
      await db.variants.clear();
      await db.mainDesigns.clear();
    }

    const existingMainDesigns = await db.mainDesigns.toArray();
    const existingMainByCode = new Map(
      existingMainDesigns.map((m) => [m.mainDesignCode.trim().toLowerCase(), m]),
    );
    const existingMainIds = new Set(existingMainDesigns.map((m) => m.id));

    const mainIdRemap = new Map<string, string>();
    const mainToPut = [];
    for (const md of payload.mainDesigns) {
      const codeKey = md.mainDesignCode.trim().toLowerCase();
      if (mode === 'merge' && existingMainByCode.has(codeKey)) {
        mainIdRemap.set(md.id, existingMainByCode.get(codeKey)!.id);
      } else if (mode === 'merge' && existingMainIds.has(md.id)) {
        mainIdRemap.set(md.id, md.id);
      } else {
        mainToPut.push(md);
        mainIdRemap.set(md.id, md.id);
        existingMainByCode.set(codeKey, md);
        existingMainIds.add(md.id);
        mainDesignsAdded++;
      }
    }
    if (mainToPut.length > 0) {
      await db.mainDesigns.bulkPut(mainToPut);
    }

    const existingVariants = await db.variants.toArray();
    const existingDesignNumbers = new Set(
      existingVariants.map((v) => v.designNumber.trim().toLowerCase()),
    );
    const existingVariantIds = new Set(existingVariants.map((v) => v.id));
    const existingShareCodes = new Set(
      existingVariants
        .filter((v) => v.shareCode && /^f-\d{6,}$/i.test(v.shareCode.trim()))
        .map((v) => formatWatermarkCode(v.shareCode!).toLowerCase()),
    );

    const acceptedVariantIds = new Set<string>();
    const variantsToPut = [];
    for (const v of payload.variants) {
      const numKey = v.designNumber.trim().toLowerCase();
      if (mode === 'merge' && (existingDesignNumbers.has(numKey) || existingVariantIds.has(v.id))) {
        variantsSkipped++;
        continue;
      }
      const mappedMainId = mainIdRemap.get(v.mainDesignId) ?? v.mainDesignId;
      let shareCode = v.shareCode ? formatWatermarkCode(v.shareCode) : '';
      const validFormat = /^f-\d{6,}$/i.test(shareCode);
      if (!validFormat || existingShareCodes.has(shareCode.toLowerCase())) {
        shareCode = generateUniqueShareCode(existingShareCodes, existingDesignNumbers);
      } else {
        existingShareCodes.add(shareCode.toLowerCase());
      }
      variantsToPut.push({ ...v, mainDesignId: mappedMainId, shareCode });
      existingDesignNumbers.add(numKey);
      existingVariantIds.add(v.id);
      acceptedVariantIds.add(v.id);
      variantsAdded++;
    }
    if (variantsToPut.length > 0) {
      await db.variants.bulkPut(variantsToPut);
    }

    const existingPhotoIds = new Set((await db.photos.toArray()).map((p) => p.id));
    const photosToPut: DesignPhoto[] = [];

    for (const p of payload.photos) {
      if (!acceptedVariantIds.has(p.variantId)) continue;
      if (mode === 'merge' && existingPhotoIds.has(p.id)) continue;
      const decoded = resolvedBytes.get(p.id);
      if (!decoded) continue;

      const mappedMainId = mainIdRemap.get(p.mainDesignId) ?? p.mainDesignId;
      photosToPut.push({
        id: p.id,
        variantId: p.variantId,
        mainDesignId: mappedMainId,
        bytes: decoded.bytes,
        mimeType: decoded.mimeType || p.mimeType || 'image/jpeg',
        fileName: p.fileName || `${p.id}.jpg`,
        sizeBytes: decoded.bytes.byteLength,
        width: p.width || 0,
        height: p.height || 0,
        sortOrder: p.sortOrder ?? 0,
        watermarkedCode: p.watermarkedCode,
        createdAt: p.createdAt || new Date().toISOString(),
      });
    }

    if (photosToPut.length > 0) {
      await db.photos.bulkPut(photosToPut);
      photosAdded = photosToPut.length;
    }

    await db.meta.put({ key: 'initialized_v1', value: 'true' });
  });

  if (Array.isArray(payload.categories) && payload.categories.length > 0) {
    const existingCats = mode === 'merge' ? await getCustomCategories() : [];
    await saveCustomCategories([...existingCats, ...payload.categories]);
  }
  if (payload.sellerSettings) {
    const existingSettings = await getSellerSettings();
    if (mode === 'replace' || !existingSettings.whatsappNumber) {
      await saveSellerSettings({
        ...existingSettings,
        ...payload.sellerSettings,
      });
    }
  } else if (payload.sellerWhatsapp && payload.sellerWhatsapp.trim()) {
    const existingWa = await getSellerWhatsappNumber();
    if (mode === 'replace' || !existingWa) {
      await setSellerWhatsappNumber(payload.sellerWhatsapp.trim());
    }
  }
  if (Array.isArray(payload.orders) && payload.orders.length > 0) {
    await db.transaction('rw', db.orders, async () => {
      if (mode === 'replace') {
        await db.orders.clear();
      }
      await db.orders.bulkPut(payload.orders!);
    });
  }

  void requestPersistentStorage();

  return {
    mainDesignsAdded,
    variantsAdded,
    variantsSkipped,
    photosAdded,
    mode,
  };
}
