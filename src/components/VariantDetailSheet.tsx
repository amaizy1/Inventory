import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  Copy,
  ImagePlus,
  Maximize2,
  Pencil,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Trash2,
} from 'lucide-react';
import {
  addPhotosToVariant,
  deletePhoto,
  deleteVariant,
  ensureVariantShareCode,
  setCoverPhoto,
  setMainDesignCoverVariant,
  updateVariant,
} from '../db/catalogueDb';
import {
  deleteCloudPhoto,
  deleteCloudVariant,
  syncSingleVariantToCloud,
} from '../utils/catalogueCloudSync';
import type {
  LanguageMode,
  ProductRatingSummary,
  VariantWithDetails,
} from '../types/catalogue';
import { COLOR_PRESETS, guessColorHex } from '../utils/colors';
import { t } from '../utils/i18n';
import {
  ensureWatermarkedBlob,
  formatBytes,
  formatPrice,
  formatShortDate,
  formatWatermarkCode,
  parsePriceInput,
  triggerBlobDownload,
} from '../utils/imageUtils';
import { getSuggestedVariantsForProduct } from '../utils/recommendations';
import { fetchDesignPhotoBlob, hasPhotoMedia } from '../utils/cloudinary';
import { getDisplayAltText } from '../utils/seo';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';
import { ConfirmDialog } from './ConfirmDialog';
import { PhotoLightbox } from './PhotoLightbox';
import { ProductDetailsView } from './ProductDetailsSection';
import { ProductReviewsSection } from './ProductReviewsSection';
import { RatingBadge } from './RatingBadge';
import { SuggestedProductsSection } from './SuggestedProductsSection';

