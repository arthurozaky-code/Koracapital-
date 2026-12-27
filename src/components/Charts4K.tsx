import React, { useMemo, useState } from 'react';
import { formatCompactFCFA, formatFCFA, INVESTMENT_PLANS } from '../constants/koraData';
import { FinancialTransaction, InvestmentContract } from '../types/kora';

interface EvolutionChartProps {
  contracts: InvestmentContract[];
  transactions: FinancialTransaction[];
  periodDays: 7 | 30 | 90;
  onPeriodChange: (days: 7 | 30 | 90) => void;
  is4K?: boolean;
}

export const PortfolioEvolutionChart: React.FC<EvolutionChartProps> = ({
  contracts,
  transactions,
  periodDays,
  onPeriodChange,
  is4K = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { series, totalHistoricalConfirmed, activeDailyRate } = useMemo(() => {
    const dailyRate = contracts
      .filter((c) => c.status === 'active')
      .reduce((sum, c) => sum + c.dailyGain, 0);

    const confirmedTxs = transactions
      .filter((t) => t.status === 'completed')
      .slice()
      .sort((a, b) => a.createdAtMs - b.createdAtMs);

    const DAY_MS = 86400000;
    const now = Date.now();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();

    // Reconstruct true confirmed balance history over the last `periodDays` days
    const points: Array<{ label: string; value: number; confirmedDelta: number; isToday: boolean }> = [];

    for (let offset = periodDays - 1; offset >= 0; offset--) {
      const dayEndMs = todayMs - offset * DAY_MS + (DAY_MS - 1);
      const dayDate = new Date(todayMs - offset * DAY_MS);
      const label =
        periodDays === 7
          ? dayDate.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
          : dayDate.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

      let runningBalance = 0;
      let dayNetFlow = 0;
      const dayStartMs = todayMs - offset * DAY_MS;

      for (const tx of confirmedTxs) {
        if (tx.createdAtMs > dayEndMs) break;
        const delta =
          tx.type === 'deposit' || tx.type === 'daily_gain' || tx.type === 'referral_bonus'
            ? tx.amountNet
            : -tx.amountGross;
        runningBalance += delta;
        if (tx.createdAtMs >= dayStartMs && tx.createdAtMs <= dayEndMs) {
          dayNetFlow += delta;
        }
      }

      points.push({
        label: label.charAt(0).toUpperCase() + label.slice(1),
        value: Math.max(0, Math.round(runningBalance)),
        confirmedDelta: Math.round(dayNetFlow),
        isToday: offset === 0,
      });
    }

    const currentConfirmed = points[points.length - 1]?.value ?? 0;

    return {
      series: points,
      totalHistoricalConfirmed: currentConfirmed,
      activeDailyRate: dailyRate,
    };
  }, [contracts, transactions, periodDays]);

  const width = is4K ? 960 : 720;
  const height = is4K ? 280 : 230;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 32;

  const maxVal = Math.max(...series.map((p) => p.value), 5000);
  const minVal = 0;
  const span = Math.max(maxVal - minVal, 1);

  const coords = series.map((pt, idx) => {
    const x =
      padLeft + (idx / Math.max(series.length - 1, 1)) * (width - padLeft - padRight);
    const y =
      padTop + (1 - (pt.value - minVal) / span) * (height - padTop - padBottom);
    return { ...pt, x, y };
  });

  // Smooth cubic bezier curve between historical points
  const linePath = coords
    .map((c, i) => {
      if (i === 0) return `M ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      const prev = coords[i - 1];
      const cx = ((prev.x + c.x) / 2).toFixed(2);
      return `C ${cx} ${prev.y.toFixed(2)}, ${cx} ${c.y.toFixed(2)}, ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
    })
    .join(' ');

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${(height - padBottom).toFixed(2)} L ${coords[0].x.toFixed(2)} ${(height - padBottom).toFixed(2)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minVal + t * span;
    const y = padTop + (1 - t) * (height - padTop - padBottom);
    return { val, y };
  });

  const activePoint =
    hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[coords.length - 1];

  const xLabelStep = periodDays === 7 ? 1 : periodDays === 30 ? 5 : 15;

  return (
    <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Vue d’ensemble du portefeuille
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Historique réel calculé à partir des transactions confirmées ({periodDays} jours)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#060D1C] border border-white/10 rounded-lg">
          {([7, 30, 90] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => onPeriodChange(days)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                periodDays === days
                  ? 'bg-[#172B52] text-[#E6B949] border border-[#E6B949]/30'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {days} derniers jours
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-3 pb-3 border-b border-white/10">
        <div>
          <span className="text-xs text-slate-400 block">
            {hoverIdx !== null ? `Solde confirmé · ${activePoint?.label}` : 'Solde confirmé actuel'}
          </span>
          <span className="text-2xl font-bold text-white font-mono tabular-nums tracking-tight">
            {formatFCFA(activePoint?.value ?? totalHistoricalConfirmed)}
          </span>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-right">
            <span className="text-[11px] text-slate-400 block">Rythme contrats actifs</span>
            <span className="text-sm font-semibold text-emerald-400 font-mono tabular-nums">
              {activeDailyRate > 0 ? `+${formatFCFA(activeDailyRate)} / j` : '0 FCFA / j'}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#0F62FE] text-white text-xs font-bold font-mono tabular-nums">
            {formatFCFA(activePoint?.value ?? totalHistoricalConfirmed)}
          </div>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          shapeRendering="geometricPrecision"
          className="w-full h-auto overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="koraElectricArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D7AFC" stopOpacity="0.42" />
              <stop offset="75%" stopColor="#0F4EC7" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#081124" stopOpacity="0.00" />
            </linearGradient>
            <linearGradient id="koraElectricStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="55%" stopColor="#2589FF" />
              <stop offset="100%" stopColor="#E6B949" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="1"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px] font-mono tabular-nums"
              >
                {formatCompactFCFA(tick.val)}
              </text>
            </g>
          ))}

          {areaPath && <path d={areaPath} fill="url(#koraElectricArea)" />}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="url(#koraElectricStroke)"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((pt, idx) => {
            const showLabel = idx % xLabelStep === 0 || idx === coords.length - 1;
            const isHovered = hoverIdx === idx;
            const showDot = periodDays === 7 || isHovered || idx === coords.length - 1;
            return (
              <g key={idx}>
                {showLabel && (
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-400 text-[11px]"
                  >
                    {pt.label}
                  </text>
                )}
                {isHovered && (
                  <line
                    x1={pt.x}
                    y1={padTop}
                    x2={pt.x}
                    y2={height - padBottom}
                    stroke="#E6B949"
                    strokeOpacity="0.6"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}
                {showDot && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 5.5 : 3.5}
                    fill="#FFFFFF"
                    stroke={isHovered ? '#E6B949' : '#2589FF'}
                    strokeWidth="2.5"
                  />
                )}
                <rect
                  x={pt.x - (width - padLeft - padRight) / Math.max(coords.length * 2, 2)}
                  y={padTop}
                  width={(width - padLeft - padRight) / Math.max(coords.length, 1)}
                  height={height - padTop - padBottom}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                  className="cursor-crosshair"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface CashflowChartProps {
  transactions: FinancialTransaction[];
}

export const CashflowComparisonChart: React.FC<CashflowChartProps> = ({ transactions }) => {
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);

  const buckets = useMemo(() => {
    const confirmed = transactions.filter((t) => t.status === 'completed');
    const deposits = confirmed
      .filter((t) => t.type === 'deposit')
      .reduce((s, t) => s + t.amountNet, 0);
    const gains = confirmed
      .filter((t) => t.type === 'daily_gain')
      .reduce((s, t) => s + t.amountNet, 0);
    const referrals = confirmed
      .filter((t) => t.type === 'referral_bonus')
      .reduce((s, t) => s + t.amountNet, 0);
    const investments = confirmed
      .filter((t) => t.type === 'investment')
      .reduce((s, t) => s + t.amountGross, 0);
    const withdrawals = confirmed
      .filter((t) => t.type === 'withdrawal')
      .reduce((s, t) => s + t.amountGross, 0);

    return [
      { id: 'dep', label: 'Dépôts confirmés', value: deposits, color: '#22C55E' },
      { id: 'inv', label: 'Capital placé', value: investments, color: '#E6B949' },
      { id: 'gain', label: 'Gains réalisés', value: gains, color: '#10B981' },
      { id: 'par', label: 'Parrainage', value: referrals, color: '#F97316' },
      { id: 'ret', label: 'Retraits bruts', value: withdrawals, color: '#8B5CF6' },
    ];
  }, [transactions]);

  const maxVal = Math.max(...buckets.map((b) => b.value), 5000);
  const active = buckets.find((b) => b.id === hoveredBucket);

  return (
    <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-white tracking-tight">
            Flux financiers par nature
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {active ? `${active.label} : ${formatFCFA(active.value)}` : 'Survolez une barre pour le détail confirmé en FCFA'}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {buckets.map((bucket) => {
          const widthPct = Math.max(2, Math.round((bucket.value / maxVal) * 100));
          return (
            <div
              key={bucket.id}
              onMouseEnter={() => setHoveredBucket(bucket.id)}
              onMouseLeave={() => setHoveredBucket(null)}
              className="space-y-1.5 cursor-default"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">{bucket.label}</span>
                <span className="font-mono tabular-nums font-bold text-white">
                  {formatFCFA(bucket.value)}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#060D1C] border border-white/5 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${bucket.value > 0 ? widthPct : 0}%`,
                    backgroundColor: bucket.color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface AllocationDonutProps {
  contracts: InvestmentContract[];
}

const SEGMENT_COLORS = [
  '#E6B949',
  '#2589FF',
  '#10B981',
  '#8B5CF6',
  '#F97316',
  '#38BDF8',
];

export const AssetAllocationDonut: React.FC<AllocationDonutProps> = ({ contracts }) => {
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const allocation = useMemo(() => {
    const active = contracts.filter((c) => c.status === 'active');
    const total = active.reduce((s, c) => s + c.amount, 0);

    const byPlan = INVESTMENT_PLANS.map((plan, idx) => {
      const amount = active
        .filter((c) => c.planId === plan.id)
        .reduce((s, c) => s + c.amount, 0);
      const percent = total > 0 ? (amount / total) * 100 : 0;
      return {
        planId: plan.id,
        name: plan.name,
        amount,
        percent,
        color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      };
    }).filter((item) => item.amount > 0);

    return { total, items: byPlan };
  }, [contracts]);

  const size = 188;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div>
        <h3 className="text-base font-bold text-white tracking-tight">
          Répartition du portefeuille
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Ventilation par produit actif en FCFA
        </p>
      </div>

      {allocation.items.length === 0 ? (
        <div className="py-8 text-center space-y-2.5">
          <div className="w-28 h-28 mx-auto rounded-full border-[14px] border-white/5 flex items-center justify-center">
            <span className="text-xs font-mono text-slate-400">0 %</span>
          </div>
          <p className="text-xs text-slate-400 max-w-[230px] mx-auto">
            Activez un contrat dès 3 500 FCFA pour visualiser la répartition de votre capital.
          </p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5 my-4">
          <div className="relative shrink-0">
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              shapeRendering="geometricPrecision"
              className="-rotate-90"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth={strokeWidth}
              />
              {allocation.items.map((item) => {
                const segLength = (item.percent / 100) * circumference;
                const dashArray = `${Math.max(segLength - 2, 1)} ${circumference}`;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += segLength;
                const isHighlighted = activePlanId === item.planId;
                return (
                  <circle
                    key={item.planId}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={isHighlighted ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setActivePlanId(item.planId)}
                    onMouseLeave={() => setActivePlanId(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-[11px] text-slate-400">Capital actif</span>
              <span className="text-sm font-bold text-white font-mono tabular-nums">
                {formatCompactFCFA(allocation.total)}
              </span>
              <span className="text-[10px] text-[#E6B949]">FCFA</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {allocation.items.map((item) => (
              <div
                key={item.planId}
                onMouseEnter={() => setActivePlanId(item.planId)}
                onMouseLeave={() => setActivePlanId(null)}
                className={`flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg transition-colors cursor-default ${
                  activePlanId === item.planId ? 'bg-white/10' : 'bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {item.name}
                  </span>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-white shrink-0">
                  {item.percent.toFixed(1)} %
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface SparklineProps {
  values: number[];
  strokeColor?: string;
}

export const Sparkline4K: React.FC<SparklineProps> = ({
  values,
  strokeColor = '#2589FF',
}) => {
  const safe = values.length >= 2 ? values : [0, 0, 1, 2];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const range = Math.max(max - min, 1);
  const w = 88;
  const h = 28;
  const path = safe
    .map((val, i) => {
      const x = (i / (safe.length - 1)) * w;
      const y = h - 3 - ((val - min) / range) * (h - 6);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} shapeRendering="geometricPrecision">
      <path
        d={path}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
