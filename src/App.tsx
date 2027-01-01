import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Grid3X3,
  Home,
  LayoutGrid,
  LogIn,
  Plus,
  Search,
  Settings,
  Truck,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import {
  db,
  DEFAULT_SELLER_SETTINGS,
  ensureInitialSeed,
  getCustomCategories,
  getLanguagePreference,
  getSellerSettings,
  saveCustomCategories,
  setLanguagePreference,
} from './db/catalogueDb';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  DesignPhoto,
  DesignsViewMode,
  HeroPosterConfig,
  LanguageMode,
  MainDesignWithDetails,
  NavTab,
  ProductRatingSummary,
  SellerSettings,
  VariantWithDetails,
} from './types/catalogue';
import { buildCategoryList } from './utils/categories';
import { loadLocalHeroPoster, subscribeCloudHeroPoster } from './utils/heroPoster';
import { t } from './utils/i18n';
import { getPhotoBlob } from './utils/imageUtils';
import { readOrderLinkFromHash, type PublicOrderLinkPayload } from './utils/shareUtils';
import {
  applyMainDesignSeoHead,
  applyStoreSeoHead,
  applyVariantSeoHead,
} from './utils/seoHead';
import { logoutFromServer } from './utils/adminAuth';
import {
  fetchPublicStoreConfig,
  pushPublicStoreConfig,
  type CloudPublicStoreConfig,
} from './utils/cloudSync';
import {
  fetchCloudStorefront,
  fetchCloudVariantPhotos,
  type CloudStorefrontData,
} from './utils/catalogueCloudSync';
import { buildRatingSummaryMap, fetchAllProductReviews } from './utils/reviews';
import { AddDesignSheet } from './components/AddDesignSheet';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AskSellerSheet } from './components/AskSellerSheet';
import { BuyNowOrderSheet } from './components/BuyNowOrderSheet';
import { MainDesignDetailSheet } from './components/MainDesignDetailSheet';
import { PublicOrderPage } from './components/PublicOrderPage';
import { ShareProductSheet } from './components/ShareProductSheet';
import { TrackOrderSheet } from './components/TrackOrderSheet';
import { VariantDetailSheet } from './components/VariantDetailSheet';
import { CategoriesView } from './views/CategoriesView';
import { DesignsView } from './views/DesignsView';
import { HomeView } from './views/HomeView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';

