import React, { useMemo } from 'react';
import { FolderPlus, HelpCircle, Palette, Plus, Truck } from 'lucide-react';
import fashionHeroDesktop from '../assets/images/fashion_hero_desktop_1798724386614.jpg';
import fashionHeroMobile from '../assets/images/fashion_hero_mobile_1798724386580.jpg';
import type {
  HeroPosterConfig,
  LanguageMode,
  MainDesignWithDetails,
  VariantWithDetails,
} from '../types/catalogue';
import { hasPhotoMedia } from '../utils/cloudinary';
import { DEFAULT_HERO_POSTER } from '../utils/heroPoster';
import { t } from '../utils/i18n';
import { formatBytes } from '../utils/imageUtils';
import { BlobImage } from './BlobImage';
import { PWAInstallButton } from './PWAInstallButton';

interface FashionStoreHeroProps {
  mainGroups: MainDesignWithDetails[];
  allVariants: VariantWithDetails[];
  totalPhotoCount: number;
  totalPhotoBytes: number;
  lang: LanguageMode;
  storeName?: string;
  heroPoster?: HeroPosterConfig | null;
  isLoggedIn?: boolean;
  onShopNow: () => void;
  onSelectCategory: (category: string) => void;
  onAddNew: () => void;
  onAddColorExisting: () => void;
  onTrackOrder?: () => void;
  onAskSeller?: () => void;
}

interface StoryCircle {
  key: string;
  label: string;
  photoBlob?: Blob;
  photoUrl?: string;
  colorHex?: string;
  onClick: () => void;
  isAccent?: boolean;
}

