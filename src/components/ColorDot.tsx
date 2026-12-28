import React from 'react';
import { isLightHex } from '../utils/colors';

interface ColorDotProps {
  hex: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-2.5 w-2.5',
  md: 'h-3.5 w-3.5',
  lg: 'h-5 w-5',
};

export const ColorDot: React.FC<ColorDotProps> = ({ hex, size = 'md', className = '' }) => {
  const light = isLightHex(hex);
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-full ${SIZE_CLASSES[size]} ${
        light ? 'border border-[#C9CBD3]' : 'border border-black/10'
      } ${className}`}
      style={{ backgroundColor: hex || '#64748B' }}
    />
  );
};
