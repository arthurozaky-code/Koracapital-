import React, { useState } from 'react';
import { Building2 } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  sectorLabel: string;
  className?: string;
  darkFallback?: boolean;
  priority?: boolean;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  sectorLabel,
  className = '',
  darkFallback = false,
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center ${
          darkFallback
            ? 'bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#1E3A8A] text-white'
            : 'bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFC] to-[#FFFFFF] text-[#1E293B]'
        } ${className}`}
      >
        <Building2 className={`w-8 h-8 mb-2 ${darkFallback ? 'text-blue-200' : 'text-[#1E40AF]'}`} />
        <span className="text-xs font-semibold leading-snug max-w-[180px]">{sectorLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding={priority ? 'sync' : 'async'}
      className={`${className} transition-opacity duration-300 ease-out ${loaded ? 'opacity-100' : 'opacity-85'}`}
    />
  );
};