export const FashionStoreHero: React.FC<FashionStoreHeroProps> = ({
  mainGroups,
  allVariants,
  totalPhotoCount,
  totalPhotoBytes,
  lang,
  storeName,
  heroPoster,
  isLoggedIn = false,
  onShopNow,
  onSelectCategory,
  onAddNew,
  onAddColorExisting,
  onTrackOrder,
  onAskSeller,
}) => {
  const brandTitle = storeName?.trim() || t('appName', lang, true);
  const poster = heroPoster ?? DEFAULT_HERO_POSTER;
  const posterVisible = poster.enabled !== false;
  const customImage = poster.imageDataUrl || null;
  const kickerText = poster.kicker || (lang === 'hi' ? 'इस सीज़न का' : "Season's");
  const headlineText = poster.headline || (lang === 'hi' ? 'नया कलेक्शन' : 'Finest');
  const accentText = poster.accentLine || (lang === 'hi' ? 'स्पेशल एडिशन' : 'Collection');
  const subtitleText =
    poster.subtitle ||
    (lang === 'hi' ? 'असली फ़ोटो · COD व ऑनलाइन पे' : 'Full Photos · COD & Online Pay');
  const calloutLabelText = poster.calloutLabel || (lang === 'hi' ? 'लाइव स्टोर' : 'Live Store');
  const calloutValueText = poster.calloutValue.trim();
  const calloutSubText = poster.calloutSub || (lang === 'hi' ? 'रेडी डिज़ाइन' : 'Ready Designs');
  const buttonText = poster.buttonLabel || (lang === 'hi' ? 'अभी देखें' : 'Shop Now');

  const storyCircles = useMemo<StoryCircle[]>(() => {
    const items: StoryCircle[] = [];
    const latestPhotoVariant = allVariants.find((v) => hasPhotoMedia(v.coverPhoto));

    // 1. New Arrivals circle
    items.push({
      key: '__new__',
      label: lang === 'hi' ? 'नए' : 'New',
      photoBlob: latestPhotoVariant?.coverPhoto?.blob,
      photoUrl: latestPhotoVariant?.coverPhoto?.imageUrl,
      colorHex: latestPhotoVariant?.colorHex,
      onClick: onShopNow,
    });

    // 2. Dynamic real categories from live catalogue
    const categoryMap = new Map<string, { count: number; blob?: Blob; url?: string; hex?: string }>();
    for (const v of allVariants) {
      const cat = (v.mainDesign.category || '').trim();
      if (!cat) continue;
      const existing = categoryMap.get(cat);
      if (!existing) {
        categoryMap.set(cat, {
          count: 1,
          blob: v.coverPhoto?.blob,
          url: v.coverPhoto?.imageUrl,
          hex: v.colorHex,
        });
      } else {
        existing.count += 1;
        if (!existing.blob && !existing.url && hasPhotoMedia(v.coverPhoto)) {
          existing.blob = v.coverPhoto?.blob;
          existing.url = v.coverPhoto?.imageUrl;
          existing.hex = v.colorHex;
        }
      }
    }

    const sortedCategories = Array.from(categoryMap.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8);

    for (const [catName, meta] of sortedCategories) {
      items.push({
        key: `cat:${catName}`,
        label: catName,
        photoBlob: meta.blob,
        photoUrl: meta.url,
        colorHex: meta.hex,
        onClick: () => onSelectCategory(catName),
      });
    }

    // 3. Unique color stories to keep strip lively when there are few categories
    if (sortedCategories.length < 4) {
      const colorSeen = new Set<string>();
      for (const v of allVariants) {
        if (latestPhotoVariant && v.id === latestPhotoVariant.id) continue;
        const cName = (v.colorName || '').trim();
        if (!cName || colorSeen.has(cName.toLowerCase())) continue;
        colorSeen.add(cName.toLowerCase());
        items.push({
          key: `var:${v.id}`,
          label: v.mainDesign.category?.trim() || cName,
          photoBlob: v.coverPhoto?.blob,
          photoUrl: v.coverPhoto?.imageUrl,
          colorHex: v.colorHex,
          onClick: onShopNow,
        });
        if (items.length >= 6) break;
      }
    }

    // 4. All Designs circle at the end
    items.push({
      key: '__all__',
      label: lang === 'hi' ? 'सभी' : 'Shop All',
      isAccent: true,
      onClick: onShopNow,
    });

    return items;
  }, [allVariants, lang, onSelectCategory, onShopNow]);

  return (
    <div className="space-y-0 rounded-2xl bg-white border border-[#E4E5EB] overflow-hidden">
      {/* Top Circular Category Story Strip */}
      <div className="px-0.5 pt-3 pb-2.5 border-b border-[#EFEFF4] bg-white">
        <div
          className="flex items-start gap-2 sm:gap-3.5 overflow-x-auto no-scrollbar pb-0.5 sm:justify-center"
          role="navigation"
          aria-label="Store categories"
        >
          {storyCircles.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className="group flex flex-col items-center shrink-0 w-[64px] sm:w-[74px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D2B4F] rounded-xl"
            >
              <div
                className={`h-[56px] w-[56px] sm:h-[64px] sm:w-[64px] rounded-full overflow-hidden flex items-center justify-center transition-transform duration-150 group-hover:scale-[1.04] group-active:scale-[0.98] ${
                  item.isAccent
                    ? 'bg-[#1D2B4F] text-white'
                    : 'bg-[#F5EFE4] ring-1 ring-black/10'
                }`}
              >
                {item.isAccent ? (
                  <span
                    className="text-[11px] font-bold tracking-wider uppercase px-1 text-center leading-tight"
                    style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                  >
                    All
                  </span>
                ) : item.photoBlob || item.photoUrl ? (
                  <BlobImage
                    blob={item.photoBlob}
                    src={item.photoUrl}
                    maxWidth={240}
                    alt={item.label}
                    colorHex={item.colorHex}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover object-top"
                  />
                ) : (
                  <span
                    className="text-base font-bold text-[#18130F]"
                    style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                  >
                    {item.label.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>
              <span className="mt-1.5 text-[11px] font-semibold tracking-wide text-[#18130F] whitespace-nowrap truncate max-w-full">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Fashion Store Hero Poster */}
      {posterVisible ? (
        <section className="relative w-full bg-[#F5EFE4] overflow-hidden">
          {/* Responsive studio campaign photography (or admin-uploaded custom poster) */}
          <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] max-h-[520px]">
            {customImage ? (
              <img
                src={customImage}
                alt={`${brandTitle} featured poster`}
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            ) : (
              <>
                <img
                  src={fashionHeroMobile}
                  alt={`${brandTitle} featured fashion collection`}
                  referrerPolicy="no-referrer"
                  className="sm:hidden absolute inset-0 h-full w-full object-cover object-center"
                />
                <img
                  src={fashionHeroDesktop}
                  alt={`${brandTitle} featured fashion collection`}
                  referrerPolicy="no-referrer"
                  className="hidden sm:block absolute inset-0 h-full w-full object-cover object-center"
                />
              </>
            )}

            {/* Subtle champagne edge scrims purely to keep text razor-sharp at every width */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[52%] bg-gradient-to-r from-[#F5EFE4]/85 via-[#F5EFE4]/40 to-transparent sm:w-[40%]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-[42%] bg-gradient-to-l from-[#F5EFE4]/85 via-[#F5EFE4]/40 to-transparent sm:w-[36%]"
            />

            {/* Left Editorial Poster Typography */}
            <div className="absolute inset-y-0 left-0 flex flex-col justify-center px-4 sm:px-10 md:px-14 max-w-[50%] sm:max-w-[40%]">
              <p
                className="text-base sm:text-2xl md:text-3xl italic font-medium text-[#1F1A15] leading-tight"
                style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
              >
                {kickerText}
              </p>
              <h1
                className="text-xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[#14110E] leading-[1.02] text-balance"
                style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
              >
                {headlineText}
              </h1>
              <p
                className="text-2xl sm:text-4xl md:text-5xl italic font-semibold text-[#A11D2D] leading-[1.05]"
                style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
              >
                {accentText}
              </p>
              <div className="mt-3 sm:mt-5 pt-2 sm:pt-3 border-t border-[#18130F]/20 max-w-[220px]">
                <p className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-[#18130F] truncate">
                  {brandTitle}
                </p>
                <p className="mt-0.5 text-[10px] sm:text-xs text-[#4A4035] leading-snug">
                  {subtitleText}
                </p>
              </div>
            </div>

            {/* Right Framed Collection Callout & Shop Now CTA */}
            <div className="absolute inset-y-0 right-0 flex flex-col justify-center items-center px-3 sm:px-8 md:px-14 max-w-[42%] sm:max-w-[36%]">
              <div className="w-[108px] sm:w-[172px] text-center space-y-2.5 sm:space-y-4">
                <div className="border-y border-[#18130F]/45 py-1 sm:py-1.5">
                  <span className="text-[9px] sm:text-[11px] font-bold tracking-[0.16em] uppercase text-[#18130F] whitespace-nowrap">
                    {calloutLabelText}
                  </span>
                </div>

                <div className="py-0.5">
                  <div className="text-lg sm:text-3xl md:text-4xl font-bold text-[#14110E] tabular-nums leading-tight break-words">
                    {calloutValueText || allVariants.length}
                  </div>
                  <div className="mt-1 text-[10px] sm:text-xs font-medium text-[#4A4035] tracking-wide">
                    {calloutSubText}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onShopNow}
                  className="w-full min-h-[34px] sm:min-h-[42px] border-y border-[#18130F] bg-[#F5EFE4]/80 px-2 text-[10px] sm:text-xs font-bold tracking-[0.14em] uppercase text-[#14110E] hover:bg-[#14110E] hover:text-[#F5EFE4] transition-colors whitespace-nowrap"
                >
                  {buttonText}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Clean Utility Bar (Customer Actions + Owner Controls) */}
      <div className="px-3.5 sm:px-5 py-3 bg-white border-t border-[#EFEFF4] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onTrackOrder ? (
              <button
                type="button"
                onClick={onTrackOrder}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] px-3 text-xs font-semibold text-[#14161A] hover:border-[#1D2B4F] hover:text-[#1D2B4F] whitespace-nowrap transition-colors"
              >
                <Truck className="h-4 w-4 text-[#1D2B4F]" />
                <span>{lang === 'hi' ? 'ऑर्डर ट्रैक करें' : 'Track Order'}</span>
              </button>
            ) : null}
            {onAskSeller ? (
              <button
                type="button"
                onClick={onAskSeller}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-3 text-xs font-semibold text-[#1D2B4F] hover:bg-[#E0E7FF] whitespace-nowrap transition-colors"
              >
                <HelpCircle className="h-4 w-4 text-[#1D2B4F]" />
                <span>{lang === 'hi' ? 'सवाल पूछें' : 'Ask Seller'}</span>
              </button>
            ) : null}
            <PWAInstallButton variant="compact" label={t('installApp', lang, true)} />
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-[#555963] tabular-nums">
            <span>
              <strong className="text-[#14161A]">{mainGroups.length}</strong>{' '}
              {t('totalMainDesigns', lang, true)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-[#14161A]">{allVariants.length}</strong>{' '}
              {t('totalDesignNumbers', lang, true)}
            </span>
          </div>
        </div>

        {/* Owner Quick Actions & Storage Row (visible only after login) */}
        {isLoggedIn ? (
          <div className="pt-3 border-t border-[#EFEFF4] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onAddNew}
                className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-5 text-sm font-semibold text-white hover:bg-[#15203B] active:scale-[0.99] transition-all"
              >
                <Plus className="h-4.5 w-4.5" />
                <span>{t('addNewDesign', lang, true)}</span>
              </button>

              {mainGroups.length > 0 ? (
                <button
                  type="button"
                  onClick={onAddColorExisting}
                  className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-5 text-sm font-semibold text-[#14161A] hover:bg-[#F1F2F6] active:scale-[0.99] transition-all"
                >
                  <Palette className="h-4 w-4 text-[#1D2B4F]" />
                  <span>{t('addColorExisting', lang, true)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAddNew}
                  className="min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C7CAD4] bg-[#F8F8FA] px-5 text-sm font-semibold text-[#555963] hover:text-[#14161A] transition-colors"
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>{lang === 'hi' ? 'पहला डिज़ाइन जोड़ें' : 'Add Your First Design'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="font-bold text-[#14161A] tabular-nums">{mainGroups.length}</span>{' '}
                <span className="text-[#7F8594]">{t('totalMainDesigns', lang, true)}</span>
              </div>
              <div>
                <span className="font-bold text-[#14161A] tabular-nums">{allVariants.length}</span>{' '}
                <span className="text-[#7F8594]">{t('totalDesignNumbers', lang, true)}</span>
              </div>
              <div>
                <span className="font-bold text-[#14161A] tabular-nums">{totalPhotoCount}</span>{' '}
                <span className="text-[#7F8594]">{t('totalPhotos', lang, true)}</span>
              </div>
              <div>
                <span className="font-bold text-[#14161A] tabular-nums">
                  {formatBytes(totalPhotoBytes)}
                </span>{' '}
                <span className="text-[#7F8594]">{t('storageUsed', lang, true)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
