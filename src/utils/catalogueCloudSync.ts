import {
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  collection,
  deleteDoc,
} from 'firebase/firestore';
import { db, getCustomCategories, getSellerSettings } from '../db/catalogueDb';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  DesignPhoto,
  DesignVariant,
  GarmentDetails,
  MainDesign,
  ProductSeoData,
} from '../types/catalogue';
import {
  compressImageFile,
  getOriginalPhotoBlob,
  getPhotoBlob,
  stampDesignNumberOnImage,
} from './imageUtils';
import { isOwnerCloudUser, pushPublicStoreConfig } from './cloudSync';
import {
  checkCloudinaryStatus,
  deletePhotoFromCloudinary,
  isSafeCloudinaryUrl,
  isValidCloudinaryPublicId,
  uploadPhotoToCloudinary,
} from './cloudinary';
import { cleanProductSeo } from './seo';

const DESIGNS_COL = 'catalogue_designs';
const VARIANTS_COL = 'catalogue_variants';
const PHOTOS_COL = 'catalogue_photos';

const THUMB_MAX_DIM = 800;
const THUMB_MAX_CHARS = 320_000;
const FULL_MAX_DIM = 1600;
const FULL_MAX_CHARS = 900_000;

const variantPhotosCache = new Map<string, DesignPhoto[]>();

function clampStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeDetails(details?: GarmentDetails): Record<string, unknown> | undefined {
  if (!details || typeof details !== 'object') return undefined;
  try {
    // Strip undefined values so Firestore accepts the object cleanly
    const clean = JSON.parse(JSON.stringify(details)) as Record<string, unknown>;
    return clean;
  } catch {
    return undefined;
  }
}

export function dataUrlToBytesAndBlob(dataUrl: string): {
  blob: Blob;
  bytes: ArrayBuffer;
  mimeType: string;
  sizeBytes: number;
} | null {
  try {
    const match = /^data:(image\/(?:jpeg|webp|png));base64,(.+)$/.exec(dataUrl);
    if (!match) return null;
    const mimeType = match[1];
    const binary = atob(match[2]);
    const u8 = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      u8[i] = binary.charCodeAt(i);
    }
    const bytes = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    return {
      blob: new Blob([bytes], { type: mimeType }),
      bytes,
      mimeType,
      sizeBytes: bytes.byteLength,
    };
  } catch {
    return null;
  }
}

