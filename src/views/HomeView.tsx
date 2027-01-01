import React, { useMemo } from 'react';
import { ChevronRight, Plus, FolderPlus } from 'lucide-react';
import type {
  HeroPosterConfig,
  LanguageMode,
  MainDesignWithDetails,
  ProductRatingSummary,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import { getHomeSuggestedVariants } from '../utils/recommendations';
import { ColorDot } from '../components/ColorDot';
import { FashionStoreHero } from '../components/FashionStoreHero';
import { MainDesignCard } from '../components/MainDesignCard';
import { SuggestedProductsSection } from '../components/SuggestedProductsSection';
import { VariantCard } from '../components/VariantCard';

interface HomeViewProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  totalPhotoCount: number;
  totalPhotoBytes: number;
  availableColors: { name: string; hex: string; count: number }[];
  lang: LanguageMode;
  storeName?: string;
  heroPoster?: HeroPosterConfig | null;
  isLoggedIn?: boolean;
  onAddNew: () => void;
  onAddColorExisting: () => void;
  onOpenVariant: (variantId: string) => void;
  onOpenMainDesign: (mainDesignId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  onTrackOrder?: () => void;
  onAskSeller?: () => void;
  onFilterByColor: (colorName: string) => void;
  onFilterByCategory?: (categoryName: string) => void;
  onViewAllDesigns: (mode: 'numbers' | 'grouped') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  mainGroups,
  allVariants,
  ratingSummaries,
  totalPhotoCount,
  totalPhotoBytes,
  availableColors,
  lang,
  storeName,
  heroPoster,
  isLoggedIn = false,
  onAddNew,
  onAddColorExisting,
  onOpenVariant,
  onOpenMainDesign,
  onBuyNow,
  onShareProduct,
  onTrackOrder,
  onAskSeller,
  onFilterByColor,
  onFilterByCategory,
  onViewAllDesigns,
}) => {
  const recentVariants = allVariants.slice(0, 8);
  const recentGroups = mainGroups.slice(0, 4);
  const suggestedVariants = useMemo(
    () => (allVariants.length >= 2 ? getHomeSuggestedVariants(allVariants, 8) : []),
    [allVariants],
  );

  return (
    <div className="space-y-7 pb-8">
      {/* Fashion Store Hero Poster + Circular Category Story Strip */}
      <FashionStoreHero
        mainGroups={mainGroups}
        allVariants={allVariants}
        totalPhotoCount={totalPhotoCount}
        totalPhotoBytes={totalPhotoBytes}
        lang={lang}
        storeName={storeName}
        heroPoster={heroPoster}
        isLoggedIn={isLoggedIn}
        onShopNow={() => onViewAllDesigns('numbers')}
        onSelectCategory={(category) => {
          if (onFilterByCategory) {
            onFilterByCategory(category);
          } else {
            onViewAllDesigns('numbers');
          }
        }}
        onAddNew={onAddNew}
        onAddColorExisting={onAddColorExisting}
        onTrackOrder={onTrackOrder}
        onAskSeller={onAskSeller}
      />

      {mainGroups.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#C7CAD4] bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1F2F6] text-[#1D2B4F]">
            <FolderPlus className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[#14161A]">{t('noDesignsYet', lang, true)}</h2>
          <p className="mt-1.5 mx-auto max-w-sm text-sm text-[#555963]">
            {isLoggedIn
              ? t('noDesignsHint', lang, true)
              : 'Login from the header icon to add designs and manage settings.'}
          </p>
          {isLoggedIn ? (
            <button
              type="button"
              onClick={onAddNew}
              className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#1D2B4F] px-6 text-sm font-semibold text-white hover:bg-[#15203B]"
            >
              <Plus className="h-4 w-4" />
              <span>{t('addNewDesign', lang, true)}</span>
            </button>
          ) : null}
        </section>
      ) : (
        <>
          {/* Browse by Color */}
          {availableColors.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="text-sm font-bold text-[#14161A] px-0.5">
                {t('browseByColor', lang, true)}
              </h2>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {availableColors.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => onFilterByColor(c.name)}
                    className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border border-[#E4E5EB] bg-white px-3.5 text-sm font-medium text-[#14161A] hover:border-[#1D2B4F] active:bg-[#F3F4F8] transition-colors whitespace-nowrap"
                  >
                    <ColorDot hex={c.hex} size="md" />
                    <span>{c.name}</span>
                    <span className="text-xs text-[#7F8594] tabular-nums">{c.count}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {/* Suggested For You (cross-category discovery) */}
          {suggestedVariants.length > 0 ? (
            <SuggestedProductsSection
              title={lang === 'hi' ? 'आपके लिए खास सुझाव' : 'Suggested For You'}
              subtitle={
                lang === 'hi'
                  ? 'अलग-अलग कैटेगरी के लोकप्रिय डिज़ाइन'
                  : 'Curated picks across categories & colors'
              }
              variants={suggestedVariants}
              ratingSummaries={ratingSummaries}
              onOpenVariant={onOpenVariant}
              onBuyNow={onBuyNow}
              onShareProduct={onShareProduct}
              onViewAll={() => onViewAllDesigns('numbers')}
              viewAllLabel={t('viewAll', lang, true)}
            />
          ) : null}

          {/* Main Designs Grouped */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-bold text-[#14161A]">
                {t('recentMainDesigns', lang, true)}
              </h2>
              <button
                type="button"
                onClick={() => onViewAllDesigns('grouped')}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#1D2B4F] hover:underline"
              >
                <span>{t('viewAll', lang, true)}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
              {recentGroups.map((group) => (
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
          </section>

          {/* Recent Individual Design Numbers */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-bold text-[#14161A]">
                {t('recentNumbers', lang, true)}
              </h2>
              <button
                type="button"
                onClick={() => onViewAllDesigns('numbers')}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#1D2B4F] hover:underline"
              >
                <span>{t('viewAll', lang, true)}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5">
              {recentVariants.map((variant) => (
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
          </section>
        </>
      )}
    </div>
  );
};
