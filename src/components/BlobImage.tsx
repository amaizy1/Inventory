import React from 'react';
import { Shirt } from 'lucide-react';
import { useBlobUrl } from '../hooks/useBlobUrl';
import { getCloudinaryDeliveryUrl, isSafeCloudinaryUrl } from '../utils/cloudinary';

interface BlobImageProps {
  blob: Blob | null | undefined;
  src?: string | null;
  maxWidth?: number;
  alt: string;
  colorHex?: string;
  className?: string;
  imgClassName?: string;
  label?: string;
}

export const BlobImage: React.FC<BlobImageProps> = ({
  blob,
  src,
  maxWidth,
  alt,
  colorHex = '#E4E5EB',
  className = '',
  imgClassName = 'h-full w-full object-cover',
  label,
}) => {
  const optimizedSrc = isSafeCloudinaryUrl(src)
    ? getCloudinaryDeliveryUrl(src, maxWidth)
    : undefined;
  const url = useBlobUrl(blob, optimizedSrc);

  if (!url) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center bg-[#F1F2F6] text-[#7F8594] ${className}`}
        style={{
          backgroundImage: `linear-gradient(145deg, ${colorHex}18 0%, #F1F2F6 65%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <Shirt className="h-8 w-8 stroke-[1.5] text-[#8A8F9B]" />
        {label ? (
          <span className="mt-1.5 px-2 text-center text-[11px] font-medium text-[#555963] truncate max-w-full">
            {label}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#EFEFF3] ${className}`}>
      <img
        src={url}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={imgClassName}
      />
    </div>
  );
};
