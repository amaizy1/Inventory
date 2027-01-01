import React from 'react';
import { Star } from 'lucide-react';
import type { ProductRatingSummary } from '../types/catalogue';

interface RatingBadgeProps {
  summary?: ProductRatingSummary | null;
  variant?: 'overlay' | 'inline';
  className?: string;
}

export const RatingBadge: React.FC<RatingBadgeProps> = ({
  summary,
  variant = 'overlay',
  className = '',
}) => {
  // Strictly truthful — never render fake or zero-count ratings
  if (!summary || summary.count <= 0) return null;

  const avgText = summary.average.toFixed(1);
  const starColor =
    summary.average >= 4
      ? 'fill-[#047857] text-[#047857]'
      : summary.average >= 3
        ? 'fill-[#D97706] text-[#D97706]'
        : 'fill-[#DC2626] text-[#DC2626]';

  if (variant === 'inline') {
    const pillBg =
      summary.average >= 4
        ? 'bg-[#047857] text-white'
        : summary.average >= 3
          ? 'bg-[#D97706] text-white'
          : 'bg-[#DC2626] text-white';
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${pillBg} ${className}`}
        aria-label={`Rated ${avgText} out of 5 from ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`}
      >
        <span>{avgText}</span>
        <Star className="h-2.5 w-2.5 fill-current" />
        <span className="opacity-90 font-medium">({summary.count})</span>
      </span>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-[2px] bg-white/92 px-1.5 py-0.5 text-[10px] font-bold text-[#14161A] backdrop-blur-xs shadow-[0_1px_2px_rgba(0,0,0,0.08)] tabular-nums ${className}`}
      aria-label={`Rated ${avgText} out of 5 from ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`}
    >
      <span>{avgText}</span>
      <Star className={`h-2.5 w-2.5 ${starColor}`} />
      <span className="h-2.5 w-px bg-[#D4D7DF]" aria-hidden="true" />
      <span className="font-semibold text-[#555963]">{summary.count}</span>
    </div>
  );
};
