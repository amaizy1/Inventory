import React, { useMemo, useState } from 'react';
import {
  Grid3X3,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { LanguageMode, MainDesignWithDetails } from '../types/catalogue';
import {
  getCategoryDisplayLabel,
  type CategoryDefinition,
} from '../utils/categories';
import { hasPhotoMedia } from '../utils/cloudinary';
import { formatPrice } from '../utils/imageUtils';
import { BlobImage } from '../components/BlobImage';

interface CategoriesViewProps {
  categories: CategoryDefinition[];
  mainGroups: MainDesignWithDetails[];
  availableColors: { name: string; hex: string; count: number }[];
  lang: LanguageMode;
  isLoggedIn?: boolean;
  onOpenMainDesign: (mainDesignId: string) => void;
  onFilterDesignsByCategory: (categoryName: string) => void;
  onFilterDesignsByColor: (colorName: string) => void;
  onAddDesignInCategory: (categoryName?: string) => void;
  onCreateCategory: (name: string) => Promise<void>;
  onDeleteCustomCategory: (name: string) => Promise<void>;
}

const ALL_KEY = '__ALL__';
const UNCATEGORIZED_KEY = '__UNCATEGORIZED__';

function getGroupCoverPhoto(group: MainDesignWithDetails) {
  if (group.coverVariantId) {
    const match = group.variants.find((v) => v.id === group.coverVariantId);
    if (hasPhotoMedia(match?.coverPhoto)) return match;
  }
  return group.variants.find((v) => hasPhotoMedia(v.coverPhoto)) ?? group.variants[0] ?? null;
}

export const CategoriesView: React.FC<CategoriesViewProps> = ({
  categories,
  mainGroups,
  availableColors,
  lang,
  isLoggedIn = false,
  onOpenMainDesign,
  onFilterDesignsByCategory,
  onFilterDesignsByColor,
  onAddDesignInCategory,
  onCreateCategory,
  onDeleteCustomCategory,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(ALL_KEY);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const { groupsByCat, uncategorizedGroups } = useMemo(() => {
    const map = new Map<string, MainDesignWithDetails[]>();
    const uncat: MainDesignWithDetails[] = [];
    for (const g of mainGroups) {
      const cat = (g.category ?? '').trim();
      if (!cat) {
        uncat.push(g);
        continue;
      }
      const key = cat.toLowerCase();
      const bucket = map.get(key);
      if (bucket) bucket.push(g);
      else map.set(key, [g]);
    }
    return { groupsByCat: map, uncategorizedGroups: uncat };
  }, [mainGroups]);

  const activeCategoryDef = useMemo(() => {
    if (selectedKey === ALL_KEY || selectedKey === UNCATEGORIZED_KEY) return null;
    return categories.find((c) => c.name.toLowerCase() === selectedKey.toLowerCase()) ?? null;
  }, [categories, selectedKey]);

  const activeGroups = useMemo(() => {
    if (selectedKey === ALL_KEY) return mainGroups;
    if (selectedKey === UNCATEGORIZED_KEY) return uncategorizedGroups;
    return groupsByCat.get(selectedKey.toLowerCase()) ?? [];
  }, [selectedKey, mainGroups, uncategorizedGroups, groupsByCat]);

  const handleSaveNewCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) {
      setCatError('Please enter a category name.');
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      setCatError(`"${clean}" already exists.`);
      return;
    }
    await onCreateCategory(clean);
    setNewCategoryName('');
    setCatError(null);
    setAddModalOpen(false);
    setSelectedKey(clean.toLowerCase());
  };

  return (
    <div className="-mx-0.5 -mt-2 sm:-mt-3 -mb-4 flex h-[calc(100dvh-7.5rem)] md:h-[calc(100dvh-5.5rem)] min-h-[420px] bg-white border-y border-[#E4E5EB] overflow-hidden">
      {/* Left Vertical Rail (Meesho-style Category Sidebar) */}
      <aside
        aria-label="Categories sidebar"
        className="w-[86px] sm:w-[132px] shrink-0 overflow-y-auto no-scrollbar bg-[#F4F5F8] border-r border-[#E4E5EB] pb-4"
      >
        {/* All / Popular */}
        <button
          type="button"
          onClick={() => setSelectedKey(ALL_KEY)}
          className={`relative w-full flex flex-col items-center justify-center px-1.5 py-3 text-center transition-colors border-b border-[#E8EAF0] ${
            selectedKey === ALL_KEY
              ? 'bg-white text-[#1D2B4F]'
              : 'text-[#555963] hover:bg-[#ECEEF3]'
          }`}
        >
          {selectedKey === ALL_KEY ? (
            <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#1D2B4F]" />
          ) : null}
          <div
            className={`h-12 w-12 rounded-full flex items-center justify-center border ${
              selectedKey === ALL_KEY
                ? 'bg-[#EEF2FF] border-[#1D2B4F]/25 text-[#1D2B4F]'
                : 'bg-white border-[#E4E5EB] text-[#555963]'
            }`}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <span
            className={`mt-1.5 text-[11px] leading-tight line-clamp-2 ${
              selectedKey === ALL_KEY ? 'font-bold text-[#1D2B4F]' : 'font-medium'
            }`}
          >
            {lang === 'hi' ? 'सभी' : 'Popular'}
          </span>
        </button>

        {/* Each Garment Category */}
        {categories.map((cat) => {
          const catKey = cat.name.toLowerCase();
          const isActive = selectedKey === catKey;
          const catGroups = groupsByCat.get(catKey) ?? [];
          const coverVariant = catGroups.map(getGroupCoverPhoto).find((v) => hasPhotoMedia(v?.coverPhoto));
          return (
            <button
              key={cat.name}
              type="button"
              onClick={() => setSelectedKey(catKey)}
              className={`relative w-full flex flex-col items-center justify-center px-1.5 py-3 text-center transition-colors border-b border-[#E8EAF0] ${
                isActive ? 'bg-white text-[#1D2B4F]' : 'text-[#555963] hover:bg-[#ECEEF3]'
              }`}
            >
              {isActive ? (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#1D2B4F]" />
              ) : null}
              <div
                className="relative h-12 w-12 rounded-full overflow-hidden flex items-center justify-center border"
                style={{
                  backgroundColor: cat.tint,
                  borderColor: isActive ? '#1D2B4F' : '#E4E5EB',
                }}
              >
                {hasPhotoMedia(coverVariant?.coverPhoto) ? (
                  <BlobImage
                    blob={coverVariant?.coverPhoto?.blob}
                    src={coverVariant?.coverPhoto?.imageUrl}
                    maxWidth={240}
                    alt={cat.name}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                  />
                ) : (
                  <span
                    className="text-xs font-extrabold tracking-tight"
                    style={{ color: cat.accent }}
                  >
                    {cat.short}
                  </span>
                )}
              </div>
              <span
                className={`mt-1.5 text-[11px] leading-tight line-clamp-2 ${
                  isActive ? 'font-bold text-[#1D2B4F]' : 'font-medium'
                }`}
              >
                {getCategoryDisplayLabel(cat, lang)}
              </span>
            </button>
          );
        })}

        {/* Uncategorized (shown only if older designs have no category yet) */}
        {uncategorizedGroups.length > 0 ? (
          <button
            type="button"
            onClick={() => setSelectedKey(UNCATEGORIZED_KEY)}
            className={`relative w-full flex flex-col items-center justify-center px-1.5 py-3 text-center transition-colors border-b border-[#E8EAF0] ${
              selectedKey === UNCATEGORIZED_KEY
                ? 'bg-white text-[#1D2B4F]'
                : 'text-[#555963] hover:bg-[#ECEEF3]'
            }`}
          >
            {selectedKey === UNCATEGORIZED_KEY ? (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#1D2B4F]" />
            ) : null}
            <div className="h-12 w-12 rounded-full bg-white border border-[#E4E5EB] flex items-center justify-center text-[#7F8594]">
              <Tag className="h-4 w-4" />
            </div>
            <span
              className={`mt-1.5 text-[11px] leading-tight line-clamp-2 ${
                selectedKey === UNCATEGORIZED_KEY ? 'font-bold text-[#1D2B4F]' : 'font-medium'
              }`}
            >
              {lang === 'hi' ? 'अन्य' : 'Other'}
            </span>
          </button>
        ) : null}

        {/* Add Custom Category button inside left rail (login required) */}
        {isLoggedIn ? (
          <button
            type="button"
            onClick={() => {
              setCatError(null);
              setAddModalOpen(true);
            }}
            className="w-full flex flex-col items-center justify-center px-1.5 py-3.5 text-center text-[#1D2B4F] hover:bg-[#ECEEF3] transition-colors"
          >
            <div className="h-11 w-11 rounded-full border border-dashed border-[#1D2B4F]/45 bg-white flex items-center justify-center">
              <Plus className="h-4 w-4" />
            </div>
            <span className="mt-1 text-[10px] font-semibold leading-tight">
              {lang === 'hi' ? 'नई कैटेगरी' : 'Add New'}
            </span>
          </button>
        ) : null}
      </aside>

      {/* Right Content Panel */}
      <section className="flex-1 min-w-0 overflow-y-auto bg-white px-3 py-3.5 space-y-5 pb-10">
        {selectedKey === ALL_KEY ? (
          <>
            {/* Top Header */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7F8594]">
                  {lang === 'hi' ? 'लोकप्रिय' : 'Popular'}
                </p>
                <h2 className="text-base font-bold text-[#14161A]">
                  {lang === 'hi' ? 'सभी कैटेगरी' : 'All Categories'}
                </h2>
              </div>
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setCatError(null);
                    setAddModalOpen(true);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-2.5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#EEF2FA] shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{lang === 'hi' ? 'जोड़ें' : 'Add'}</span>
                </button>
              ) : null}
            </div>

            {/* 3-Column Circular Category Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-2 gap-y-4">
              {categories.map((cat) => {
                const catGroups = groupsByCat.get(cat.name.toLowerCase()) ?? [];
                const coverVariant = catGroups
                  .map(getGroupCoverPhoto)
                  .find((v) => hasPhotoMedia(v?.coverPhoto));
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedKey(cat.name.toLowerCase())}
                    className="group flex flex-col items-center text-center"
                  >
                    <div
                      className="relative h-[74px] w-[74px] sm:h-[86px] sm:w-[86px] rounded-full overflow-hidden flex items-center justify-center border border-[#EAECEF] transition-transform group-active:scale-95"
                      style={{ backgroundColor: cat.tint }}
                    >
                      {hasPhotoMedia(coverVariant?.coverPhoto) ? (
                        <BlobImage
                          blob={coverVariant?.coverPhoto?.blob}
                          src={coverVariant?.coverPhoto?.imageUrl}
                          maxWidth={240}
                          alt={cat.name}
                          className="h-full w-full"
                          imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <span
                          className="text-lg font-extrabold tracking-tight"
                          style={{ color: cat.accent }}
                        >
                          {cat.short}
                        </span>
                      )}
                      {catGroups.length > 0 ? (
                        <span className="absolute bottom-1 right-1/2 translate-x-1/2 rounded bg-[#1D2B4F]/85 px-1.5 py-0.5 text-[9px] font-bold text-white tabular-nums leading-none">
                          {catGroups.length}
                        </span>
                      ) : null}
                    </div>
                    <span className="mt-1.5 text-[11px] sm:text-xs font-medium text-[#14161A] leading-tight line-clamp-2">
                      {getCategoryDisplayLabel(cat, lang)}
                    </span>
                  </button>
                );
              })}

              {uncategorizedGroups.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedKey(UNCATEGORIZED_KEY)}
                  className="group flex flex-col items-center text-center"
                >
                  <div className="relative h-[74px] w-[74px] sm:h-[86px] sm:w-[86px] rounded-full overflow-hidden flex items-center justify-center bg-[#F4F5F8] border border-[#E4E5EB]">
                    <Tag className="h-6 w-6 text-[#7F8594]" />
                    <span className="absolute bottom-1 right-1/2 translate-x-1/2 rounded bg-[#1D2B4F]/85 px-1.5 py-0.5 text-[9px] font-bold text-white tabular-nums leading-none">
                      {uncategorizedGroups.length}
                    </span>
                  </div>
                  <span className="mt-1.5 text-[11px] sm:text-xs font-medium text-[#14161A] leading-tight">
                    {lang === 'hi' ? 'अन्य' : 'Other'}
                  </span>
                </button>
              ) : null}
            </div>

            {/* Browse by Color Circular Grid */}
            {availableColors.length > 0 ? (
              <div className="pt-2 border-t border-[#F1F2F6] space-y-3">
                <h3 className="text-sm font-bold text-[#14161A]">
                  {lang === 'hi' ? 'रंग के अनुसार देखें' : 'By Color'}
                </h3>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-2 gap-y-3.5">
                  {availableColors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => onFilterDesignsByColor(c.name)}
                      className="flex flex-col items-center text-center active:scale-95 transition-transform"
                    >
                      <div
                        className="h-14 w-14 rounded-full border border-black/15 shadow-xs flex items-end justify-center pb-1"
                        style={{ backgroundColor: c.hex }}
                      >
                        <span className="rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold text-white tabular-nums leading-none">
                          {c.count}
                        </span>
                      </div>
                      <span className="mt-1.5 text-[11px] font-medium text-[#3A3E47] truncate max-w-full">
                        {c.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          /* Selected Specific Category View */
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#7F8594]">
                  {activeGroups.length}{' '}
                  {activeGroups.length === 1
                    ? lang === 'hi' ? 'डिज़ाइन' : 'design'
                    : lang === 'hi' ? 'डिज़ाइन' : 'designs'}
                </p>
                <h2 className="text-base font-bold text-[#14161A] truncate">
                  {activeCategoryDef
                    ? getCategoryDisplayLabel(activeCategoryDef, lang)
                    : lang === 'hi'
                      ? 'अन्य डिज़ाइन'
                      : 'Other Designs'}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeGroups.length > 0 && activeCategoryDef ? (
                  <button
                    type="button"
                    onClick={() => onFilterDesignsByCategory(activeCategoryDef.name)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#D4D7DF] bg-white px-2.5 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8]"
                  >
                    <Grid3X3 className="h-3.5 w-3.5 text-[#1D2B4F]" />
                    <span>Grid</span>
                  </button>
                ) : null}
                {isLoggedIn && activeCategoryDef?.isCustom ? (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteCustomCategory(activeCategoryDef.name).then(() => {
                        setSelectedKey(ALL_KEY);
                      });
                    }}
                    aria-label={`Delete ${activeCategoryDef.name}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </div>

            {activeGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#C7CAD4] bg-[#FAFBFD] px-4 py-10 text-center space-y-3">
                <div
                  className="mx-auto h-16 w-16 rounded-full flex items-center justify-center text-xl font-extrabold"
                  style={{
                    backgroundColor: activeCategoryDef?.tint ?? '#F1F2F6',
                    color: activeCategoryDef?.accent ?? '#555963',
                  }}
                >
                  {activeCategoryDef?.short ?? '—'}
                </div>
                <p className="text-sm font-semibold text-[#14161A]">
                  {lang === 'hi'
                    ? 'इस कैटेगरी में अभी कोई डिज़ाइन नहीं है'
                    : `No designs in ${activeCategoryDef?.name ?? 'this category'} yet`}
                </p>
                {isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => onAddDesignInCategory(activeCategoryDef?.name)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1D2B4F] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#15203B]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>
                      {activeCategoryDef
                        ? `Add in ${activeCategoryDef.name}`
                        : 'Add Design'}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                {/* 3-Column Circular Design Grid (matches screenshot aesthetic!) */}
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-2 gap-y-4">
                  {activeGroups.map((group) => {
                    const cover = getGroupCoverPhoto(group);
                    const priceText = formatPrice(cover?.price ?? group.price);
                    const displayLabel = cover?.designNumber || group.mainDesignCode;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => onOpenMainDesign(group.id)}
                        className="group flex flex-col items-center text-center"
                      >
                        <div className="relative h-[76px] w-[76px] sm:h-[88px] sm:w-[88px] rounded-full overflow-hidden border border-[#E4E5EB] bg-[#EFEFF3] transition-transform group-active:scale-95">
                          <BlobImage
                            blob={cover?.coverPhoto?.blob}
                            src={cover?.coverPhoto?.imageUrl}
                            maxWidth={240}
                            alt={displayLabel}
                            colorHex={cover?.colorHex}
                            label={displayLabel}
                            className="h-full w-full"
                            imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        </div>
                        <span className="mt-1.5 font-mono text-[11px] font-bold text-[#14161A] truncate max-w-full tabular-nums leading-tight">
                          {displayLabel}
                        </span>
                        {priceText ? (
                          <span className="font-mono text-[10px] font-semibold text-[#1D2B4F] tabular-nums">
                            {priceText}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#7F8594] tabular-nums">
                            {group.variants.length}{' '}
                            {group.variants.length === 1 ? 'color' : 'colors'}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {isLoggedIn && activeCategoryDef ? (
                    <button
                      type="button"
                      onClick={() => onAddDesignInCategory(activeCategoryDef.name)}
                      className="flex flex-col items-center text-center"
                    >
                      <div className="h-[76px] w-[76px] sm:h-[88px] sm:w-[88px] rounded-full border border-dashed border-[#1D2B4F]/45 bg-[#F8F9FC] flex items-center justify-center text-[#1D2B4F] hover:bg-[#EEF2FA] transition-colors">
                        <Plus className="h-6 w-6" />
                      </div>
                      <span className="mt-1.5 text-[11px] font-semibold text-[#1D2B4F] leading-tight">
                        Add New
                      </span>
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Add Custom Category Dialog */}
      {addModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveNewCategory(e)}
            className="w-full max-w-sm rounded-2xl bg-white p-5 border border-[#E4E5EB] shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#14161A]">
                {lang === 'hi' ? 'नई कैटेगरी जोड़ें' : 'Add New Category'}
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#555963] hover:bg-[#F1F2F6]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <input
                type="text"
                autoFocus
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  setCatError(null);
                }}
                placeholder="e.g. Anarkali, Bridal, Nightwear..."
                className="w-full min-h-[46px] rounded-xl border border-[#D4D7DF] px-3.5 text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/20"
              />
              {catError ? (
                <p className="mt-1.5 text-xs font-medium text-[#B91C1C]">{catError}</p>
              ) : null}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#D4D7DF] text-sm font-semibold text-[#14161A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-[#1D2B4F] text-sm font-semibold text-white hover:bg-[#15203B]"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
