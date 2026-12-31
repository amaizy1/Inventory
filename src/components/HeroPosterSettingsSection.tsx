import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import fashionHeroDesktop from '../assets/images/fashion_hero_desktop_1798724386614.jpg';
import type { HeroPosterConfig } from '../types/catalogue';
import {
  compressPosterImage,
  DEFAULT_HERO_POSTER,
  resetCloudHeroPoster,
  saveCloudHeroPoster,
} from '../utils/heroPoster';

interface HeroPosterSettingsSectionProps {
  poster: HeroPosterConfig | null;
  cloudConnected: boolean;
  onPosterChanged: (next: HeroPosterConfig | null) => void;
  onNotify: (message: string) => void;
}

export const HeroPosterSettingsSection: React.FC<HeroPosterSettingsSectionProps> = ({
  poster,
  cloudConnected,
  onPosterChanged,
  onNotify,
}) => {
  const [draft, setDraft] = useState<HeroPosterConfig>(poster ?? DEFAULT_HERO_POSTER);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(poster ?? DEFAULT_HERO_POSTER);
  }, [poster]);

  const handleUpload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a valid photo (JPG, PNG, or WebP).');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await compressPosterImage(file);
      setDraft((prev) => ({ ...prev, imageDataUrl: dataUrl }));
      onNotify('Poster photo loaded. Tap "Save & Publish Poster" to apply.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not process poster image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveCloudHeroPoster(draft);
      onPosterChanged(draft);
      if (res.cloudSynced) {
        onNotify('Store poster saved & published live for all customers.');
      } else if (cloudConnected && res.error) {
        onNotify('Poster saved locally. Cloud sync failed — please retry.');
      } else {
        onNotify('Poster saved on this device. Connect Cloud Sync to publish live.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const res = await resetCloudHeroPoster();
      setDraft(DEFAULT_HERO_POSTER);
      onPosterChanged(null);
      onNotify(
        res.cloudSynced
          ? 'Poster reset to default live for all customers.'
          : 'Poster reset to default on this device.',
      );
    } finally {
      setSaving(false);
    }
  };

  const previewImg = draft.imageDataUrl || fashionHeroDesktop;

  return (
    <section className="rounded-2xl bg-white border border-[#E4E5EB] p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#14161A] flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#1D2B4F]" />
            <span>Home Store Poster (Banner)</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#555963]">
            Change the fashion banner photo, festival headline, offer text, and button shown to
            customers on the Home page.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer select-none">
          <span className="text-xs font-semibold text-[#3A3E47]">
            {draft.enabled ? 'Shown' : 'Hidden'}
          </span>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="h-4 w-4 accent-[#1D2B4F]"
          />
        </label>
      </div>

      {/* Live Mini Preview */}
      <div className="relative rounded-xl overflow-hidden border border-[#E4E5EB] bg-[#F5EFE4] aspect-[16/7]">
        <img
          src={previewImg}
          alt="Poster preview"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-cover object-center ${
            draft.enabled ? 'opacity-100' : 'opacity-35'
          }`}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[48%] bg-gradient-to-r from-[#F5EFE4]/85 via-[#F5EFE4]/40 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[40%] bg-gradient-to-l from-[#F5EFE4]/85 via-[#F5EFE4]/40 to-transparent"
        />
        <div className="absolute inset-y-0 left-0 flex flex-col justify-center px-3.5 sm:px-5 max-w-[48%]">
          <span
            className="text-xs sm:text-base italic text-[#1F1A15] leading-tight truncate"
            style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
          >
            {draft.kicker || ' '}
          </span>
          <span
            className="text-base sm:text-2xl font-bold text-[#14110E] leading-none truncate"
            style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
          >
            {draft.headline || ' '}
          </span>
          <span
            className="text-base sm:text-2xl italic font-semibold text-[#A11D2D] leading-tight truncate"
            style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
          >
            {draft.accentLine || ' '}
          </span>
        </div>
        <div className="absolute inset-y-0 right-0 flex flex-col justify-center items-center px-3 sm:px-5">
          <div className="w-[88px] sm:w-[120px] text-center space-y-1.5">
            <div className="border-y border-[#18130F]/45 py-0.5 text-[8px] sm:text-[10px] font-bold tracking-wider uppercase text-[#18130F] truncate">
              {draft.calloutLabel || 'Live Store'}
            </div>
            <div className="text-xs sm:text-lg font-bold text-[#14110E] leading-none truncate">
              {draft.calloutValue.trim() || 'Live'}
            </div>
            <div className="border-y border-[#18130F] py-0.5 text-[8px] sm:text-[10px] font-bold tracking-wider uppercase text-[#14110E] truncate">
              {draft.buttonLabel || 'Shop Now'}
            </div>
          </div>
        </div>
      </div>

      {/* Poster Photo Upload Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#1D2B4F] bg-[#EEF2FF] px-3.5 text-xs font-bold text-[#1D2B4F] hover:bg-[#E0E7FF] disabled:opacity-60"
        >
          <ImagePlus className="h-4 w-4" />
          <span>{uploading ? 'Optimizing Photo...' : 'Upload Custom Poster Photo'}</span>
        </button>
        {draft.imageDataUrl ? (
          <button
            type="button"
            onClick={() => setDraft((prev) => ({ ...prev, imageDataUrl: undefined }))}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Custom Photo</span>
          </button>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {/* Editable Poster Text Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Top Italic Line</span>
          <input
            type="text"
            maxLength={40}
            value={draft.kicker}
            onChange={(e) => setDraft((prev) => ({ ...prev, kicker: e.target.value }))}
            placeholder="Season's"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Main Bold Heading</span>
          <input
            type="text"
            maxLength={40}
            value={draft.headline}
            onChange={(e) => setDraft((prev) => ({ ...prev, headline: e.target.value }))}
            placeholder="Finest / Biggest"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Accent Line (Red)</span>
          <input
            type="text"
            maxLength={40}
            value={draft.accentLine}
            onChange={(e) => setDraft((prev) => ({ ...prev, accentLine: e.target.value }))}
            placeholder="Collection / Sale / Eid Edit"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Subtitle</span>
          <input
            type="text"
            maxLength={120}
            value={draft.subtitle}
            onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
            placeholder="Full Photos · COD & Online Pay"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Right Box Title</span>
          <input
            type="text"
            maxLength={30}
            value={draft.calloutLabel}
            onChange={(e) => setDraft((prev) => ({ ...prev, calloutLabel: e.target.value }))}
            placeholder="Live Store / Offer"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">
            Offer / Highlight (optional)
          </span>
          <input
            type="text"
            maxLength={24}
            value={draft.calloutValue}
            onChange={(e) => setDraft((prev) => ({ ...prev, calloutValue: e.target.value }))}
            placeholder="Leave blank for live count (or e.g. 30% OFF)"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Right Box Subtext</span>
          <input
            type="text"
            maxLength={40}
            value={draft.calloutSub}
            onChange={(e) => setDraft((prev) => ({ ...prev, calloutSub: e.target.value }))}
            placeholder="Ready Designs / Limited Time"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-[#3A3E47]">Button Text</span>
          <input
            type="text"
            maxLength={24}
            value={draft.buttonLabel}
            onChange={(e) => setDraft((prev) => ({ ...prev, buttonLabel: e.target.value }))}
            placeholder="Shop Now"
            className="w-full min-h-[40px] rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs text-[#14161A] focus:bg-white focus:border-[#1D2B4F] focus:outline-none"
          />
        </label>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] px-5 text-xs font-bold text-white hover:bg-[#15203B] disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>
            {saving
              ? 'Saving...'
              : cloudConnected
                ? 'Save & Publish Poster Live'
                : 'Save Poster'}
          </span>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleReset()}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-4 text-xs font-semibold text-[#3A3E47] hover:bg-[#F3F4F8] disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Default</span>
        </button>
      </div>
    </section>
  );
};
