import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  MapPin,
  Newspaper,
  X,
} from 'lucide-react';
import { getCountryByCode } from '../../constants/koraData';
import { fetchLatestNews, NEWS_IMAGE_MAP } from '../../services/newsService';
import { NewsArticle, NewsCategory } from '../../types/kora';

interface NewsSectionProps {
  onNotify?: (type: 'success' | 'error', text: string) => void;
}

export const NewsSection: React.FC<NewsSectionProps> = () => {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | NewsCategory>('all');
  const [loading, setLoading] = useState(true);
  const [autoPreparing, setAutoPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const pollTimerRef = useRef<number | null>(null);
  const pollAttemptsRef = useRef(0);

  const loadExisting = useCallback(async (isPoll = false) => {
    if (!isPoll) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await fetchLatestNews();
      setArticles(res.articles);
      setGeneratedAt(res.generatedAt);
      const isPreparing = Boolean(res.generating && res.articles.length === 0);
      setAutoPreparing(isPreparing);

      if (isPreparing && pollAttemptsRef.current < 8) {
        pollAttemptsRef.current += 1;
        if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = window.setTimeout(() => {
          void loadExisting(true);
        }, 5000);
      } else {
        pollAttemptsRef.current = 0;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les actualités.');
      setAutoPreparing(false);
    } finally {
      if (!isPoll) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExisting(false);
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [loadExisting]);

  const filtered = useMemo(() => {
    if (filter === 'all') return articles;
    return articles.filter((a) => a.category === filter);
  }, [articles, filter]);

  const heroImage = NEWS_IMAGE_MAP.kribi;

  return (
    <div className="space-y-6">
      {/* Pure Reader Editorial Header (Zero generation buttons for users) */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#0F172A] min-h-[176px] flex items-end">
        <img
          src={heroImage}
          alt="Actualités et tourisme en zone CEMAC"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/92 via-[#0F172A]/75 to-[#0F172A]/30" />

        <div className="relative z-10 w-full p-6 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-semibold text-blue-200">
              KoraCapital Magazine · Économie &amp; Tourisme CEMAC
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight font-display">
              Actualités &amp; Découvertes régionales
            </h2>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              Édition publiée automatiquement : actualités économiques de la zone CEMAC et destinations touristiques au Cameroun, au Gabon, au Congo, au Tchad, en Centrafrique et en Guinée Équatoriale.
            </p>
          </div>
          {generatedAt && (
            <p className="text-[11px] text-slate-200 font-mono whitespace-nowrap shrink-0">
              Édition du{' '}
              {new Date(generatedAt).toLocaleString('fr-FR', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          )}
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: `Tout (${articles.length})` },
              {
                id: 'economie_cemac',
                label: `Économie CEMAC (${articles.filter((a) => a.category === 'economie_cemac').length})`,
              },
              {
                id: 'tourisme',
                label: `Tourisme (${articles.filter((a) => a.category === 'tourisme').length})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-[#1E40AF] text-white'
                  : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
          Publication automatique · Lecture seule
        </p>
      </div>

      {/* Honest Error Notice */}
      {error && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start gap-3 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Actualités momentanément indisponibles</p>
            <p className="text-amber-800/85 leading-relaxed">{error}</p>
          </div>
        </div>
      )}

      {/* Loading / Auto-preparing Skeleton */}
      {loading || autoPreparing ? (
        <div className="space-y-4">
          {autoPreparing && (
            <p className="text-xs text-[#1E40AF] font-medium">
              La prochaine édition automatique est en cours de préparation. Les articles s’afficheront ici dès leur publication.
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] overflow-hidden"
              >
                <div className="aspect-[4/3] bg-[#F8FAFC] animate-pulse" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-1/2 rounded bg-[#F1F5F9] animate-pulse" />
                  <div className="h-5 w-4/5 rounded bg-[#F1F5F9] animate-pulse" />
                  <div className="h-3 w-full rounded bg-[#F8FAFC] animate-pulse" />
                  <div className="h-3 w-3/4 rounded bg-[#F8FAFC] animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center mx-auto text-[#1E40AF]">
            <Newspaper className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#0F172A]">
            {articles.length === 0
              ? 'Prochaine édition en préparation automatique'
              : 'Aucun article dans cette catégorie'}
          </h3>
          <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
            {articles.length === 0
              ? 'Les nouvelles éditions économiques et touristiques CEMAC sont publiées automatiquement. Revenez d’ici quelques instants.'
              : 'Sélectionnez une autre rubrique pour consulter les articles disponibles.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((article) => {
            const country = getCountryByCode(article.countryCode);
            const imgSrc = NEWS_IMAGE_MAP[article.imageKey] || NEWS_IMAGE_MAP.cemac;
            const isTourism = article.category === 'tourisme';
            return (
              <article
                key={article.id}
                onClick={() => setSelectedArticle(article)}
                className="group rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] hover:border-[#BFDBFE] overflow-hidden flex flex-col transition-colors cursor-pointer"
              >
                <div className="relative aspect-[4/3] bg-[#FFFFFF] overflow-hidden">
                  {!failedImages[article.id] && (
                    <img
                      src={imgSrc}
                      alt={article.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [article.id]: true }))
                      }
                      className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-transparent" />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#64748B]">
                      <span className={isTourism ? 'text-emerald-700' : 'text-[#1E40AF]'}>
                        {isTourism ? 'Tourisme & Découverte' : 'Économie CEMAC'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{country.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.readTime}</span>
                    </div>

                    <h3 className="text-base font-bold text-[#0F172A] leading-snug group-hover:text-[#1E40AF] transition-colors">
                      {article.title}
                    </h3>

                    <p className="text-xs text-[#475569] leading-relaxed line-clamp-3">
                      {article.summary}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      {isTourism ? (
                        <Compass className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <MapPin className="w-3.5 h-3.5 text-[#1E40AF] shrink-0" />
                      )}
                      <span className="truncate">{article.location}</span>
                    </span>
                    <span className="font-semibold text-[#1E40AF] shrink-0 ml-2">
                      Lire l’article
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Article Reader Modal */}
      {selectedArticle && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedArticle(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0]"
          >
            <div className="relative aspect-[16/9] bg-[#FFFFFF] overflow-hidden">
              <img
                src={NEWS_IMAGE_MAP[selectedArticle.imageKey] || NEWS_IMAGE_MAP.cemac}
                alt={selectedArticle.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-black/30" />
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                aria-label="Fermer l’article"
                className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-[#F8FAFC]/95 border border-[#CBD5E1] text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <span
                  className={
                    selectedArticle.category === 'tourisme'
                      ? 'text-emerald-700 font-semibold'
                      : 'text-[#1E40AF] font-semibold'
                  }
                >
                  {selectedArticle.category === 'tourisme'
                    ? 'Tourisme & Découverte'
                    : 'Économie CEMAC'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{selectedArticle.location}</span>
                <span aria-hidden="true">·</span>
                <span>Lecture {selectedArticle.readTime}</span>
              </div>

              <h3 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] leading-tight font-display">
                {selectedArticle.title}
              </h3>

              <p className="text-sm font-medium text-[#1E293B] leading-relaxed">
                {selectedArticle.summary}
              </p>

              <div className="pt-3 border-t border-[#E2E8F0] space-y-3 text-sm text-[#475569] leading-relaxed">
                {selectedArticle.body
                  .split(/\n{2,}/)
                  .filter(Boolean)
                  .map((paragraph, idx) => (
                    <p key={idx}>{paragraph.trim()}</p>
                  ))}
              </div>

              <p className="pt-4 border-t border-[#E2E8F0] text-[11px] text-[#64748B]">
                Contenu éditorial publié automatiquement à titre informatif et touristique (ne constitue pas un conseil financier).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
