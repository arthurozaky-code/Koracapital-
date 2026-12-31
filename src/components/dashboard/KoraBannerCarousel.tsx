import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { KORA_BANNER_IMAGES } from '../../services/newsService';
import { DashboardTab } from '../../types/kora';

interface BannerSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetTab: DashboardTab;
  image: string;
  alt: string;
}

const SLIDES: BannerSlide[] = [
  {
    id: 'vision',
    eyebrow: 'KoraCapital · Vision long terme',
    title: 'Investir aujourd’hui, bâtir votre avenir en Afrique centrale',
    subtitle:
      'Six formules structurées de 90 à 100 jours dès 3 500 FCFA, avec suivi quotidien transparent et double portefeuille séparé.',
    ctaLabel: 'Découvrir les formules',
    targetTab: 'investments',
    image: KORA_BANNER_IMAGES.vision,
    alt: 'Siège moderne KoraCapital avec vue panoramique sur la ville',
  },
  {
    id: 'cemac',
    eyebrow: 'Économie & Tourisme · Zone CEMAC',
    title: 'Actualités économiques et découvertes touristiques générées par IA',
    subtitle:
      'Explorez chaque jour des reportages sur le Cameroun, le Gabon, le Congo, le Tchad, la Centrafrique et la Guinée Équatoriale.',
    ctaLabel: 'Ouvrir Actualités IA',
    targetTab: 'news',
    image: KORA_BANNER_IMAGES.cemac,
    alt: 'Horizon urbain et portuaire moderne en Afrique centrale',
  },
  {
    id: 'community',
    eyebrow: 'Marchés & Communauté',
    title: 'Suivez les cours mondiaux en 4K et échangez avec les membres',
    subtitle:
      'Consultez les chandeliers japonais en haute résolution et partagez vos retours directement dans l’espace Communauté.',
    ctaLabel: 'Accéder au Trading 4K',
    targetTab: 'market',
    image: KORA_BANNER_IMAGES.community,
    alt: 'Membres et investisseurs KoraCapital réunis en confiance',
  },
];

interface KoraBannerCarouselProps {
  onNavigate: (tab: DashboardTab) => void;
}

export const KoraBannerCarousel: React.FC<KoraBannerCarouselProps> = ({ onNavigate }) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return undefined;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [paused, reducedMotion]);

  const goPrev = () => setIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  const goNext = () => setIndex((prev) => (prev + 1) % SLIDES.length);

  const slide = SLIDES[index];

  return (
    <section
      aria-label="Présentation de KoraCapital"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#0F172A] min-h-[210px] sm:min-h-[240px] flex items-end"
    >
      {SLIDES.map((item, i) => {
        const active = i === index;
        return (
          <div
            key={item.id}
            aria-hidden={!active}
            className={`absolute inset-0 transition-opacity duration-700 ease-out ${
              active ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {!failedSlides[item.id] && (
              <img
                src={item.image}
                alt={item.alt}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedSlides((prev) => ({ ...prev, [item.id]: true }))
                }
                className="w-full h-full object-cover object-center"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/90 via-[#0F172A]/68 to-[#0F172A]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-transparent" />
          </div>
        );
      })}

      {/* Slide Content */}
      <div className="relative z-10 w-full p-5 sm:p-7 lg:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold text-blue-200 tracking-wide">
            {slide.eyebrow}
          </p>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight leading-tight font-display">
            {slide.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-xl">
            {slide.subtitle}
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(slide.targetTab)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{slide.ctaLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {/* Navigation Controls */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 mr-1" role="tablist" aria-label="Diapositives">
              {SLIDES.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={`Afficher ${item.title}`}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    i === index
                      ? 'w-7 bg-white'
                      : 'w-2 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Diapositive précédente"
              className="w-8 h-8 rounded-lg border border-white/25 bg-[#0F172A]/60 hover:bg-[#0F172A]/85 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Diapositive suivante"
              className="w-8 h-8 rounded-lg border border-white/25 bg-[#0F172A]/60 hover:bg-[#0F172A]/85 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
