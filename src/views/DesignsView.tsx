import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  DesignsViewMode,
  LanguageMode,
  MainDesignWithDetails,
  SortOption,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import { ColorDot } from '../components/ColorDot';
import { MainDesignCard } from '../components/MainDesignCard';
import { VariantCard } from '../components/VariantCard';

interface DesignsViewProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  availableColors: { name: string; hex: string; count: number }[];
  viewMode: DesignsViewMode;
  selectedColor: string;
  lang: LanguageMode;
  onChangeViewMode: (mode: DesignsViewMode) => void;
  onChangeColor: (color: string) => void;
  onOpenVariant: (variantId: string) => void;
  onOpenMainDesign: (mainDesignId: string) => void;
  onAddNew: () => void;
}

export const DesignsView: React.FC<DesignsViewProps> = ({
  mainGroups,
  allVariants,
  availableColors,
  viewMode,
  selectedColor,
  lang,
  onChangeViewMode,
  onChangeColor,
  onOpenVariant,
  onOpenMainDesign,
  onAddNew,
}) => {
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const filteredVariants = useMemo(() => {
    const colorKey = selectedColor.trim().toLowerCase();
    const list =
      colorKey === ''
        ? [...allVariants]
        : allVariants.filter((v) => v.colorName.trim().toLowerCase() === colorKey);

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
  }, [allVariants, selectedColor, sortBy]);

  const filteredGroups = useMemo(() => {
    const colorKey = selectedColor.trim().toLowerCase();
    const groups =
      colorKey === ''
        ? [...mainGroups]
        : mainGroups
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
  }, [mainGroups, selectedColor, sortBy]);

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

          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1D2B4F] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#15203B] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t('addNewDesign', lang, true)}</span>
          </button>
        </div>
      </div>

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
            {filteredVariants.map((variant) => (
              <VariantCard
                key={variant.id}
                variant={variant}
                onClick={() => onOpenVariant(variant.id)}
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
          {filteredGroups.map((group) => (
            <MainDesignCard
              key={group.id}
              group={group}
              lang={lang}
              onOpenGroup={() => onOpenMainDesign(group.id)}
              onOpenVariant={onOpenVariant}
            />
          ))}
        </div>
      )}
    </div>
  );
};
