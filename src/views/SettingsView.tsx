import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Archive,
  Check,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Lock,
  LogOut,
  MessageCircle,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  clearAllCatalogueData,
  getLastBackupAt,
  saveSellerSettings,
  setLanguagePreference,
} from '../db/catalogueDb';
import { firebaseAuth } from '../firebase';
import {
  isOwnerCloudUser,
  pushPublicStoreConfig,
  subscribeCloudOrders,
} from '../utils/cloudSync';
import { subscribeCloudInquiries } from '../utils/inquiries';
import type {
  CustomerInquiryRecord,
  HeroPosterConfig,
  LanguageMode,
  MainDesignWithDetails,
  OrderRecord,
  SellerSettings,
  VariantWithDetails,
} from '../types/catalogue';
import {
  canShareBackupFiles,
  exportJsonBackup,
  exportZipBackup,
  parseBackupFile,
  restoreFromParsedBackup,
  type ParsedBackup,
} from '../utils/backup';
import { t } from '../utils/i18n';
import { CURRENCY_OPTIONS, formatBytes, formatShortDate } from '../utils/imageUtils';
import { digitsOnly, isValidMobileNumber } from '../utils/whatsapp';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CloudSyncCard } from '../components/CloudSyncCard';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CustomerInquiriesSection } from '../components/CustomerInquiriesSection';
import { HeroPosterSettingsSection } from '../components/HeroPosterSettingsSection';
import { OrderHistorySection } from '../components/OrderHistorySection';
import { PaymentMethodsSettingsSection } from '../components/PaymentMethodsSettingsSection';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SeoDashboardSection } from '../components/SeoDashboardSection';

