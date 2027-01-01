import React from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import type { ProductRatingSummary, VariantWithDetails } from '../types/catalogue';
import { VariantCard } from './VariantCard';

interface SuggestedProductsSectionProps {
  title: string;
  subtitle?: string;
  variants: VariantWithDetails[];
  ratingSummaries?: Record<string, ProductRatingSummary>;
  onOpenVariant: (variantId: string) => void;
  onBuyNow?: (variantId: string) => void;
  onShareProduct?: (variantId: string) => void;
  onViewAll?: () => void;
  viewAllLabel?: string;
  layout?: 'grid' | 'compact-grid';
}

export const SuggestedProductsSection: React.FC<SuggestedProductsSectionProps> = ({
  title,
  subtitle,
  variants,
  ratingSummaries,
  onOpenVariant,
  onBuyNow,
  onShareProduct,
  onViewAll,
  viewAllLabel = 'View All',
  layout = 'grid',
}) => {
  if (variants.length === 0) return null;

  const gridCols =
    layout === 'compact-grid'
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-0.5'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-0.5';

  return (
    <section className="space-y-2.5 pt-2">
      <div className="flex items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#14161A] flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#D97706] shrink-0" />
            <span className="truncate">{title}</span>
          </h3>
          {subtitle ? (
            <p className="mt-0.5 text-[11px] text-[#7F8594] truncate">{subtitle}</p>
          ) : null}
        </div>
        {onViewAll ? (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#1D2B4F] hover:underline whitespace-nowrap shrink-0"
          >
            <span>{viewAllLabel}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className={`grid ${gridCols}`}>
        {variants.map((item) => (
          <VariantCard
            key={item.id}
            variant={item}
            ratingSummary={ratingSummaries?.[item.mainDesignId]}
            onClick={() => onOpenVariant(item.id)}
            onBuyNow={onBuyNow}
            onShareProduct={onShareProduct}
          />
        ))}
      </div>
    </section>
  );
};