interface AppHistoryState {
  __gdc: true;
  tab: NavTab;
  designsViewMode: DesignsViewMode;
  designsColorFilter: string;
  designsCategoryFilter: string;
  selectedMainId: string | null;
  selectedVariantId: string | null;
  orderVariantId: string | null;
  shareVariantId: string | null;
  lightboxOpen: boolean;
  addSheetOpen: boolean;
  addSheetMode: 'new' | 'existing';
  addSheetMainId?: string;
  addSheetCategory?: string;
  depth: number;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [publicOrderPayload, setPublicOrderPayload] = useState<PublicOrderLinkPayload | null>(() =>
    readOrderLinkFromHash(),
  );
  const [ready, setReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [lang, setLang] = useState<LanguageMode>('en');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [sellerSettings, setSellerSettings] = useState<SellerSettings>(DEFAULT_SELLER_SETTINGS);
  const [sellerWhatsapp, setSellerWhatsapp] = useState('');
  const [designsViewMode, setDesignsViewMode] = useState<DesignsViewMode>('numbers');
  const [designsColorFilter, setDesignsColorFilter] = useState('');
  const [designsCategoryFilter, setDesignsCategoryFilter] = useState('');

  // Sheets & modals
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addSheetMode, setAddSheetMode] = useState<'new' | 'existing'>('new');
  const [addSheetMainId, setAddSheetMainId] = useState<string | undefined>(undefined);
  const [addSheetCategory, setAddSheetCategory] = useState<string | undefined>(undefined);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedMainId, setSelectedMainId] = useState<string | null>(null);
  const [orderVariantId, setOrderVariantId] = useState<string | null>(null);
  const [shareVariantId, setShareVariantId] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [trackOrderOpen, setTrackOrderOpen] = useState(false);
  const [askSellerOpen, setAskSellerOpen] = useState(false);

  // Admin session (held strictly in JS memory — auto-locks on reload)
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Live online E-commerce storefront state (public read, zero login required)
  const [cloudConfig, setCloudConfig] = useState<CloudPublicStoreConfig | null>(null);
  const [cloudStorefront, setCloudStorefront] = useState<CloudStorefrontData | null>(null);
  const [cloudFullPhotos, setCloudFullPhotos] = useState<Record<string, DesignPhoto[]>>({});
  const [heroPoster, setHeroPoster] = useState<HeroPosterConfig | null>(() => loadLocalHeroPoster());
  const [ratingSummaries, setRatingSummaries] = useState<Record<string, ProductRatingSummary>>({});

  const handleRatingSummaryChange = useCallback(
    (mainDesignId: string, summary: ProductRatingSummary | null) => {
      setRatingSummaries((prev) => {
        if (!summary || summary.count <= 0) {
          if (!(mainDesignId in prev)) return prev;
          const next = { ...prev };
          delete next[mainDesignId];
          return next;
        }
        return { ...prev, [mainDesignId]: summary };
      });
    },
    [],
  );

  // Track navigation depth so on-screen back/close buttons never exit the app
  const depthRef = useRef(0);
  const navStateRef = useRef<Omit<AppHistoryState, '__gdc' | 'depth'>>({
    tab: 'home',
    designsViewMode: 'numbers',
    designsColorFilter: '',
    designsCategoryFilter: '',
    selectedMainId: null,
    selectedVariantId: null,
    orderVariantId: null,
    shareVariantId: null,
    lightboxOpen: false,
    addSheetOpen: false,
    addSheetMode: 'new',
    addSheetMainId: undefined,
    addSheetCategory: undefined,
  });

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const notify = (message: string) => {
    setToast(message);
  };

  // Sync latest React nav state into ref
  useEffect(() => {
    navStateRef.current = {
      tab: activeTab,
      designsViewMode,
      designsColorFilter,
      designsCategoryFilter,
      selectedMainId,
      selectedVariantId,
      orderVariantId,
      shareVariantId,
      lightboxOpen,
      addSheetOpen,
      addSheetMode,
      addSheetMainId,
      addSheetCategory,
    };
  }, [
    activeTab,
    designsViewMode,
    designsColorFilter,
    designsCategoryFilter,
    selectedMainId,
    selectedVariantId,
    orderVariantId,
    shareVariantId,
    lightboxOpen,
    addSheetOpen,
    addSheetMode,
    addSheetMainId,
    addSheetCategory,
  ]);

  const applyNavState = useCallback((state: Omit<AppHistoryState, '__gdc' | 'depth'>) => {
    navStateRef.current = state;
    setActiveTab(state.tab);
    setDesignsViewMode(state.designsViewMode);
    setDesignsColorFilter(state.designsColorFilter);
    setDesignsCategoryFilter(state.designsCategoryFilter);
    setSelectedMainId(state.selectedMainId);
    setSelectedVariantId(state.selectedVariantId);
    setOrderVariantId(state.orderVariantId);
    setShareVariantId(state.shareVariantId);
    setLightboxOpen(state.lightboxOpen);
    setAddSheetOpen(state.addSheetOpen);
    setAddSheetMode(state.addSheetMode);
    setAddSheetMainId(state.addSheetMainId);
    setAddSheetCategory(state.addSheetCategory);
  }, []);

  const pushNavState = useCallback(
    (patch: Partial<Omit<AppHistoryState, '__gdc' | 'depth'>>) => {
      const next: Omit<AppHistoryState, '__gdc' | 'depth'> = {
        ...navStateRef.current,
        ...patch,
      };
      const nextDepth = depthRef.current + 1;
      depthRef.current = nextDepth;
      const entry: AppHistoryState = { __gdc: true, depth: nextDepth, ...next };
      try {
        window.history.pushState(entry, '');
      } catch {
        // Ignore if environment restricts pushState
      }
      applyNavState(next);
    },
    [applyNavState],
  );

  const replaceNavState = useCallback(
    (patch: Partial<Omit<AppHistoryState, '__gdc' | 'depth'>>) => {
      const next: Omit<AppHistoryState, '__gdc' | 'depth'> = {
        ...navStateRef.current,
        ...patch,
      };
      const entry: AppHistoryState = { __gdc: true, depth: depthRef.current, ...next };
      try {
        window.history.replaceState(entry, '');
      } catch {
        // Ignore if environment restricts replaceState
      }
      applyNavState(next);
    },
    [applyNavState],
  );

  const goBackOrFallback = useCallback(
    (fallbackPatch: Partial<Omit<AppHistoryState, '__gdc' | 'depth'>>) => {
      const currentEntry = window.history.state as Partial<AppHistoryState> | null;
      if (currentEntry?.__gdc && typeof currentEntry.depth === 'number' && currentEntry.depth > 0) {
        window.history.back();
        return;
      }
      applyNavState({ ...navStateRef.current, ...fallbackPatch });
    },
    [applyNavState],
  );

  // Initialize root history entry and handle mobile hardware Back button (popstate)
  useEffect(() => {
    const existing = window.history.state as Partial<AppHistoryState> | null;
    if (existing?.__gdc && typeof existing.depth === 'number') {
      depthRef.current = existing.depth;
      applyNavState({
        tab: existing.tab ?? 'home',
        designsViewMode: existing.designsViewMode ?? 'numbers',
        designsColorFilter: existing.designsColorFilter ?? '',
        designsCategoryFilter: existing.designsCategoryFilter ?? '',
        selectedMainId: existing.selectedMainId ?? null,
        selectedVariantId: existing.selectedVariantId ?? null,
        orderVariantId: existing.orderVariantId ?? null,
        shareVariantId: existing.shareVariantId ?? null,
        lightboxOpen: Boolean(existing.lightboxOpen),
        addSheetOpen: Boolean(existing.addSheetOpen),
        addSheetMode: existing.addSheetMode ?? 'new',
        addSheetMainId: existing.addSheetMainId,
        addSheetCategory: existing.addSheetCategory,
      });
    } else {
      depthRef.current = 0;
      const rootEntry: AppHistoryState = {
        __gdc: true,
        depth: 0,
        ...navStateRef.current,
      };
      try {
        window.history.replaceState(rootEntry, '');
      } catch {
        // Ignore if restricted
      }
    }

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as Partial<AppHistoryState> | null;
      if (state?.__gdc) {
        depthRef.current = typeof state.depth === 'number' ? state.depth : 0;
        applyNavState({
          tab: state.tab ?? 'home',
          designsViewMode: state.designsViewMode ?? 'numbers',
          designsColorFilter: state.designsColorFilter ?? '',
          designsCategoryFilter: state.designsCategoryFilter ?? '',
          selectedMainId: state.selectedMainId ?? null,
          selectedVariantId: state.selectedVariantId ?? null,
          orderVariantId: state.orderVariantId ?? null,
          shareVariantId: state.shareVariantId ?? null,
          lightboxOpen: Boolean(state.lightboxOpen),
          addSheetOpen: Boolean(state.addSheetOpen),
          addSheetMode: state.addSheetMode ?? 'new',
          addSheetMainId: state.addSheetMainId,
          addSheetCategory: state.addSheetCategory,
        });
      }
    };

    const handleHashChange = () => {
      setPublicOrderPayload(readOrderLinkFromHash());
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [applyNavState]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Auto-lock admin session after 15 minutes of inactivity
  useEffect(() => {
    if (!isLoggedIn) return;
    const IDLE_LOCK_MS = 15 * 60 * 1000;
    let timer = window.setTimeout(() => {
      void logoutFromServer();
      setIsLoggedIn(false);
      setAdminUsername('');
      if (navStateRef.current.tab === 'settings' || navStateRef.current.addSheetOpen) {
        replaceNavState({ tab: 'home', addSheetOpen: false });
      }
      setToast('Admin session locked after 15 minutes of inactivity.');
    }, IDLE_LOCK_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void logoutFromServer();
        setIsLoggedIn(false);
        setAdminUsername('');
        if (navStateRef.current.tab === 'settings' || navStateRef.current.addSheetOpen) {
          replaceNavState({ tab: 'home', addSheetOpen: false });
        }
        setToast('Admin session locked after 15 minutes of inactivity.');
      }, IDLE_LOCK_MS);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [isLoggedIn, replaceNavState]);

  // Re-sync IndexedDB whenever the installed app comes back to foreground on Android/iOS
  useEffect(() => {
    const bump = () => {
      if (document.visibilityState === 'visible') {
        setRefreshTick((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', bump);
    window.addEventListener('pageshow', bump);
    return () => {
      document.removeEventListener('visibilitychange', bump);
      window.removeEventListener('pageshow', bump);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await ensureInitialSeed();
        const [savedLang, savedCats, savedSettings] = await Promise.all([
          getLanguagePreference(),
          getCustomCategories(),
          getSellerSettings(),
        ]);
        if (!cancelled) {
          setLang(savedLang);
          setCustomCategories(savedCats);
          setSellerSettings(savedSettings);
          setSellerWhatsapp(savedSettings.whatsappNumber);
          setDbError(null);
        }
      } catch (err) {
        console.error('Catalogue init error:', err);
        if (!cancelled) {
          setDbError(
            'Device offline storage (IndexedDB) could not open. Exit Private/Incognito mode and reload the app.',
          );
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load live online E-commerce storefront (products, thumbnails, categories, payment settings & customer ratings)
  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      fetchPublicStoreConfig(),
      fetchCloudStorefront(),
      fetchAllProductReviews(),
    ]).then(([cfgRes, storeRes, reviewsRes]) => {
      if (cancelled) return;
      if (cfgRes.status === 'fulfilled' && cfgRes.value) {
        setCloudConfig(cfgRes.value);
      }
      if (storeRes.status === 'fulfilled' && storeRes.value) {
        setCloudStorefront(storeRes.value);
      }
      if (reviewsRes.status === 'fulfilled' && reviewsRes.value) {
        setRatingSummaries(buildRatingSummaryMap(reviewsRes.value));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  // Real-time public Home Store Poster subscription (owner updates appear live for customers)
  useEffect(() => {
    const unsub = subscribeCloudHeroPoster((next) => {
      if (next) {
        setHeroPoster(next);
      } else {
        setHeroPoster(loadLocalHeroPoster());
      }
    });
    return unsub;
  }, []);

  // Lazily fetch full-resolution gallery photos for whichever cloud variant is opened
  useEffect(() => {
    const targetVid = selectedVariantId || shareVariantId || orderVariantId;
    if (!targetVid) return;
    if (isLoggedIn) return;
    if (cloudFullPhotos[targetVid]) return;
    if (!cloudStorefront?.hasCloudData) return;

    let cancelled = false;
    void fetchCloudVariantPhotos(targetVid)
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setCloudFullPhotos((prev) => ({ ...prev, [targetVid]: list }));
        }
      })
      .catch(() => {
        // Keep cover thumbnail cleanly on offline/error
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVariantId, shareVariantId, orderVariantId, isLoggedIn, cloudFullPhotos, cloudStorefront?.hasCloudData]);

  // Reactive live IndexedDB queries (re-run on foreground resume too)
  const mainDesigns = useLiveQuery(async () => db.mainDesigns.toArray(), [refreshTick], undefined);
  const variants = useLiveQuery(async () => db.variants.toArray(), [refreshTick], undefined);
  const photos = useLiveQuery(async () => db.photos.toArray(), [refreshTick], undefined);
  const orders = useLiveQuery(
    async () => (await db.orders.toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [refreshTick],
    [],
  );

  const dataLoading = mainDesigns === undefined || variants === undefined || photos === undefined;
  const safeMainDesigns = mainDesigns ?? [];
  const safeVariants = variants ?? [];
  const safePhotos = photos ?? [];

  const localHasData = safeMainDesigns.length > 0 || safeVariants.length > 0;
  const usingCloudStore = Boolean(
    cloudStorefront?.hasCloudData && (!isLoggedIn || !localHasData),
  );

  const effectiveMainDesigns = usingCloudStore
    ? cloudStorefront!.mainDesigns
    : safeMainDesigns;
  const effectiveVariants = usingCloudStore
    ? cloudStorefront!.variants
    : safeVariants;
  const effectivePhotos = useMemo(() => {
    if (!usingCloudStore) return safePhotos;
    const merged: DesignPhoto[] = [];
    const seenVariantIds = new Set<string>();
    for (const [vid, fullList] of Object.entries(cloudFullPhotos)) {
      seenVariantIds.add(vid);
      for (const p of fullList) merged.push(p);
    }
    for (const thumb of cloudStorefront!.coverPhotos) {
      if (!seenVariantIds.has(thumb.variantId)) merged.push(thumb);
    }
    return merged;
  }, [usingCloudStore, safePhotos, cloudFullPhotos, cloudStorefront]);

  const effectiveSellerSettings: SellerSettings = useMemo(() => {
    if (!cloudConfig || (isLoggedIn && localHasData)) return sellerSettings;
    return {
      ...sellerSettings,
      businessName: cloudConfig.businessName || sellerSettings.businessName,
      whatsappNumber: cloudConfig.whatsappNumber || sellerSettings.whatsappNumber,
      currency: cloudConfig.currency || sellerSettings.currency,
      defaultShareMessage:
        cloudConfig.defaultShareMessage ?? sellerSettings.defaultShareMessage,
      includeDesignNoInShare:
        cloudConfig.includeDesignNoInShare ?? sellerSettings.includeDesignNoInShare,
      codEnabled: cloudConfig.codEnabled,
      onlinePaymentEnabled: cloudConfig.onlinePaymentEnabled,
      paymentMethods: cloudConfig.paymentMethods,
    };
  }, [cloudConfig, isLoggedIn, localHasData, sellerSettings]);

  const effectiveSellerWhatsapp =
    effectiveSellerSettings.whatsappNumber || sellerWhatsapp;

  const { mainGroups, allVariants, availableColors, totalPhotoBytes, variantById, groupById } =
    useMemo(() => {
      const photosByVariant = new Map<string, DesignPhoto[]>();
      let bytes = 0;

      for (const p of effectivePhotos) {
        const reconstructedBlob = getPhotoBlob(p);
        const normalizedPhoto: DesignPhoto = reconstructedBlob
          ? { ...p, blob: reconstructedBlob }
          : p;
        bytes += p.sizeBytes || p.bytes?.byteLength || reconstructedBlob?.size || 0;
        const bucket = photosByVariant.get(p.variantId);
        if (bucket) bucket.push(normalizedPhoto);
        else photosByVariant.set(p.variantId, [normalizedPhoto]);
      }

      for (const bucket of photosByVariant.values()) {
        bucket.sort((a, b) => a.sortOrder - b.sortOrder);
      }

      const mainMap = new Map(effectiveMainDesigns.map((m) => [m.id, m]));
      const variantDetailsList: VariantWithDetails[] = [];
      const variantsByMain = new Map<string, VariantWithDetails[]>();
      const colorStats = new Map<string, { name: string; hex: string; count: number }>();

      for (const v of effectiveVariants) {
        const parent = mainMap.get(v.mainDesignId);
        if (!parent) continue;
        const vPhotos = photosByVariant.get(v.id) ?? [];
        const detail: VariantWithDetails = {
          ...v,
          mainDesign: parent,
          photos: vPhotos,
          coverPhoto: vPhotos[0] ?? null,
        };
        variantDetailsList.push(detail);

        const gBucket = variantsByMain.get(parent.id);
        if (gBucket) gBucket.push(detail);
        else variantsByMain.set(parent.id, [detail]);

        const cKey = v.colorName.trim().toLowerCase() || 'unspecified';
        const existingColor = colorStats.get(cKey);
        if (existingColor) {
          existingColor.count += 1;
        } else {
          colorStats.set(cKey, {
            name: v.colorName.trim() || 'Unspecified',
            hex: v.colorHex || '#64748B',
            count: 1,
          });
        }
      }

      // Default sort variants newest first
      variantDetailsList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const groups: MainDesignWithDetails[] = effectiveMainDesigns
        .map((m) => {
          const vList = (variantsByMain.get(m.id) ?? []).sort((a, b) =>
            a.designNumber.localeCompare(b.designNumber, undefined, { numeric: true }),
          );
          const photoCount = vList.reduce((sum, item) => sum + item.photos.length, 0);
          return {
            ...m,
            variants: vList,
            totalPhotos: photoCount,
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      const sortedColors = Array.from(colorStats.values()).sort((a, b) => b.count - a.count);

      return {
        mainGroups: groups,
        allVariants: variantDetailsList,
        availableColors: sortedColors,
        totalPhotoBytes: bytes,
        variantById: new Map(variantDetailsList.map((v) => [v.id, v])),
        groupById: new Map(groups.map((g) => [g.id, g])),
      };
    }, [effectiveMainDesigns, effectiveVariants, effectivePhotos]);

  const activeVariant = selectedVariantId ? (variantById.get(selectedVariantId) ?? null) : null;
  const activeGroup = selectedMainId ? (groupById.get(selectedMainId) ?? null) : null;
  const siblingVariants = activeVariant
    ? (groupById.get(activeVariant.mainDesign.id)?.variants ?? [activeVariant])
    : [];
  const orderVariant = orderVariantId ? (variantById.get(orderVariantId) ?? null) : null;
  const orderSiblingVariants = orderVariant
    ? (groupById.get(orderVariant.mainDesign.id)?.variants ?? [orderVariant])
    : [];
  const shareVariant = shareVariantId ? (variantById.get(shareVariantId) ?? null) : null;
  const shareSiblingVariants = shareVariant
    ? (groupById.get(shareVariant.mainDesign.id)?.variants ?? [shareVariant])
    : [];

  // Deep-link support for clean short product links (/p/F-208506, /?p=F-208506, /?v=<variantId>)
  const deepLinkTargetRef = useRef<{ p: string; v: string; isPath: boolean } | null>(null);
  const deepLinkInitializedRef = useRef(false);
  if (!deepLinkInitializedRef.current && typeof window !== 'undefined') {
    deepLinkInitializedRef.current = true;
    const pathMatch = /^\/p\/([^/?#]+)$/i.exec(window.location.pathname || '');
    const params = new URLSearchParams(window.location.search);
    const pParam = (
      params.get('p') || (pathMatch ? decodeURIComponent(pathMatch[1]) : '')
    ).trim();
    const vParam = (params.get('v') || '').trim();
    if (pParam || vParam) {
      deepLinkTargetRef.current = { p: pParam, v: vParam, isPath: Boolean(pathMatch) };
    }
  }

  useEffect(() => {
    const target = deepLinkTargetRef.current;
    if (!target || publicOrderPayload) return;
    if (allVariants.length === 0) return;

    let matched = target.v ? variantById.get(target.v) : undefined;
    if (!matched && target.p) {
      const needle = target.p.toLowerCase();
      const needleWithF = needle.startsWith('f-') ? needle : `f-${needle}`;
      const trailingCodeMatch = /-(f-[a-z0-9]+)$/i.exec(needle);
      const trailingCode = trailingCodeMatch ? trailingCodeMatch[1].toLowerCase() : '';
      matched =
        allVariants.find((item) => (item.shareCode || '').trim().toLowerCase() === needle) ||
        allVariants.find((item) => (item.shareCode || '').trim().toLowerCase() === needleWithF) ||
        (trailingCode
          ? allVariants.find((item) => (item.shareCode || '').trim().toLowerCase() === trailingCode)
          : undefined) ||
        allVariants.find((item) => (item.mainDesign.seo?.slug || '').trim().toLowerCase() === needle) ||
        allVariants.find((item) => (item.designNumber || '').trim().toLowerCase() === needle) ||
        variantById.get(target.p);
    }

    if (matched) {
      deepLinkTargetRef.current = null;
      setSelectedVariantId(matched.id);
      try {
        const params = new URLSearchParams(window.location.search);
        params.delete('p');
        params.delete('v');
        const nextQs = params.toString();
        const cleanPath = target.isPath ? '/' : window.location.pathname;
        const nextUrl = `${cleanPath}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState(
          {
            __gdc: true,
            depth: depthRef.current,
            ...navStateRef.current,
            selectedVariantId: matched.id,
          },
          '',
          nextUrl,
        );
      } catch {
        // Ignore history restrictions
      }
    }
  }, [allVariants, variantById, publicOrderPayload]);

  // Keep document title, meta tags, canonical URL, and Schema.org JSON-LD synced with active view
  useEffect(() => {
    if (publicOrderPayload) return;
    if (activeVariant) {
      applyVariantSeoHead({
        variant: activeVariant,
        storeName: effectiveSellerSettings.businessName,
        currency: effectiveSellerSettings.currency,
      });
      return;
    }
    if (activeGroup) {
      applyMainDesignSeoHead({
        group: activeGroup,
        storeName: effectiveSellerSettings.businessName,
        currency: effectiveSellerSettings.currency,
      });
      return;
    }
    applyStoreSeoHead({
      storeName: effectiveSellerSettings.businessName,
      productCount: mainGroups.length,
    });
  }, [
    publicOrderPayload,
    activeVariant,
    activeGroup,
    effectiveSellerSettings.businessName,
    effectiveSellerSettings.currency,
    mainGroups.length,
  ]);

  const categories = useMemo(() => {
    const usedCats = effectiveMainDesigns.map((m) => m.category ?? '').filter(Boolean);
    const baseCats =
      usingCloudStore && cloudConfig?.customCategories?.length
        ? cloudConfig.customCategories
        : customCategories;
    return buildCategoryList(baseCats, usedCats);
  }, [customCategories, cloudConfig?.customCategories, usingCloudStore, effectiveMainDesigns]);

  const handleCreateCategory = async (name: string) => {
    if (!isLoggedIn) {
      setAuthModalOpen(true);
      return;
    }
    const next = [...customCategories, name.trim()];
    setCustomCategories(next);
    await saveCustomCategories(next);
    void pushPublicStoreConfig(sellerSettings, next).catch(() => {});
    notify(`Added category "${name.trim()}".`);
  };

  const handleDeleteCustomCategory = async (name: string) => {
    if (!isLoggedIn) {
      setAuthModalOpen(true);
      return;
    }
    const next = customCategories.filter((c) => c.toLowerCase() !== name.trim().toLowerCase());
    setCustomCategories(next);
    await saveCustomCategories(next);
    void pushPublicStoreConfig(sellerSettings, next).catch(() => {});
    notify(`Removed category "${name}".`);
  };

  const openAddNew = (presetCategory?: string) => {
    if (!isLoggedIn) {
      setAuthModalOpen(true);
      return;
    }
    pushNavState({
      addSheetOpen: true,
      addSheetMode: 'new',
      addSheetMainId: undefined,
      addSheetCategory: presetCategory,
      lightboxOpen: false,
    });
  };

  const openAddColor = (mainDesignId?: string) => {
    if (!isLoggedIn) {
      setAuthModalOpen(true);
      return;
    }
    pushNavState({
      addSheetOpen: true,
      addSheetMode: safeMainDesigns.length > 0 ? 'existing' : 'new',
      addSheetMainId: mainDesignId,
      addSheetCategory: undefined,
      lightboxOpen: false,
    });
  };

  const openVariantSheet = (id: string) => {
    pushNavState({
      selectedVariantId: id,
      selectedMainId: null,
      lightboxOpen: false,
    });
  };

  const openMainDesignSheet = (id: string) => {
    pushNavState({
      selectedMainId: id,
      selectedVariantId: null,
      lightboxOpen: false,
    });
  };

  const openBuyNow = (variantId: string) => {
    pushNavState({
      orderVariantId: variantId,
      lightboxOpen: false,
    });
  };

  const openShareProduct = (variantId: string) => {
    pushNavState({
      shareVariantId: variantId,
      lightboxOpen: false,
    });
  };

  const handleToggleQuickLang = async () => {
    const next: LanguageMode = lang === 'en' ? 'hi' : lang === 'hi' ? 'both' : 'en';
    setLang(next);
    await setLanguagePreference(next);
  };

  const navItems: { id: NavTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: t('navHome', lang, true), icon: Home },
    { id: 'categories', label: t('navCategories', lang, true), icon: LayoutGrid },
    { id: 'designs', label: t('navDesigns', lang, true), icon: Grid3X3 },
    { id: 'search', label: t('navSearch', lang, true), icon: Search },
    ...(isLoggedIn ? [{ id: 'settings' as NavTab, label: t('navSettings', lang, true), icon: Settings }] : []),
  ];

  const handleLogout = () => {
    void logoutFromServer();
    setIsLoggedIn(false);
    setAdminUsername('');
    if (navStateRef.current.tab === 'settings' || navStateRef.current.addSheetOpen) {
      replaceNavState({
        tab: 'home',
        addSheetOpen: false,
      });
    }
    notify('Logged out successfully.');
  };

  const handleNavigate = (
    tab: NavTab,
    extra?: Partial<
      Pick<AppHistoryState, 'designsViewMode' | 'designsColorFilter' | 'designsCategoryFilter'>
    >,
  ) => {
    if (tab === 'settings' && !isLoggedIn) {
      setAuthModalOpen(true);
      return;
    }
    const hasOverlayOpen =
      navStateRef.current.addSheetOpen ||
      navStateRef.current.selectedMainId !== null ||
      navStateRef.current.selectedVariantId !== null ||
      navStateRef.current.orderVariantId !== null ||
      navStateRef.current.shareVariantId !== null ||
      navStateRef.current.lightboxOpen;
    const targetMode = extra?.designsViewMode ?? navStateRef.current.designsViewMode;
    const targetColor = extra?.designsColorFilter ?? navStateRef.current.designsColorFilter;
    const targetCategory =
      extra?.designsCategoryFilter ?? navStateRef.current.designsCategoryFilter;
    const isSameTab =
      navStateRef.current.tab === tab &&
      navStateRef.current.designsViewMode === targetMode &&
      navStateRef.current.designsColorFilter === targetColor &&
      navStateRef.current.designsCategoryFilter === targetCategory &&
      !hasOverlayOpen;

    if (!isSameTab) {
      pushNavState({
        tab,
        designsViewMode: targetMode,
        designsColorFilter: targetColor,
        designsCategoryFilter: targetCategory,
        selectedMainId: null,
        selectedVariantId: null,
        orderVariantId: null,
        shareVariantId: null,
        lightboxOpen: false,
        addSheetOpen: false,
      });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Dedicated zero-login, mobile-friendly public customer order page (#order=...)
  if (publicOrderPayload) {
    return (
      <PublicOrderPage
        payload={publicOrderPayload}
        canExitToApp={
          safeMainDesigns.length > 0 ||
          safeVariants.length > 0 ||
          Boolean(cloudStorefront?.hasCloudData)
        }
        onExitToApp={() => {
          try {
            window.history.replaceState(
              { __gdc: true, depth: 0, ...navStateRef.current },
              '',
              `${window.location.pathname}${window.location.search}`,
            );
          } catch {
            window.location.hash = '';
          }
          setPublicOrderPayload(null);
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8F8FA] text-[#14161A]">
      {/* Top Bar (Desktop: strict 3-zone contract; Mobile: clean compact header) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#E4E5EB]">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="text-base sm:text-lg font-bold tracking-tight text-[#14161A] whitespace-nowrap shrink-0 truncate max-w-[190px] sm:max-w-[260px]"
          >
            {effectiveSellerSettings.businessName?.trim() || t('shortBrand', lang, true)}
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = (activeTab === 'settings' && !isLoggedIn ? 'home' : activeTab) === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#1D2B4F] text-[#14161A] font-semibold'
                      : 'border-transparent text-[#555963] hover:text-[#14161A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Add Design (logged in) + Language + Login Icon */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTrackOrderOpen(true)}
              aria-label="Track Order"
              title="Track Order"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E4E5EB] bg-[#F8F8FA] px-2.5 sm:px-3 text-xs font-semibold text-[#14161A] hover:border-[#1D2B4F] hover:text-[#1D2B4F] whitespace-nowrap shrink-0 transition-colors"
            >
              <Truck className="h-4 w-4 text-[#1D2B4F]" />
              <span className="hidden sm:inline">{lang === 'hi' ? 'ट्रैक ऑर्डर' : 'Track Order'}</span>
            </button>

            {isLoggedIn ? (
              <button
                type="button"
                onClick={() => openAddNew()}
                className="hidden md:inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1D2B4F] px-4 text-xs font-semibold text-white hover:bg-[#15203B] whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>{t('addNewDesign', lang, true)}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void handleToggleQuickLang()}
              className="md:hidden inline-flex min-h-[36px] items-center rounded-lg border border-[#E4E5EB] bg-[#F8F8FA] px-2.5 text-xs font-semibold text-[#14161A] whitespace-nowrap shrink-0"
              aria-label="Switch language"
            >
              {lang === 'en' ? 'EN' : lang === 'hi' ? 'हिं' : 'EN/हिं'}
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              aria-label={isLoggedIn ? 'Admin Account' : 'Admin Login'}
              title={isLoggedIn ? `Signed in (${adminUsername})` : 'Admin Login'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors shrink-0 ${
                isLoggedIn
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]'
                  : 'border-[#E4E5EB] bg-[#F8F8FA] text-[#14161A] hover:bg-[#EEF2FF] hover:text-[#1D2B4F]'
              }`}
            >
              {isLoggedIn ? (
                <UserCheck className="h-4.5 w-4.5" />
              ) : (
                <LogIn className="h-4.5 w-4.5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-0.5 pt-2 sm:pt-3 pb-20 md:pb-10">
        {dbError ? (
          <div className="mx-1 mb-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
            {dbError}
          </div>
        ) : null}
        {!ready || dataLoading ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="h-7 w-7 rounded-full border-2 border-[#D4D7DF] border-t-[#1D2B4F] animate-spin" />
            <p className="mt-3 text-sm font-medium text-[#555963]">Loading store...</p>
          </div>
        ) : (
          <>
            {activeTab === 'home' || (activeTab === 'settings' && !isLoggedIn) ? (
              <HomeView
                mainGroups={mainGroups}
                allVariants={allVariants}
                ratingSummaries={ratingSummaries}
                totalPhotoCount={effectivePhotos.length}
                totalPhotoBytes={totalPhotoBytes}
                availableColors={availableColors}
                lang={lang}
                storeName={effectiveSellerSettings.businessName}
                heroPoster={heroPoster}
                isLoggedIn={isLoggedIn}
                onAddNew={() => openAddNew()}
                onAddColorExisting={() => openAddColor()}
                onOpenVariant={openVariantSheet}
                onOpenMainDesign={openMainDesignSheet}
                onBuyNow={openBuyNow}
                onShareProduct={openShareProduct}
                onTrackOrder={() => setTrackOrderOpen(true)}
                onAskSeller={() => setAskSellerOpen(true)}
                onFilterByColor={(colorName) => {
                  handleNavigate('designs', {
                    designsViewMode: 'numbers',
                    designsColorFilter: colorName,
                    designsCategoryFilter: '',
                  });
                }}
                onFilterByCategory={(categoryName) => {
                  handleNavigate('designs', {
                    designsViewMode: 'numbers',
                    designsColorFilter: '',
                    designsCategoryFilter: categoryName,
                  });
                }}
                onViewAllDesigns={(mode) => {
                  handleNavigate('designs', {
                    designsViewMode: mode,
                    designsColorFilter: '',
                    designsCategoryFilter: '',
                  });
                }}
              />
            ) : null}

            {activeTab === 'categories' ? (
              <CategoriesView
                categories={categories}
                mainGroups={mainGroups}
                availableColors={availableColors}
                lang={lang}
                isLoggedIn={isLoggedIn}
                onOpenMainDesign={openMainDesignSheet}
                onFilterDesignsByCategory={(catName) => {
                  handleNavigate('designs', {
                    designsViewMode: 'grouped',
                    designsCategoryFilter: catName,
                    designsColorFilter: '',
                  });
                }}
                onFilterDesignsByColor={(colorName) => {
                  handleNavigate('designs', {
                    designsViewMode: 'numbers',
                    designsColorFilter: colorName,
                    designsCategoryFilter: '',
                  });
                }}
                onAddDesignInCategory={(catName) => openAddNew(catName)}
                onCreateCategory={handleCreateCategory}
                onDeleteCustomCategory={handleDeleteCustomCategory}
              />
            ) : null}

            {activeTab === 'designs' ? (
              <DesignsView
                mainGroups={mainGroups}
                allVariants={allVariants}
                ratingSummaries={ratingSummaries}
                availableColors={availableColors}
                viewMode={designsViewMode}
                selectedColor={designsColorFilter}
                selectedCategory={designsCategoryFilter}
                lang={lang}
                isLoggedIn={isLoggedIn}
                onChangeViewMode={(mode) => replaceNavState({ designsViewMode: mode })}
                onChangeColor={(color) => replaceNavState({ designsColorFilter: color })}
                onChangeCategory={(cat) => replaceNavState({ designsCategoryFilter: cat })}
                onOpenVariant={openVariantSheet}
                onOpenMainDesign={openMainDesignSheet}
                onBuyNow={openBuyNow}
                onShareProduct={openShareProduct}
                onAddNew={() => openAddNew(designsCategoryFilter || undefined)}
              />
            ) : null}

            {activeTab === 'search' ? (
              <SearchView
                mainGroups={mainGroups}
                allVariants={allVariants}
                ratingSummaries={ratingSummaries}
                availableColors={availableColors}
                lang={lang}
                onOpenVariant={openVariantSheet}
                onOpenMainDesign={openMainDesignSheet}
                onBuyNow={openBuyNow}
                onShareProduct={openShareProduct}
              />
            ) : null}

            {activeTab === 'settings' && isLoggedIn ? (
              <SettingsView
                mainDesignCount={safeMainDesigns.length}
                variantCount={safeVariants.length}
                photoCount={safePhotos.length}
                photoBytes={totalPhotoBytes}
                orders={orders}
                variantById={variantById}
                mainGroups={mainGroups}
                onOpenMainDesign={openMainDesignSheet}
                sellerWhatsapp={sellerWhatsapp}
                sellerSettings={sellerSettings}
                heroPoster={heroPoster}
                onHeroPosterChange={setHeroPoster}
                onSellerWhatsappChange={(num) => {
                  setSellerWhatsapp(num);
                  setSellerSettings((prev) => ({ ...prev, whatsappNumber: num }));
                }}
                onSellerSettingsChange={(next) => {
                  setSellerSettings(next);
                  setSellerWhatsapp(next.whatsappNumber);
                }}
                lang={lang}
                onChangeLang={setLang}
                onNotify={notify}
                adminUsername={adminUsername}
                onLogout={handleLogout}
                onDataChanged={() => {
                  setRefreshTick((n) => n + 1);
                  void getCustomCategories().then(setCustomCategories);
                  void getSellerSettings().then((s) => {
                    setSellerSettings(s);
                    setSellerWhatsapp(s.whatsappNumber);
                  });
                }}
              />
            ) : null}
          </>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation (Settings shown after login) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E5EB] pb-safe"
      >
        <div className={`grid ${isLoggedIn ? 'grid-cols-5' : 'grid-cols-4'} h-16 items-center`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              (activeTab === 'settings' && !isLoggedIn ? 'home' : activeTab) === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  active ? 'text-[#1D2B4F]' : 'text-[#7F8594]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                <span className={`mt-1 text-[10px] leading-none whitespace-nowrap ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Banner (only shown when actually disconnected) */}
      {!isOnline ? (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-40 flex items-center gap-2 rounded-xl bg-[#92400E] px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>{t('offlineBanner', lang, true)}</span>
        </div>
      ) : null}

      {/* Feedback Toast */}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] rounded-xl bg-[#14161A] px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-lg text-center"
        >
          {toast}
        </div>
      ) : null}

      {/* Full-Height Variant Detail View */}
      <VariantDetailSheet
        variant={activeVariant}
        siblingVariants={siblingVariants}
        allVariants={allVariants}
        ratingSummaries={ratingSummaries}
        onRatingSummaryChange={handleRatingSummaryChange}
        lang={lang}
        isLoggedIn={isLoggedIn}
        lightboxOpen={lightboxOpen}
        onLightboxOpenChange={(open) => {
          if (open) {
            if (!navStateRef.current.lightboxOpen) {
              pushNavState({ lightboxOpen: true });
            }
          } else {
            goBackOrFallback({ lightboxOpen: false });
          }
        }}
        onClose={() => goBackOrFallback({ selectedVariantId: null, lightboxOpen: false })}
        onSelectSibling={(id) => replaceNavState({ selectedVariantId: id, lightboxOpen: false })}
        onSelectSuggested={(id) => openVariantSheet(id)}
        onOpenMainDesign={openMainDesignSheet}
        onAddColorToMain={(mainId) => openAddColor(mainId)}
        onBuyNow={openBuyNow}
        onShareProduct={openShareProduct}
        onNotify={notify}
      />

      {/* Full-Height Main Design Detail View */}
      <MainDesignDetailSheet
        group={activeGroup}
        allMainDesigns={mainGroups}
        allVariants={allVariants}
        ratingSummaries={ratingSummaries}
        onRatingSummaryChange={handleRatingSummaryChange}
        categories={categories}
        storeName={effectiveSellerSettings.businessName}
        lang={lang}
        isLoggedIn={isLoggedIn}
        onClose={() => goBackOrFallback({ selectedMainId: null })}
        onOpenVariant={openVariantSheet}
        onAddColorToThis={(mainId) => openAddColor(mainId)}
        onBuyNow={openBuyNow}
        onShareProduct={openShareProduct}
        onNotify={notify}
      />

      {/* Buy Now – WhatsApp Order Sheet */}
      <BuyNowOrderSheet
        open={Boolean(orderVariant)}
        initialVariant={orderVariant}
        siblingVariants={orderSiblingVariants}
        sellerWhatsapp={effectiveSellerWhatsapp}
        sellerSettings={effectiveSellerSettings}
        onSellerWhatsappChanged={(num) => {
          setSellerWhatsapp(num);
          setSellerSettings((prev) => ({ ...prev, whatsappNumber: num }));
        }}
        onClose={() => goBackOrFallback({ orderVariantId: null })}
        onNotify={notify}
      />

      {/* Complete Social Media Share + Reusable Order Link Sheet */}
      <ShareProductSheet
        open={Boolean(shareVariant)}
        variant={shareVariant}
        siblingVariants={shareSiblingVariants}
        sellerSettings={effectiveSellerSettings}
        onClose={() => goBackOrFallback({ shareVariantId: null })}
        onNotify={notify}
        onOpenOrderPreview={(orderUrl) => {
          const hashIdx = orderUrl.indexOf('#');
          if (hashIdx >= 0) {
            const parsed = readOrderLinkFromHash(orderUrl.slice(hashIdx));
            if (parsed) {
              setPublicOrderPayload(parsed);
            }
          }
        }}
      />

      {/* Add Design / Add Color Sheet (only accessible when logged in) */}
      <AddDesignSheet
        open={isLoggedIn && addSheetOpen}
        initialMode={addSheetMode}
        initialMainDesignId={addSheetMainId}
        initialCategory={addSheetCategory}
        categories={categories}
        existingMainDesigns={safeMainDesigns}
        existingVariants={safeVariants}
        storeName={effectiveSellerSettings.businessName}
        lang={lang}
        onClose={() => goBackOrFallback({ addSheetOpen: false })}
        onSaved={(message) => {
          setRefreshTick((n) => n + 1);
          notify(message);
          goBackOrFallback({ addSheetOpen: false });
        }}
      />

      {/* Admin Login / Setup / Account Modal */}
      <AdminAuthModal
        open={authModalOpen}
        isAuthenticated={isLoggedIn}
        adminUsername={adminUsername}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setAdminUsername(user);
          setIsLoggedIn(true);
          setAuthModalOpen(false);
          notify(`Welcome, ${user}! Add Design & Settings are now unlocked.`);
        }}
        onLogout={handleLogout}
        onOpenSettings={() => handleNavigate('settings')}
      />

      {/* Customer Order Tracking Sheet (Mobile / Email / Order ID) */}
      <TrackOrderSheet
        open={trackOrderOpen}
        sellerWhatsapp={effectiveSellerWhatsapp}
        businessName={effectiveSellerSettings.businessName}
        onClose={() => setTrackOrderOpen(false)}
        onNotify={notify}
      />

      {/* Customer Ask Seller & Track Answer Sheet */}
      <AskSellerSheet
        open={askSellerOpen}
        sellerWhatsapp={effectiveSellerWhatsapp}
        businessName={effectiveSellerSettings.businessName}
        onClose={() => setAskSellerOpen(false)}
        onNotify={notify}
      />
    </div>
  );
}
