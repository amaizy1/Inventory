import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  clearAllCatalogueData,
  getLastBackupAt,
  setLanguagePreference,
} from '../db/catalogueDb';
import type { LanguageMode } from '../types/catalogue';
import {
  canShareBackupFiles,
  exportJsonBackup,
  exportZipBackup,
  parseBackupFile,
  restoreFromParsedBackup,
  type ParsedBackup,
} from '../utils/backup';
import { t } from '../utils/i18n';
import { formatBytes, formatShortDate } from '../utils/imageUtils';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface SettingsViewProps {
  mainDesignCount: number;
  variantCount: number;
  photoCount: number;
  photoBytes: number;
  lang: LanguageMode;
  onChangeLang: (lang: LanguageMode) => void;
  onNotify: (message: string) => void;
  onDataChanged?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  mainDesignCount,
  variantCount,
  photoCount,
  photoBytes,
  lang,
  onChangeLang,
  onNotify,
  onDataChanged,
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const usedPct =
    quotaBytes && quotaBytes > 0
      ? Math.min(100, Math.max(photoBytes > 0 ? 1 : 0, ((usageBytes ?? photoBytes) / quotaBytes) * 100))
      : 0;

  return (
    <div className="space-y-5 pb-10 max-w-2xl">
      {busyMessage ? (
        <div className="rounded-xl border border-[#CBD5E1] bg-[#1D2B4F] px-4 py-3 text-sm font-medium text-white flex items-center gap-2.5">
          <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      ) : null}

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