async function compressBlobToDataUrl(
  blob: Blob,
  maxDim: number,
  maxChars: number,
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/webp'; width: number; height: number; sizeBytes: number }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Image decode timeout')), 6000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode image'));
      };
      img.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;

    let dim = maxDim;
    let lastDataUrl = '';
    let lastMime: 'image/jpeg' | 'image/webp' = 'image/webp';
    let lastW = natW;
    let lastH = natH;

    for (let attempt = 0; attempt < 4; attempt++) {
      let w = natW;
      let h = natH;
      if (w > dim || h > dim) {
        if (w >= h) {
          h = Math.max(1, Math.round((h * dim) / w));
          w = dim;
        } else {
          w = Math.max(1, Math.round((w * dim) / h));
          h = dim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const qualities = attempt === 0 ? [0.92, 0.86, 0.8, 0.72] : [0.84, 0.76, 0.68];
      for (const q of qualities) {
        let candidate = canvas.toDataURL('image/webp', q);
        let mime: 'image/jpeg' | 'image/webp' = 'image/webp';
        if (!candidate.startsWith('data:image/webp;base64,')) {
          candidate = canvas.toDataURL('image/jpeg', q);
          mime = 'image/jpeg';
        }
        lastDataUrl = candidate;
        lastMime = mime;
        lastW = w;
        lastH = h;
        if (candidate.length <= maxChars) {
          const decodedSize = Math.floor((candidate.length * 3) / 4);
          return {
            dataUrl: candidate,
            mimeType: mime,
            width: w,
            height: h,
            sizeBytes: decodedSize,
          };
        }
      }
      dim = Math.max(360, Math.round(dim * 0.84));
    }

    // Fallback to JPEG at smaller size
    const finalDecoded = Math.floor((lastDataUrl.length * 3) / 4);
    if (lastDataUrl.length > maxChars) {
      throw new Error('Image could not be compressed under cloud document limit.');
    }
    return {
      dataUrl: lastDataUrl,
      mimeType: lastMime,
      width: lastW,
      height: lastH,
      sizeBytes: finalDecoded,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function uploadMainDesignDoc(m: MainDesign): Promise<void> {
  const id = sanitizeId(m.id);
  const payload: Record<string, unknown> = {
    mainDesignCode: clampStr(m.mainDesignCode, 80) || id,
    title: clampStr(m.title, 160),
    description: clampStr(m.description, 2000),
    createdAt: clampStr(m.createdAt || new Date().toISOString(), 40),
    updatedAt: clampStr(m.updatedAt || new Date().toISOString(), 40),
    syncedAt: serverTimestamp(),
  };
  if (m.category?.trim()) payload.category = clampStr(m.category, 80);
  if (typeof m.price === 'number' && Number.isFinite(m.price) && m.price >= 0) {
    payload.price = Math.min(10_000_000, m.price);
  }
  if (m.coverVariantId?.trim()) payload.coverVariantId = sanitizeId(m.coverVariantId);
  const cleanDetails = sanitizeDetails(m.details);
  if (cleanDetails) payload.details = cleanDetails;
  const cleanSeo = cleanProductSeo(m.seo);
  if (cleanSeo) payload.seo = cleanSeo;

  await setDoc(doc(firestoreDb, DESIGNS_COL, id), payload);
}

const CLOUDINARY_MAX_UPLOAD_BYTES = 9.5 * 1024 * 1024;

async function prepareFullQualityBlobForCloudinary(p: DesignPhoto): Promise<Blob | null> {
  const origMeta = getOriginalPhotoBlob(p);
  const original = origMeta?.blob ?? null;
  const current = getPhotoBlob(p);
  let candidate: Blob | null = null;

  if (original && p.watermarkedCode?.trim()) {
    try {
      const origMime = origMeta?.mimeType || original.type;
      const stamped = await stampDesignNumberOnImage(original, p.watermarkedCode, {
        mimeType: origMime === 'image/png' ? 'image/png' : 'image/jpeg',
        quality: 0.95,
      });
      candidate = stamped.blob;
    } catch {
      candidate = current ?? original;
    }
  } else {
    candidate = original ?? current;
  }

  if (!candidate) return null;
  if (candidate.size > CLOUDINARY_MAX_UPLOAD_BYTES) {
    try {
      const resized = await compressImageFile(candidate, 2400);
      return resized.blob;
    } catch {
      return candidate;
    }
  }
  return candidate;
}

async function uploadVariantWithPhotos(
  v: DesignVariant,
  photos: DesignPhoto[],
  useCloudinary: boolean,
): Promise<{ photosUploaded: number }> {
  const vid = sanitizeId(v.id);
  const mainId = sanitizeId(v.mainDesignId);
  const sorted = [...photos].sort((a, b) => a.sortOrder - b.sortOrder).slice(0, 20);

  let coverThumbDataUrl: string | undefined;
  let coverImageUrl: string | undefined;
  let coverPublicId: string | undefined;
  const uploadedPhotoIds: string[] = [];
  let photosUploaded = 0;

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const pid = sanitizeId(p.id);

    if (useCloudinary) {
      const fullBlob = await prepareFullQualityBlobForCloudinary(p);
      if (!fullBlob) continue;

      const uploaded = await uploadPhotoToCloudinary({
        photoId: pid,
        blob: fullBlob,
        fileName: clampStr(p.fileName || `${vid}_${i + 1}.jpg`, 160),
      });

      if (i === 0) {
        coverImageUrl = uploaded.secureUrl;
        coverPublicId = uploaded.publicId;
      }

      const photoPayload: Record<string, unknown> = {
        variantId: vid,
        mainDesignId: mainId,
        imageUrl: uploaded.secureUrl,
        cloudinaryPublicId: uploaded.publicId,
        mimeType: uploaded.mimeType,
        width: Math.max(0, Math.min(12_000, uploaded.width || p.width || 0)),
        height: Math.max(0, Math.min(12_000, uploaded.height || p.height || 0)),
        sizeBytes: Math.max(0, Math.min(20_000_000, uploaded.bytes)),
        sortOrder: Math.max(0, Math.min(100, i)),
        fileName: clampStr(p.fileName || `${vid}_${i + 1}.jpg`, 160),
        createdAt: clampStr(p.createdAt || new Date().toISOString(), 40),
        syncedAt: serverTimestamp(),
      };
      if (p.watermarkedCode?.trim()) {
        photoPayload.watermarkedCode = clampStr(p.watermarkedCode, 40);
      }

      await setDoc(doc(firestoreDb, PHOTOS_COL, pid), photoPayload);
      uploadedPhotoIds.push(pid);
      photosUploaded += 1;
      continue;
    }

    const blob = getPhotoBlob(p);
    if (!blob) continue;

    if (i === 0) {
      try {
        const thumb = await compressBlobToDataUrl(blob, THUMB_MAX_DIM, THUMB_MAX_CHARS);
        coverThumbDataUrl = thumb.dataUrl;
      } catch {
        // Non-fatal: card will still work with color swatch fallback
      }
    }

    const full = await compressBlobToDataUrl(blob, FULL_MAX_DIM, FULL_MAX_CHARS);
    const photoPayload: Record<string, unknown> = {
      variantId: vid,
      mainDesignId: mainId,
      dataUrl: full.dataUrl,
      mimeType: full.mimeType,
      width: Math.max(0, Math.min(12_000, Math.round(full.width))),
      height: Math.max(0, Math.min(12_000, Math.round(full.height))),
      sizeBytes: Math.max(0, Math.min(20_000_000, Math.round(full.sizeBytes))),
      sortOrder: Math.max(0, Math.min(100, i)),
      fileName: clampStr(p.fileName || `${vid}_${i + 1}.webp`, 160),
      createdAt: clampStr(p.createdAt || new Date().toISOString(), 40),
      syncedAt: serverTimestamp(),
    };
    if (p.watermarkedCode?.trim()) {
      photoPayload.watermarkedCode = clampStr(p.watermarkedCode, 40);
    }

    await setDoc(doc(firestoreDb, PHOTOS_COL, pid), photoPayload);
    uploadedPhotoIds.push(pid);
    photosUploaded += 1;
  }

  const varPayload: Record<string, unknown> = {
    mainDesignId: mainId,
    designNumber: clampStr(v.designNumber, 80) || vid,
    colorName: clampStr(v.colorName, 80),
    colorHex: clampStr(v.colorHex || '#64748B', 16),
    notes: clampStr(v.notes, 1000),
    photoIds: uploadedPhotoIds,
    createdAt: clampStr(v.createdAt || new Date().toISOString(), 40),
    updatedAt: clampStr(v.updatedAt || new Date().toISOString(), 40),
    syncedAt: serverTimestamp(),
  };
  if (v.shareCode?.trim()) varPayload.shareCode = clampStr(v.shareCode, 40);
  if (typeof v.price === 'number' && Number.isFinite(v.price) && v.price >= 0) {
    varPayload.price = Math.min(10_000_000, v.price);
  }
  if (coverImageUrl) varPayload.coverImageUrl = coverImageUrl;
  if (coverPublicId) varPayload.coverPublicId = coverPublicId;
  if (coverThumbDataUrl) varPayload.coverThumbDataUrl = coverThumbDataUrl;

  await setDoc(doc(firestoreDb, VARIANTS_COL, vid), varPayload);
  variantPhotosCache.delete(vid);
  return { photosUploaded };
}

export interface PublishCatalogueResult {
  designsSynced: number;
  variantsSynced: number;
  photosSynced: number;
  deletedCount: number;
}

/**
 * Full owner-only publish: syncs Store Settings, Categories, all Main Designs,
 * Variants (with fast cover thumbnails), and full Gallery Photos to Firestore.
 * Removes stale cloud docs that no longer exist locally.
 */
export async function publishFullCatalogueToCloud(
  onProgress?: (label: string) => void,
): Promise<PublishCatalogueResult> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) {
    throw new Error('Connect owner Google account (amaizy1@gmail.com) first.');
  }

  onProgress?.('Reading local catalogue...');
  const [settings, customCategories, mainDesigns, variants, photos] = await Promise.all([
    getSellerSettings(),
    getCustomCategories(),
    db.mainDesigns.toArray(),
    db.variants.toArray(),
    db.photos.toArray(),
  ]);

  onProgress?.('Syncing store settings & categories...');
  await pushPublicStoreConfig(settings, customCategories);
  const useCloudinary = await checkCloudinaryStatus(true);

  const photosByVariant = new Map<string, DesignPhoto[]>();
  for (const p of photos) {
    const list = photosByVariant.get(p.variantId);
    if (list) list.push(p);
    else photosByVariant.set(p.variantId, [p]);
  }

  const localDesignIds = new Set(mainDesigns.map((m) => sanitizeId(m.id)));
  const localVariantIds = new Set(variants.map((v) => sanitizeId(v.id)));
  const localPhotoIds = new Set(photos.map((p) => sanitizeId(p.id)));

  let designsSynced = 0;
  for (let i = 0; i < mainDesigns.length; i++) {
    onProgress?.(`Publishing product ${i + 1}/${mainDesigns.length}...`);
    try {
      await uploadMainDesignDoc(mainDesigns[i]);
      designsSynced += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${DESIGNS_COL}/${mainDesigns[i].id}`);
    }
  }

  let variantsSynced = 0;
  let photosSynced = 0;
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    onProgress?.(
      `${useCloudinary ? 'Uploading HD photo' : 'Uploading design'} ${i + 1}/${variants.length} (${v.designNumber})...`,
    );
    try {
      const res = await uploadVariantWithPhotos(
        v,
        photosByVariant.get(v.id) ?? [],
        useCloudinary,
      );
      variantsSynced += 1;
      photosSynced += res.photosUploaded;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        /cloud_name|cloudinary|upload failed|owner google sign-in|could not sign/i.test(msg)
      ) {
        throw new Error(msg);
      }
      handleFirestoreError(err, OperationType.WRITE, `${VARIANTS_COL}/${v.id}`);
    }
  }

  // Prune stale cloud docs (and Cloudinary assets) that were deleted locally
  onProgress?.('Cleaning up removed products...');
  let deletedCount = 0;
  try {
    const [cloudDesignsSnap, cloudVariantsSnap, cloudPhotosSnap] = await Promise.all([
      getDocs(collection(firestoreDb, DESIGNS_COL)),
      getDocs(collection(firestoreDb, VARIANTS_COL)),
      getDocs(collection(firestoreDb, PHOTOS_COL)),
    ]);
    for (const d of cloudPhotosSnap.docs) {
      if (!localPhotoIds.has(d.id)) {
        const pd = d.data() as Record<string, unknown>;
        if (typeof pd.cloudinaryPublicId === 'string' && isValidCloudinaryPublicId(pd.cloudinaryPublicId)) {
          await deletePhotoFromCloudinary(pd.cloudinaryPublicId);
        }
        await deleteDoc(doc(firestoreDb, PHOTOS_COL, d.id));
        deletedCount += 1;
      }
    }
    for (const d of cloudVariantsSnap.docs) {
      if (!localVariantIds.has(d.id)) {
        await deleteDoc(doc(firestoreDb, VARIANTS_COL, d.id));
        deletedCount += 1;
      }
    }
    for (const d of cloudDesignsSnap.docs) {
      if (!localDesignIds.has(d.id)) {
        await deleteDoc(doc(firestoreDb, DESIGNS_COL, d.id));
        deletedCount += 1;
      }
    }
  } catch {
    // Non-fatal cleanup warning
  }

  return { designsSynced, variantsSynced, photosSynced, deletedCount };
}

/** Lightweight metadata-only sync (does not re-upload gallery photos). */
export async function syncMainDesignDocOnlyToCloud(mainDesignId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const main = await db.mainDesigns.get(mainDesignId);
  if (!main) return;
  await uploadMainDesignDoc(main);
}

/** Auto-sync helpers called quietly when owner edits while cloud is connected. */
export async function syncSingleMainDesignToCloud(mainDesignId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const main = await db.mainDesigns.get(mainDesignId);
  if (!main) return;
  const useCloudinary = await checkCloudinaryStatus();
  await uploadMainDesignDoc(main);
  const vars = await db.variants.where('mainDesignId').equals(mainDesignId).toArray();
  for (const v of vars) {
    const photos = await db.photos.where('variantId').equals(v.id).toArray();
    await uploadVariantWithPhotos(v, photos, useCloudinary);
  }
}

export async function syncSingleVariantToCloud(variantId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const v = await db.variants.get(variantId);
  if (!v) return;
  const useCloudinary = await checkCloudinaryStatus();
  const main = await db.mainDesigns.get(v.mainDesignId);
  if (main) await uploadMainDesignDoc(main);
  const photos = await db.photos.where('variantId').equals(variantId).toArray();
  await uploadVariantWithPhotos(v, photos, useCloudinary);
}

export async function deleteCloudMainDesign(mainDesignId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const mid = sanitizeId(mainDesignId);
  const [varsSnap, photosSnap] = await Promise.all([
    getDocs(query(collection(firestoreDb, VARIANTS_COL), where('mainDesignId', '==', mid))),
    getDocs(query(collection(firestoreDb, PHOTOS_COL), where('mainDesignId', '==', mid))),
  ]);
  for (const p of photosSnap.docs) {
    const pd = p.data() as Record<string, unknown>;
    if (typeof pd.cloudinaryPublicId === 'string' && isValidCloudinaryPublicId(pd.cloudinaryPublicId)) {
      await deletePhotoFromCloudinary(pd.cloudinaryPublicId);
    }
    await deleteDoc(doc(firestoreDb, PHOTOS_COL, p.id));
  }
  for (const v of varsSnap.docs) {
    variantPhotosCache.delete(v.id);
    await deleteDoc(doc(firestoreDb, VARIANTS_COL, v.id));
  }
  await deleteDoc(doc(firestoreDb, DESIGNS_COL, mid));
}

export async function deleteCloudVariant(variantId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const vid = sanitizeId(variantId);
  const photosSnap = await getDocs(
    query(collection(firestoreDb, PHOTOS_COL), where('variantId', '==', vid)),
  );
  for (const p of photosSnap.docs) {
    const pd = p.data() as Record<string, unknown>;
    if (typeof pd.cloudinaryPublicId === 'string' && isValidCloudinaryPublicId(pd.cloudinaryPublicId)) {
      await deletePhotoFromCloudinary(pd.cloudinaryPublicId);
    }
    await deleteDoc(doc(firestoreDb, PHOTOS_COL, p.id));
  }
  variantPhotosCache.delete(vid);
  await deleteDoc(doc(firestoreDb, VARIANTS_COL, vid));
}

export async function deleteCloudPhoto(photoId: string): Promise<void> {
  if (!isOwnerCloudUser(firebaseAuth.currentUser)) return;
  const pid = sanitizeId(photoId);
  try {
    const snap = await getDoc(doc(firestoreDb, PHOTOS_COL, pid));
    if (snap.exists()) {
      const pd = snap.data() as Record<string, unknown>;
      if (typeof pd.cloudinaryPublicId === 'string' && isValidCloudinaryPublicId(pd.cloudinaryPublicId)) {
        await deletePhotoFromCloudinary(pd.cloudinaryPublicId);
      }
    }
  } catch {
    // Non-fatal lookup
  }
  await deleteDoc(doc(firestoreDb, PHOTOS_COL, pid));
  variantPhotosCache.clear();
}

export interface CloudStorefrontData {
  mainDesigns: MainDesign[];
  variants: DesignVariant[];
  coverPhotos: DesignPhoto[];
  hasCloudData: boolean;
}

/**
 * Public read (zero login required): fetches all storefront designs and variants
 * in just 2 Firestore list queries. Cover thumbnails are embedded right inside each
 * variant doc and decoded synchronously into real Blobs for instant rendering.
 */
export async function fetchCloudStorefront(): Promise<CloudStorefrontData> {
  const [designsSnap, variantsSnap] = await Promise.all([
    getDocs(query(collection(firestoreDb, DESIGNS_COL), limit(200))),
    getDocs(query(collection(firestoreDb, VARIANTS_COL), limit(400))),
  ]);

  const mainDesigns: MainDesign[] = designsSnap.docs.map((snap) => {
    const d = snap.data() as Record<string, unknown>;
    return {
      id: snap.id,
      mainDesignCode: typeof d.mainDesignCode === 'string' ? d.mainDesignCode : snap.id,
      title: typeof d.title === 'string' ? d.title : '',
      description: typeof d.description === 'string' ? d.description : '',
      category: typeof d.category === 'string' && d.category.trim() ? d.category : undefined,
      price: typeof d.price === 'number' ? d.price : undefined,
      coverVariantId:
        typeof d.coverVariantId === 'string' && d.coverVariantId.trim()
          ? d.coverVariantId
          : undefined,
      details:
        d.details && typeof d.details === 'object'
          ? (d.details as GarmentDetails)
          : undefined,
      seo:
        d.seo && typeof d.seo === 'object'
          ? cleanProductSeo(d.seo as ProductSeoData)
          : undefined,
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
    };
  });

  const variants: DesignVariant[] = [];
  const coverPhotos: DesignPhoto[] = [];

  for (const snap of variantsSnap.docs) {
    const d = snap.data() as Record<string, unknown>;
    const mainDesignId = typeof d.mainDesignId === 'string' ? d.mainDesignId : '';
    if (!mainDesignId) continue;
    const designNumber = typeof d.designNumber === 'string' ? d.designNumber : snap.id;
    const shareCode = typeof d.shareCode === 'string' ? d.shareCode : undefined;
    const createdAt = typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString();
    const updatedAt = typeof d.updatedAt === 'string' ? d.updatedAt : createdAt;

    variants.push({
      id: snap.id,
      mainDesignId,
      designNumber,
      shareCode,
      colorName: typeof d.colorName === 'string' ? d.colorName : 'Standard',
      colorHex: typeof d.colorHex === 'string' ? d.colorHex : '#64748B',
      price: typeof d.price === 'number' ? d.price : undefined,
      notes: typeof d.notes === 'string' ? d.notes : '',
      createdAt,
      updatedAt,
    });

    const photoIds = Array.isArray(d.photoIds) ? d.photoIds : [];
    const firstPid =
      typeof photoIds[0] === 'string' && photoIds[0] ? photoIds[0] : `thumb-${snap.id}`;

    if (typeof d.coverImageUrl === 'string' && isSafeCloudinaryUrl(d.coverImageUrl)) {
      coverPhotos.push({
        id: firstPid,
        variantId: snap.id,
        mainDesignId,
        imageUrl: d.coverImageUrl.trim(),
        cloudinaryPublicId:
          typeof d.coverPublicId === 'string' ? d.coverPublicId.trim() : undefined,
        mimeType: 'image/jpeg',
        fileName: `${shareCode || designNumber}_cover.jpg`,
        sizeBytes: 0,
        width: 0,
        height: 0,
        sortOrder: 0,
        watermarkedCode: shareCode,
        createdAt,
      });
    } else if (
      typeof d.coverThumbDataUrl === 'string' &&
      d.coverThumbDataUrl.startsWith('data:image/')
    ) {
      const decoded = dataUrlToBytesAndBlob(d.coverThumbDataUrl);
      if (decoded) {
        coverPhotos.push({
          id: firstPid,
          variantId: snap.id,
          mainDesignId,
          blob: decoded.blob,
          bytes: decoded.bytes,
          mimeType: decoded.mimeType,
          fileName: `${shareCode || designNumber}_cover.webp`,
          sizeBytes: decoded.sizeBytes,
          width: 0,
          height: 0,
          sortOrder: 0,
          watermarkedCode: shareCode,
          createdAt,
        });
      }
    }
  }

  return {
    mainDesigns,
    variants,
    coverPhotos,
    hasCloudData: mainDesigns.length > 0 && variants.length > 0,
  };
}

/**
 * Lazy public read: loads full-resolution gallery photos for a single variant
 * when the customer opens Product Details or a Public Order Link.
 */
export async function fetchCloudVariantPhotos(variantId: string): Promise<DesignPhoto[]> {
  const vid = sanitizeId(variantId);
  const cached = variantPhotosCache.get(vid);
  if (cached) return cached;

  const snap = await getDocs(
    query(collection(firestoreDb, PHOTOS_COL), where('variantId', '==', vid), limit(20)),
  );
  const photos: DesignPhoto[] = [];
  for (const docSnap of snap.docs) {
    const d = docSnap.data() as Record<string, unknown>;
    if (typeof d.imageUrl === 'string' && isSafeCloudinaryUrl(d.imageUrl)) {
      photos.push({
        id: docSnap.id,
        variantId: typeof d.variantId === 'string' ? d.variantId : vid,
        mainDesignId: typeof d.mainDesignId === 'string' ? d.mainDesignId : '',
        imageUrl: d.imageUrl.trim(),
        cloudinaryPublicId:
          typeof d.cloudinaryPublicId === 'string' ? d.cloudinaryPublicId.trim() : undefined,
        mimeType: typeof d.mimeType === 'string' ? d.mimeType : 'image/jpeg',
        fileName: typeof d.fileName === 'string' ? d.fileName : `${docSnap.id}.jpg`,
        sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : 0,
        width: typeof d.width === 'number' ? d.width : 0,
        height: typeof d.height === 'number' ? d.height : 0,
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
        watermarkedCode:
          typeof d.watermarkedCode === 'string' ? d.watermarkedCode : undefined,
        createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
      });
      continue;
    }

    if (typeof d.dataUrl !== 'string') continue;
    const decoded = dataUrlToBytesAndBlob(d.dataUrl);
    if (!decoded) continue;
    photos.push({
      id: docSnap.id,
      variantId: typeof d.variantId === 'string' ? d.variantId : vid,
      mainDesignId: typeof d.mainDesignId === 'string' ? d.mainDesignId : '',
      blob: decoded.blob,
      bytes: decoded.bytes,
      mimeType: decoded.mimeType,
      fileName: typeof d.fileName === 'string' ? d.fileName : `${docSnap.id}.webp`,
      sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : decoded.sizeBytes,
      width: typeof d.width === 'number' ? d.width : 0,
      height: typeof d.height === 'number' ? d.height : 0,
      sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
      watermarkedCode:
        typeof d.watermarkedCode === 'string' ? d.watermarkedCode : undefined,
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
    });
  }
  photos.sort((a, b) => a.sortOrder - b.sortOrder);
  if (photos.length > 0) variantPhotosCache.set(vid, photos);
  return photos;
}

/**
 * Resolves a product photo on PublicOrderPage when opened from a shared `#o=` link
 * on any customer's phone (zero login required).
 */
export async function fetchCloudPhotoForOrderLink(
  variantId?: string,
  printNumber?: string,
): Promise<{ photo: DesignPhoto | null; variantId?: string; mainDesignId?: string }> {
  try {
    if (variantId) {
      const photos = await fetchCloudVariantPhotos(variantId);
      if (photos[0]) {
        return { photo: photos[0], variantId, mainDesignId: photos[0].mainDesignId };
      }
    }
    const cleanPrint = (printNumber || '').trim();
    if (cleanPrint) {
      const stripped = cleanPrint.replace(/^f-/i, '').trim();
      const codeCandidates = Array.from(
        new Set(
          [
            cleanPrint.toLowerCase(),
            cleanPrint.toUpperCase(),
            cleanPrint,
            stripped ? `f-${stripped.toLowerCase()}` : '',
            stripped ? `F-${stripped.toUpperCase()}` : '',
          ].filter(Boolean),
        ),
      );
      const designCandidates = Array.from(
        new Set([cleanPrint, cleanPrint.toLowerCase(), cleanPrint.toUpperCase(), stripped].filter(Boolean)),
      );

      let matchedDoc: { id: string; data: Record<string, unknown> } | null = null;
      for (const candidate of codeCandidates) {
        const snap = await getDocs(
          query(collection(firestoreDb, VARIANTS_COL), where('shareCode', '==', candidate), limit(1)),
        );
        if (!snap.empty) {
          matchedDoc = { id: snap.docs[0].id, data: snap.docs[0].data() as Record<string, unknown> };
          break;
        }
      }
      if (!matchedDoc) {
        for (const candidate of designCandidates) {
          const snap = await getDocs(
            query(collection(firestoreDb, VARIANTS_COL), where('designNumber', '==', candidate), limit(1)),
          );
          if (!snap.empty) {
            matchedDoc = { id: snap.docs[0].id, data: snap.docs[0].data() as Record<string, unknown> };
            break;
          }
        }
      }

      if (matchedDoc) {
        const d = matchedDoc.data;
        const mainDesignId = typeof d.mainDesignId === 'string' ? d.mainDesignId : '';
        const photos = await fetchCloudVariantPhotos(matchedDoc.id);
        if (photos[0]) {
          return { photo: photos[0], variantId: matchedDoc.id, mainDesignId };
        }
        if (typeof d.coverImageUrl === 'string' && isSafeCloudinaryUrl(d.coverImageUrl)) {
          return {
            variantId: matchedDoc.id,
            mainDesignId,
            photo: {
              id: `thumb-${matchedDoc.id}`,
              variantId: matchedDoc.id,
              mainDesignId,
              imageUrl: d.coverImageUrl.trim(),
              cloudinaryPublicId:
                typeof d.coverPublicId === 'string' ? d.coverPublicId.trim() : undefined,
              mimeType: 'image/jpeg',
              fileName: `${cleanPrint}.jpg`,
              sizeBytes: 0,
              width: 0,
              height: 0,
              sortOrder: 0,
              watermarkedCode: cleanPrint,
              createdAt: new Date().toISOString(),
            },
          };
        }
        if (typeof d.coverThumbDataUrl === 'string') {
          const decoded = dataUrlToBytesAndBlob(d.coverThumbDataUrl);
          if (decoded) {
            return {
              variantId: matchedDoc.id,
              mainDesignId,
              photo: {
                id: `thumb-${matchedDoc.id}`,
                variantId: matchedDoc.id,
                mainDesignId,
                blob: decoded.blob,
                bytes: decoded.bytes,
                mimeType: decoded.mimeType,
                fileName: `${cleanPrint}.webp`,
                sizeBytes: decoded.sizeBytes,
                width: 0,
                height: 0,
                sortOrder: 0,
                watermarkedCode: cleanPrint,
                createdAt: new Date().toISOString(),
              },
            };
          }
        }
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return { photo: null };
}
