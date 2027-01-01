import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Pencil,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deleteMainDesign,
  setMainDesignCoverVariant,
  updateMainDesign,
} from '../db/catalogueDb';
import {
  deleteCloudMainDesign,
  syncSingleMainDesignToCloud,
} from '../utils/catalogueCloudSync';
import type {
  GarmentDetails,
  LanguageMode,
  MainDesignWithDetails,
  ProductRatingSummary,
  ProductSeoData,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import type { CategoryDefinition } from '../utils/categories';
import { hasPhotoMedia } from '../utils/cloudinary';
import { cleanProductSeo, getDisplayAltText, scoreProductSeo } from '../utils/seo';
import { formatPrice, formatShortDate, parsePriceInput } from '../utils/imageUtils';
import { getSuggestedVariantsForMainDesign } from '../utils/recommendations';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';
import { ConfirmDialog } from './ConfirmDialog';
import {
  cleanGarmentDetails,
  ProductDetailsEditor,
  ProductDetailsView,
} from './ProductDetailsSection';
import { ProductReviewsSection } from './ProductReviewsSection';
import { ProductSeoEditor } from './ProductSeoEditor';
import { RatingBadge } from './RatingBadge';
import { SuggestedProductsSection } from './SuggestedProductsSection';

interface MainDesignDetailSheetProps {
  group: MainDesignWithDetails | null;
  allVariants?: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  onRatingSummaryChange?: (mainDesignId: string, summary: ProductRatingSummary | null) => void;
  categories?: CategoryDefinition[];
  allMainDesigns?: MainDesignWithDetails[];
  storeName?: string;
  lang: LanguageMode;
  isLoggedIn?: boolean;
  onClose: () => void;
  onOpenVariant: (variantId: string) => void;
  onAddColorToThis: (mainDesignId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  onNotify: (message: string) => void;
}

export const MainDesignDetailSheet: React.FC<MainDesignDetailSheetProps> = ({
  group,
  allVariants = [],
  ratingSummaries,
  onRatingSummaryChange,
  categories = [],
  allMainDesigns = [],
  storeName,
  lang,
  isLoggedIn = false,
  onClose,
  onOpenVariant,
  onAddColorToThis,
  onBuyNow,
  onShareProduct,
  onNotify,
}) => {
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [details, setDetails] = useState<GarmentDetails>({});
  const [seo, setSeo] = useState<ProductSeoData>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!group) return;
    setEditing(false);
    setCode(group.mainDesignCode);
    setPriceInput(group.price !== undefined && group.price > 0 ? String(group.price) : '');
    setCategory(group.category ?? '');
    setTitle(group.title);
    setDescription(group.description);
    setDetails(group.details ? { ...group.details } : {});
    setSeo(group.seo ? { ...group.seo } : {});
    setError(null);
  }, [group?.id]);

  useEffect(() => {
    if (!group) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [Boolean(group)]);

  const suggestedVariants = useMemo(() => {
    if (!group || allVariants.length < 2) return [];
    return getSuggestedVariantsForMainDesign(group, allVariants, 6);
  }, [group, allVariants]);

  const seoScore = useMemo(() => {
    if (!group || !isLoggedIn) return null;
    return scoreProductSeo(group, allMainDesigns);
  }, [group, isLoggedIn, allMainDesigns]);

  if (!group) return null;

  const handleSave = async () => {
    setError(null);
    try {
      const cleanedSeo = cleanProductSeo({
        ...seo,
        updatedAt: new Date().toISOString(),
      });
      await updateMainDesign(group.id, {
        mainDesignCode: code,
        title,
        description,
        category: category.trim() || undefined,
        price: parsePriceInput(priceInput),
        details: cleanGarmentDetails(details),
        seo: cleanedSeo,
      });
      void syncSingleMainDesignToCloud(group.id).catch(() => {});
      setEditing(false);
      onNotify(`Updated ${code.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update main design.');
    }
  };

  const handleConfirmDelete = async () => {
    const label = group.mainDesignCode;
    const mid = group.id;
    await deleteMainDesign(mid);
    void deleteCloudMainDesign(mid).catch(() => {});
    setConfirmDelete(false);
    onNotify(`Deleted ${label} and all its colors.`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#F8F8FA] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Main Design ${group.mainDesignCode}`}
    >
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-[#E4E5EB] shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6] transition-colors"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="font-mono text-base font-bold text-[#14161A] tabular-nums truncate">
            {group.mainDesignCode}
          </span>
        </div>

        {isLoggedIn ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCode(group.mainDesignCode);
                setPriceInput(group.price !== undefined && group.price > 0 ? String(group.price) : '');
                setCategory(group.category ?? '');
                setTitle(group.title);
                setDescription(group.description);
                setDetails(group.details ? { ...group.details } : {});
                setSeo(group.seo ? { ...group.seo } : {});
                setError(null);
                setEditing((prev) => !prev);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#14161A] hover:bg-[#F1F2F6]"
              aria-label={t('edit', lang, true)}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#B91C1C] hover:bg-[#FEF2F2]"
              aria-label={t('delete', lang, true)}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </header>

      <div className={`flex-1 overflow-y-auto ${onBuyNow && group.variants.length > 0 ? 'pb-24' : 'pb-safe'}`}>
        <div className="mx-auto max-w-4xl px-0.5 py-2 space-y-2">
          {/* Header / Edit Panel */}
          {editing ? (
            <div className="rounded-2xl bg-white border border-[#E4E5EB] p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('mainDesignIdLabel', lang)}
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setError(null);
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-bold text-[#14161A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('priceLabel', lang)}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value.replace(/[^0-9.]/g, ''))}
                    placeholder="e.g. 450"
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 font-mono text-base font-bold text-[#14161A]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('mainDesignTitleLabel', lang)}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] px-3 text-sm text-[#14161A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#555963] mb-1">
                    {t('categoryLabel', lang)}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] bg-white px-2.5 text-sm text-[#14161A]"
                  >
                    <option value="">None</option>
                    {categories.map((cat) => (
                      <option key={cat.name} value={cat.name}>
                        {lang === 'hi' ? cat.hi : cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#555963] mb-1">
                  {t('descriptionLabel', lang)}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D7DF] px-3 py-2 text-sm text-[#14161A] resize-none"
                />
              </div>
              <ProductDetailsEditor value={details} onChange={setDetails} defaultOpen />
              <ProductSeoEditor
                value={seo}
                onChange={setSeo}
                mainDesignId={group.id}
                mainDesignCode={code}
                title={title}
                description={description}
                category={category}
                price={parsePriceInput(priceInput)}
                details={details}
                variants={group.variants}
                storeName={storeName}
                allMainDesigns={allMainDesigns}
                defaultOpen
              />
              {error ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#D4D7DF] text-sm font-semibold text-[#14161A]"
                >
                  {t('cancel', lang, true)}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D2B4F] text-sm font-semibold text-white"
                >
                  <Check className="h-4 w-4" />
                  <span>{t('saveChanges', lang, true)}</span>
                </button>
              </div>
              <div className="pt-2.5 border-t border-[#EFEFF4]">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    onAddColorToThis(group.id);
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#1D2B4F]/45 bg-[#F2F4F9] px-3 text-sm font-semibold text-[#1D2B4F] hover:bg-[#E7EBF4] transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add New Color / Item in {group.mainDesignCode}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E4E5EB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-baseline gap-3">
                  <h2 className="font-mono text-2xl font-bold tracking-tight text-[#14161A] tabular-nums">
                    {group.mainDesignCode}
                  </h2>
                  {formatPrice(group.price) ? (
                    <span className="font-mono text-xl font-bold text-[#1D2B4F] tabular-nums">
                      {formatPrice(group.price)}
                    </span>
                  ) : null}
                </div>
                {group.title ? (
                  <p className="mt-1 text-base font-medium text-[#3A3E47]">{group.title}</p>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {group.category ? (
                    <span className="inline-block rounded-md bg-[#EEF2FF] px-2 py-0.5 text-xs font-semibold text-[#1D2B4F]">
                      {group.category}
                    </span>
                  ) : null}
                  <RatingBadge
                    summary={ratingSummaries?.[group.id]}
                    variant="inline"
                  />
                  {isLoggedIn && seoScore ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSeo(group.seo ? { ...group.seo } : {});
                        setEditing(true);
                      }}
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        seoScore.score >= 80
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                          : seoScore.score >= 50
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                            : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      }`}
                    >
                      SEO {seoScore.score}/100
                    </button>
                  ) : null}
                </div>
                {group.description ? (
                  <p className="mt-1.5 text-sm leading-relaxed text-[#555963]">
                    {group.description}
                  </p>
                ) : null}
                <p className="mt-2.5 text-xs text-[#7F8594] tabular-nums">
                  {group.variants.length}{' '}
                  {group.variants.length === 1
                    ? t('colorCount', lang, true)
                    : t('colorsCount', lang, true)}{' '}
                  · {group.totalPhotos}{' '}
                  {group.totalPhotos === 1
                    ? t('photoLabel', lang, true)
                    : t('photosLabel', lang, true)}{' '}
                  · {t('dateAdded', lang, true)}: {formatShortDate(group.createdAt)}
                </p>
              </div>

              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={() => onAddColorToThis(group.id)}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-5 text-sm font-semibold text-white hover:bg-[#15203B] transition-colors shrink-0 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('addColorExisting', lang, true)}</span>
                </button>
              ) : null}
            </div>
          )}

          {!editing && group.details ? (
            <ProductDetailsView
              details={group.details}
              title={group.title || group.mainDesignCode}
              onNotify={onNotify}
            />
          ) : null}

          {/* Colors & Design Numbers Grid */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#14161A]">
              {t('allColorsUnder', lang)}
            </h3>

            {group.variants.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#C7CAD4] bg-white p-8 text-center">
                <p className="text-sm text-[#555963]">No color numbers added yet under this design.</p>
                {isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => onAddColorToThis(group.id)}
                    className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D2B4F] px-5 text-sm font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add First Color</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-0.5">
                  {(() => {
                    const effectiveCoverId =
                      group.coverVariantId &&
                      group.variants.some((item) => item.id === group.coverVariantId)
                        ? group.coverVariantId
                        : (group.variants.find((item) => hasPhotoMedia(item.coverPhoto))?.id ??
                          group.variants[0]?.id);
                    return group.variants.map((v) => {
                      const isMainCover = v.id === effectiveCoverId;
                      return (
                        <div
                          key={v.id}
                          className="relative flex flex-col text-left rounded-md bg-white border border-[#E4E5EB] overflow-hidden hover:border-[#C7CAD4] transition-all"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenVariant(v.id)}
                            className="flex flex-col text-left w-full active:scale-[0.985] transition-transform"
                          >
                            <div className="aspect-[3/4] w-full bg-[#EFEFF3]">
                              <BlobImage
                                blob={v.coverPhoto?.blob}
                                src={v.coverPhoto?.imageUrl}
                                maxWidth={800}
                                alt={getDisplayAltText(group, v)}
                                colorHex={v.colorHex}
                                label={v.colorName}
                                className="h-full w-full"
                              />
                            </div>
                            <div className="px-2.5 py-2">
                              <div className="flex items-center justify-between gap-1">
                                <div className="font-mono text-[15px] font-bold text-[#14161A] tabular-nums">
                                  {v.designNumber}
                                </div>
                                {formatPrice(v.price ?? group.price) ? (
                                  <span className="font-mono text-xs font-bold text-[#1D2B4F] tabular-nums">
                                    {formatPrice(v.price ?? group.price)}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <ColorDot hex={v.colorHex} size="sm" />
                                <span className="text-xs font-medium text-[#555963] truncate">
                                  {v.colorName}
                                </span>
                              </div>
                            </div>
                          </button>

                          {isLoggedIn && group.variants.length > 1 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isMainCover) return;
                                void setMainDesignCoverVariant(group.id, v.id).then(() => {
                                  onNotify(
                                    `${v.designNumber} (${v.colorName}) set as ${group.mainDesignCode} cover.`,
                                  );
                                });
                              }}
                              aria-label={
                                isMainCover
                                  ? `${v.designNumber} is Main Design cover`
                                  : `Set ${v.designNumber} as Main Design cover`
                              }
                              className={`absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-semibold backdrop-blur-xs transition-colors ${
                                isMainCover
                                  ? 'bg-[#1D2B4F]/90 text-white'
                                  : 'bg-black/55 text-white hover:bg-[#1D2B4F]/90'
                              }`}
                            >
                              <Star
                                className={`h-3 w-3 ${isMainCover ? 'fill-[#FBBF24] text-[#FBBF24]' : ''}`}
                              />
                              <span>{isMainCover ? 'Cover' : 'Set Cover'}</span>
                            </button>
                          ) : null}
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Compact Number/Color Summary Table */}
                <div className="rounded-2xl bg-white border border-[#E4E5EB] overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#EFEFF4] text-left text-xs font-semibold text-[#7F8594]">
                        <th className="px-4 py-2.5">{t('designNumberLabel', lang, true)}</th>
                        <th className="px-4 py-2.5">{t('colorNameLabel', lang, true)}</th>
                        <th className="px-4 py-2.5 text-right">{t('priceLabel', lang, true)}</th>
                        <th className="px-4 py-2.5 text-right">{t('totalPhotos', lang, true)}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2F3F7]">
                      {group.variants.map((v) => (
                        <tr
                          key={v.id}
                          onClick={() => onOpenVariant(v.id)}
                          className="cursor-pointer hover:bg-[#FAFBFD]"
                        >
                          <td className="px-4 py-3 font-mono font-bold text-[#14161A] tabular-nums">
                            {v.designNumber}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 text-[#3A3E47] font-medium">
                              <ColorDot hex={v.colorHex} size="sm" />
                              <span>{v.colorName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#1D2B4F] tabular-nums">
                            {formatPrice(v.price ?? group.price) ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-[#555963] tabular-nums">
                            {v.photos.length}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Customer Ratings & Reviews */}
          <div className="pt-2">
            <ProductReviewsSection
              mainDesignId={group.id}
              designNumbers={group.variants.map((v) => v.designNumber)}
              lang={lang}
              isLoggedIn={isLoggedIn}
              onSummaryChange={onRatingSummaryChange}
              onNotify={onNotify}
            />
          </div>

          {suggestedVariants.length > 0 ? (
            <div className="pt-3">
              <SuggestedProductsSection
                title={lang === 'hi' ? 'आपको ये भी पसंद आ सकते हैं' : 'You May Also Like'}
                subtitle={
                  lang === 'hi'
                    ? 'दूसरी मिलती-जुलती डिज़ाइन देखें'
                    : 'Explore more matching designs from our store'
                }
                variants={suggestedVariants}
                ratingSummaries={ratingSummaries}
                onOpenVariant={onOpenVariant}
                onBuyNow={onBuyNow}
                onShareProduct={onShareProduct}
                layout="compact-grid"
              />
            </div>
          ) : null}
        </div>
      </div>

      {onBuyNow && group.variants.length > 0
        ? (() => {
            const coverVariant =
              (group.coverVariantId
                ? group.variants.find((item) => item.id === group.coverVariantId)
                : undefined) ??
              group.variants.find((item) => hasPhotoMedia(item.coverPhoto)) ??
              group.variants[0];
            if (!coverVariant) return null;
            const displayPrice = formatPrice(coverVariant.price ?? group.price);
            return (
              <div className="shrink-0 bg-white border-t border-[#E4E5EB] px-3 sm:px-5 py-2.5 pb-safe shadow-[0_-4px_16px_rgba(20,22,26,0.06)]">
                <div className="mx-auto max-w-4xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    {displayPrice ? (
                      <div className="text-lg font-bold text-[#14161A] tabular-nums leading-tight">
                        {displayPrice}
                      </div>
                    ) : (
                      <div className="font-mono text-sm font-bold text-[#14161A] tabular-nums leading-tight">
                        {coverVariant.designNumber}
                      </div>
                    )}
                    <div className="text-[11px] font-medium text-[#555963] truncate">
                      {coverVariant.colorName} · {group.variants.length}{' '}
                      {group.variants.length === 1 ? 'color' : 'colors'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-1 max-w-[290px] justify-end">
                    {onShareProduct ? (
                      <button
                        type="button"
                        onClick={() => onShareProduct(coverVariant.id)}
                        aria-label="Share Product"
                        className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] text-[#1D2B4F] hover:bg-[#EEF2FF] active:scale-[0.985] transition-all"
                      >
                        <Share2 className="h-5 w-5" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onBuyNow(coverVariant.id)}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm sm:text-base font-bold text-white hover:bg-[#15803D] active:scale-[0.985] transition-all shadow-xs"
                    >
                      <ShoppingBag className="h-4.5 w-4.5 shrink-0" />
                      <span>Buy Now</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()
        : null}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${group.mainDesignCode}?`}
        message={`This will permanently delete ${group.mainDesignCode}, all ${group.variants.length} design numbers, and all ${group.totalPhotos} photos saved under it.`}
        confirmLabel={t('delete', lang, true)}
        cancelLabel={t('cancel', lang, true)}
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
};
