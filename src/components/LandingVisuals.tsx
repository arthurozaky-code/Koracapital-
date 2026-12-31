import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, TrendingDown, TrendingUp } from 'lucide-react';
import { formatFCFA, WELCOME_BONUS_FCFA, WITHDRAWAL_FEE_RATE } from '../constants/koraData';
import { fetchMarketQuotes } from '../services/marketService';
import { InvestmentPlan, MarketQuote } from '../types/kora';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

/** Smooth scroll-triggered reveal using transform/opacity only (zero layout shift). */
export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  delayMs = 0,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      setVisible(true);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight + 120) {
      setVisible(true);
      return;
    }
    // Safety fallback so content can never remain hidden on any device or browser
    const safetyTimer = window.setTimeout(() => {
      setVisible(true);
    }, 350);

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      window.clearTimeout(safetyTimer);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          window.clearTimeout(safetyTimer);
          observer.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: '80px 0px 80px 0px' }
    );
    observer.observe(el);
    return () => {
      window.clearTimeout(safetyTimer);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`kora-reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
};

interface AnimatedCounterProps {
  value: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  format?: (val: number) => string;
  className?: string;
}

/** Smooth count-up counter triggered once visible in the viewport. */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  durationMs = 950,
  prefix = '',
  suffix = '',
  format,
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [display, setDisplay] = useState<number>(value);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
      setDisplay(value);
      return;
    }

    const startAnimation = () => {
      if (hasAnimatedRef.current) return;
      hasAnimatedRef.current = true;
      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(value * eased));
        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          setDisplay(value);
        }
      };
      requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          startAnimation();
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, durationMs]);

  const formatted = format
    ? format(display)
    : display.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

interface AnimatedYieldCurveProps {
  plan: InvestmentPlan;
  compact?: boolean;
  includeWelcomeBonusHint?: boolean;
}

/**
 * Interactive SVG wealth accumulation curve showing day 1 → day 90/100
 * cumulative returns with smooth draw animation and hover scrub tooltip.
 */
export const AnimatedYieldCurve: React.FC<AnimatedYieldCurveProps> = ({
  plan,
  compact = false,
  includeWelcomeBonusHint = false,
}) => {
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = compact ? 520 : 640;
  const height = compact ? 156 : 228;
  const padL = compact ? 10 : 14;
  const padR = compact ? 10 : 14;
  const padT = compact ? 14 : 20;
  const padB = compact ? 22 : 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { linePath, areaPath, breakEvenX, breakEvenY, breakEvenDay } = useMemo(() => {
    const steps = 20;
    const pts: Array<{ day: number; gross: number; x: number; y: number }> = [];
    const maxGross = plan.totalReturn;

    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const day = Math.round(ratio * plan.durationDays);
      const gross = Math.round(day * plan.dailyGain);
      const x = padL + ratio * plotW;
      const y = padT + plotH - (gross / maxGross) * plotH;
      pts.push({ day, gross, x, y });
    }

    const line = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const last = pts[pts.length - 1];
    const first = pts[0];
    const area = `${line} L ${last.x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${first.x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const beDay = Math.ceil(plan.amount / plan.dailyGain);
    const beRatio = Math.min(1, beDay / plan.durationDays);
    const beX = padL + beRatio * plotW;
    const beY = padT + plotH - (Math.min(beDay * plan.dailyGain, maxGross) / maxGross) * plotH;

    return {
      linePath: line,
      areaPath: area,
      breakEvenX: beX,
      breakEvenY: beY,
      breakEvenDay: beDay,
      points: pts,
    };
  }, [plan, plotW, plotH, padL, padT]);

  const capitalLineY = padT + plotH - (plan.amount / plan.totalReturn) * plotH;

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverDay(Math.max(1, Math.round(ratio * plan.durationDays)));
  };

  const activeDay = hoverDay ?? plan.durationDays;
  const activeGross = activeDay * plan.dailyGain;
  const activeNet = Math.round(activeGross * (1 - WITHDRAWAL_FEE_RATE));
  const activeRatio = activeDay / plan.durationDays;
  const activeX = padL + activeRatio * plotW;
  const activeY = padT + plotH - (activeGross / plan.totalReturn) * plotH;
  const gradId = `koraYieldGrad_${compact ? 'c' : 'f'}_${plan.id}`;

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <div>
          <span className="text-slate-500">
            Jour {activeDay} / {plan.durationDays}
          </span>
          <span className="mx-2 text-[#475569]">·</span>
          <span className="font-mono font-bold text-slate-900 tabular-nums">
            {formatFCFA(activeGross)}
          </span>
          {!compact && (
            <span className="text-slate-500 ml-2 font-mono tabular-nums">
              (net {formatFCFA(activeNet)})
            </span>
          )}
        </div>
        <span className="text-[11px] text-emerald-700 font-mono font-semibold tabular-nums shrink-0">
          Seuil capital : J{breakEvenDay}
        </span>
      </div>

      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none cursor-crosshair"
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverDay(null)}
          role="img"
          aria-label={`Courbe de rendement cumulé pour le palier ${plan.name} sur ${plan.durationDays} jours`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E40AF" stopOpacity="0.18" />
              <stop offset="70%" stopColor="#3B82F6" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal grid hairlines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const gy = padT + plotH * (1 - frac);
            return (
              <line
                key={frac}
                x1={padL}
                y1={gy}
                x2={padL + plotW}
                y2={gy}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
            );
          })}

          {/* Capital invested reference line */}
          <line
            x1={padL}
            y1={capitalLineY}
            x2={padL + plotW}
            y2={capitalLineY}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x={padL + 4}
            y={Math.max(padT + 10, capitalLineY - 5)}
            fill="#475569"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            Capital {formatFCFA(plan.amount)}
          </text>

          {/* Area fill */}
          <path key={`area_${plan.id}`} d={areaPath} fill={`url(#${gradId})`} className="animate-kora-area" />

          {/* Main animated cumulative curve */}
          <path
            key={`line_${plan.id}`}
            d={linePath}
            fill="none"
            stroke="#1E40AF"
            strokeWidth={compact ? 2.4 : 2.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-kora-draw"
          />

          {/* Break-even marker */}
          <circle
            cx={breakEvenX}
            cy={breakEvenY}
            r={compact ? 3.5 : 4}
            fill="#15803D"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />

          {/* Active hover cursor line & dot */}
          <line
            x1={activeX}
            y1={padT}
            x2={activeX}
            y2={padT + plotH}
            stroke="rgba(30,64,175,0.35)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={activeX}
            cy={activeY}
            r={compact ? 4.5 : 5.5}
            fill="#1E40AF"
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* X-axis clean labels */}
          <text x={padL} y={height - 6} fill="#64748B" fontSize="10" fontFamily="JetBrains Mono, monospace">
            J1
          </text>
          <text
            x={padL + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            fill="#64748B"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            J{Math.round(plan.durationDays / 2)}
          </text>
          <text
            x={padL + plotW}
            y={height - 6}
            textAnchor="end"
            fill="#1E40AF"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            J{plan.durationDays}
          </text>

        </svg>
      </div>

      {includeWelcomeBonusHint && (
        <p className="text-[11px] text-emerald-700 leading-relaxed">
          Offre 1er dépôt : <strong className="font-mono">+{formatFCFA(WELCOME_BONUS_FCFA)}</strong> ajoutés automatiquement à votre Portefeuille Dépôt dès validation d’un 1er dépôt de 3 500 FCFA ou plus (bonus verrouillé pour investir).
        </p>
      )}
    </div>
  );
};

