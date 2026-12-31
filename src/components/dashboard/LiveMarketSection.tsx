import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CandlestickChart,
  Check,
  Download,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MARKET_BANNER_IMAGE_URL } from '../../constants/koraData';
import {
  fetchMarketCandles,
  fetchMarketQuotes,
  MarketCandlesResponse,
  MarketRangeKey,
} from '../../services/marketService';
import {
  computeBollinger,
  computeEMA,
  computeRSI,
  computeSentiment,
  computeSMA,
} from '../../services/tradingService';
import { MarketQuote } from '../../types/kora';

type RenderQuality = '4hd' | '4k';
type ChartStyle = 'candles' | 'heikin_ashi' | 'line' | 'area';

interface LiveMarketSectionProps {
  initialSymbol?: string;
  compactMode?: boolean;
  onTradeSymbol?: (symbol: string) => void;
  onQuoteSelected?: (quote: MarketQuote) => void;
  onQuotesUpdated?: (quotes: MarketQuote[]) => void;
}

const RANGE_OPTIONS: Array<{ id: MarketRangeKey; label: string }> = [
  { id: '15m', label: '15m' },
  { id: '1d', label: '1J' },
  { id: '5d', label: '5J' },
  { id: '1mo', label: '1M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1A' },
];

const CATEGORY_LABELS: Record<MarketQuote['category'], string> = {
  commodity: 'Matières premières',
  forex: 'Devises',
  index: 'Indices',
  crypto: 'Crypto',
  equity: 'Actions',
};

function formatPrice(val: number, currency: string): string {
  if (!Number.isFinite(val)) return '—';
  const decimals = val < 5 ? 4 : val < 100 ? 2 : val >= 10000 ? 0 : 2;
  const formatted = val.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency === 'USD' ? `$${formatted}` : `${formatted} ${currency}`;
}

function formatVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)} Md`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)} M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)} k`;
  return String(Math.round(vol));
}

