import JSZip from 'jszip';
import { db, setLastBackupAt } from '../db/catalogueDb';
import type { BackupManifestPhoto, BackupPayload, DesignPhoto, RestoreSummary } from '../types/catalogue';
import { blobToDataUrl, dataUrlToBlob, getPhotoBlob, triggerBlobDownload } from './imageUtils';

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

/** Export complete backup as a ZIP containing catalogue.json + images/<designNumber>/<photo>.jpg */
export async function exportZipBackup(
  onProgress?: (label: string) => void,
): Promise<{ fileName: string; totalPhotos: number; totalDesigns: number }> {
  onProgress?.('Reading catalogue records...');
  const [mainDesigns, variants, photos] = await Promise.all([
    db.mainDesigns.toArray(),
    db.variants.toArray(),
    db.photos.toArray(),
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
    if (imagesFolder) {
      imagesFolder.file(`${folderName}/${p.id}.${ext}`, photoBlob);
    }

    manifestPhotos.push({
      id: p.id,
      variantId: p.variantId,
      mainDesignId: p.mainDesignId,
      mimeType: p.mimeType,
      fileName: p.fileName,
      sizeBytes: p.sizeBytes,
      width: p.width,
      height: p.height,
      sortOrder: p.sortOrder,
      createdAt: p.createdAt,
      path: relativePath,
    });
  }

  const now = new Date().toISOString();
  const payload: BackupPayload = {
    format: 'garment-design-catalogue-backup',
    version: 1,
    exportedAt: now,
    mainDesigns,
    variants,
    photos: manifestPhotos,
  };

  zip.file('catalogue.json', JSON.stringify(payload, null, 2));

  onProgress?.('Creating ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const fileName = `garment-catalogue-backup-${getBackupDateStamp()}.zip`;
  triggerBlobDownload(zipBlob, fileName);
  await setLastBackupAt(now);

  return { fileName, totalPhotos: photos.length, totalDesigns: variants.length };
}

/** Export portable single-file JSON backup with embedded base64 images */
export async function exportJsonBackup(
  onProgress?: (label: string) => void,
): Promise<{ fileName: string; totalPhotos: number; totalDesigns: number }> {
  onProgress?.('Reading catalogue records...');
  const [mainDesigns, variants, photos] = await Promise.all([
    db.mainDesigns.toArray(),
    db.variants.toArray(),
    db.photos.toArray(),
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
      mimeType: p.mimeType,
      fileName: p.fileName,
      sizeBytes: p.sizeBytes,
      width: p.width,
      height: p.height,
      sortOrder: p.sortOrder,
      createdAt: p.createdAt,
      dataUrl,
    });
  }

  const now = new Date().toISOString();
  const payload: BackupPayload = {
    format: 'garment-design-catalogue-backup',
    version: 1,
    exportedAt: now,
    mainDesigns,
    variants,
    photos: manifestPhotos,
  };

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const fileName = `garment-catalogue-backup-${getBackupDateStamp()}.json`;
  triggerBlobDownload(jsonBlob, fileName);
  await setLastBackupAt(now);

  return { fileName, totalPhotos: photos.length, totalDesigns: variants.length };
}

export interface ParsedBackup {
  payload: BackupPayload;
  resolvePhotoBlob: (photo: BackupManifestPhoto) => Promise<Blob | null>;
}

export async function parseBackupFile(file: File): Promise<ParsedBackup> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
    const zip = await JSZip.loadAsync(file);
    const jsonEntry = zip.file('catalogue.json');
    if (!jsonEntry) {
      throw new Error('This ZIP file does not contain catalogue.json.');
    }
    const rawText = await jsonEntry.async('string');
    const payload = JSON.parse(rawText) as BackupPayload;
    validateBackupPayload(payload);

    return {
      payload,
      resolvePhotoBlob: async (photo) => {
        if (photo.path) {
          const entry = zip.file(photo.path);
          if (entry) {
            const buf = await entry.async('blob');
            return new Blob([buf], { type: photo.mimeType || 'image/jpeg' });
          }
        }
        if (photo.dataUrl) {
          return dataUrlToBlob(photo.dataUrl);
        }
        return null;
      },
    };
  }

  // Otherwise parse JSON backup
  const text = await file.text();
  const payload = JSON.parse(text) as BackupPayload;
  validateBackupPayload(payload);

  return {
    payload,
    resolvePhotoBlob: async (photo) => {
      if (photo.dataUrl) {
        return dataUrlToBlob(photo.dataUrl);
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
  const { payload, resolvePhotoBlob } = parsed;

  onProgress?.('Preparing image files...');
  const resolvedBlobs = new Map<string, Blob>();
  for (let i = 0; i < payload.photos.length; i++) {
    const p = payload.photos[i];
    onProgress?.(`Reading photo ${i + 1} of ${payload.photos.length}...`);
    const blob = await resolvePhotoBlob(p);
    if (blob) {
      resolvedBlobs.set(p.id, blob);
    }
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

    // Map old mainDesignId -> target mainDesignId
    const mainIdRemap = new Map<string, string>();
    for (const md of payload.mainDesigns) {
      const codeKey = md.mainDesignCode.trim().toLowerCase();
      if (mode === 'merge' && existingMainByCode.has(codeKey)) {
        mainIdRemap.set(md.id, existingMainByCode.get(codeKey)!.id);
      } else if (mode === 'merge' && existingMainIds.has(md.id)) {
        mainIdRemap.set(md.id, md.id);
      } else {
        await db.mainDesigns.put(md);
        mainIdRemap.set(md.id, md.id);
        existingMainByCode.set(codeKey, md);
        existingMainIds.add(md.id);
        mainDesignsAdded++;
      }
    }

    const existingVariants = await db.variants.toArray();
    const existingDesignNumbers = new Set(
      existingVariants.map((v) => v.designNumber.trim().toLowerCase()),
    );
    const existingVariantIds = new Set(existingVariants.map((v) => v.id));

    const acceptedVariantIds = new Set<string>();
    for (const v of payload.variants) {
      const numKey = v.designNumber.trim().toLowerCase();
      if (mode === 'merge' && (existingDesignNumbers.has(numKey) || existingVariantIds.has(v.id))) {
        variantsSkipped++;
        continue;
      }
      const mappedMainId = mainIdRemap.get(v.mainDesignId) ?? v.mainDesignId;
      await db.variants.put({ ...v, mainDesignId: mappedMainId });
      existingDesignNumbers.add(numKey);
      existingVariantIds.add(v.id);
      acceptedVariantIds.add(v.id);
      variantsAdded++;
    }

    const existingPhotoIds = new Set((await db.photos.toArray()).map((p) => p.id));
    const photosToPut: DesignPhoto[] = [];

    for (const p of payload.photos) {
      if (!acceptedVariantIds.has(p.variantId)) continue;
      if (mode === 'merge' && existingPhotoIds.has(p.id)) continue;
      const blob = resolvedBlobs.get(p.id);
      if (!blob) continue;

      const mappedMainId = mainIdRemap.get(p.mainDesignId) ?? p.mainDesignId;
      const bytes = await blob.arrayBuffer();
      photosToPut.push({
        id: p.id,
        variantId: p.variantId,
        mainDesignId: mappedMainId,
        bytes,
        mimeType: p.mimeType || blob.type || 'image/jpeg',
        fileName: p.fileName || `${p.id}.jpg`,
        sizeBytes: bytes.byteLength,
        width: p.width || 0,
        height: p.height || 0,
        sortOrder: p.sortOrder ?? 0,
        createdAt: p.createdAt || new Date().toISOString(),
      });
    }

    if (photosToPut.length > 0) {
      await db.photos.bulkPut(photosToPut);
      photosAdded = photosToPut.length;
    }

    await db.meta.put({ key: 'seeded_v1', value: 'true' });
  });

  return {
    mainDesignsAdded,
    variantsAdded,
    variantsSkipped,
    photosAdded,
    mode,
  };
}
