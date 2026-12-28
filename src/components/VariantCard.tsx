import React from 'react';
import { Images } from 'lucide-react';
import type { VariantWithDetails } from '../types/catalogue';
import { formatPrice } from '../utils/imageUtils';
import { BlobImage } from './BlobImage';
import { ColorDot } from './ColorDot';

interface VariantCardProps {
  variant: VariantWithDetails;
  onClick: () => void;
  showMainCode?: boolean;
}

export const VariantCard: React.FC<VariantCardProps> = ({
  variant,
  onClick,
  showMainCode = true,
}) => {
  const photoCount = variant.photos.length;
  const priceText = formatPrice(variant.price ?? variant.mainDesign.price);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col text-left rounded-md bg-white border border-[#E4E5EB] overflow-hidden transition-transform duration-150 active:scale-[0.985] hover:border-[#C7CAD4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D2B4F]"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#EFEFF3]">
        <BlobImage
          blob={variant.coverPhoto?.blob}
          alt={`Design ${variant.designNumber} - ${variant.colorName}`}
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

      <div className="flex flex-col gap-0.5 px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[15px] font-bold tracking-tight text-[#14161A] tabular-nums truncate">
            {variant.designNumber}
          </span>
          {priceText ? (
            <span className="font-mono text-[13px] font-bold text-[#1D2B4F] tabular-nums shrink-0">
              {priceText}
            </span>
          ) : showMainCode ? (
            <span className="font-mono text-[11px] font-medium text-[#7F8594] tabular-nums shrink-0">
              {variant.mainDesign.mainDesignCode}
            </span>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <ColorDot hex={variant.colorHex} size="sm" />
            <span className="text-[13px] font-medium text-[#555963] truncate">
              {variant.colorName}
            </span>
          </div>
          {priceText && showMainCode ? (
            <span className="font-mono text-[11px] font-medium text-[#7F8594] tabular-nums shrink-0">
              {variant.mainDesign.mainDesignCode}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
};