interface VariantDetailSheetProps {
  variant: VariantWithDetails | null;
  siblingVariants: VariantWithDetails[];
  allVariants?: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  onRatingSummaryChange?: (mainDesignId: string, summary: ProductRatingSummary | null) => void;
  lang: LanguageMode;
  isLoggedIn?: boolean;
  onClose: () => void;
  onSelectSibling: (variantId: string) => void;
  onSelectSuggested?: (variantId: string) => void;
  onOpenMainDesign: (mainDesignId: string) => void;
  onAddColorToMain?: (mainDesignId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  onNotify: (message: string) => void;
  lightboxOpen?: boolean;
  onLightboxOpenChange?: (open: boolean) => void;
}

export const VariantDetailSheet: React.FC<VariantDetailSheetProps> = ({
  variant,
  siblingVariants,
  allVariants = [],
  ratingSummaries,
  onRatingSummaryChange,
  lang,
  isLoggedIn = false,
  onClose,
  onSelectSibling,
  onSelectSuggested,
  onOpenMainDesign,
  onAddColorToMain,
  onBuyNow,
  onShareProduct,
  onNotify,
  lightboxOpen: controlledLightboxOpen,
  onLightboxOpenChange,
}) => {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [internalLightboxOpen, setInternalLightboxOpen] = useState(false);
  const lightboxOpen = controlledLightboxOpen ?? internalLightboxOpen;
  const setLightboxOpen = (open: boolean) => {
    if (onLightboxOpenChange) {
      onLightboxOpenChange(open);
    } else {
      setInternalLightboxOpen(open);
    }
  };
  const [editing, setEditing] = useState(false);
  const [editNo, setEditNo] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editHex, setEditHex] = useState('#1D2B4F');
  const [editPrice, setEditPrice] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteVariant, setConfirmDeleteVariant] = useState(false);
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const suggestedVariants = useMemo(() => {
    if (!variant || allVariants.length < 2) return [];
    return getSuggestedVariantsForProduct(variant, allVariants, 6);
  }, [variant, allVariants]);

  useEffect(() => {
    if (!variant) return;
    setActivePhotoIndex(0);
    setEditing(false);
    setEditNo(variant.designNumber);
    setEditColor(variant.colorName);
    setEditHex(variant.colorHex);
    setEditPrice(
      variant.price !== undefined && variant.price > 0
        ? String(variant.price)
        : variant.mainDesign.price !== undefined && variant.mainDesign.price > 0
          ? String(variant.mainDesign.price)
          : '',
    );
    setEditNotes(variant.notes);
    setEditError(null);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [variant?.id]);

  useEffect(() => {
    if (!variant) return;
    if (activePhotoIndex >= variant.photos.length) {
      setActivePhotoIndex(Math.max(0, variant.photos.length - 1));
    }
  }, [variant?.photos.length, activePhotoIndex]);

  useEffect(() => {
    if (!variant) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [Boolean(variant)]);

  if (!variant) return null;

  const activePhoto = variant.photos[activePhotoIndex] ?? null;

  const handleUploadMore = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    setUploading(true);
    try {
      const added = await addPhotosToVariant(variant.id, files);
      void syncSingleVariantToCloud(variant.id).catch(() => {});
      onNotify(`Added ${added} ${added === 1 ? 'photo' : 'photos'} to ${variant.designNumber}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add photos.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveEdit = async () => {
    setEditError(null);
    try {
      await updateVariant(variant.id, {
        designNumber: editNo,
        colorName: editColor,
        colorHex: editHex,
        price: parsePriceInput(editPrice),
        notes: editNotes,
      });
      void syncSingleVariantToCloud(variant.id).catch(() => {});
      setEditing(false);
      onNotify(`Updated Design No. ${editNo.trim()}.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update design.');
    }
  };

  const handleConfirmDeleteVariant = async () => {
    const number = variant.designNumber;
    const vid = variant.id;
    await deleteVariant(vid);
    void deleteCloudVariant(vid).catch(() => {});
    setConfirmDeleteVariant(false);
    onNotify(`Deleted Design No. ${number}.`);
    onClose();
  };

  const handleConfirmDeletePhoto = async () => {
    if (!confirmDeletePhotoId) return;
    const pid = confirmDeletePhotoId;
    await deletePhoto(pid);
    void deleteCloudPhoto(pid).catch(() => {});
    void syncSingleVariantToCloud(variant.id).catch(() => {});
    setConfirmDeletePhotoId(null);
    onNotify('Photo deleted.');
  };

  const handleSetCover = async (photoId: string) => {
    await setCoverPhoto(variant.id, photoId);
    void syncSingleVariantToCloud(variant.id).catch(() => {});
    setActivePhotoIndex(0);
    onNotify('Cover photo updated.');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#F8F8FA] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Design ${variant.designNumber} details`}
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-[#E4E5EB] shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6] transition-colors shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-base font-bold text-[#14161A] tabular-nums">
                {variant.designNumber}
              </span>
              <span aria-hidden="true" className="text-[#C5C9D3]">·</span>
              <span className="text-sm font-medium text-[#555963] truncate">
                {variant.colorName}
              </span>
            </div>
          </div>
        </div>

        {isLoggedIn ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditNo(variant.designNumber);
                setEditColor(variant.colorName);
                setEditHex(variant.colorHex);
                setEditNotes(variant.notes);
                setEditError(null);
                setEditing((prev) => !prev);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6] transition-colors"
              aria-label={t('edit', lang, true)}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteVariant(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
              aria-label={t('delete', lang, true)}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </header>

      {/* Scrollable Body */}
      <div
        ref={scrollBodyRef}
        className={`flex-1 overflow-y-auto ${onBuyNow ? 'pb-24' : 'pb-safe'}`}
      >
        <div className="mx-auto max-w-5xl px-0.5 py-2 grid grid-cols-1 lg:grid-cols-12 gap-2 items-start">
          {/* Left: Photo Gallery */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative aspect-[3/4] max-h-[68dvh] w-full rounded-2xl overflow-hidden bg-[#EFEFF3] border border-[#E4E5EB]">
              <BlobImage
                blob={activePhoto?.blob}
                src={activePhoto?.imageUrl}
                maxWidth={1600}
                alt={getDisplayAltText(variant.mainDesign, variant)}
                colorHex={variant.colorHex}
                label="No photos yet"
                className="h-full w-full"
                imgClassName="h-full w-full object-contain bg-[#F1F2F6]"
              />
              {activePhoto ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="absolute bottom-3 right-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-black/65 px-3.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-black/80 transition-colors"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Zoom / Full Screen</span>
                </button>
              ) : null}
              {variant.photos.length > 1 ? (
                <div className="absolute top-3 right-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white tabular-nums backdrop-blur-sm">
                  {activePhotoIndex + 1} / {variant.photos.length}
                </div>
              ) : null}
            </div>

            {/* Thumbnail Strip */}
            {variant.photos.length > 0 ? (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {variant.photos.map((photo, idx) => (
                  <div key={photo.id} className="shrink-0 flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => setActivePhotoIndex(idx)}
                      className={`relative h-20 w-16 overflow-hidden rounded-lg border-2 transition-colors ${
                        idx === activePhotoIndex ? 'border-[#1D2B4F]' : 'border-transparent'
                      }`}
                    >
                      <BlobImage
                        blob={photo.blob}
                        src={photo.imageUrl}
                        maxWidth={200}
                        alt={`${getDisplayAltText(variant.mainDesign, variant)} – photo ${idx + 1}`}
                        className="h-full w-full"
                      />
                      {idx === 0 ? (
                        <span className="absolute bottom-0 left-0 right-0 bg-[#1D2B4F]/85 text-[9px] font-semibold text-white text-center py-0.5">
                          {t('coverPhoto', lang, true)}
                        </span>
                      ) : null}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Active Photo Actions + Upload More */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {isLoggedIn ? (
                <>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white border border-[#D4D7DF] px-4 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8] transition-colors"
                  >
                    <ImagePlus className="h-4 w-4 text-[#1D2B4F]" />
                    <span>{uploading ? 'Adding...' : t('addPhotos', lang, true)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white border border-[#D4D7DF] px-4 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8] transition-colors"
                  >
                    <Camera className="h-4 w-4 text-[#1D2B4F]" />
                    <span>{t('takePhoto', lang, true)}</span>
                  </button>
                </>
              ) : null}

              {activePhoto ? (
                <button
                  type="button"
                  onClick={() => {
                    if (onShareProduct) {
                      onShareProduct(variant.id);
                      return;
                    }
                    void (async () => {
                      const rawCode =
                        variant.shareCode && /^f-\d{6,}$/i.test(variant.shareCode.trim())
                          ? variant.shareCode
                          : await ensureVariantShareCode(variant.id);
                      const tag = formatWatermarkCode(rawCode);
                      const blob =
                        (await ensureWatermarkedBlob(activePhoto, tag)) ??
                        (await fetchDesignPhotoBlob(activePhoto));
                      if (!blob) return;
                      const fileName = `${tag}_${variant.colorName.trim().replace(/\s+/g, '_')}.jpg`;
                      try {
                        const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
                        if (navigator.share && navigator.canShare?.({ files: [file] })) {
                          await navigator.share({
                            title: tag,
                            text: `${tag} · ${variant.colorName}`,
                            files: [file],
                          });
                          return;
                        }
                      } catch (err) {
                        if (err instanceof DOMException && err.name === 'AbortError') return;
                      }
                      triggerBlobDownload(blob, fileName);
                      onNotify(`Saved stamped photo (${tag}).`);
                    })();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1D2B4F] px-4 text-xs font-semibold text-white hover:bg-[#15203B] transition-colors"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share Product</span>
                </button>
              ) : null}

              {isLoggedIn && activePhoto && activePhotoIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleSetCover(activePhoto.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white border border-[#D4D7DF] px-3.5 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8] transition-colors"
                >
                  <Star className="h-4 w-4 text-[#C69214]" />
                  <span>{t('setCover', lang, true)}</span>
                </button>
              ) : null}

              {isLoggedIn && siblingVariants.length > 1 ? (() => {
                const effectiveMainCoverId =
                  variant.mainDesign.coverVariantId &&
                  siblingVariants.some((s) => s.id === variant.mainDesign.coverVariantId)
                    ? variant.mainDesign.coverVariantId
                    : (siblingVariants.find((s) => hasPhotoMedia(s.coverPhoto))?.id ??
                      siblingVariants[0]?.id);
                const isMainCover = variant.id === effectiveMainCoverId;
                return (
                  <button
                    type="button"
                    disabled={isMainCover}
                    onClick={() => {
                      void setMainDesignCoverVariant(variant.mainDesign.id, variant.id).then(() => {
                        onNotify(
                          `${variant.designNumber} (${variant.colorName}) set as ${variant.mainDesign.mainDesignCode} cover.`,
                        );
                      });
                    }}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                      isMainCover
                        ? 'border-[#1D2B4F]/25 bg-[#F2F4F9] text-[#1D2B4F]'
                        : 'border-[#D4D7DF] bg-white text-[#14161A] hover:bg-[#F3F4F8]'
                    }`}
                  >
                    <Star
                      className={`h-4 w-4 ${isMainCover ? 'fill-[#FBBF24] text-[#C69214]' : 'text-[#C69214]'}`}
                    />
                    <span>{isMainCover ? 'Main Cover' : 'Set as Main Cover'}</span>
                  </button>
                );
              })() : null}

              {isLoggedIn && activePhoto ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePhotoId(activePhoto.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white border border-[#FECACA] px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Photo</span>
                </button>
              ) : null}

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleUploadMore(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void handleUploadMore(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Right: Design Info, Sibling Colors & Edit Panel */}
          <div className="lg:col-span-5 space-y-5">
            {editing ? (
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3.5">
                <h3 className="text-sm font-bold text-[#14161A]">
                  Edit {t('designNumberLabel', lang, true)}
                </h3>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('designNumberLabel', lang)}
                    </label>
                    <input
                      type="text"
                      value={editNo}
                      onChange={(e) => {
                        setEditNo(e.target.value);
                        setEditError(null);
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-bold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#555963] mb-1">
                      {t('priceLabel', lang)}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                      placeholder="e.g. 450"
                      className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-bold text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('colorNameLabel', lang)}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editColor}
                      onChange={(e) => {
                        setEditColor(e.target.value);
                        const guessed = guessColorHex(e.target.value);
                        if (guessed) setEditHex(guessed);
                      }}
                      className="flex-1 min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
                    />
                    <label className="flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#D4D7DF] bg-white">
                      <ColorDot hex={editHex} size="lg" />
                      <input
                        type="color"
                        value={editHex}
                        onChange={(e) => setEditHex(e.target.value)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
                    {COLOR_PRESETS.slice(0, 8).map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setEditColor(preset.name);
                          setEditHex(preset.hex);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4E5EB] bg-[#F8F8FA] px-2 py-1 text-[11px] font-medium text-[#3A3E47]"
                      >
                        <ColorDot hex={preset.hex} size="sm" />
                        <span>{preset.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('variantNotesLabel', lang)}
                  </label>
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D7DF] px-3 py-2 text-sm text-[#14161A] focus:border-[#1D2B4F] focus:outline-none resize-none"
                  />
                </div>

                {editError ? (
                  <p className="flex items-start gap-1.5 text-xs font-medium text-[#B91C1C]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{editError}</span>
                  </p>
                ) : null}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="flex-1 min-h-[44px] rounded-xl border border-[#D4D7DF] text-sm font-semibold text-[#14161A]"
                  >
                    {t('cancel', lang, true)}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveEdit()}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] text-sm font-semibold text-white"
                  >
                    <Check className="h-4 w-4" />
                    <span>{t('saveChanges', lang, true)}</span>
                  </button>
                </div>

                {onAddColorToMain ? (
                  <div className="pt-2.5 border-t border-[#EFEFF4]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false);
                        onAddColorToMain(variant.mainDesign.id);
                      }}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#1D2B4F]/45 bg-[#F2F4F9] px-3 text-sm font-semibold text-[#1D2B4F] hover:bg-[#E7EBF4] transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      <span>
                        Add New Color / Item in {variant.mainDesign.mainDesignCode}
                      </span>
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-4">
                <div>
                  <button
                    type="button"
                    onClick={() => onOpenMainDesign(variant.mainDesign.id)}
                    className="font-mono text-xs font-semibold text-[#1D2B4F] hover:underline tabular-nums"
                  >
                    Main Design: {variant.mainDesign.mainDesignCode}
                  </button>
                  <div className="mt-1 flex items-baseline justify-between gap-3">
                    <h2 className="font-mono text-3xl font-bold tracking-tight text-[#14161A] tabular-nums">
                      {variant.designNumber}
                    </h2>
                    {formatPrice(variant.price ?? variant.mainDesign.price) ? (
                      <span className="font-mono text-2xl font-bold text-[#1D2B4F] tabular-nums shrink-0">
                        {formatPrice(variant.price ?? variant.mainDesign.price)}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-base font-medium text-[#3A3E47]">
                      <ColorDot hex={variant.colorHex} size="lg" />
                      <span>{variant.colorName}</span>
                      <RatingBadge
                        summary={ratingSummaries?.[variant.mainDesign.id]}
                        variant="inline"
                      />
                    </div>
                    {variant.shareCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          const code = formatWatermarkCode(variant.shareCode!);
                          if (navigator.clipboard?.writeText) {
                            void navigator.clipboard.writeText(code).then(
                              () => onNotify(`Copied code: ${code}`),
                              () => onNotify(`Photo code: ${code}`),
                            );
                          } else {
                            onNotify(`Photo code: ${code}`);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D2B4F]/20 bg-[#F2F4F9] px-2.5 py-1 text-xs font-semibold text-[#1D2B4F] hover:bg-[#E7EBF4] transition-colors"
                        title="Copy unique photo code"
                      >
                        <span className="font-mono tabular-nums">
                          {formatWatermarkCode(variant.shareCode)}
                        </span>
                        <Copy className="h-3.5 w-3.5 opacity-75" />
                      </button>
                    ) : null}
                  </div>
                </div>

                {variant.mainDesign.title ? (
                  <div className="pt-3 border-t border-[#EFEFF4]">
                    <p className="text-sm font-semibold text-[#14161A]">
                      {variant.mainDesign.title}
                    </p>
                    {variant.mainDesign.description ? (
                      <p className="mt-1 text-sm leading-relaxed text-[#555963]">
                        {variant.mainDesign.description}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {variant.notes ? (
                  <div className="pt-3 border-t border-[#EFEFF4]">
                    <div className="text-xs font-semibold text-[#7F8594]">Color Notes</div>
                    <p className="mt-1 text-sm leading-relaxed text-[#3A3E47]">{variant.notes}</p>
                  </div>
                ) : null}

                <div className="pt-3 border-t border-[#EFEFF4] flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#7F8594] tabular-nums">
                  <span>
                    {t('dateAdded', lang, true)}: {formatShortDate(variant.createdAt)}
                  </span>
                  <span>
                    {variant.photos.length}{' '}
                    {variant.photos.length === 1
                      ? t('photoLabel', lang, true)
                      : t('photosLabel', lang, true)}
                  </span>
                  {activePhoto ? <span>{formatBytes(activePhoto.sizeBytes)}</span> : null}
                </div>
              </div>
            )}

            {!editing && variant.mainDesign.details ? (
              <ProductDetailsView
                details={variant.mainDesign.details}
                activeColorName={variant.colorName}
                title={variant.mainDesign.title || variant.designNumber}
                onNotify={onNotify}
              />
            ) : null}

            {/* Sibling Colors under same Main Design */}
            {siblingVariants.length > 1 || (isLoggedIn && onAddColorToMain) ? (
              <div className="rounded-2xl bg-white border border-[#E4E5EB] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#14161A]">
                    {t('otherColorsIn', lang, true)}{' '}
                    <span className="font-mono tabular-nums">
                      {variant.mainDesign.mainDesignCode}
                    </span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenMainDesign(variant.mainDesign.id)}
                    className="text-xs font-semibold text-[#1D2B4F] hover:underline whitespace-nowrap"
                  >
                    {t('viewAll', lang, true)}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-0.5">
                  {siblingVariants.map((sib) => {
                    const isCurrent = sib.id === variant.id;
                    return (
                      <button
                        key={sib.id}
                        type="button"
                        onClick={() => onSelectSibling(sib.id)}
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-colors ${
                          isCurrent
                            ? 'border-[#1D2B4F] bg-[#F2F4F9]'
                            : 'border-[#E4E5EB] bg-white hover:border-[#C7CAD4]'
                        }`}
                      >
                        <div className="h-12 w-9 rounded-md overflow-hidden shrink-0 bg-[#F1F2F6]">
                          <BlobImage
                            blob={sib.coverPhoto?.blob}
                            src={sib.coverPhoto?.imageUrl}
                            maxWidth={200}
                            alt={sib.designNumber}
                            colorHex={sib.colorHex}
                            className="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-[#14161A] tabular-nums">
                            {sib.designNumber}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <ColorDot hex={sib.colorHex} size="sm" />
                            <span className="text-[11px] text-[#555963] truncate">
                              {sib.colorName}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {isLoggedIn && onAddColorToMain ? (
                    <button
                      type="button"
                      onClick={() => onAddColorToMain(variant.mainDesign.id)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#1D2B4F]/45 bg-[#F8F9FC] p-2 min-h-[66px] text-xs font-semibold text-[#1D2B4F] hover:bg-[#EEF2FA] transition-colors"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Add Color</span>
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Customer Ratings & Reviews */}
        <div className="mx-auto max-w-5xl px-0.5 pt-3">
          <ProductReviewsSection
            mainDesignId={variant.mainDesign.id}
            designNumbers={siblingVariants.map((s) => s.designNumber)}
            lang={lang}
            isLoggedIn={isLoggedIn}
            onSummaryChange={onRatingSummaryChange}
            onNotify={onNotify}
          />
        </div>

        {/* Similar & Suggested Products (cross-sell) */}
        {suggestedVariants.length > 0 ? (
          <div className="mx-auto max-w-5xl px-0.5 pt-4 pb-2">
            <SuggestedProductsSection
              title={lang === 'hi' ? 'मिलते-जुलते और सुझाए गए प्रोडक्ट्स' : 'Similar & Suggested Products'}
              subtitle={
                lang === 'hi'
                  ? 'कैटेगरी, फैब्रिक और कीमत के आधार पर'
                  : 'Picked for you based on category, fabric & price'
              }
              variants={suggestedVariants}
              ratingSummaries={ratingSummaries}
              onOpenVariant={(id) => (onSelectSuggested ? onSelectSuggested(id) : onSelectSibling(id))}
              onBuyNow={onBuyNow}
              onShareProduct={onShareProduct}
            />
          </div>
        ) : null}
      </div>

      {/* Prominent Sticky Buy Now Bar */}
      {onBuyNow ? (
        <div className="shrink-0 bg-white border-t border-[#E4E5EB] px-3 sm:px-5 py-2.5 pb-safe shadow-[0_-4px_16px_rgba(20,22,26,0.06)]">
          <div className="mx-auto max-w-5xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              {formatPrice(variant.price ?? variant.mainDesign.price) ? (
                <div className="text-lg font-bold text-[#14161A] tabular-nums leading-tight">
                  {formatPrice(variant.price ?? variant.mainDesign.price)}
                </div>
              ) : (
                <div className="font-mono text-sm font-bold text-[#14161A] tabular-nums leading-tight">
                  {variant.designNumber}
                </div>
              )}
              <div className="text-[11px] font-medium text-[#555963] truncate">
                {variant.colorName}
                {formatPrice(variant.price ?? variant.mainDesign.price)
                  ? ` · ${variant.designNumber}`
                  : ''}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-1 max-w-[290px] justify-end">
              {onShareProduct ? (
                <button
                  type="button"
                  onClick={() => onShareProduct(variant.id)}
                  aria-label="Share Product"
                  className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] text-[#1D2B4F] hover:bg-[#EEF2FF] active:scale-[0.985] transition-all"
                >
                  <Share2 className="h-5 w-5" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onBuyNow(variant.id)}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm sm:text-base font-bold text-white hover:bg-[#15803D] active:scale-[0.985] transition-all shadow-xs"
              >
                <ShoppingBag className="h-4.5 w-4.5 shrink-0" />
                <span>Buy Now</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Full-Screen Zoom Lightbox */}
      {lightboxOpen && variant.photos.length > 0 ? (
        <PhotoLightbox
          photos={variant.photos}
          initialIndex={activePhotoIndex}
          designNumber={variant.designNumber}
          shareCode={variant.shareCode}
          onResolveShareCode={() => ensureVariantShareCode(variant.id)}
          mainDesignCode={variant.mainDesign.mainDesignCode}
          colorName={variant.colorName}
          colorHex={variant.colorHex}
          onClose={() => setLightboxOpen(false)}
        />
      ) : null}

      <ConfirmDialog
        open={confirmDeleteVariant}
        title={`Delete Design No. ${variant.designNumber}?`}
        message={`This will permanently remove ${variant.designNumber} (${variant.colorName}) and all ${variant.photos.length} of its photos from this device.`}
        confirmLabel={t('delete', lang, true)}
        cancelLabel={t('cancel', lang, true)}
        destructive
        onConfirm={() => void handleConfirmDeleteVariant()}
        onCancel={() => setConfirmDeleteVariant(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeletePhotoId)}
        title="Delete this photo?"
        message="This photo will be removed from your device storage. You cannot undo this action."
        confirmLabel="Delete Photo"
        cancelLabel={t('cancel', lang, true)}
        destructive
        onConfirm={() => void handleConfirmDeletePhoto()}
        onCancel={() => setConfirmDeletePhotoId(null)}
      />
    </div>
  );
};