export const LiveMarketSection: React.FC<LiveMarketSectionProps> = ({
  initialSymbol = 'GC=F',
  compactMode = false,
  onTradeSymbol,
  onQuoteSelected,
  onQuotesUpdated,
}) => {
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [quotesSource, setQuotesSource] = useState('');
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [quotesError, setQuotesError] = useState<string | null>(null);

  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol);
  const [selectedRange, setSelectedRange] = useState<MarketRangeKey>('1d');
  const [candlesData, setCandlesData] = useState<MarketCandlesResponse | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(true);
  const [candlesError, setCandlesError] = useState<string | null>(null);

  const [quality, setQuality] = useState<RenderQuality>('4k');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(96);
  const [showSma7, setShowSma7] = useState(true);
  const [showSma25, setShowSma25] = useState(true);
  const [showEma12, setShowEma12] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showRsi, setShowRsi] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [panOffset, setPanOffset] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; startPan: number } | null>(null);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const [tableCategory, setTableCategory] = useState<'all' | MarketQuote['category']>('all');
  const [tableSearch, setTableSearch] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 580 });

  useEffect(() => {
    if (initialSymbol && initialSymbol !== selectedSymbol) {
      setSelectedSymbol(initialSymbol);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSymbol]);

  const loadQuotes = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const res = await fetchMarketQuotes();
        setQuotes(res.quotes);
        setQuotesSource(res.source);
        setQuotesError(null);
        onQuotesUpdated?.(res.quotes);
      } catch (err) {
        setQuotesError(err instanceof Error ? err.message : 'Flux boursier indisponible.');
      } finally {
        setQuotesLoading(false);
        if (isManual) setRefreshing(false);
      }
    },
    [onQuotesUpdated]
  );

  const loadCandles = useCallback(async (symbol: string, range: MarketRangeKey) => {
    setCandlesLoading(true);
    setHoverIndex(null);
    try {
      const res = await fetchMarketCandles(symbol, range);
      setCandlesData(res);
      setCandlesError(null);
    } catch (err) {
      setCandlesData(null);
      setCandlesError(err instanceof Error ? err.message : 'Impossible de charger les bougies.');
    } finally {
      setCandlesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuotes(false);
    const id = window.setInterval(() => {
      void loadQuotes(false);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [loadQuotes]);

  useEffect(() => {
    void loadCandles(selectedSymbol, selectedRange);
    if (selectedRange === '15m' || selectedRange === '1d' || selectedRange === '5d') {
      const id = window.setInterval(() => {
        void loadCandles(selectedSymbol, selectedRange);
      }, 30_000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [selectedSymbol, selectedRange, loadCandles]);

  const selectedQuote = useMemo(
    () => quotes.find((q) => q.symbol === selectedSymbol) ?? null,
    [quotes, selectedSymbol]
  );

  const onQuoteSelectedRef = useRef(onQuoteSelected);
  useEffect(() => {
    onQuoteSelectedRef.current = onQuoteSelected;
  }, [onQuoteSelected]);

  useEffect(() => {
    if (selectedQuote) {
      onQuoteSelectedRef.current?.(selectedQuote);
    }
  }, [selectedQuote]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        const baseH = isFullscreen
          ? Math.max(480, Math.floor(window.innerHeight - 230))
          : compactMode
          ? rect.width < 640
            ? 380
            : 490
          : rect.width < 640
          ? 410
          : rect.width < 1024
          ? 520
          : 610;
        setCanvasSize({
          width: Math.floor(rect.width),
          height: baseH,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen, compactMode]);

  const allCandles = useMemo(() => candlesData?.candles ?? [], [candlesData]);
  const closes = useMemo(() => allCandles.map((c) => c.close), [allCandles]);
  const fullSma7 = useMemo(() => computeSMA(closes, 7), [closes]);
  const fullSma25 = useMemo(() => computeSMA(closes, 25), [closes]);
  const fullEma12 = useMemo(() => computeEMA(closes, 12), [closes]);
  const fullBoll = useMemo(() => computeBollinger(closes, 20, 2), [closes]);
  const fullRsi = useMemo(() => computeRSI(closes, 14), [closes]);

  const maxPan = Math.max(0, allCandles.length - Math.min(visibleCount, allCandles.length));
  const safePan = Math.min(panOffset, maxPan);
  const sliceEnd = Math.max(Math.min(visibleCount, allCandles.length), allCandles.length - safePan);
  const sliceStart = Math.max(0, sliceEnd - Math.min(visibleCount, allCandles.length));

  const candles = useMemo(() => allCandles.slice(sliceStart, sliceEnd), [allCandles, sliceStart, sliceEnd]);
  const heikinCandles = useMemo(() => {
    const out: typeof candles = [];
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      const haClose = (c.open + c.high + c.low + c.close) / 4;
      const haOpen = i === 0 ? (c.open + c.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
      out.push({
        ...c,
        open: haOpen,
        close: haClose,
        high: Math.max(c.high, haOpen, haClose),
        low: Math.min(c.low, haOpen, haClose),
      });
    }
    return out;
  }, [candles]);

  const renderCandles = chartStyle === 'heikin_ashi' ? heikinCandles : candles;
  const sma7 = useMemo(() => fullSma7.slice(sliceStart, sliceEnd), [fullSma7, sliceStart, sliceEnd]);
  const sma25 = useMemo(() => fullSma25.slice(sliceStart, sliceEnd), [fullSma25, sliceStart, sliceEnd]);
  const ema12 = useMemo(() => fullEma12.slice(sliceStart, sliceEnd), [fullEma12, sliceStart, sliceEnd]);
  const boll = useMemo(() => fullBoll.slice(sliceStart, sliceEnd), [fullBoll, sliceStart, sliceEnd]);
  const rsi = useMemo(() => fullRsi.slice(sliceStart, sliceEnd), [fullRsi, sliceStart, sliceEnd]);
  const sentiment = useMemo(() => computeSentiment(allCandles), [allCandles]);
  const latestRsi = useMemo(() => {
    for (let i = fullRsi.length - 1; i >= 0; i -= 1) {
      if (fullRsi[i] !== null) return fullRsi[i];
    }
    return null;
  }, [fullRsi]);

  const periodStats = useMemo(() => {
    if (candles.length === 0) return null;
    const firstOpen = candles[0].open;
    const lastClose = candles[candles.length - 1].close;
    const high = Math.max(...candles.map((c) => c.high));
    const low = Math.min(...candles.map((c) => c.low));
    const avg = candles.reduce((s, c) => s + c.close, 0) / candles.length;
    const pct = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;
    const rangePct = low > 0 ? ((high - low) / low) * 100 : 0;
    return { high, low, avg, pct, rangePct };
  }, [candles]);

  const activeCandle = useMemo(() => {
    if (candles.length === 0) return null;
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < candles.length) {
      return candles[hoverIndex];
    }
    return candles[candles.length - 1];
  }, [candles, hoverIndex]);

  useEffect(() => {
    setPanOffset(0);
  }, [selectedSymbol, selectedRange]);

  const layout = useMemo(() => {
    const padLeft = 16;
    const padRight = 92;
    const padTop = 22;
    const padBottom = 34;
    const plotW = Math.max(120, canvasSize.width - padLeft - padRight);
    const totalPlotH = Math.max(200, canvasSize.height - padTop - padBottom);
    const volH = showVolume ? Math.floor(totalPlotH * 0.14) : 0;
    const rsiH = showRsi ? Math.floor(totalPlotH * 0.18) : 0;
    const gaps = (showVolume ? 14 : 0) + (showRsi ? 18 : 0);
    const priceH = Math.max(120, totalPlotH - volH - rsiH - gaps);
    return { padLeft, padRight, padTop, padBottom, plotW, priceH, volH, rsiH };
  }, [canvasSize, showVolume, showRsi]);

  // Draw crisp 4HD / 4K Ultra multi-mode pro trading chart
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const nativeDpr = window.devicePixelRatio || 1;
    const targetScale = quality === '4k' ? Math.max(nativeDpr, 4) : Math.max(nativeDpr, 2);
    const maxSafeScale = 6144 / Math.max(canvasSize.width, 1);
    const dpr = Math.min(targetScale, maxSafeScale, 4);

    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    canvas.style.width = `${canvasSize.width}px`;
    canvas.style.height = `${canvasSize.height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { width, height } = canvasSize;
    const { padLeft, padTop, plotW, priceH, volH, rsiH } = layout;

    // Clean institutional white chart canvas with subtle bottom slate tint
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#FFFFFF');
    bgGrad.addColorStop(1, '#F8FAFC');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 0;
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (showSma7 && sma7[i] !== null) {
        minPrice = Math.min(minPrice, sma7[i] as number);
        maxPrice = Math.max(maxPrice, sma7[i] as number);
      }
      if (showSma25 && sma25[i] !== null) {
        minPrice = Math.min(minPrice, sma25[i] as number);
        maxPrice = Math.max(maxPrice, sma25[i] as number);
      }
      if (showEma12 && ema12[i] !== null) {
        minPrice = Math.min(minPrice, ema12[i] as number);
        maxPrice = Math.max(maxPrice, ema12[i] as number);
      }
      if (showBollinger && boll[i]?.upper !== null && boll[i]?.lower !== null) {
        minPrice = Math.min(minPrice, boll[i].lower as number);
        maxPrice = Math.max(maxPrice, boll[i].upper as number);
      }
      if (c.volume > maxVol) maxVol = c.volume;
    }

    const priceSpan = Math.max(maxPrice - minPrice, maxPrice * 0.002 || 1);
    minPrice -= priceSpan * 0.07;
    maxPrice += priceSpan * 0.07;
    const paddedSpan = maxPrice - minPrice;

    const yForPrice = (p: number) => padTop + ((maxPrice - p) / paddedSpan) * priceH;
    const step = plotW / candles.length;
    const bodyW = Math.max(2.5, Math.min(18, step * 0.68));

    // Horizontal price grid + crisp axis labels
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const gridLines = 6;
    for (let i = 0; i <= gridLines; i += 1) {
      const ratio = i / gridLines;
      const p = maxPrice - ratio * paddedSpan;
      const y = Math.round(padTop + ratio * priceH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = '#334155';
      const decimals = p < 5 ? 4 : p >= 10000 ? 0 : 2;
      ctx.fillText(
        p.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
        padLeft + plotW + 10,
        y
      );
    }

    const bottomPlotY =
      padTop + priceH + (showVolume ? volH + 14 : 0) + (showRsi ? rsiH + 18 : 0);

    // Vertical time ticks
    const tickCount = Math.min(8, Math.max(4, Math.floor(plotW / 145)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = 0; t < tickCount; t += 1) {
      const idx = Math.min(
        candles.length - 1,
        Math.floor((t / Math.max(1, tickCount - 1)) * (candles.length - 1))
      );
      const x = Math.round(padLeft + idx * step + step / 2) + 0.5;
      ctx.beginPath();
      ctx.strokeStyle = '#F1F5F9';
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, bottomPlotY);
      ctx.stroke();

      const dt = new Date(candles[idx].time);
      const label =
        selectedRange === '15m' || selectedRange === '1d'
          ? dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
          : dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
      ctx.fillStyle = '#475569';
      ctx.fillText(label, x, height - 22);
    }

    // Bollinger Bands shaded corridor
    if (showBollinger) {
      ctx.beginPath();
      let startedUpper = false;
      for (let i = 0; i < boll.length; i += 1) {
        const u = boll[i].upper;
        if (u === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = yForPrice(u);
        if (!startedUpper) {
          ctx.moveTo(x, y);
          startedUpper = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      for (let i = boll.length - 1; i >= 0; i -= 1) {
        const l = boll[i].lower;
        if (l === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = yForPrice(l);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(2, 132, 199, 0.08)';
      ctx.fill();
    }

    const drawLine = (values: Array<number | null>, color: string, widthPx: number, dash?: number[]) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (dash) ctx.setLineDash(dash);
      let started = false;
      for (let i = 0; i < values.length; i += 1) {
        const val = values[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = yForPrice(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      if (dash) ctx.setLineDash([]);
    };

    // Main Series by ChartStyle (Candles, Heikin-Ashi, Line, Area)
    if (chartStyle === 'candles' || chartStyle === 'heikin_ashi') {
      for (let i = 0; i < renderCandles.length; i += 1) {
        const c = renderCandles[i];
        const bull = c.close >= c.open;
        const color = bull ? '#059669' : '#E11D48';
        const wickColor = bull ? '#047857' : '#BE123C';
        const cx = Math.round(padLeft + i * step + step / 2) + 0.5;
        const yHigh = yForPrice(c.high);
        const yLow = yForPrice(c.low);
        const yOpen = yForPrice(c.open);
        const yClose = yForPrice(c.close);

        ctx.strokeStyle = wickColor;
        ctx.lineWidth = step > 10 ? 1.5 : 1.15;
        ctx.beginPath();
        ctx.moveTo(cx, yHigh);
        ctx.lineTo(cx, yLow);
        ctx.stroke();

        const top = Math.min(yOpen, yClose);
        const barH = Math.max(2, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(cx - bodyW / 2, top, bodyW, barH);
      }
    } else {
      const trendUp = candles[candles.length - 1].close >= candles[0].close;
      const strokeCol = trendUp ? '#059669' : '#E11D48';
      if (chartStyle === 'area') {
        ctx.beginPath();
        for (let i = 0; i < candles.length; i += 1) {
          const x = padLeft + i * step + step / 2;
          const y = yForPrice(candles[i].close);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const lastX = padLeft + (candles.length - 1) * step + step / 2;
        const firstX = padLeft + step / 2;
        ctx.lineTo(lastX, padTop + priceH);
        ctx.lineTo(firstX, padTop + priceH);
        ctx.closePath();
        const areaGrad = ctx.createLinearGradient(0, padTop, 0, padTop + priceH);
        areaGrad.addColorStop(0, trendUp ? 'rgba(5, 150, 105, 0.22)' : 'rgba(225, 29, 72, 0.20)');
        areaGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = areaGrad;
        ctx.fill();
      }
      drawLine(candles.map((c) => c.close), strokeCol, 2.3);
    }

    if (showBollinger) {
      drawLine(boll.map((b) => b.upper), 'rgba(2, 132, 199, 0.65)', 1.2, [4, 3]);
      drawLine(boll.map((b) => b.lower), 'rgba(2, 132, 199, 0.65)', 1.2, [4, 3]);
    }
    if (showSma7) drawLine(sma7, '#0284C7', 1.7);
    if (showSma25) drawLine(sma25, '#1E40AF', 1.9);
    if (showEma12) drawLine(ema12, '#7C3AED', 1.7);

    // Volume histogram
    if (showVolume && maxVol > 0) {
      const volBaseY = padTop + priceH + 14 + volH;
      for (let i = 0; i < candles.length; i += 1) {
        const c = candles[i];
        const bull = c.close >= c.open;
        const barH = Math.max(1.5, (c.volume / maxVol) * volH);
        const cx = padLeft + i * step + step / 2;
        ctx.fillStyle = bull ? 'rgba(5, 150, 105, 0.35)' : 'rgba(225, 29, 72, 0.35)';
        ctx.fillRect(cx - bodyW / 2, volBaseY - barH, bodyW, barH);
      }
    }

    // RSI (14) sub-pane
    if (showRsi) {
      const rsiTop = padTop + priceH + (showVolume ? volH + 14 : 0) + 18;
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, rsiTop);
      ctx.lineTo(padLeft + plotW, rsiTop);
      ctx.stroke();

      const yForRsi = (val: number) => rsiTop + ((100 - val) / 100) * rsiH;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
      ctx.beginPath();
      ctx.moveTo(padLeft, yForRsi(70));
      ctx.lineTo(padLeft + plotW, yForRsi(70));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.45)';
      ctx.beginPath();
      ctx.moveTo(padLeft, yForRsi(30));
      ctx.lineTo(padLeft + plotW, yForRsi(30));
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#334155';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('70', padLeft + plotW + 10, yForRsi(70));
      ctx.fillText('30', padLeft + plotW + 10, yForRsi(30));
      ctx.fillStyle = '#7C3AED';
      ctx.fillText('RSI(14)', padLeft + 6, rsiTop + 9);

      ctx.beginPath();
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 1.75;
      let started = false;
      for (let i = 0; i < rsi.length; i += 1) {
        const v = rsi[i];
        if (v === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = yForRsi(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // Current price dashed line + royal-blue badge
    const lastPrice = candles[candles.length - 1].close;
    const lastY = Math.round(yForPrice(lastPrice)) + 0.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(30, 64, 175, 0.7)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(padLeft + plotW, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#1E40AF';
    ctx.fillRect(padLeft + plotW + 2, lastY - 10, 88, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lastDecimals = lastPrice < 5 ? 4 : lastPrice >= 10000 ? 0 : 2;
    ctx.fillText(
      lastPrice.toLocaleString('fr-FR', {
        minimumFractionDigits: lastDecimals,
        maximumFractionDigits: lastDecimals,
      }),
      padLeft + plotW + 8,
      lastY
    );

    // Period High / Low callout pins
    if (candles.length >= 4) {
      let hiIdx = 0;
      let loIdx = 0;
      for (let i = 1; i < candles.length; i += 1) {
        if (candles[i].high > candles[hiIdx].high) hiIdx = i;
        if (candles[i].low < candles[loIdx].low) loIdx = i;
      }
      const drawPin = (idx: number, priceVal: number, isHigh: boolean) => {
        const px = padLeft + idx * step + step / 2;
        const py = yForPrice(priceVal);
        const dec = priceVal < 5 ? 4 : priceVal >= 10000 ? 0 : 2;
        const label = `${isHigh ? 'Haut' : 'Bas'} ${priceVal.toLocaleString('fr-FR', {
          minimumFractionDigits: dec,
          maximumFractionDigits: dec,
        })}`;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width;
        const bx = Math.max(padLeft + 4, Math.min(padLeft + plotW - tw - 12, px - tw / 2 - 4));
        const by = isHigh ? Math.max(6, py - 21) : Math.min(padTop + priceH - 17, py + 7);
        ctx.fillStyle = isHigh ? 'rgba(5, 150, 105, 0.12)' : 'rgba(225, 29, 72, 0.12)';
        ctx.strokeStyle = isHigh ? 'rgba(5, 150, 105, 0.45)' : 'rgba(225, 29, 72, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 10, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isHigh ? '#047857' : '#BE123C';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + 5, by + 8);
      };
      drawPin(hiIdx, candles[hiIdx].high, true);
      if (loIdx !== hiIdx) drawPin(loIdx, candles[loIdx].low, false);
    }

    // Interactive Crosshair + Dynamic Axis Highlight Badges + Floating OHLC Card
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < candles.length) {
      const c = candles[hoverIndex];
      const cx = Math.round(padLeft + hoverIndex * step + step / 2) + 0.5;
      const cy = Math.round(yForPrice(c.close)) + 0.5;

      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, bottomPlotY);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#1E40AF';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Right price axis badge
      const cDec = c.close < 5 ? 4 : c.close >= 10000 ? 0 : 2;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(padLeft + plotW + 2, cy - 10, 88, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        c.close.toLocaleString('fr-FR', { minimumFractionDigits: cDec, maximumFractionDigits: cDec }),
        padLeft + plotW + 8,
        cy
      );

      // Bottom time axis badge
      const dt = new Date(c.time);
      const timeStr =
        selectedRange === '15m' || selectedRange === '1d'
          ? dt.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
          : dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      const ttw = ctx.measureText(timeStr).width;
      const tbx = Math.max(padLeft, Math.min(padLeft + plotW - ttw - 14, cx - ttw / 2 - 7));
      ctx.fillStyle = '#1E40AF';
      ctx.beginPath();
      ctx.roundRect(tbx, height - 26, ttw + 14, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(timeStr, tbx + 7, height - 16.5);

      // Floating OHLC + Indicator Card (auto-flips left/right)
      const cardW = 166;
      const hasSma = (showSma7 && sma7[hoverIndex] !== null) || (showRsi && rsi[hoverIndex] !== null);
      const cardH = hasSma ? 114 : 96;
      const cardX = cx + 16 + cardW > padLeft + plotW ? Math.max(padLeft + 8, cx - cardW - 16) : cx + 16;
      const cardY = Math.max(padTop + 8, Math.min(padTop + priceH - cardH - 8, cy - cardH / 2));

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const fmtVal = (v: number) =>
        v.toLocaleString('fr-FR', { minimumFractionDigits: cDec, maximumFractionDigits: cDec });
      const chgPct = c.open > 0 ? ((c.close - c.open) / c.open) * 100 : 0;
      const rows: Array<[string, string, string]> = [
        ['Ouv.', fmtVal(c.open), '#0F172A'],
        ['Haut', fmtVal(c.high), '#047857'],
        ['Bas', fmtVal(c.low), '#BE123C'],
        ['Clôt.', `${fmtVal(c.close)} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%)`, chgPct >= 0 ? '#047857' : '#BE123C'],
        ['Vol.', formatVolume(c.volume), '#1E40AF'],
      ];
      if (showRsi && rsi[hoverIndex] !== null) {
        rows.push(['RSI14', (rsi[hoverIndex] as number).toFixed(1), '#7C3AED']);
      } else if (showSma7 && sma7[hoverIndex] !== null) {
        rows.push(['MM7', fmtVal(sma7[hoverIndex] as number), '#0284C7']);
      }

      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.fillText(timeStr, cardX + 10, cardY + 8);
      let ry = cardY + 24;
      for (const [label, val, col] of rows) {
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'left';
        ctx.fillText(label, cardX + 10, ry);
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = col;
        ctx.textAlign = 'right';
        ctx.fillText(val, cardX + cardW - 10, ry);
        ry += 14;
      }
    }
  }, [
    candles,
    renderCandles,
    sma7,
    sma25,
    ema12,
    boll,
    rsi,
    canvasSize,
    layout,
    quality,
    chartStyle,
    showSma7,
    showSma25,
    showEma12,
    showBollinger,
    showRsi,
    showVolume,
    hoverIndex,
    selectedRange,
  ]);

  const showExportToast = useCallback((msg: string) => {
    setExportFeedback(msg);
    window.setTimeout(() => {
      setExportFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const handleExportPng = useCallback(() => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas || !candlesData) return;
    const out = document.createElement('canvas');
    const bannerH = 54;
    out.width = srcCanvas.width;
    out.height = srcCanvas.height + bannerH * 2;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.fillStyle = '#1E40AF';
    ctx.fillRect(0, 0, out.width, 6);
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 ${Math.round(out.width * 0.015)}px sans-serif`;
    ctx.fillText(
      `KoraCapital · ${candlesData.name} (${candlesData.symbol}) · ${formatPrice(candlesData.price, candlesData.currency)} (${candlesData.changePercent >= 0 ? '+' : ''}${candlesData.changePercent.toFixed(2)}%)`,
      28,
      58
    );
    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${Math.round(out.width * 0.01)}px monospace`;
    ctx.fillText(
      `Unité: ${selectedRange.toUpperCase()} · ${new Date().toLocaleString('fr-FR')} · Source: Yahoo Finance`,
      28,
      90
    );
    ctx.drawImage(srcCanvas, 0, bannerH * 2);
    const link = document.createElement('a');
    link.download = `koracapital-${candlesData.symbol.replace(/[^a-zA-Z0-9_-]/g, '_')}-${selectedRange}.png`;
    link.href = out.toDataURL('image/png', 1.0);
    link.click();
    showExportToast('Image 4K téléchargée');
  }, [candlesData, selectedRange, showExportToast]);

  const handleExportCsv = useCallback(() => {
    if (!candlesData || allCandles.length === 0) return;
    const safeCell = (v: string | number) => {
      const s = String(v);
      const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${neutralized.replaceAll('"', '""')}"`;
    };
    const header = ['Date', 'Ouverture', 'Haut', 'Bas', 'Cloture', 'Volume'].join(',');
    const lines = allCandles.map((c) =>
      [
        safeCell(new Date(c.time).toISOString()),
        safeCell(c.open),
        safeCell(c.high),
        safeCell(c.low),
        safeCell(c.close),
        safeCell(c.volume),
      ].join(',')
    );
    const blob = new Blob([`\uFEFF${header}\n${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koracapital-${candlesData.symbol.replace(/[^a-zA-Z0-9_-]/g, '_')}-${selectedRange}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showExportToast('Données CSV exportées');
  }, [allCandles, candlesData, selectedRange, showExportToast]);

  const handleShareSnapshot = useCallback(async () => {
    if (!candlesData) return;
    const text = `KoraCapital · ${candlesData.name} (${candlesData.symbol}) : ${formatPrice(candlesData.price, candlesData.currency)} (${candlesData.changePercent >= 0 ? '+' : ''}${candlesData.changePercent.toFixed(2)} %) sur ${selectedRange.toUpperCase()}.`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: `Cours ${candlesData.name}`, text, url: window.location.href });
        showExportToast('Partage envoyé');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} ${window.location.href}`);
        showExportToast('Résumé copié');
      }
    } catch {
      // User dismissed native share dialog
    }
  }, [candlesData, selectedRange, showExportToast]);

  // Keyboard shortcuts when fullscreen or hovering terminal
  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '+' || e.key === '=') {
        setVisibleCount((p) => Math.max(24, p - 20));
      } else if (e.key === '-') {
        setVisibleCount((p) => Math.min(allCandles.length || 180, p + 20));
      } else if (e.key.toLowerCase() === 'r') {
        setVisibleCount(96);
        setPanOffset(0);
      } else if (e.key.toLowerCase() === 'e') {
        handleExportPng();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, allCandles.length, handleExportPng]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (allCandles.length <= visibleCount) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, startPan: safePan };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (candles.length === 0) return;
    if (isDragging && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const barsPerPx = candles.length / Math.max(layout.plotW, 1);
      const nextPan = Math.round(dragStartRef.current.startPan + dx * barsPerPx);
      setPanOffset(Math.max(0, Math.min(maxPan, nextPan)));
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { padLeft, plotW } = layout;
    if (x < padLeft || x > padLeft + plotW) {
      setHoverIndex(null);
      return;
    }
    const idx = Math.min(
      candles.length - 1,
      Math.max(0, Math.floor(((x - padLeft) / plotW) * candles.length))
    );
    setHoverIndex(idx);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (allCandles.length < 24) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? 16 : -16;
    setVisibleCount((prev) => Math.max(24, Math.min(allCandles.length || 180, prev + delta)));
  };

  const filteredQuotes = useMemo(() => {
    return quotes.filter((q) => {
      if (tableCategory !== 'all' && q.category !== tableCategory) return false;
      if (tableSearch.trim()) {
        const s = tableSearch.toLowerCase();
        return (
          q.name.toLowerCase().includes(s) ||
          q.symbol.toLowerCase().includes(s) ||
          CATEGORY_LABELS[q.category].toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [quotes, tableCategory, tableSearch]);

  const chartCard = (
    <div
      ref={terminalRef}
      className={`bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl flex flex-col gap-4 ${
        isFullscreen
          ? 'fixed inset-0 z-50 rounded-none border-0 p-4 sm:p-6 bg-[#F8FAFC] overflow-auto'
          : 'p-4 sm:p-5 lg:p-6'
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span className="font-mono">{candlesData?.symbol || selectedSymbol}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedQuote ? CATEGORY_LABELS[selectedQuote.category] : 'Instrument'}
            </span>
            {candlesData?.interval && (
              <>
                <span aria-hidden="true">·</span>
                <span>Bougies {candlesData.interval}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-[#1E40AF] font-semibold">
              {quality === '4k' ? '4K Ultra' : '4HD'}
            </span>
            {latestRsi !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-violet-700">
                  RSI(14) {latestRsi.toFixed(1)}
                </span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h3 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] font-display">
              {candlesData?.name || selectedQuote?.name || selectedSymbol}
            </h3>
            {candlesData && (
              <>
                <span className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] font-mono tabular-nums">
                  {formatPrice(candlesData.price, candlesData.currency)}
                </span>
                <span
                  className={`text-sm font-bold font-mono tabular-nums ${
                    candlesData.change >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {candlesData.change >= 0 ? '+' : ''}
                  {candlesData.changePercent.toFixed(2)} %
                </span>
              </>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {onTradeSymbol && !compactMode && (
            <button
              type="button"
              onClick={() => onTradeSymbol(selectedSymbol)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Trader cet actif</span>
            </button>
          )}

          {/* Range Selector including 15m & resilient 1J */}
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedRange(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  selectedRange === opt.id
                    ? 'bg-[#1E40AF] text-white'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Chart Style including Heikin-Ashi */}
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
            {(
              [
                { id: 'candles', label: 'Bougies', icon: <CandlestickChart className="w-3.5 h-3.5" /> },
                { id: 'heikin_ashi', label: 'Heikin', icon: <Layers className="w-3.5 h-3.5" /> },
                { id: 'line', label: 'Ligne', icon: <Activity className="w-3.5 h-3.5" /> },
                { id: 'area', label: 'Aire', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setChartStyle(s.id)}
                title={s.id === 'heikin_ashi' ? 'Heikin-Ashi (tendance lissée)' : s.label}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  chartStyle === s.id
                    ? 'bg-[#1E40AF] text-white'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                }`}
              >
                {s.icon}
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            ))}
          </div>

          {/* Quality Toggle */}
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
            <button
              type="button"
              onClick={() => setQuality('4hd')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
                quality === '4hd' ? 'bg-[#1E40AF] text-white' : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
            >
              4HD
            </button>
            <button
              type="button"
              onClick={() => setQuality('4k')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${
                quality === '4k' ? 'bg-[#1E40AF] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              4K Ultra
            </button>
          </div>

          {/* Fullscreen */}
          <button
            type="button"
            onClick={() => setIsFullscreen((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] hover:bg-[#EFF6FF] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Réduire</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Plein écran 4K</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Indicators + Zoom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSma7((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showSma7
                ? 'border-sky-400/60 bg-[#EFF6FF] text-[#1E40AF]'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
            }`}
          >
            MM7
          </button>
          <button
            type="button"
            onClick={() => setShowSma25((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showSma25
                ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
            }`}
          >
            MM25
          </button>
          <button
            type="button"
            onClick={() => setShowEma12((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showEma12
                ? 'border-violet-300 bg-violet-50 text-violet-700'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
            }`}
          >
            EMA12
          </button>
          <button
            type="button"
            onClick={() => setShowBollinger((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showBollinger
                ? 'border-sky-300 bg-sky-50 text-sky-700'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
            }`}
          >
            Bollinger
          </button>
          <button
            type="button"
            onClick={() => setShowRsi((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showRsi
                ? 'border-purple-300 bg-purple-50 text-purple-700'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
            }`}
          >
            RSI 14
          </button>
          <button
            type="button"
            onClick={() => setShowVolume((p) => !p)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              showVolume
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
            }`}
          >
            Volume
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.max(24, prev - 20))}
            title="Zoom avant"
            aria-label="Zoom avant"
            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(allCandles.length || 180, prev + 20))}
            title="Zoom arrière"
            aria-label="Zoom arrière"
            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setVisibleCount(96);
              setPanOffset(0);
            }}
            title="Réinitialiser zoom & vue"
            aria-label="Réinitialiser zoom et vue"
            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-[#E2E8F0] mx-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={handleExportPng}
            disabled={candles.length === 0}
            title="Exporter l'image PNG 4K"
            aria-label="Exporter image PNG 4K"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[#1E40AF] hover:bg-[#EFF6FF] cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PNG 4K</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={allCandles.length === 0}
            title="Exporter les bougies en CSV"
            aria-label="Exporter bougies CSV"
            className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => void handleShareSnapshot()}
            disabled={!candlesData}
            title="Partager la cotation"
            aria-label="Partager la cotation"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            {exportFeedback ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Share2 className="w-3.5 h-3.5" />}
            {exportFeedback && <span className="text-emerald-700 hidden md:inline">{exportFeedback}</span>}
          </button>
        </div>
      </div>

      {/* Period Quantitative Summary Strip (real values computed from loaded bars) */}
      {periodStats && candlesData && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#475569]">Variation vue</span>
            <span className={`font-mono font-bold tabular-nums ${periodStats.pct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {periodStats.pct >= 0 ? '+' : ''}
              {periodStats.pct.toFixed(2)} %
            </span>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#475569]">Amplitude</span>
            <span className="font-mono font-bold tabular-nums text-[#0F172A]">
              {periodStats.rangePct.toFixed(2)} %
            </span>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#475569]">Moyenne</span>
            <span className="font-mono font-bold tabular-nums text-[#0F172A]">
              {formatPrice(periodStats.avg, candlesData.currency)}
            </span>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[#475569]">RSI(14)</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                latestRsi === null
                  ? 'text-[#64748B]'
                  : latestRsi >= 70
                  ? 'text-rose-700'
                  : latestRsi <= 30
                  ? 'text-emerald-700'
                  : 'text-violet-700'
              }`}
            >
              {latestRsi === null
                ? '—'
                : `${latestRsi.toFixed(1)} · ${latestRsi >= 70 ? 'Surachat' : latestRsi <= 30 ? 'Survente' : 'Neutre'}`}
            </span>
          </div>
        </div>
      )}

      {/* Fallback / Last-Session Notice (so 1J never looks broken when market is closed) */}
      {(candlesData?.fallbackUsed || candlesData?.isStale) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 flex items-center gap-2 text-[11px] text-amber-800">
          <Info className="w-3.5 h-3.5 text-amber-800 shrink-0" />
          <span>
            {candlesData.fallbackReason ||
              'Dernière séance boursière disponible affichée'}
            {candlesData.sessionDate ? ` · Séance du ${candlesData.sessionDate}` : ''}
          </span>
        </div>
      )}

      {/* OHLC + Market Pressure Bar */}
      {activeCandle && candlesData && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#475569]">
            <span className="text-[#64748B]">
              {new Date(activeCandle.time).toLocaleString('fr-FR', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <span>
              O <strong className="text-[#0F172A]">{formatPrice(activeCandle.open, candlesData.currency)}</strong>
            </span>
            <span>
              H <strong className="text-emerald-700">{formatPrice(activeCandle.high, candlesData.currency)}</strong>
            </span>
            <span>
              B <strong className="text-rose-700">{formatPrice(activeCandle.low, candlesData.currency)}</strong>
            </span>
            <span>
              C <strong className="text-[#0F172A]">{formatPrice(activeCandle.close, candlesData.currency)}</strong>
            </span>
            <span>
              V <strong className="text-[#1E40AF]">{formatVolume(activeCandle.volume)}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5 min-w-[200px]">
            <span className="text-[11px] text-[#64748B] whitespace-nowrap">
              {sentiment.label}
            </span>
            <div className="w-28 h-2 rounded-full bg-rose-500/40 overflow-hidden flex">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${sentiment.bullishPct}%` }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-emerald-700">
              {sentiment.bullishPct}%
            </span>
          </div>
        </div>
      )}

      {/* Main Chart Canvas */}
      <div
        ref={containerRef}
        className="relative w-full rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC]"
      >
        {candlesLoading && candles.length === 0 ? (
          <div className="h-[460px] flex flex-col items-center justify-center gap-3 text-[#64748B]">
            <BarChart3 className="w-8 h-8 text-[#1E40AF]" />
            <p className="text-xs">Chargement du graphique boursier en 4K Ultra...</p>
          </div>
        ) : candlesError ? (
          <div className="h-[400px] flex flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertTriangle className="w-7 h-7 text-amber-800" />
            <p className="text-sm font-semibold text-[#0F172A]">Cotations temporairement indisponibles</p>
            <p className="text-xs text-[#64748B] max-w-md">{candlesError}</p>
            <button
              type="button"
              onClick={() => void loadCandles(selectedSymbol, selectedRange)}
              className="px-4 py-2 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={() => {
              handleMouseUp();
              setHoverIndex(null);
            }}
            onDoubleClick={() => {
              setVisibleCount(96);
              setPanOffset(0);
            }}
            onWheel={handleWheelZoom}
            className={`block w-full select-none ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
        <span>{quotesSource || candlesData?.source || 'Source boursière en direct'}</span>
        <span>
          Glisser pour parcourir · Molette pour zoomer · Double-clic pour recentrer · {allCandles.length} bougies chargées
        </span>
      </div>
    </div>
  );

  if (compactMode) {
    return (
      <div className="space-y-4">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {quotes.map((q) => {
            const isUp = q.change >= 0;
            const active = q.symbol === selectedSymbol;
            return (
              <button
                key={q.symbol}
                type="button"
                onClick={() => setSelectedSymbol(q.symbol)}
                className={`text-left rounded-xl px-3 py-2 border transition-colors cursor-pointer shrink-0 min-w-[128px] ${
                  active
                    ? 'bg-[#F1F5F9] border-[#BFDBFE]'
                    : 'bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#CBD5E1]'
                }`}
              >
                <p className="text-[11px] font-semibold text-[#475569] truncate">{q.name}</p>
                <p className="text-xs font-bold text-[#0F172A] font-mono tabular-nums mt-0.5">
                  {formatPrice(q.price, q.currency)}
                </p>
                <p
                  className={`text-[10px] font-mono tabular-nums font-semibold ${
                    isUp ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {isUp ? '+' : ''}
                  {q.changePercent.toFixed(2)} %
                </p>
              </button>
            );
          })}
        </div>
        {chartCard}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#E2E8F0] min-h-[160px] flex items-end bg-[#0F172A]">
        {!bannerFailed && (
          <img
            src={MARKET_BANNER_IMAGE_URL}
            alt="Salle de marché internationale"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/92 via-[#0F172A]/75 to-[#0F172A]/35" />
        <div className="relative z-10 p-6 w-full flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-blue-200">
              16 actifs mondiaux · Chandeliers, Ligne, Aire, Bollinger &amp; RSI(14)
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight font-display">
              Terminal Boursier 4K Ultra
            </h2>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              Consultez les graphiques professionnels multi-unités (15m, 1J, 5J, 1M, 6M, 1A) et ouvrez directement vos ordres dans l’Espace Trading IA.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onTradeSymbol && (
              <button
                type="button"
                onClick={() => onTradeSymbol(selectedSymbol)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Ouvrir Trading IA</span>
              </button>
            )}
            <button
              type="button"
              disabled={refreshing}
              onClick={() => {
                void loadQuotes(true);
                void loadCandles(selectedSymbol, selectedRange);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] border border-[#BFDBFE] text-[#1E40AF] text-xs font-semibold hover:bg-[#DBEAFE] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Scroll Instrument Strip (16 instruments) */}
      {quotesError && quotes.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start gap-3 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Flux boursier temporairement inaccessible</p>
            <p className="text-amber-800/80 mt-0.5">{quotesError}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-2.5">
          {quotesLoading && quotes.length === 0
            ? Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[80px] rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] animate-pulse"
                />
              ))
            : quotes.map((q) => {
                const isUp = q.change >= 0;
                const active = q.symbol === selectedSymbol;
                return (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => setSelectedSymbol(q.symbol)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer min-w-0 ${
                      active
                        ? 'bg-[#F1F5F9] border-[#BFDBFE]'
                        : 'bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#475569] truncate">{q.name}</p>
                    <p className="text-xs font-extrabold text-[#0F172A] font-mono tabular-nums mt-1 truncate">
                      {formatPrice(q.price, q.currency)}
                    </p>
                    <p
                      className={`text-[11px] font-mono tabular-nums font-semibold flex items-center gap-0.5 mt-0.5 ${
                        isUp ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3 shrink-0" />
                      )}
                      <span>
                        {isUp ? '+' : ''}
                        {q.changePercent.toFixed(2)} %
                      </span>
                    </p>
                  </button>
                );
              })}
        </div>
      )}

      {/* Main Chart */}
      {chartCard}

      {/* Full-Width Markets Table */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
              Tableau élargi des cotations ({quotes.length} actifs)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Cliquez sur un actif pour afficher son graphique 4K ou le trader directement
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Rechercher un actif..."
                className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl pl-8 pr-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE] w-52"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
              {(
                [
                  { id: 'all', label: 'Tout' },
                  { id: 'commodity', label: 'Matières' },
                  { id: 'forex', label: 'Devises' },
                  { id: 'index', label: 'Indices' },
                  { id: 'crypto', label: 'Crypto' },
                  { id: 'equity', label: 'Actions' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTableCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    tableCategory === cat.id
                      ? 'bg-[#1E40AF] text-white'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                <th className="py-3 pr-4">Instrument</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4 text-right">Prix actuel</th>
                <th className="py-3 px-4 text-right">Variation</th>
                <th className="py-3 px-4 text-right">Haut</th>
                <th className="py-3 px-4 text-right">Bas</th>
                <th className="py-3 px-4 text-right">Volume</th>
                {onTradeSymbol && <th className="py-3 pl-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filteredQuotes.map((q) => {
                const isUp = q.change >= 0;
                const active = q.symbol === selectedSymbol;
                return (
                  <tr
                    key={q.symbol}
                    onClick={() => {
                      setSelectedSymbol(q.symbol);
                      terminalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className={`cursor-pointer transition-colors ${
                      active ? 'bg-[#F1F5F9]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <td className="py-3.5 pr-4 whitespace-nowrap">
                      <span className="font-bold text-[#0F172A] block">{q.name}</span>
                      <span className="text-[11px] font-mono text-[#64748B]">{q.symbol}</span>
                    </td>
                    <td className="py-3.5 px-4 text-[#475569] whitespace-nowrap">
                      {CATEGORY_LABELS[q.category]}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A] whitespace-nowrap">
                      {formatPrice(q.price, q.currency)}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        isUp ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isUp ? '+' : ''}
                      {q.changePercent.toFixed(2)} %
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatPrice(q.dayHigh, q.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                      {formatPrice(q.dayLow, q.currency)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#1E40AF] whitespace-nowrap">
                      {formatVolume(q.volume)}
                    </td>
                    {onTradeSymbol && (
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTradeSymbol(q.symbol);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] hover:bg-[#1E40AF] hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          Trader
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredQuotes.length === 0 && (
                <tr>
                  <td colSpan={onTradeSymbol ? 8 : 7} className="py-8 text-center text-[#64748B] text-xs">
                    Aucun instrument ne correspond à votre filtre.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