/** Real live market quotes ticker consuming /api/market/quotes (gracefully hidden if offline). */
export const LiveMarketTicker: React.FC = () => {
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);

  useEffect(() => {
    let active = true;
    void fetchMarketQuotes()
      .then((res) => {
        if (active && Array.isArray(res.quotes) && res.quotes.length > 0) {
          setQuotes(res.quotes);
        }
      })
      .catch(() => {
        // Silently omit ticker when market API is temporarily unreachable (zero fake data)
      });
    return () => {
      active = false;
    };
  }, []);

  if (quotes.length === 0) return null;

  const items = [...quotes, ...quotes];

  return (
    <div
      className="kora-ticker-wrap border-y border-slate-200 bg-[#F8FAFC] overflow-hidden py-2.5"
      aria-label="Cours des marchés mondiaux en direct"
    >
      <div className="animate-kora-ticker items-center gap-8 px-4">
        {items.map((q, idx) => {
          const isUp = q.changePercent >= 0;
          return (
            <div
              key={`${q.symbol}_${idx}`}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-xs"
            >
              <span className="font-semibold text-slate-700">{q.name}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {q.price.toLocaleString('fr-FR', {
                  minimumFractionDigits: q.price < 10 ? 4 : 2,
                  maximumFractionDigits: q.price < 10 ? 4 : 2,
                })}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-medium ${
                  isUp ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {isUp ? (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                )}
                {isUp ? '+' : ''}
                {q.changePercent.toFixed(2)} %
              </span>
              <span className="text-[#475569] pl-3" aria-hidden="true">
                |
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

interface FAQAccordionProps {
  items: FAQItem[];
}

/** Accessible, smooth FAQ accordion addressing investor objections. */
export const FAQAccordion: React.FC<FAQAccordionProps> = ({ items }) => {
  const [openId, setOpenId] = useState<string>(items[0]?.id || '');

  return (
    <div className="divide-y divide-slate-200 border-y border-slate-200">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              onClick={() => setOpenId(isOpen ? '' : item.id)}
              aria-expanded={isOpen}
              className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
            >
              <span className="text-sm sm:text-base font-semibold text-slate-900 group-hover:text-[#1E40AF] transition-colors">
                {item.question}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-[#1E40AF]' : ''
                }`}
              />
            </button>
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                isOpen ? 'grid-rows-[1fr] opacity-100 pb-5' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
