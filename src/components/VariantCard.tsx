import React from 'react';
import { Images, Share2, ShoppingBag } from 'lucide-react';
import type { ProductRatingSummary, VariantWithDetails } from '../types/catalogue';
import { formatPrice } from '../utils/imageUtils';
import { getDisplayAltText } from '../utils/seo';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';
import { RatingBadge } from './RatingBadge';

interface VariantCardProps {
  variant: VariantWithDetails;
  ratingSummary?: ProductRatingSummary | null;
  onClick: () => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  showMainCode?: boolean;
}

export const VariantCard: React.FC<VariantCardProps> = ({
  variant,
  ratingSummary,
  onClick,
  onBuyNow,
  onShareProduct,
  showMainCode = true,
}) => {
  const photoCount = variant.photos.length;
  const priceText = formatPrice(variant.price ?? variant.mainDesign.price);
  const topLabel = variant.mainDesign.category?.trim() || variant.mainDesign.mainDesignCode || variant.designNumber;
  const titleLine = variant.mainDesign.title?.trim() || `${variant.colorName} · ${variant.designNumber}`;
  const showRightCode =
    showMainCode && Boolean(variant.designNumber) && topLabel.toLowerCase() !== variant.designNumber.toLowerCase();

  return (
    <div className="group flex flex-col text-left rounded-[2px] bg-white border border-[#ECEEF2] overflow-hidden transition-colors duration-150 hover:border-[#D4D7DF]">
      <button
        type="button"
        onClick={onClick}
        className="flex flex-1 flex-col text-left w-full active:opacity-95 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1D2B4F]"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F2F2F5]">
          <BlobImage
            blob={variant.coverPhoto?.blob}
            src={variant.coverPhoto?.imageUrl}
            maxWidth={800}
            alt={getDisplayAltText(variant.mainDesign, variant)}
            colorHex={variant.colorHex}
            label={variant.colorName}
            className="h-full w-full"
            imgClassName="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          {ratingSummary && ratingSummary.count > 0 ? (
            <RatingBadge
              summary={ratingSummary}
              variant="overlay"
              className="absolute bottom-1.5 left-1.5"
            />
          ) : null}
          {photoCount > 1 ? (
            <div className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 rounded-[2px] bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#14161A] backdrop-blur-xs tabular-nums">
              <Images className="h-2.5 w-2.5" />
              <span>{photoCount}</span>
            </div>
          ) : null}
        </div>

        <div className={`flex flex-1 flex-col gap-0.5 px-2 pt-2 ${onBuyNow || onShareProduct ? 'pb-1.5' : 'pb-2'} w-full`}>
          {/* Line 1: Small Bold Uppercase Label (Category / Design Code) + Print No. */}
          <div className="flex items-baseline justify-between gap-1.5 min-w-0">
            <span className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-[0.04em] leading-tight text-[#14161A] truncate">
              {topLabel}
            </span>
            {showRightCode ? (
              <span className="font-mono text-[10px] font-medium text-[#8C919E] tabular-nums shrink-0">
                {variant.designNumber}
              </span>
            ) : null}
          </div>

          {/* Line 2: Compact Single-Line Muted Title */}
          <span className="text-[11px] font-normal leading-[1.3] text-[#6B7280] truncate">
            {titleLine}
          </span>

          {/* Line 3: Compact Price + Subtle Color Dot */}
          <div className="mt-1 flex items-center justify-between gap-1.5 min-w-0">
            {priceText ? (
              <span className="text-[12.5px] sm:text-[13px] font-semibold leading-tight tracking-tight text-[#14161A] tabular-nums shrink-0">
                {priceText}
              </span>
            ) : (
              <span className="font-mono text-[11px] font-semibold leading-tight text-[#14161A] tabular-nums truncate">
                {variant.designNumber}
              </span>
            )}

            <div className="flex items-center gap-1 min-w-0">
              <ColorDot hex={variant.colorHex} size="sm" />
              <span className="text-[10px] font-normal text-[#7F8594] truncate">
                {variant.colorName}
              </span>
            </div>
          </div>
        </div>
      </button>

      {onBuyNow || onShareProduct ? (
        <div className="px-2 pb-2 pt-0.5 flex items-center gap-1.5">
          {onBuyNow ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBuyNow(variant.id);
              }}
              className="flex-1 min-h-[30px] inline-flex items-center justify-center gap-1 rounded-md bg-[#16A34A] px-2 text-[11px] font-semibold text-white hover:bg-[#15803D] active:scale-[0.98] transition-all"
            >
              <ShoppingBag className="h-3 w-3 shrink-0" />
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
              className="h-[30px] w-[30px] shrink-0 inline-flex items-center justify-center rounded-md border border-[#E4E5EB] bg-[#F8F8FA] text-[#1D2B4F] hover:bg-[#EEF2FF] active:scale-[0.98] transition-all"
            >
              <Share2 className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
