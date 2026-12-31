import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, Image, LogOut, RefreshCw, ShieldCheck, Store, UploadCloud } from 'lucide-react';
import type { SellerSettings } from '../types/catalogue';
import {
  pushPublicStoreConfig,
  signInOwnerCloud,
  signOutOwnerCloud,
} from '../utils/cloudSync';
import { publishFullCatalogueToCloud } from '../utils/catalogueCloudSync';
import { checkCloudinaryStatus } from '../utils/cloudinary';
import { getCustomCategories } from '../db/catalogueDb';
import { OWNER_CLOUD_EMAIL } from '../firebase';

interface CloudSyncCardProps {
  cloudConnected: boolean;
  cloudEmail: string | null;
  sellerSettings: SellerSettings;
  onNotify: (message: string) => void;
}

export const CloudSyncCard: React.FC<CloudSyncCardProps> = ({
  cloudConnected,
  cloudEmail,
  sellerSettings,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);
  const [syncingSettings, setSyncingSettings] = useState(false);
  const [publishingStore, setPublishingStore] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloudinaryReady, setCloudinaryReady] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void checkCloudinaryStatus().then((ready) => {
      if (!cancelled) setCloudinaryReady(ready);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleConnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await signInOwnerCloud();
      if (!res.ok) {
        setError(res.error || 'Could not connect Google account.');
        return;
      }
      onNotify('Cloud Database connected! Syncing store settings...');
      try {
        const cats = await getCustomCategories();
        await pushPublicStoreConfig(sellerSettings, cats);
        onNotify('Store connected! Tap "Publish All Products Live" to upload photos.');
      } catch (syncErr) {
        setError(syncErr instanceof Error ? syncErr.message : 'Connected, but initial sync failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSyncSettingsOnly = async () => {
    setSyncingSettings(true);
    setError(null);
    try {
      const cats = await getCustomCategories();
      await pushPublicStoreConfig(sellerSettings, cats);
      onNotify('WhatsApp, categories, COD & UPI/Bank details synced live.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingSettings(false);
    }
  };

  const handlePublishFullStore = async () => {
    setPublishingStore(true);
    setError(null);
    setProgressLabel('Preparing online store...');
    try {
      const res = await publishFullCatalogueToCloud((label) => setProgressLabel(label));
      onNotify(
        `Store Live! Published ${res.designsSynced} products, ${res.variantsSynced} colors & ${res.photosSynced} photos.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Catalogue publish failed.');
    } finally {
      setPublishingStore(false);
      setProgressLabel(null);
    }
  };

  const handleDisconnect = async () => {
    await signOutOwnerCloud();
    setError(null);
    setProgressLabel(null);
    onNotify('Cloud Sync disconnected from this session.');
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-2">
            {cloudConnected ? (
              <Store className="h-4 w-4 text-[#047857]" />
            ) : (
              <CloudOff className="h-4 w-4 text-[#7F8594]" />
            )}
            <span>Online E-Commerce Store Sync</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#7F8594]">
            {cloudConnected
              ? `Connected as ${cloudEmail || OWNER_CLOUD_EMAIL}. New edits sync automatically. Customers see all published products, photos, and live UPI/Bank details.`
              : 'Connect your owner Google account to publish all products & photos online, receive orders live, and sync UPI/Bank details everywhere.'}
          </p>
        </div>
        {cloudConnected ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[10px] font-bold text-[#047857] shrink-0">
            <ShieldCheck className="h-3 w-3" />
            Live
          </span>
        ) : null}
      </div>

      {cloudinaryReady !== null ? (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-medium ${
            cloudinaryReady
              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
              : 'border-[#E4E5EB] bg-[#F8F8FA] text-[#555963]'
          }`}
        >
          <Image className="h-3.5 w-3.5 shrink-0" />
          <span>
            {cloudinaryReady
              ? 'Cloudinary HD CDN active — photos upload in full original quality.'
              : 'Using built-in cloud photo storage. Add Cloudinary Secrets on the server to store full original HD photos.'}
          </span>
        </div>
      ) : null}

      {progressLabel ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#1D2B4F]">
          <div className="h-3.5 w-3.5 rounded-full border-2 border-[#1D2B4F]/25 border-t-[#1D2B4F] animate-spin shrink-0" />
          <span>{progressLabel}</span>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C] break-words overflow-hidden">
          {(() => {
            try {
              const parsed = JSON.parse(error) as { error?: unknown };
              if (typeof parsed?.error === 'string' && parsed.error.trim()) {
                return parsed.error.trim();
              }
            } catch {
              // Plain error message
            }
            return error;
          })()}
        </p>
      ) : null}

      {cloudConnected ? (
        <div className="space-y-2">
          <button
            type="button"
            disabled={publishingStore || syncingSettings}
            onClick={() => void handlePublishFullStore()}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs sm:text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-55 transition-colors"
          >
            <UploadCloud className="h-4 w-4 shrink-0" />
            <span>
              {publishingStore ? 'Publishing Store Online...' : 'Publish All Products & Photos Live'}
            </span>
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncingSettings || publishingStore}
              onClick={() => void handleSyncSettingsOnly()}
              className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-3.5 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingSettings ? 'animate-spin' : ''}`} />
              <span>{syncingSettings ? 'Syncing...' : 'Sync Payment Details'}</span>
            </button>
            <button
              type="button"
              disabled={publishingStore}
              onClick={() => void handleDisconnect()}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3.5 text-xs font-semibold text-[#555963] hover:bg-[#F8F8FA] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConnect()}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-50"
        >
          <Cloud className="h-4 w-4" />
          <span>{busy ? 'Connecting...' : `Connect Online Store (${OWNER_CLOUD_EMAIL})`}</span>
        </button>
      )}
    </section>
  );
};
