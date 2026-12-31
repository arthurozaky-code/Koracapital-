import React, { useState } from 'react';
import { Building2 } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  sectorLabel: string;
  className?: string;
  darkFallback?: boolean;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  sectorLabel,
  className = '',
  darkFallback = true,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center ${
          darkFallback
            ? 'bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950/60 text-[#1E293B]'
            : 'bg-gradient-to-br from-slate-100 via-slate-50 to-amber-50 text-slate-700'
        } ${className}`}
      >
        <Building2 className="w-8 h-8 text-amber-500 mb-2" />
        <span className="text-xs font-medium leading-snug max-w-[180px]">{sectorLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
};
