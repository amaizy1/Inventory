import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingDisplayProps {
  rating: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<StarRatingDisplayProps['size']>, string> = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
};

export const StarRatingDisplay: React.FC<StarRatingDisplayProps> = ({
  rating,
  size = 'sm',
  className = '',
}) => {
  const iconCls = SIZE_CLASSES[size];
  const rounded = Math.round(rating);

  return (
    <div
      className={`inline-flex items-center gap-0.5 ${className}`}
      aria-label={`${rating.toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((value) => {
        const filled = value <= rounded;
        return (
          <Star
            key={value}
            className={`${iconCls} ${
              filled
                ? 'fill-[#F59E0B] text-[#F59E0B]'
                : 'fill-[#E5E7EB] text-[#D1D5DB]'
            }`}
          />
        );
      })}
    </div>
  );
};

interface StarRatingInputProps {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
  hi?: boolean;
}

const STAR_LABELS_EN = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
const STAR_LABELS_HI = ['', 'खराब', 'ठीक', 'अच्छा', 'बहुत अच्छा', 'शानदार'];

export const StarRatingInput: React.FC<StarRatingInputProps> = ({
  value,
  onChange,
  disabled = false,
  hi = false,
}) => {
  const [hover, setHover] = useState(0);
  const display = hover || value;
  const labels = hi ? STAR_LABELS_HI : STAR_LABELS_EN;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className="inline-flex items-center gap-1"
        role="radiogroup"
        aria-label={hi ? 'रेटिंग चुनें' : 'Select star rating'}
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= display;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} ${star === 1 ? 'star' : 'stars'}${labels[star] ? ` - ${labels[star]}` : ''}`}
              disabled={disabled}
              onMouseEnter={() => setHover(star)}
              onClick={() => onChange(star)}
              className="flex h-10 w-10 items-center justify-center rounded-xl transition-transform active:scale-90 hover:bg-[#FFFBEB] focus-visible:outline-2 focus-visible:outline-[#1D2B4F] disabled:opacity-50"
            >
              <Star
                className={`h-7 w-7 transition-colors ${
                  active
                    ? 'fill-[#F59E0B] text-[#F59E0B]'
                    : 'fill-transparent text-[#CBD5E1]'
                }`}
              />
            </button>
          );
        })}
      </div>
      {display >= 1 && display <= 5 ? (
        <span className="text-xs font-semibold text-[#B45309] tabular-nums">
          {display}/5 · {labels[display]}
        </span>
      ) : (
        <span className="text-xs text-[#7F8594]">
          {hi ? 'स्टार पर टैप करें' : 'Tap a star to rate'}
        </span>
      )}
    </div>
  );
};
