import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Share2, ShoppingBag } from 'lucide-react';
import type { LanguageMode, MainDesignWithDetails } from '../types/catalogue';
import { t } from '../utils/i18n';
import { formatPrice } from '../utils/imageUtils';
import { getDisplayAltText } from '../utils/seo';
import { BlobImage } from './BlobImage';

interface MainDesignCardProps {
  group: MainDesignWithDetails;
  lang: LanguageMode;
  onOpenGroup: () => void;
  onOpenVariant?: (variantId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
}

const MAX_VISIBLE_SWATCHES = 4;

export const MainDesignCard: React.FC<MainDesignCardProps> = ({
  group,
  lang,
  onOpenGroup,
  onBuyNow,
  onShareProduct,
}) => {
  const defaultVariant = useMemo(() => {
    if (group.coverVariantId) {
      const explicit = group.variants.find((v) => v.id === group.coverVariantId);
      if (explicit) return explicit;
    }
    return group.variants.find((v) => Boolean(v.coverPhoto?.blob)) ?? group.variants[0] ?? null;
  }, [group.coverVariantId, group.variants]);

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedVariantId(null);
  }, [group.coverVariantId]);

  const activeVariant = useMemo(() => {
    if (selectedVariantId) {
      const match = group.variants.find((v) => v.id === selectedVariantId);
      if (match) return match;
    }
    return defaultVariant;
  }, [group.variants, selectedVariantId, defaultVariant]);

  const displayNumber = activeVariant?.designNumber || group.mainDesignCode;

  // Show active color's price, or fall back to main design price / lowest variant price
  const priceText = useMemo(() => {
    const activePrice = activeVariant?.price ?? group.price;
    if (activePrice !== undefined && activePrice !== null) {
      return formatPrice(activePrice);
    }
    const priced = group.variants
      .map((v) => v.price)
      .filter((p): p is number => typeof p === 'number' && !Number.isNaN(p));
    if (priced.length > 0) {
      const min = Math.min(...priced);
      return formatPrice(min);
    }
    return null;
  }, [activeVariant?.price, group.price, group.variants]);

  const variantCount = group.variants.length;
  const visibleSwatches = group.variants.slice(0, MAX_VISIBLE_SWATCHES);
  const extraCount = variantCount - visibleSwatches.length;

  const colorLabel =
    variantCount === 1 ? t('colorCount', lang, true) : t('colorsCount', lang, true);
  const metaText = group.title ? group.title : `${variantCount} ${colorLabel}`;

  return (
    <div className="group flex flex-col text-left rounded-md bg-white border border-[#E4E5EB] overflow-hidden transition-transform duration-150 hover:border-[#C7CAD4]">
      {/* Portrait Hero Image (matches VariantCard fashion-store ratio) */}
      <button
        type="button"
        onClick={onOpenGroup}
        className="relative aspect-[3/4] w-full overflow-hidden bg-[#EFEFF3] block text-left active:opacity-95 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D2B4F]"
      >
        <BlobImage
          blob={activeVariant?.coverPhoto?.blob}
          alt={getDisplayAltText(group, activeVariant ?? undefined)}
          colorHex={activeVariant?.colorHex}
          label={activeVariant?.colorName ?? group.mainDesignCode}
          className="h-full w-full"
          imgClassName="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />

        {variantCount > 1 ? (
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
            <Layers className="h-3 w-3" />
            <span>{variantCount}</span>
          </div>
        ) : null}
      </button>

      {/* Meesho-style Stacked 2-Line Title → Bold Price Info & Interactive Swatches */}
      <div className="flex flex-1 flex-col gap-1 px-2.5 pt-2 pb-2.5">
        <button
          type="button"
          onClick={onOpenGroup}
          className="w-full flex flex-1 flex-col gap-1 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1D2B4F] rounded-sm"
        >
          {/* Line 1: Clean 2-line Title (or Design No. + Color if untitled) */}
          <span className="text-[13px] font-medium leading-[1.3] text-[#555963] line-clamp-2 break-words">
            {group.title
              ? group.title
              : activeVariant
                ? `${displayNumber} · ${activeVariant.colorName}`
                : displayNumber}
          </span>

          {/* Line 2: Bold Large Price (Meesho hierarchy) + Cover Design No. */}
          {priceText ? (
            <div className="mt-auto flex items-baseline justify-between gap-2 min-w-0">
              <span className="text-[19px] font-bold leading-tight tracking-tight text-[#14161A] tabular-nums">
                {priceText}
              </span>
              {group.title ? (
                <span className="font-mono text-[11px] font-semibold text-[#555963] tabular-nums truncate">
                  {displayNumber}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="font-mono text-[16px] font-bold leading-tight tracking-tight text-[#14161A] tabular-nums truncate">
              {displayNumber}
            </span>
          )}
        </button>

        {/* Line 3: Interactive Color Swatches + Active Color / Count */}
        <div className="mt-0.5 flex items-center justify-between gap-1.5 min-w-0">
          {visibleSwatches.length > 0 ? (
            <div className="flex items-center gap-1.5 min-w-0">
              {visibleSwatches.map((variant) => {
                const isSelected = activeVariant?.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    aria-label={`${variant.colorName} (${variant.designNumber})`}
                    title={`${variant.colorName} · ${variant.designNumber}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedVariantId(variant.id);
                    }}
                    className={`h-3.5 w-3.5 rounded-full shrink-0 transition-transform ${
                      isSelected
                        ? 'ring-[1.5px] ring-[#1D2B4F] ring-offset-1 scale-105'
                        : 'border border-black/15 hover:scale-110'
                    }`}
                    style={{ backgroundColor: variant.colorHex || '#94A3B8' }}
                  />
                );
              })}
              {extraCount > 0 ? (
                <span className="text-[10px] font-semibold text-[#7F8594] tabular-nums shrink-0 ml-0.5">
                  +{extraCount}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-[11px] text-[#7F8594]">No colors</span>
          )}

          <span className="text-[11px] font-medium text-[#6B7280] truncate shrink-0">
            {group.title
              ? activeVariant
                ? activeVariant.colorName
                : metaText
              : `${variantCount} ${colorLabel}`}
          </span>
        </div>

        {(onBuyNow || onShareProduct) && activeVariant ? (
          <div className="mt-1.5 flex items-center gap-1.5">
            {onBuyNow ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onBuyNow(activeVariant.id);
                }}
                className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-2 text-xs font-bold text-white hover:bg-[#15803D] active:scale-[0.98] transition-all"
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                <span>Buy Now</span>
              </button>
            ) : null}
            {onShareProduct ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onShareProduct(activeVariant.id);
                }}
                aria-label="Share Product"
                title="Share Product"
                className="h-[36px] w-[36px] shrink-0 inline-flex items-center justify-center rounded-lg border border-[#D4D7DF] bg-[#F8F8FA] text-[#1D2B4F] hover:bg-[#EEF2FF] active:scale-[0.98] transition-all"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
