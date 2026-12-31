import React, { useMemo } from 'react';
import { ChevronRight, Plus, Palette, FolderPlus, Truck, HelpCircle } from 'lucide-react';
import type {
  LanguageMode,
  MainDesignWithDetails,
  VariantWithDetails,
} from '../types/catalogue';
import { t } from '../utils/i18n';
import { formatBytes } from '../utils/imageUtils';
import { getHomeSuggestedVariants } from '../utils/recommendations';
import { ColorDot } from '../components/ColorDot';
import { MainDesignCard } from '../components/MainDesignCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SuggestedProductsSection } from '../components/SuggestedProductsSection';
import { VariantCard } from '../components/VariantCard';

interface HomeViewProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  totalPhotoCount: number;
  totalPhotoBytes: number;
  availableColors: { name: string; hex: string; count: number }[];
  lang: LanguageMode;
  storeName?: string;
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
  onViewAllDesigns: (mode: 'numbers' | 'grouped') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  mainGroups,
  allVariants,
  totalPhotoCount,
  totalPhotoBytes,
  availableColors,
  lang,
  storeName,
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
  onViewAllDesigns,
}) => {
  const recentVariants = allVariants.slice(0, 8);
  const recentGroups = mainGroups.slice(0, 4);
  const suggestedVariants = useMemo(
    () => (allVariants.length >= 2 ? getHomeSuggestedVariants(allVariants, 8) : []),
    [allVariants],
  );
  const headline = storeName?.trim() || t('appName', lang, true);

  return (
    <div className="space-y-7 pb-8">
      {/* Primary Hero / Action Area */}
      <section className="rounded-2xl bg-white border border-[#E4E5EB] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#14161A] text-balance">
              {headline}
            </h1>
            <p className="mt-1 text-sm text-[#555963]">
              {isLoggedIn
                ? lang === 'hi'
                  ? 'डिज़ाइन, नंबर, रंग और फ़ोटो — लोकल + ऑनलाइन स्टोर।'
                  : 'Manage designs, prices, photos & live online store.'
                : lang === 'hi'
                  ? 'नए डिज़ाइन देखें, रंग व साइज चुनें और COD या ऑनलाइन पेमेंट से ऑर्डर करें।'
                  : 'Browse live designs, pick color & size, and order via COD or Online Pay.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onTrackOrder ? (
              <button
                type="button"
                onClick={onTrackOrder}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-3.5 text-xs font-semibold text-[#14161A] hover:border-[#1D2B4F] hover:text-[#1D2B4F] whitespace-nowrap transition-colors"
              >
                <Truck className="h-4 w-4 text-[#1D2B4F]" />
                <span>{lang === 'hi' ? 'ऑर्डर ट्रैक करें' : 'Track Order'}</span>
              </button>
            ) : null}
            {onAskSeller ? (
              <button
                type="button"
                onClick={onAskSeller}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-3.5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#E0E7FF] whitespace-nowrap transition-colors"
              >
                <HelpCircle className="h-4 w-4 text-[#1D2B4F]" />
                <span>{lang === 'hi' ? 'सवाल पूछें' : 'Ask Seller'}</span>
              </button>
            ) : null}
            <PWAInstallButton variant="compact" label={t('installApp', lang, true)} />
          </div>
        </div>

        {/* Prominent Primary Actions (visible after login) */}
        {isLoggedIn ? (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onAddNew}
              className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-5 text-sm sm:text-base font-semibold text-white hover:bg-[#15203B] active:scale-[0.99] transition-all"
            >
              <Plus className="h-5 w-5" />
              <span>{t('addNewDesign', lang, true)}</span>
            </button>

            {mainGroups.length > 0 ? (
              <button
                type="button"
                onClick={onAddColorExisting}
                className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-5 text-sm sm:text-base font-semibold text-[#14161A] hover:bg-[#F1F2F6] active:scale-[0.99] transition-all"
              >
                <Palette className="h-4.5 w-4.5 text-[#1D2B4F]" />
                <span>{t('addColorExisting', lang, true)}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Compact Summary Row (Tabular Numerals, No Pills) */}
        <div
          className={`mt-5 pt-4 border-t border-[#EFEFF4] grid gap-4 ${
            isLoggedIn ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
          }`}
        >
          <div>
            <div className="text-xl font-bold text-[#14161A] tabular-nums">{mainGroups.length}</div>
            <div className="text-xs text-[#7F8594]">{t('totalMainDesigns', lang, true)}</div>
          </div>
          <div>
            <div className="text-xl font-bold text-[#14161A] tabular-nums">{allVariants.length}</div>
            <div className="text-xs text-[#7F8594]">{t('totalDesignNumbers', lang, true)}</div>
          </div>
          {isLoggedIn ? (
            <>
              <div>
                <div className="text-xl font-bold text-[#14161A] tabular-nums">{totalPhotoCount}</div>
                <div className="text-xs text-[#7F8594]">{t('totalPhotos', lang, true)}</div>
              </div>
              <div>
                <div className="text-xl font-bold text-[#14161A] tabular-nums">
                  {formatBytes(totalPhotoBytes)}
                </div>
                <div className="text-xs text-[#7F8594]">{t('storageUsed', lang, true)}</div>
              </div>
            </>
          ) : null}
        </div>
      </section>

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
