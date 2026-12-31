import React from 'react';
import { Images, Share2, ShoppingBag } from 'lucide-react';
import type { VariantWithDetails } from '../types/catalogue';
import { formatPrice } from '../utils/imageUtils';
import { getDisplayAltText } from '../utils/seo';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';

interface VariantCardProps {
  variant: VariantWithDetails;
  onClick: () => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  showMainCode?: boolean;
}

export const VariantCard: React.FC<VariantCardProps> = ({
  variant,
  onClick,
  onBuyNow,
  onShareProduct,
  showMainCode = true,
}) => {
  const photoCount = variant.photos.length;
  const priceText = formatPrice(variant.price ?? variant.mainDesign.price);

  return (
    <div className="group flex flex-col text-left rounded-md bg-white border border-[#E4E5EB] overflow-hidden transition-transform duration-150 hover:border-[#C7CAD4]">
      <button
        type="button"
        onClick={onClick}
        className="flex flex-1 flex-col text-left w-full active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D2B4F]"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#EFEFF3]">
          <BlobImage
            blob={variant.coverPhoto?.blob}
            alt={getDisplayAltText(variant.mainDesign, variant)}
            colorHex={variant.colorHex}
            label={variant.colorName}
            className="h-full w-full"
            imgClassName="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          {photoCount > 1 ? (
            <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
              <Images className="h-3 w-3" />
              <span>{photoCount}</span>
            </div>
          ) : null}
        </div>

        <div className={`flex flex-1 flex-col gap-1 px-2.5 pt-2 ${onBuyNow ? 'pb-1.5' : 'pb-2.5'} w-full`}>
          {/* Line 1: Clean 2-line Title (or Design No. if untitled) */}
          <div className="flex items-start justify-between gap-1.5 min-w-0">
            <span
              className={`text-[13px] leading-[1.3] text-[#555963] ${
                variant.mainDesign.title
                  ? 'font-medium line-clamp-2 break-words'
                  : 'font-mono font-semibold truncate'
              }`}
            >
              {variant.mainDesign.title ? variant.mainDesign.title : variant.designNumber}
            </span>
            {!variant.mainDesign.title && showMainCode ? (
              <span className="font-mono text-[11px] font-medium text-[#7F8594] tabular-nums shrink-0">
                {variant.mainDesign.mainDesignCode}
              </span>
            ) : null}
          </div>

          {/* Line 2: Bold Large Price (Meesho hierarchy) + Design No. */}
          {priceText ? (
            <div className="mt-auto flex items-baseline justify-between gap-2 min-w-0">
              <span className="text-[19px] font-bold leading-tight tracking-tight text-[#14161A] tabular-nums">
                {priceText}
              </span>
              {variant.mainDesign.title ? (
                <span className="font-mono text-[11px] font-semibold text-[#555963] tabular-nums truncate">
                  {variant.designNumber}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="font-mono text-[16px] font-bold leading-tight tracking-tight text-[#14161A] tabular-nums truncate">
              {variant.designNumber}
            </span>
          )}

          {/* Line 3: Color Dot + Name (+ Main ID when titled) */}
          <div className="mt-0.5 flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <ColorDot hex={variant.colorHex} size="sm" />
              <span className="text-[11px] font-medium text-[#6B7280] truncate">
                {variant.colorName}
              </span>
            </div>
            {variant.mainDesign.title && showMainCode ? (
              <span className="font-mono text-[11px] font-medium text-[#7F8594] tabular-nums shrink-0">
                {variant.mainDesign.mainDesignCode}
              </span>
            ) : null}
          </div>
        </div>
      </button>

      {onBuyNow || onShareProduct ? (
        <div className="px-2.5 pb-2.5 pt-0.5 flex items-center gap-1.5">
          {onBuyNow ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBuyNow(variant.id);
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
                onShareProduct(variant.id);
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
  );
};
