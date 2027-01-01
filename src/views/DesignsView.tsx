import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  DesignsViewMode,
  LanguageMode,
  MainDesignWithDetails,
  ProductRatingSummary,
  SortOption,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import { useInfiniteSlice } from '../hooks/useInfiniteSlice';
import { ColorDot } from '../components/ColorDot';
import { MainDesignCard } from '../components/MainDesignCard';
import { VariantCard } from '../components/VariantCard';

interface DesignsViewProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  availableColors: { name: string; hex: string; count: number }[];
  viewMode: DesignsViewMode;
  selectedColor: string;
  selectedCategory?: string;
  lang: LanguageMode;
  isLoggedIn?: boolean;
  onChangeViewMode: (mode: DesignsViewMode) => void;
  onChangeColor: (color: string) => void;
  onChangeCategory?: (category: string) => void;
  onOpenVariant: (variantId: string) => void;
  onOpenMainDesign: (mainDesignId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  onAddNew: () => void;
}

export const DesignsView: React.FC<DesignsViewProps> = ({
  mainGroups,
  allVariants,
  ratingSummaries,
  availableColors,
  viewMode,
  selectedColor,
  selectedCategory = '',
  lang,
  isLoggedIn = false,
  onChangeViewMode,
  onChangeColor,
  onChangeCategory,
  onOpenVariant,
  onOpenMainDesign,
  onBuyNow,
  onShareProduct,
  onAddNew,
}) => {
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const filteredVariants = useMemo(() => {
    const colorKey = selectedColor.trim().toLowerCase();
    const catKey = selectedCategory.trim().toLowerCase();
    const list = allVariants.filter((v) => {
      if (colorKey && v.colorName.trim().toLowerCase() !== colorKey) return false;
      if (catKey && (v.mainDesign.category ?? '').trim().toLowerCase() !== catKey) return false;
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.createdAt.localeCompare(b.createdAt);
        case 'designNoAsc':
          return a.designNumber.localeCompare(b.designNumber, undefined, { numeric: true });
        case 'designNoDesc':
          return b.designNumber.localeCompare(a.designNumber, undefined, { numeric: true });
        case 'mainIdAsc':
          return a.mainDesign.mainDesignCode.localeCompare(b.mainDesign.mainDesignCode, undefined, {
            numeric: true,
          });
        case 'priceAsc': {
          const ap = a.price ?? a.mainDesign.price ?? Number.POSITIVE_INFINITY;
          const bp = b.price ?? b.mainDesign.price ?? Number.POSITIVE_INFINITY;
          return ap - bp;
        }
        case 'priceDesc': {
          const ap = a.price ?? a.mainDesign.price ?? -1;
          const bp = b.price ?? b.mainDesign.price ?? -1;
          return bp - ap;
        }
        case 'newest':
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
    return list;
  }, [allVariants, selectedColor, selectedCategory, sortBy]);

  const filteredGroups = useMemo(() => {
    const colorKey = selectedColor.trim().toLowerCase();
    const catKey = selectedCategory.trim().toLowerCase();
    const catFiltered = catKey
      ? mainGroups.filter((g) => (g.category ?? '').trim().toLowerCase() === catKey)
      : [...mainGroups];
    const groups =
      colorKey === ''
        ? catFiltered
        : catFiltered
            .map((g) => ({
              ...g,
              variants: g.variants.filter((v) => v.colorName.trim().toLowerCase() === colorKey),
            }))
            .filter((g) => g.variants.length > 0);

    groups.sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.createdAt.localeCompare(b.createdAt);
        case 'mainIdAsc':
        case 'designNoAsc':
          return a.mainDesignCode.localeCompare(b.mainDesignCode, undefined, { numeric: true });
        case 'designNoDesc':
          return b.mainDesignCode.localeCompare(a.mainDesignCode, undefined, { numeric: true });
        case 'priceAsc':
          return (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY);
        case 'priceDesc':
          return (b.price ?? -1) - (a.price ?? -1);
        case 'newest':
        default:
          return b.updatedAt.localeCompare(a.updatedAt);
      }
    });
    return groups;
  }, [mainGroups, selectedColor, selectedCategory, sortBy]);

  const activeTotal = viewMode === 'numbers' ? filteredVariants.length : filteredGroups.length;
  const resetKey = `${viewMode}|${selectedColor}|${selectedCategory}|${sortBy}`;
  const { visibleCount, hasMore, sentinelRef, loadMore, remaining } = useInfiniteSlice({
    total: activeTotal,
    initialCount: 20,
    step: 20,
    resetKey,
  });

  const visibleVariants = filteredVariants.slice(0, visibleCount);
  const visibleGroups = filteredGroups.slice(0, visibleCount);

  return (
    <div className="space-y-4 pb-8">
      {/* Toolbar: Segmented Toggle + Sort + Add */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-grid grid-cols-2 gap-1 rounded-xl bg-[#EAECEF] p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onChangeViewMode('numbers')}
            className={`min-h-[42px] rounded-lg px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'numbers'
                ? 'bg-white text-[#14161A] shadow-xs'
                : 'text-[#555963] hover:text-[#14161A]'
            }`}
          >
            {t('viewByNumber', lang, true)}
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('grouped')}
            className={`min-h-[42px] rounded-lg px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'grouped'
                ? 'bg-white text-[#14161A] shadow-xs'
                : 'text-[#555963] hover:text-[#14161A]'
            }`}
          >
            {t('viewByMain', lang, true)}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort designs"
            className="flex-1 sm:flex-none min-h-[42px] rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs sm:text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none"
          >
            <option value="newest">{t('sortNewest', lang, true)}</option>
            <option value="oldest">{t('sortOldest', lang, true)}</option>
            <option value="designNoAsc">{t('sortNoAsc', lang, true)}</option>
            <option value="designNoDesc">{t('sortNoDesc', lang, true)}</option>
            <option value="mainIdAsc">{t('sortMainId', lang, true)}</option>
            <option value="priceAsc">{t('sortPriceAsc', lang, true)}</option>
            <option value="priceDesc">{t('sortPriceDesc', lang, true)}</option>
          </select>

          {isLoggedIn ? (
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1D2B4F] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#15203B] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{t('addNewDesign', lang, true)}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Active Category Filter Chip (when opened from Categories) */}
      {selectedCategory && onChangeCategory ? (
        <div className="flex items-center gap-2 px-1">
          <button
            type="button"
            onClick={() => onChangeCategory('')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#EEF2FF] border border-[#1D2B4F]/25 px-3 text-xs font-semibold text-[#1D2B4F]"
          >
            <span>Category: {selectedCategory}</span>
            <span aria-hidden="true">×</span>
          </button>
        </div>
      ) : null}

      {/* Color Filter Strip */}
      {availableColors.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => onChangeColor('')}
            className={`min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedColor === ''
                ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                : 'border-[#E4E5EB] bg-white text-[#3A3E47] hover:border-[#C7CAD4]'
            }`}
          >
            {t('allColors', lang, true)} ({allVariants.length})
          </button>
          {availableColors.map((c) => {
            const active = selectedColor.toLowerCase() === c.name.toLowerCase();
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => onChangeColor(active ? '' : c.name)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#1D2B4F] bg-[#1D2B4F] text-white'
                    : 'border-[#E4E5EB] bg-white text-[#3A3E47] hover:border-[#C7CAD4]'
                }`}
              >
                <ColorDot hex={c.hex} size="sm" />
                <span>{c.name}</span>
                <span className={active ? 'text-white/75 tabular-nums' : 'text-[#7F8594] tabular-nums'}>
                  {c.count}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Content */}
      {viewMode === 'numbers' ? (
        filteredVariants.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C7CAD4] bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#555963]">
              {selectedColor ? `No designs found in color "${selectedColor}".` : t('noDesignsYet', lang, true)}
            </p>
            {selectedColor ? (
              <button
                type="button"
                onClick={() => onChangeColor('')}
                className="mt-3 text-sm font-semibold text-[#1D2B4F] hover:underline"
              >
                Show all colors
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
            {visibleVariants.map((variant) => (
              <VariantCard
                key={variant.id}
                variant={variant}
                ratingSummary={ratingSummaries?.[variant.mainDesignId]}
                onClick={() => onOpenVariant(variant.id)}
                onBuyNow={onBuyNow}
                onShareProduct={onShareProduct}
              />
            ))}
          </div>
        )
      ) : filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#C7CAD4] bg-white p-10 text-center">
          <p className="text-sm font-medium text-[#555963]">{t('noDesignsYet', lang, true)}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
          {visibleGroups.map((group) => (
            <MainDesignCard
              key={group.id}
              group={group}
              ratingSummary={ratingSummaries?.[group.id]}
              lang={lang}
              onOpenGroup={() => onOpenMainDesign(group.id)}
              onOpenVariant={onOpenVariant}
              onBuyNow={onBuyNow}
              onShareProduct={onShareProduct}
            />
          ))}
        </div>
      )}

      {/* E-commerce style infinite scroll trigger */}
      {hasMore ? (
        <div ref={sentinelRef} className="flex flex-col items-center justify-center py-5 gap-2">
          <button
            type="button"
            onClick={loadMore}
            className="min-h-[40px] rounded-xl border border-[#D4D7DF] bg-white px-5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#F3F4F8] transition-colors tabular-nums"
          >
            Load more ({remaining} left)
          </button>
        </div>
      ) : null}
    </div>
  );
};