interface SettingsViewProps {
  mainDesignCount: number;
  variantCount: number;
  photoCount: number;
  photoBytes: number;
  orders: OrderRecord[];
  mainGroups?: MainDesignWithDetails[];
  variantById: Map<string, VariantWithDetails>;
  sellerWhatsapp: string;
  sellerSettings: SellerSettings;
  heroPoster?: HeroPosterConfig | null;
  onHeroPosterChange?: (next: HeroPosterConfig | null) => void;
  onOpenMainDesign?: (mainDesignId: string) => void;
  onSellerWhatsappChange: (num: string) => void;
  onSellerSettingsChange: (next: SellerSettings) => void;
  lang: LanguageMode;
  onChangeLang: (lang: LanguageMode) => void;
  onNotify: (message: string) => void;
  onDataChanged?: () => void;
  adminUsername?: string;
  onLogout?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  mainDesignCount,
  variantCount,
  photoCount,
  photoBytes,
  orders,
  mainGroups = [],
  variantById,
  sellerWhatsapp,
  sellerSettings,
  heroPoster = null,
  onHeroPosterChange,
  onOpenMainDesign,
  onSellerWhatsappChange,
  onSellerSettingsChange,
  lang,
  onChangeLang,
  onNotify,
  onDataChanged,
  adminUsername = 'owner',
  onLogout,
}) => {
  const { isInstalled } = usePWAInstall();
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [isPersisted, setIsPersisted] = useState<boolean | null>(null);
  const [shareSupported, setShareSupported] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackup | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [waInput, setWaInput] = useState(sellerSettings.whatsappNumber || sellerWhatsapp);
  const [businessNameInput, setBusinessNameInput] = useState(sellerSettings.businessName);
  const [currencyInput, setCurrencyInput] = useState(sellerSettings.currency || 'INR');
  const [defaultMsgInput, setDefaultMsgInput] = useState(sellerSettings.defaultShareMessage);
  const [includeDesignNo, setIncludeDesignNo] = useState(sellerSettings.includeDesignNoInShare);
  const [waError, setWaError] = useState<string | null>(null);
  const [savingWa, setSavingWa] = useState(false);

  // Firebase Cloud Sync state (strictly gated on verified owner Google account)
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [cloudOrders, setCloudOrders] = useState<OrderRecord[]>([]);
  const [cloudInquiries, setCloudInquiries] = useState<CustomerInquiryRecord[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, (user) => {
      if (isOwnerCloudUser(user)) {
        setCloudConnected(true);
        setCloudEmail(user?.email ?? null);
      } else {
        setCloudConnected(false);
        setCloudEmail(null);
        setCloudOrders([]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!cloudConnected) {
      setCloudOrders([]);
      setCloudInquiries([]);
      return;
    }
    const unsubOrders = subscribeCloudOrders(
      (list) => setCloudOrders(list),
      (err) => {
        console.error('Cloud orders listener error:', err);
      },
    );
    const unsubInquiries = subscribeCloudInquiries(
      (list) => setCloudInquiries(list),
      (err) => {
        console.error('Cloud inquiries listener error:', err);
      },
    );
    return () => {
      unsubOrders();
      unsubInquiries();
    };
  }, [cloudConnected]);

  const cloudOrderIdSet = useMemo(
    () => new Set(cloudOrders.map((o) => o.id)),
    [cloudOrders],
  );

  const mergedOrders = useMemo(() => {
    const byId = new Map<string, OrderRecord>();
    for (const o of orders) {
      byId.set(o.id, o);
    }
    for (const o of cloudOrders) {
      byId.set(o.id, o);
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [orders, cloudOrders]);

  const handleSellerSettingsSynced = (next: SellerSettings) => {
    onSellerSettingsChange(next);
    if (cloudConnected) {
      void pushPublicStoreConfig(next).catch(() => {
        onNotify('Saved locally. Cloud sync failed — tap Sync Payment Details Live.');
      });
    }
  };

  useEffect(() => {
    setWaInput(sellerSettings.whatsappNumber || sellerWhatsapp);
    setBusinessNameInput(sellerSettings.businessName);
    setCurrencyInput(sellerSettings.currency || 'INR');
    setDefaultMsgInput(sellerSettings.defaultShareMessage);
    setIncludeDesignNo(sellerSettings.includeDesignNoInShare);
  }, [sellerSettings, sellerWhatsapp]);

  useEffect(() => {
    const loadMeta = async () => {
      const savedBackup = await getLastBackupAt();
      setLastBackup(savedBackup);

      if (navigator.storage?.estimate) {
        try {
          const est = await navigator.storage.estimate();
          setQuotaBytes(est.quota ?? null);
          setUsageBytes(est.usage ?? null);
        } catch {
          // Ignore estimate errors
        }
      }

      if (navigator.storage?.persisted) {
        try {
          setIsPersisted(await navigator.storage.persisted());
        } catch {
          // Ignore
        }
      }

      setShareSupported(await canShareBackupFiles());
    };
    void loadMeta();
  }, [photoCount, photoBytes]);

  const handleRequestPersist = async () => {
    if (!navigator.storage?.persist) return;
    const granted = await navigator.storage.persist();
    setIsPersisted(granted);
    onNotify(
      granted
        ? 'Device storage protected against automatic cleanup.'
        : 'Browser kept standard storage mode. Keep periodic backups.',
    );
  };

  const handleLanguageSelect = async (mode: LanguageMode) => {
    onChangeLang(mode);
    await setLanguagePreference(mode);
  };

  const handleExportZip = async (preferShare = false) => {
    setBusyMessage('Preparing ZIP backup...');
    try {
      const res = await exportZipBackup((label) => setBusyMessage(label), preferShare);
      setLastBackup(new Date().toISOString());
      onNotify(
        `${res.method === 'shared' ? 'Shared' : 'Saved'} ZIP: ${res.totalDesigns} designs & ${res.totalPhotos} photos.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP backup failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportJson = async () => {
    setBusyMessage('Preparing JSON backup...');
    try {
      const res = await exportJsonBackup((label) => setBusyMessage(label), false);
      setLastBackup(new Date().toISOString());
      onNotify(`Saved JSON backup (${res.totalDesigns} designs, ${res.totalPhotos} photos).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'JSON backup failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handlePickRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setBusyMessage('Reading backup file...');
    try {
      const parsed = await parseBackupFile(file);
      setPendingRestore(parsed);
      setPendingFileName(file.name);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExecuteRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    setBusyMessage(mode === 'replace' ? 'Replacing catalogue...' : 'Merging backup...');
    const target = pendingRestore;
    setPendingRestore(null);
    try {
      const summary = await restoreFromParsedBackup(target, mode, (label) =>
        setBusyMessage(label),
      );
      onDataChanged?.();
      onNotify(
        `Restored ${summary.variantsAdded} design nos. & ${summary.photosAdded} photos${
          summary.variantsSkipped > 0 ? ` (${summary.variantsSkipped} duplicates skipped)` : ''
        }.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleClearAll = async () => {
    await clearAllCatalogueData();
    setConfirmClear(false);
    onDataChanged?.();
    onNotify('All catalogue data cleared from this device.');
  };

  const handleSaveSellerSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = digitsOnly(waInput);
    if (cleaned && !isValidMobileNumber(cleaned)) {
      setWaError('Enter a valid 10-digit mobile number (e.g. 9876543210).');
      return;
    }
    setSavingWa(true);
    setWaError(null);
    try {
      const next: SellerSettings = {
        ...sellerSettings,
        whatsappNumber: cleaned,
        businessName: businessNameInput.trim(),
        currency: currencyInput || 'INR',
        defaultShareMessage: defaultMsgInput.trim(),
        includeDesignNoInShare: includeDesignNo,
      };
      await saveSellerSettings(next);
      onSellerSettingsChange(next);
      onSellerWhatsappChange(cleaned);
      if (cloudConnected) {
        try {
          await pushPublicStoreConfig(next);
          onNotify('Seller & sharing settings saved and synced live.');
        } catch {
          onNotify('Saved locally. Cloud sync failed — tap Sync Payment Details Live.');
        }
      } else {
        onNotify('Seller & sharing settings saved.');
      }
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingWa(false);
    }
  };

  const usedPct =
    quotaBytes && quotaBytes > 0
      ? Math.min(100, Math.max(photoBytes > 0 ? 1 : 0, ((usageBytes ?? photoBytes) / quotaBytes) * 100))
      : 0;

  return (
    <div className="space-y-5 pb-10 max-w-2xl">
      {/* Owner Account */}
      {onLogout ? (
        <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#1D2B4F]" />
                <span>Owner Account</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#7F8594]">
                Signed in as <strong className="text-[#14161A]">{adminUsername}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#7F8594]">
            Your User ID and Password are locked in server-side secrets (
            <span className="font-mono">ADMIN_USERNAME</span> /{' '}
            <span className="font-mono">ADMIN_PASSWORD</span>). No visitor can create or change
            login credentials inside the app.
          </p>
        </section>
      ) : null}
      {busyMessage ? (
        <div className="rounded-xl border border-[#CBD5E1] bg-[#1D2B4F] px-4 py-3 text-sm font-medium text-white flex items-center gap-2.5">
          <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      ) : null}

      {/* Seller & Sharing Settings */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[#16A34A]" />
            <span>Seller &amp; Sharing Settings</span>
          </h2>
          <p className="mt-1 text-xs text-[#7F8594]">
            Configure your business WhatsApp number, store name, currency, and default caption used
            for social sharing and direct customer orders.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveSellerSettings(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#555963] mb-1">
              Business WhatsApp Number
            </label>
            <input
              type="tel"
              inputMode="tel"
              value={waInput}
              onChange={(e) => {
                setWaInput(e.target.value.replace(/[^0-9+\s-]/g, ''));
                setWaError(null);
              }}
              placeholder="e.g. 9876543210 or 919876543210"
              className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3.5 font-mono text-sm font-semibold text-[#14161A] placeholder:font-sans placeholder:font-normal placeholder:text-[#8A8F9B] focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/15"
            />
            {waError ? (
              <p className="mt-1 text-xs font-medium text-[#B91C1C]">{waError}</p>
            ) : sellerWhatsapp ? (
              <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[#047857]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Active: +{sellerWhatsapp.length === 10 ? `91 ${sellerWhatsapp}` : sellerWhatsapp}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-[#B45309]">
                Not configured yet. Add your WhatsApp number to receive direct orders.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#555963] mb-1">
                Business Name
              </label>
              <input
                type="text"
                value={businessNameInput}
                onChange={(e) => setBusinessNameInput(e.target.value)}
                placeholder="e.g. Royal Ethnic Studio"
                className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#555963] mb-1">
                Currency
              </label>
              <select
                value={currencyInput}
                onChange={(e) => setCurrencyInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-sm font-semibold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#555963] mb-1">
              Default Product Sharing Message
            </label>
            <textarea
              rows={2}
              value={defaultMsgInput}
              onChange={(e) => setDefaultMsgInput(e.target.value)}
              placeholder="e.g. Order directly on WhatsApp! Fast dispatch & best quality."
              className="w-full rounded-xl border border-[#D4D7DF] px-3 py-2 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none resize-none"
            />
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] px-3 py-2.5 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#14161A]">
                Include Internal Design Number in Shared Captions &amp; Links
              </div>
              <div className="text-[11px] text-[#7F8594]">
                Turn off to show only the unique Print Number (F-XXXXXX) publicly.
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeDesignNo}
              onChange={(e) => setIncludeDesignNo(e.target.checked)}
              className="h-4 w-4 accent-[#1D2B4F] shrink-0"
            />
          </label>

          <button
            type="submit"
            disabled={savingWa}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-50 transition-colors"
          >
            <Check className="h-4 w-4" />
            <span>{savingWa ? 'Saving...' : 'Save Seller & Sharing Settings'}</span>
          </button>
        </form>
      </section>

      {/* Cloud Orders & Live Payment Sync */}
      <CloudSyncCard
        cloudConnected={cloudConnected}
        cloudEmail={cloudEmail}
        sellerSettings={sellerSettings}
        onNotify={onNotify}
      />

      {/* Home Store Poster (Banner Editor) */}
      <HeroPosterSettingsSection
        poster={heroPoster}
        cloudConnected={cloudConnected}
        onPosterChanged={(next) => onHeroPosterChange?.(next)}
        onNotify={onNotify}
      />

      {/* SEO Product Listing Dashboard */}
      <SeoDashboardSection
        mainGroups={mainGroups}
        storeName={sellerSettings.businessName}
        cloudConnected={cloudConnected}
        onOpenMainDesign={onOpenMainDesign}
        onNotify={onNotify}
      />

      {/* Payment Settings (COD, Multiple UPI & Bank Accounts) */}
      <PaymentMethodsSettingsSection
        sellerSettings={sellerSettings}
        onSellerSettingsChange={handleSellerSettingsSynced}
        onNotify={onNotify}
      />

      {/* Order History */}
      <OrderHistorySection
        orders={mergedOrders}
        cloudOrderIds={cloudOrderIdSet}
        cloudConnected={cloudConnected}
        variantById={variantById}
        sellerWhatsapp={sellerWhatsapp}
        onNotify={onNotify}
      />

      {/* Customer Questions (Ask Seller Inbox) */}
      <CustomerInquiriesSection
        inquiries={cloudInquiries}
        cloudConnected={cloudConnected}
        businessName={sellerSettings.businessName}
        onNotify={onNotify}
      />

      {/* Language */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#14161A]">{t('languageSetting', lang)}</h2>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EAECEF] p-1">
          {[
            { value: 'en' as const, label: 'English' },
            { value: 'hi' as const, label: 'हिन्दी' },
            { value: 'both' as const, label: 'EN + हिंदी' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => void handleLanguageSelect(opt.value)}
              className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                lang === opt.value
                  ? 'bg-white text-[#14161A] shadow-xs'
                  : 'text-[#555963] hover:text-[#14161A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Local Storage Usage */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#1D2B4F]" />
              <span>{t('storageSection', lang)}</span>
            </h2>
            <p className="mt-1 text-xs text-[#7F8594]">
              All designs and photos stay privately inside your device (IndexedDB).
            </p>
          </div>
          {isPersisted ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] shrink-0">
              <ShieldCheck className="h-4 w-4" />
              Protected
            </span>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-xs tabular-nums">
            <span className="font-semibold text-[#14161A]">
              Photos used: {formatBytes(photoBytes)}
            </span>
            {quotaBytes ? (
              <span className="text-[#7F8594]">Available quota: {formatBytes(quotaBytes)}</span>
            ) : null}
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFF4]">
            <div
              className="h-full rounded-full bg-[#1D2B4F] transition-all duration-300"
              style={{ width: `${usedPct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#555963] tabular-nums pt-1">
            <span>{mainDesignCount} main designs</span>
            <span>{variantCount} design numbers</span>
            <span>{photoCount} photos</span>
          </div>
        </div>

        {isPersisted === false && typeof navigator.storage?.persist === 'function' ? (
          <button
            type="button"
            onClick={() => void handleRequestPersist()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] text-xs font-semibold text-[#14161A] hover:bg-[#F1F2F6] transition-colors"
          >
            <Database className="h-4 w-4 text-[#1D2B4F]" />
            <span>Lock Offline Storage on Android</span>
          </button>
        ) : null}
      </section>

      {/* Backup & Restore */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3.5">
        <div>
          <h2 className="text-sm font-bold text-[#14161A]">{t('backupSection', lang)}</h2>
          <p className="mt-1 text-xs text-[#7F8594]">
            Save a copy of all design records and photos to your phone files or WhatsApp/Drive.
          </p>
          {lastBackup ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#047857] tabular-nums">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Last backup: {formatShortDate(lastBackup)}</span>
            </p>
          ) : null}
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={Boolean(busyMessage) || (mainDesignCount === 0 && variantCount === 0)}
            onClick={() => void handleExportZip(false)}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-semibold text-white hover:bg-[#15203B] disabled:opacity-50 transition-colors"
          >
            <Archive className="h-4 w-4" />
            <span>{t('exportZip', lang, true)}</span>
          </button>

          {shareSupported ? (
            <button
              type="button"
              disabled={Boolean(busyMessage) || (mainDesignCount === 0 && variantCount === 0)}
              onClick={() => void handleExportZip(true)}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-4 text-sm font-semibold text-[#14161A] hover:bg-[#F1F2F6] disabled:opacity-50 transition-colors"
            >
              <Share2 className="h-4 w-4 text-[#1D2B4F]" />
              <span>Share Backup (WhatsApp / Drive)</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={Boolean(busyMessage) || (mainDesignCount === 0 && variantCount === 0)}
            onClick={() => void handleExportJson()}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-white px-4 text-sm font-semibold text-[#14161A] hover:bg-[#F3F4F8] disabled:opacity-50 transition-colors"
          >
            <FileJson className="h-4 w-4 text-[#1D2B4F]" />
            <span>{t('exportJson', lang, true)}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#1D2B4F]/30 bg-[#F2F4F9] px-4 text-sm font-semibold text-[#1D2B4F] hover:bg-[#E7EBF4] disabled:opacity-50 transition-colors"
          >
            <Upload className="h-4 w-4" />
            <span>{t('importBackup', lang, true)}</span>
          </button>

          {/* Broad accept filter so Android File Manager / WhatsApp never greys out backup files */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/x-zip-compressed,application/json,application/octet-stream,*/*"
            className="hidden"
            onChange={(e) => {
              void handlePickRestoreFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      {/* Install PWA (hidden automatically when already installed) */}
      {!isInstalled ? (
        <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            <Download className="h-4 w-4 text-[#1D2B4F]" />
            <span>{t('installSection', lang)}</span>
          </h2>
          <PWAInstallButton variant="card" label={t('installApp', lang, true)} />
        </section>
      ) : null}

      {/* Data Management */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#14161A]">{t('dataSafetySection', lang)}</h2>
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={mainDesignCount === 0 && variantCount === 0}
            onClick={() => setConfirmClear(true)}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-45"
          >
            <Trash2 className="h-4 w-4" />
            <span>{t('clearAllData', lang, true)}</span>
          </button>
        </div>
      </section>

      {/* Restore Mode Dialog */}
      {pendingRestore ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-[#E4E5EB] space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14161A]">Restore Backup</h3>
              <p className="mt-1 text-xs text-[#555963] break-all">{pendingFileName}</p>
              <p className="mt-2.5 text-sm text-[#3A3E47] tabular-nums">
                Found <strong>{pendingRestore.payload.mainDesigns.length}</strong> main designs,{' '}
                <strong>{pendingRestore.payload.variants.length}</strong> design numbers, and{' '}
                <strong>{pendingRestore.payload.photos.length}</strong> photos.
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleExecuteRestore('merge')}
                className="w-full min-h-[46px] rounded-xl bg-[#1D2B4F] px-4 text-sm font-semibold text-white hover:bg-[#15203B]"
              >
                Merge (Keep Existing &amp; Skip Duplicates)
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteRestore('replace')}
                className="w-full min-h-[46px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
              >
                Replace All Current Data
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] bg-white px-4 text-sm font-semibold text-[#14161A]"
              >
                {t('cancel', lang, true)}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmClear}
        title="Delete all catalogue data?"
        message={`This permanently removes all ${mainDesignCount} main designs, ${variantCount} design numbers, and ${photoCount} photos from this device. Export a backup first if you may need them later.`}
        confirmLabel="Delete Everything"
        cancelLabel={t('cancel', lang, true)}
        destructive
        onConfirm={() => void handleClearAll()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
