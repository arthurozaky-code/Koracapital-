import React, { useCallback, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { formatCompactFCFA, formatFCFA } from '../constants/koraData';
import { useProductCatalog } from '../hooks/useProductCatalog';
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

  const firstVal = series[0]?.value ?? 0;
  const lastVal = series[series.length - 1]?.value ?? 0;
  const periodDelta = lastVal - firstVal;
  const periodDeltaPct = firstVal > 0 ? (periodDelta / firstVal) * 100 : null;

  const handleExportSeriesCsv = useCallback(() => {
    const safeCell = (v: string | number) => {
      const s = String(v);
      const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${neutralized.replaceAll('"', '""')}"`;
    };
    const header = ['Date', 'Solde_Confirme_FCFA', 'Flux_Net_Jour_FCFA'].join(',');
    const rows = series.map((p) => [safeCell(p.label), safeCell(p.value), safeCell(p.confirmedDelta)].join(','));
    const blob = new Blob([`\uFEFF${header}\n${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koracapital-evolution-${periodDays}j.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [series, periodDays]);

  const xLabelStep = periodDays === 7 ? 1 : periodDays === 30 ? 5 : 15;

  return (
    <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
              Vue d’ensemble du portefeuille
            </h3>
            <p className="text-xs text-[#475569] mt-0.5">
              Historique réel calculé à partir des transactions confirmées ({periodDays} jours)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => onPeriodChange(days)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  periodDays === days
                    ? 'bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]'
                    : 'text-[#475569] hover:text-[#0F172A] border border-transparent'
                }`}
              >
                {days} jours
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportSeriesCsv}
            title="Exporter l'historique CSV"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] hover:bg-[#F8FAFC] text-[#334155] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#1E40AF]" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-3 pb-3 border-b border-[#E2E8F0]">
        <div>
          <span className="text-xs text-[#475569] block">
            {hoverIdx !== null ? `Solde confirmé · ${activePoint?.label}` : 'Solde confirmé actuel'}
          </span>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-2xl font-bold text-[#0F172A] font-mono tabular-nums tracking-tight">
              {formatFCFA(activePoint?.value ?? totalHistoricalConfirmed)}
            </span>
            <span
              className={`text-xs font-semibold font-mono tabular-nums ${
                periodDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {periodDelta >= 0 ? '+' : ''}
              {formatFCFA(periodDelta)}
              {periodDeltaPct !== null ? ` (${periodDeltaPct >= 0 ? '+' : ''}${periodDeltaPct.toFixed(1)} %)` : ''}
              {' '}sur {periodDays} j
            </span>
          </div>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-right">
            <span className="text-[11px] text-[#475569] block">Rythme contrats actifs</span>
            <span className="text-sm font-semibold text-[#15803D] font-mono tabular-nums">
              {activeDailyRate > 0 ? `+${formatFCFA(activeDailyRate)} / j` : '0 FCFA / j'}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-bold font-mono tabular-nums">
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
              <stop offset="0%" stopColor="#1E40AF" stopOpacity="0.16" />
              <stop offset="75%" stopColor="#3B82F6" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.00" />
            </linearGradient>
            <linearGradient id="koraElectricStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1E40AF" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke={idx === 0 ? '#CBD5E1' : '#E2E8F0'}
                strokeWidth="1"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 10}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-[#334155] text-[11px] font-semibold font-mono tabular-nums"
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
              strokeWidth="3"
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
                    className="fill-[#334155] text-[11px] font-medium"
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
                    stroke="#1E40AF"
                    strokeOpacity="0.45"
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
                    stroke={isHovered ? '#1D4ED8' : '#1E40AF'}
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
          {hoverIdx !== null && coords[hoverIdx] && (() => {
            const pt = coords[hoverIdx];
            const tipW = 166;
            const tipH = 54;
            const tx = pt.x + 12 + tipW > width - padRight ? Math.max(padLeft + 4, pt.x - tipW - 12) : pt.x + 12;
            const ty = Math.max(padTop, Math.min(height - padBottom - tipH - 4, pt.y - tipH / 2));
            return (
              <g pointerEvents="none">
                <rect
                  x={tx}
                  y={ty}
                  width={tipW}
                  height={tipH}
                  rx="8"
                  fill="#0F172A"
                  opacity="0.96"
                />
                <text x={tx + 10} y={ty + 17} fill="#93C5FD" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                  {pt.label}
                </text>
                <text x={tx + 10} y={ty + 33} fill="#FFFFFF" fontSize="11.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  {formatFCFA(pt.value)}
                </text>
                <text
                  x={tx + 10}
                  y={ty + 46}
                  fill={pt.confirmedDelta >= 0 ? '#6EE7B7' : '#FDA4AF'}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Flux jour : {pt.confirmedDelta >= 0 ? '+' : ''}
                  {formatFCFA(pt.confirmedDelta)}
                </text>
              </g>
            );
          })()}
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
      { id: 'dep', label: 'Dépôts confirmés', value: deposits, color: '#15803D' },
      { id: 'inv', label: 'Capital placé', value: investments, color: '#1E40AF' },
      { id: 'gain', label: 'Gains réalisés', value: gains, color: '#10B981' },
      { id: 'par', label: 'Parrainage', value: referrals, color: '#0369A1' },
      { id: 'ret', label: 'Retraits bruts', value: withdrawals, color: '#64748B' },
    ];
  }, [transactions]);

  const maxVal = Math.max(...buckets.map((b) => b.value), 5000);
  const active = buckets.find((b) => b.id === hoveredBucket);

  return (
    <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
            Flux financiers par nature
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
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
                <span className="font-medium text-[#475569]">{bucket.label}</span>
                <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                  {formatFCFA(bucket.value)}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded-full overflow-hidden">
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
  '#1E40AF',
  '#3B82F6',
  '#15803D',
  '#0284C7',
  '#475569',
  '#64748B',
];

export const AssetAllocationDonut: React.FC<AllocationDonutProps> = ({ contracts }) => {
  const { allProducts } = useProductCatalog();
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const allocation = useMemo(() => {
    const active = contracts.filter((c) => c.status === 'active');
    const total = active.reduce((s, c) => s + c.amount, 0);

    const knownIds = new Set(allProducts.map((p) => p.id));
    const byPlan = allProducts.map((plan, idx) => {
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

    // Include any historical contracts whose planId is no longer in the catalog
    const extraGroups = new Map<string, { name: string; amount: number }>();
    for (const c of active) {
      if (knownIds.has(c.planId)) continue;
      const prev = extraGroups.get(c.planId);
      extraGroups.set(c.planId, {
        name: prev?.name || c.planName || c.planId,
        amount: (prev?.amount || 0) + c.amount,
      });
    }
    let extraIdx = allProducts.length;
    for (const [planId, entry] of extraGroups.entries()) {
      byPlan.push({
        planId,
        name: entry.name,
        amount: entry.amount,
        percent: total > 0 ? (entry.amount / total) * 100 : 0,
        color: SEGMENT_COLORS[extraIdx % SEGMENT_COLORS.length],
      });
      extraIdx += 1;
    }

    return { total, items: byPlan };
  }, [allProducts, contracts]);

  const size = 188;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 flex flex-col justify-between">
      <div>
        <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
          Répartition du portefeuille
        </h3>
        <p className="text-xs text-[#64748B] mt-0.5">
          Ventilation par produit actif en FCFA
        </p>
      </div>

      {allocation.items.length === 0 ? (
        <div className="py-8 text-center space-y-2.5">
          <div className="w-28 h-28 mx-auto rounded-full border-[14px] border-[#F1F5F9] flex items-center justify-center">
            <span className="text-xs font-mono text-[#64748B]">0 %</span>
          </div>
          <p className="text-xs text-[#64748B] max-w-[230px] mx-auto">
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
                stroke="#F1F5F9"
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
              <span className="text-[11px] text-[#64748B]">Capital actif</span>
              <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                {formatCompactFCFA(allocation.total)}
              </span>
              <span className="text-[10px] text-[#1E40AF] font-semibold">FCFA</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {allocation.items.map((item) => (
              <div
                key={item.planId}
                onMouseEnter={() => setActivePlanId(item.planId)}
                onMouseLeave={() => setActivePlanId(null)}
                className={`flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg transition-colors cursor-default ${
                  activePlanId === item.planId ? 'bg-[#EFF6FF]' : 'bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-xs font-medium text-[#334155] truncate">
                    {item.name}
                  </span>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-[#0F172A] shrink-0">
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
  strokeColor = '#1E40AF',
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
