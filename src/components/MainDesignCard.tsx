import React, { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import type { LanguageMode, MainDesignWithDetails } from '../types/catalogue';
import { t } from '../utils/i18n';
import { formatPrice } from '../utils/imageUtils';
import { BlobImage } from './BlobImage';

interface MainDesignCardProps {
  group: MainDesignWithDetails;
  lang: LanguageMode;
  onOpenGroup: () => void;
  onOpenVariant?: (variantId: string) => void;
}

const MAX_VISIBLE_SWATCHES = 4;

export const MainDesignCard: React.FC<MainDesignCardProps> = ({
  group,
  lang,
  onOpenGroup,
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
  const showMainCodeHint =
    Boolean(activeVariant?.designNumber) &&
    activeVariant!.designNumber.trim().toLowerCase() !==
      group.mainDesignCode.trim().toLowerCase();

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
          alt={`${displayNumber}${group.title ? ` - ${group.title}` : ''}`}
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

      {/* Compact Fashion-Store Info & Interactive Swatches */}
      <div className="flex flex-col gap-1 px-2.5 py-2">
        <button
          type="button"
          onClick={onOpenGroup}
          className="w-full flex items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1D2B4F] rounded-sm"
        >
          <span className="font-mono text-[15px] font-bold tracking-tight text-[#14161A] tabular-nums truncate">
            {displayNumber}
          </span>
          {priceText ? (
            <span className="font-mono text-[13px] font-bold text-[#1D2B4F] tabular-nums shrink-0">
              {priceText}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-[#7F8594] tabular-nums shrink-0">
              {variantCount} {colorLabel}
            </span>
          )}
        </button>

        <div className="flex items-center justify-between gap-1.5 min-w-0">
          {visibleSwatches.length > 0 ? (
            <div className="flex items-center gap-1 min-w-0 shrink-0">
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
            <span className="text-[12px] text-[#7F8594] truncate">
              {group.title || 'No colors'}
            </span>
          )}

          {showMainCodeHint ? (
            <span className="font-mono text-[11px] font-medium text-[#7F8594] tabular-nums truncate min-w-0 text-right">
              {group.mainDesignCode}
            </span>
          ) : priceText ? (
            <span className="text-[11px] font-medium text-[#7F8594] tabular-nums truncate min-w-0 text-right">
              {group.title ? group.title : `${variantCount} ${colorLabel}`}
            </span>
          ) : group.title ? (
            <span className="text-[11px] font-medium text-[#7F8594] truncate min-w-0 text-right">
              {group.title}
            </span>
          ) : null}
        </div>

        {activeVariant ? (
          <div className="flex items-center justify-between gap-1.5 min-w-0 text-[11px] text-[#555963] leading-tight">
            <span className="truncate font-medium">{activeVariant.colorName}</span>
            {showMainCodeHint ? (
              <span className="text-[#7F8594] truncate shrink-0">
                {group.title ? group.title : `${variantCount} ${colorLabel}`}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
