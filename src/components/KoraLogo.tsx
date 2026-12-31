import React from 'react';

interface KoraLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
  wordmarkSize?: 'sm' | 'md' | 'lg' | 'xl';
  subtitle?: string;
  centered?: boolean;
  inverted?: boolean;
}

/**
 * Official KoraCapital institutional emblem:
 * Restrained Royal Blue (#1E40AF) geometric shield with clean slate (#0F172A) depth
 * and crisp white precision KC monogram.
 */
export const KoraLogoMark: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => {
  const accentId = `kc-royal-${size}`;
  const bgId = `kc-slate-${size}`;
  const shineId = `kc-shine-${size}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Emblème KoraCapital"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="55%" stopColor="#1E40AF" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={accentId} x1="18" y1="12" x2="104" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DBEAFE" />
          <stop offset="50%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient id={shineId} x1="60" y1="14" x2="60" y2="106" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path
        d="M60 8L104 24V58C104 83.2 85.4 102.3 60 112C34.6 102.3 16 83.2 16 58V24L60 8Z"
        fill={`url(#${bgId})`}
        stroke="#1E40AF"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M60 15L97 28.5V57.5C97 78.6 81.4 95 60 103.5C38.6 95 23 78.6 23 57.5V28.5L60 15Z"
        fill={`url(#${shineId})`}
        stroke="#FFFFFF"
        strokeOpacity="0.28"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      <path
        d="M44 37L49 27L55 33L60 23L65 33L71 27L76 37H44Z"
        fill={`url(#${accentId})`}
      />
      <rect x="44" y="39.5" width="32" height="2.4" rx="1.2" fill={`url(#${accentId})`} />

      <rect x="36" y="48" width="8.5" height="39" rx="1.8" fill="#FFFFFF" />
      <path
        d="M44.5 67.5L64.5 48H74.5L54.2 67.5L75.5 87H64.5L44.5 67.5Z"
        fill={`url(#${accentId})`}
      />
      <path
        d="M84.5 55.2C81.8 52.3 77.7 50.6 73 50.6C70.7 50.6 68.5 51 66.5 51.8L70.5 57.2C71.3 56.9 72.1 56.8 73 56.8C78.8 56.8 83 61.2 83 67.5C83 73.8 78.8 78.2 73 78.2C72.1 78.2 71.2 78.1 70.4 77.8L66.4 83.2C68.4 84 70.6 84.4 73 84.4C77.8 84.4 82 82.6 84.7 79.6C87.4 76.7 89 72.4 89 67.5C89 62.5 87.3 58.2 84.5 55.2Z"
        fill="#FFFFFF"
        fillOpacity="0.96"
      />
      <path d="M56 93L60 97.5L64 93L60 89.5L56 93Z" fill={`url(#${accentId})`} />
    </svg>
  );
};

export const KoraLogo: React.FC<KoraLogoProps> = ({
  size = 40,
  className = '',
  showWordmark = true,
  wordmarkSize = 'md',
  subtitle,
  centered = false,
  inverted = false,
}) => {
  const textSizeClass =
    wordmarkSize === 'sm'
      ? 'text-base'
      : wordmarkSize === 'lg'
        ? 'text-xl'
        : wordmarkSize === 'xl'
          ? 'text-2xl'
          : 'text-lg';

  const primaryText = inverted ? 'text-white' : 'text-slate-900';
  const accentText = inverted ? 'text-blue-300' : 'text-[#1E40AF]';
  const subText = inverted ? 'text-slate-300' : 'text-slate-500';

  if (centered) {
    return (
      <div className={`flex flex-col items-center text-center gap-2 ${className}`}>
        <KoraLogoMark size={size} className="shrink-0" />
        {showWordmark && (
          <div className={`font-display font-extrabold tracking-tight whitespace-nowrap leading-none ${primaryText} ${textSizeClass}`}>
            Kora<span className={accentText}>Capital</span>
          </div>
        )}
        {subtitle && (
          <p className={`text-[11px] leading-snug ${subText}`}>{subtitle}</p>
        )}
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <KoraLogoMark size={size} className="shrink-0" />
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className={`font-display font-extrabold tracking-tight whitespace-nowrap ${primaryText} ${textSizeClass}`}>
            Kora<span className={accentText}>Capital</span>
          </span>
          {subtitle && (
            <span className={`text-[10px] font-medium mt-1 whitespace-nowrap ${subText}`}>
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
