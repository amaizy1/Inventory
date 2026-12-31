import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type { HeroPosterConfig } from '../types/catalogue';
import { isOwnerCloudUser } from './cloudSync';

const HERO_POSTER_PATH = 'store/hero_poster';
const LOCAL_CACHE_KEY = 'gdc_hero_poster_v1';
const POSTER_MAX_DIM = 1280;
const POSTER_MAX_CHARS = 680_000;
const SAFE_DATA_URL_RE = /^data:image\/(?:jpeg|webp|png);base64,/;

export const DEFAULT_HERO_POSTER: HeroPosterConfig = {
  enabled: true,
  kicker: "Season's",
  headline: 'Finest',
  accentLine: 'Collection',
  subtitle: 'Full Photos · COD & Online Pay',
  calloutLabel: 'Live Store',
  calloutValue: '',
  calloutSub: 'Ready Designs',
  buttonLabel: 'Shop Now',
};

function clamp(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function parsePosterDoc(raw: Record<string, unknown>): HeroPosterConfig {
  const updatedRaw = raw.updatedAt;
  let updatedAt: string | undefined;
  if (updatedRaw instanceof Timestamp) {
    updatedAt = updatedRaw.toDate().toISOString();
  } else if (typeof updatedRaw === 'string') {
    updatedAt = updatedRaw;
  }

  const imageDataUrl =
    typeof raw.imageDataUrl === 'string' &&
    raw.imageDataUrl.length <= 750_000 &&
    SAFE_DATA_URL_RE.test(raw.imageDataUrl)
      ? raw.imageDataUrl
      : undefined;

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    kicker: clamp(raw.kicker, 40, DEFAULT_HERO_POSTER.kicker),
    headline: clamp(raw.headline, 40, DEFAULT_HERO_POSTER.headline),
    accentLine: clamp(raw.accentLine, 40, DEFAULT_HERO_POSTER.accentLine),
    subtitle: clamp(raw.subtitle, 120, DEFAULT_HERO_POSTER.subtitle),
    calloutLabel: clamp(raw.calloutLabel, 30, DEFAULT_HERO_POSTER.calloutLabel),
    calloutValue: clamp(raw.calloutValue, 24, ''),
    calloutSub: clamp(raw.calloutSub, 40, DEFAULT_HERO_POSTER.calloutSub),
    buttonLabel: clamp(raw.buttonLabel, 24, DEFAULT_HERO_POSTER.buttonLabel),
    ...(imageDataUrl ? { imageDataUrl } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function loadLocalHeroPoster(): HeroPosterConfig | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsePosterDoc(parsed);
  } catch {
    return null;
  }
}

export function saveLocalHeroPoster(config: HeroPosterConfig | null): void {
  try {
    if (!config) {
      window.localStorage.removeItem(LOCAL_CACHE_KEY);
      return;
    }
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export async function compressPosterImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Image load timeout')), 8000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not read selected image'));
      };
      img.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;

    let dim = POSTER_MAX_DIM;
    let last = '';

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
      if (!ctx) throw new Error('Image processing unavailable');
      ctx.fillStyle = '#F5EFE4';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      for (const q of [0.8, 0.66, 0.52]) {
        let candidate = canvas.toDataURL('image/webp', q);
        if (!candidate.startsWith('data:image/webp;base64,')) {
          candidate = canvas.toDataURL('image/jpeg', q);
        }
        last = candidate;
        if (candidate.length <= POSTER_MAX_CHARS) {
          return candidate;
        }
      }
      dim = Math.max(640, Math.round(dim * 0.78));
    }

    if (last.length <= 740_000) return last;
    throw new Error('Image is too large. Please pick a smaller photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function subscribeCloudHeroPoster(
  onUpdate: (poster: HeroPosterConfig | null) => void,
): () => void {
  const ref = doc(firestoreDb, HERO_POSTER_PATH);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const parsed = parsePosterDoc(snap.data() as Record<string, unknown>);
      saveLocalHeroPoster(parsed);
      onUpdate(parsed);
    },
    () => {
      // Keep local/default poster quietly when offline
    },
  );
}

export async function fetchCloudHeroPoster(): Promise<HeroPosterConfig | null> {
  try {
    const snap = await getDoc(doc(firestoreDb, HERO_POSTER_PATH));
    if (!snap.exists()) return null;
    const parsed = parsePosterDoc(snap.data() as Record<string, unknown>);
    saveLocalHeroPoster(parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function saveCloudHeroPoster(config: HeroPosterConfig): Promise<{
  ok: boolean;
  cloudSynced: boolean;
  error?: string;
}> {
  const clean: HeroPosterConfig = {
    enabled: Boolean(config.enabled),
    kicker: clamp(config.kicker, 40),
    headline: clamp(config.headline, 40),
    accentLine: clamp(config.accentLine, 40),
    subtitle: clamp(config.subtitle, 120),
    calloutLabel: clamp(config.calloutLabel, 30),
    calloutValue: clamp(config.calloutValue, 24),
    calloutSub: clamp(config.calloutSub, 40),
    buttonLabel: clamp(config.buttonLabel, 24) || 'Shop Now',
    ...(config.imageDataUrl && SAFE_DATA_URL_RE.test(config.imageDataUrl)
      ? { imageDataUrl: config.imageDataUrl }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  saveLocalHeroPoster(clean);

  const user = firebaseAuth.currentUser;
  if (!isOwnerCloudUser(user) || !user) {
    return { ok: true, cloudSynced: false };
  }

  try {
    const payload: Record<string, unknown> = {
      enabled: clean.enabled,
      kicker: clean.kicker,
      headline: clean.headline,
      accentLine: clean.accentLine,
      subtitle: clean.subtitle,
      calloutLabel: clean.calloutLabel,
      calloutValue: clean.calloutValue,
      calloutSub: clean.calloutSub,
      buttonLabel: clean.buttonLabel,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    };
    if (clean.imageDataUrl) {
      payload.imageDataUrl = clean.imageDataUrl;
    }
    await setDoc(doc(firestoreDb, HERO_POSTER_PATH), payload);
    return { ok: true, cloudSynced: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, HERO_POSTER_PATH);
    } catch {
      // Surface friendly error below
    }
    return {
      ok: true,
      cloudSynced: false,
      error: err instanceof Error ? err.message : 'Could not sync poster to cloud.',
    };
  }
}

export async function resetCloudHeroPoster(): Promise<{ cloudSynced: boolean }> {
  saveLocalHeroPoster(null);
  const user = firebaseAuth.currentUser;
  if (!isOwnerCloudUser(user) || !user) {
    return { cloudSynced: false };
  }
  try {
    await deleteDoc(doc(firestoreDb, HERO_POSTER_PATH));
    return { cloudSynced: true };
  } catch {
    return { cloudSynced: false };
  }
}
