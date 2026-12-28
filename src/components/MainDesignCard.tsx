import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { LanguageMode, MainDesignWithDetails } from '../types/catalogue';
import { t } from '../utils/i18n';
import { formatPrice, formatShortDate } from '../utils/imageUtils';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';

interface MainDesignCardProps {
  group: MainDesignWithDetails;
  lang: LanguageMode;
  onOpenGroup: () => void;
  onOpenVariant: (variantId: string) => void;
}

export const MainDesignCard: React.FC<MainDesignCardProps> = ({
  group,
  lang,
  onOpenGroup,
  onOpenVariant,
}) => {
  const colorLabel =
    group.variants.length === 1 ? t('colorCount', lang, true) : t('colorsCount', lang, true);
  const photoLabel =
    group.totalPhotos === 1 ? t('photoLabel', lang, true) : t('photosLabel', lang, true);
  const mainPriceText = formatPrice(group.price);

  return (
    <div className="rounded-md bg-white border border-[#E4E5EB] overflow-hidden">
      <button
        type="button"
        onClick={onOpenGroup}
        className="w-full flex items-center justify-between gap-2 px-3 py-3 text-left hover:bg-[#FAFBFD] active:bg-[#F3F4F8] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D2B4F]"
      >
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="font-mono text-base font-bold tracking-tight text-[#14161A] tabular-nums shrink-0">
              {group.mainDesignCode}
            </h3>
            {mainPriceText ? (
              <span className="font-mono text-sm font-bold text-[#1D2B4F] tabular-nums shrink-0">
                {mainPriceText}
              </span>
            ) : null}
            {group.title ? (
              <span className="text-sm font-medium text-[#555963] truncate">
                {group.title}
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7F8594] tabular-nums">
            <span>
              {group.variants.length} {colorLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {group.totalPhotos} {photoLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatShortDate(group.createdAt)}</span>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-[#8A8F9B] shrink-0" />
      </button>

      {group.variants.length > 0 ? (
        <div className="px-0.5 pb-1 flex gap-0.5 overflow-x-auto no-scrollbar">
          {group.variants.map((variant) => {
            const vPrice = formatPrice(variant.price ?? group.price);
            return (
              <button
                key={variant.id}
                type="button"
                onClick={() => onOpenVariant(variant.id)}
                className="group shrink-0 w-[108px] flex flex-col text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D2B4F] rounded-lg"
              >
                <div className="aspect-[3/4] w-full rounded-lg overflow-hidden bg-[#EFEFF3] border border-[#E9EAEF]">
                  <BlobImage
                    blob={variant.coverPhoto?.blob}
                    alt={`${group.mainDesignCode} ${variant.designNumber} ${variant.colorName}`}
                    colorHex={variant.colorHex}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="mt-1 px-0.5 flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-[#14161A] tabular-nums truncate">
                    {variant.designNumber}
                  </span>
                  <ColorDot hex={variant.colorHex} size="sm" />
                </div>
                <div className="px-0.5 flex items-center justify-between gap-1">
                  <span className="text-[11px] text-[#555963] truncate leading-tight">
                    {variant.colorName}
                  </span>
                  {vPrice ? (
                    <span className="font-mono text-[11px] font-semibold text-[#1D2B4F] tabular-nums shrink-0">
                      {vPrice}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
