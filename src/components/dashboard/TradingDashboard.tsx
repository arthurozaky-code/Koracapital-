import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Bot,
  CheckCircle2,
  History,
  Lock,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  formatFCFA,
  getCountryByCode,
  MOBILE_OPERATORS,
  TRADING_MIN_DEPOSIT_FCFA,
  TRADING_MIN_ORDER_STAKE_FCFA,
  TRADING_MIN_WITHDRAWAL_FCFA,
  TRADING_WITHDRAWAL_FEE_RATE,
} from '../../constants/koraData';
import { auth, db } from '../../firebase';
import {
  generateIdempotencyKey,
  initiateHostedCheckoutDeposit,
  initiateSoftpayDeposit,
  isSafeHttpsCheckoutUrl,
} from '../../services/saspayService';
import {
  acknowledgeTradingRisk,
  calculateUnrealizedOrderPnl,
  closeTradingOrder,
  createTradingAiSession,
  ensureTradingWallet,
  fetchTradingAiAnalysis,
  openTradingOrder,
  submitTradingDepositRequest,
  submitTradingWithdrawalRequest,
  TRADING_MIN_PLAN_REQUIRED_FCFA,
  updateTradingAiSession,
} from '../../services/tradingService';
import { SasPayConfigState, SasPaySettings } from '../../types/enterprise';
import {
  MarketQuote,
  MobileOperatorId,
  PlatformHoliday,
  TradingAiAnalysis,
  TradingAiMode,
  TradingAiSession,
  TradingDepositRequest,
  TradingDirection,
  TradingOrder,
  TradingWallet,
  TradingWithdrawalRequest,
  UserProfile,
} from '../../types/kora';
import { getWithdrawalWindowStatus } from '../../utils/cemacSchedule';
import { LiveMarketSection } from './LiveMarketSection';

interface TradingDashboardProps {
  profile: UserProfile;
  initialSymbol?: string;
  paymentGatewayState: SasPayConfigState;
  gatewaySettings: SasPaySettings;
  customHolidays?: PlatformHoliday[];
  onBackToMainDashboard: () => void;
  onGoToInvestments?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type TradingSubTab = 'terminal' | 'ai' | 'wallet' | 'history';

const MODE_LABELS: Record<Exclude<TradingAiMode, 'manual'>, { title: string; subtitle: string }> = {
  ai_auto_sl: {
    title: 'Pilote IA + Stop-Loss',
    subtitle: 'Exécution progressive par micro-positions avec stop-loss automatique.',
  },
  ai_signals: {
    title: 'Signaux IA (Validation manuelle)',
    subtitle: 'L’IA analyse les cours et propose des entrées ; vous validez chaque ordre.',
  },
  ai_target_24h: {
    title: 'Objectif 24h (Micro-trades)',
    subtitle: 'Définissez votre objectif en 24h : l’IA évalue le réalisme et découpe le risque.',
  },
};

function formatPrice(val: number, currency: string): string {
  if (!Number.isFinite(val)) return '—';
  const decimals = val < 5 ? 4 : val >= 10000 ? 0 : 2;
  const formatted = val.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency === 'USD' ? `$${formatted}` : `${formatted} ${currency}`;
}

export const TradingDashboard: React.FC<TradingDashboardProps> = ({
  profile,
  initialSymbol = 'GC=F',
  paymentGatewayState,
  gatewaySettings,
  customHolidays = [],
  onBackToMainDashboard,
  onGoToInvestments,
  onNotify,
}) => {
  const canInvestInTrading = Number(profile.totalInvested || 0) >= TRADING_MIN_PLAN_REQUIRED_FCFA;
  const withdrawalWindow = getWithdrawalWindowStatus(Date.now(), profile.countryCode, customHolidays);
  const [subTab, setSubTab] = useState<TradingSubTab>('terminal');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol);
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [selectedQuote, setSelectedQuote] = useState<MarketQuote | null>(null);

  const handleQuoteSelected = useCallback((q: MarketQuote) => {
    setSelectedQuote((prev) =>
      prev && prev.symbol === q.symbol && prev.price === q.price && prev.changePercent === q.changePercent
        ? prev
        : q
    );
    setSelectedSymbol((prev) => (prev === q.symbol ? prev : q.symbol));
  }, []);

  const [wallet, setWallet] = useState<TradingWallet>({
    userId: profile.uid,
    availableBalance: 0,
    lockedBalance: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    totalWithdrawalFeesPaid: 0,
    totalProfitSharePaid: 0,
    totalRealizedPnl: 0,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  });
  const [orders, setOrders] = useState<TradingOrder[]>([]);
  const [deposits, setDeposits] = useState<TradingDepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<TradingWithdrawalRequest[]>([]);
  const [aiSessions, setAiSessions] = useState<TradingAiSession[]>([]);

  // Mandatory Risk Disclaimer Modal
  const [showRiskModal, setShowRiskModal] = useState(false);
  const [riskChecked, setRiskChecked] = useState(false);
  const [riskBusy, setRiskBusy] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);

  // Manual Order Ticket
  const [orderDirection, setOrderDirection] = useState<TradingDirection>('BUY');
  const [orderStake, setOrderStake] = useState('1000');
  const [orderSlPct, setOrderSlPct] = useState('2');
  const [orderTpPct, setOrderTpPct] = useState('4');
  const [orderBusy, setOrderBusy] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);

  // AI Trading Studio (Modes 1, 2, 3)
  const [aiMode, setAiMode] = useState<Exclude<TradingAiMode, 'manual'>>('ai_target_24h');
  const [aiCapital, setAiCapital] = useState('5000');
  const [aiTarget24h, setAiTarget24h] = useState('1000');
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiStarting, setAiStarting] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<TradingAiAnalysis | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Trading Wallet Recharge / Withdrawal
  const [walletAction, setWalletAction] = useState<'deposit' | 'withdraw'>('deposit');
  const [depositChannel, setDepositChannel] = useState<'online' | 'manual'>(
    paymentGatewayState.isConfigured ? 'online' : 'manual'
  );
  const [amountInput, setAmountInput] = useState('1000');
  const [operator, setOperator] = useState<MobileOperatorId>(profile.preferredOperator);
  const [phone, setPhone] = useState(profile.phoneNumber);
  const [manualRef, setManualRef] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  const countryInfo = getCountryByCode(profile.countryCode);
  const countryOperators = countryInfo.operators
    .map((id) => MOBILE_OPERATORS[id])
    .filter(Boolean);
  const fallbackOperators =
    countryOperators.length > 0 ? countryOperators : Object.values(MOBILE_OPERATORS);

  useEffect(() => {
    if (initialSymbol) setSelectedSymbol(initialSymbol);
  }, [initialSymbol]);

  useEffect(() => {
    void ensureTradingWallet(profile.uid).catch(() => {});

    const unsubWallet = onSnapshot(
      doc(db, 'tradingWallets', profile.uid),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setWallet({
          userId: profile.uid,
          availableBalance: Number(d.availableBalance ?? 0),
          lockedBalance: Number(d.lockedBalance ?? 0),
          totalDeposited: Number(d.totalDeposited ?? 0),
          totalWithdrawn: Number(d.totalWithdrawn ?? 0),
          totalWithdrawalFeesPaid: Number(d.totalWithdrawalFeesPaid ?? 0),
          totalProfitSharePaid: Number(d.totalProfitSharePaid ?? 0),
          totalRealizedPnl: Number(d.totalRealizedPnl ?? 0),
          riskAcknowledgedAtMs: d.riskAcknowledgedAt?.toMillis?.(),
          createdAtMs: d.createdAt?.toMillis?.() ?? Date.now(),
          updatedAtMs: d.updatedAt?.toMillis?.() ?? Date.now(),
        });
      },
      () => {}
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'tradingOrders'), where('userId', '==', profile.uid), limit(100)),
      (snap) => {
        const list: TradingOrder[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            userName: String(data.userName || ''),
            symbol: String(data.symbol),
            name: String(data.name || data.symbol),
            category: data.category,
            direction: data.direction === 'SELL' ? 'SELL' : 'BUY',
            stakeFcfa: Number(data.stakeFcfa ?? 0),
            entryPrice: Number(data.entryPrice ?? 0),
            stopLossPrice: data.stopLossPrice ? Number(data.stopLossPrice) : undefined,
            takeProfitPrice: data.takeProfitPrice ? Number(data.takeProfitPrice) : undefined,
            origin: data.origin || 'manual',
            sessionId: data.sessionId ? String(data.sessionId) : undefined,
            status: data.status === 'closed' ? 'closed' : 'open',
            exitPrice: data.exitPrice ? Number(data.exitPrice) : undefined,
            grossPnlFcfa:
              data.grossPnlFcfa !== undefined ? Number(data.grossPnlFcfa) : undefined,
            platformShareFcfa:
              data.platformShareFcfa !== undefined ? Number(data.platformShareFcfa) : undefined,
            traderNetFcfa:
              data.traderNetFcfa !== undefined ? Number(data.traderNetFcfa) : undefined,
            exitReason: data.exitReason ? String(data.exitReason) : undefined,
            openedAtMs: data.openedAt?.toMillis?.() ?? Date.now(),
            closedAtMs: data.closedAt?.toMillis?.(),
            updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
          };
        });
        list.sort((a, b) => b.openedAtMs - a.openedAtMs);
        setOrders(list);
      },
      () => {}
    );

    const unsubDeps = onSnapshot(
      query(collection(db, 'tradingDeposits'), where('userId', '==', profile.uid), limit(50)),
      (snap) => {
        const list: TradingDepositRequest[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            userName: String(data.userName || ''),
            countryCode: data.countryCode,
            operator: data.operator,
            phoneNumber: String(data.phoneNumber || ''),
            channel: data.channel === 'online' ? 'online' : 'manual',
            amount: Number(data.amount ?? 0),
            feeAmount: Number(data.feeAmount ?? 0),
            netAmount: Number(data.netAmount ?? 0),
            paymentReference: String(data.paymentReference || ''),
            status: data.status,
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setDeposits(list);
      },
      () => {}
    );

    const unsubWds = onSnapshot(
      query(collection(db, 'tradingWithdrawals'), where('userId', '==', profile.uid), limit(50)),
      (snap) => {
        const list: TradingWithdrawalRequest[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            userName: String(data.userName || ''),
            countryCode: data.countryCode,
            operator: data.operator,
            phoneNumber: String(data.phoneNumber || ''),
            amountGross: Number(data.amountGross ?? 0),
            feeAmount: Number(data.feeAmount ?? 0),
            amountNet: Number(data.amountNet ?? 0),
            reference: String(data.reference || ''),
            status: data.status,
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setWithdrawals(list);
      },
      () => {}
    );

    const unsubSessions = onSnapshot(
      query(collection(db, 'tradingAiSessions'), where('userId', '==', profile.uid), limit(30)),
      (snap) => {
        const list: TradingAiSession[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            mode: data.mode,
            symbol: String(data.symbol),
            capitalAllocatedFcfa: Number(data.capitalAllocatedFcfa ?? 0),
            target24hFcfa:
              data.target24hFcfa !== undefined ? Number(data.target24hFcfa) : undefined,
            realismLevel: data.realismLevel,
            sliceSizeFcfa: Number(data.sliceSizeFcfa ?? 0),
            slicesExecuted: Number(data.slicesExecuted ?? 0),
            maxSlices: Number(data.maxSlices ?? 1),
            globalStopLossFcfa: Number(data.globalStopLossFcfa ?? 0),
            realizedPnlFcfa: Number(data.realizedPnlFcfa ?? 0),
            status: data.status,
            rationale: String(data.rationale || ''),
            createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAiSessions(list);
      },
      () => {}
    );

    return () => {
      unsubWallet();
      unsubOrders();
      unsubDeps();
      unsubWds();
      unsubSessions();
    };
  }, [profile.uid]);

  const openOrders = useMemo(() => orders.filter((o) => o.status === 'open'), [orders]);
  const closedOrders = useMemo(() => orders.filter((o) => o.status === 'closed'), [orders]);
  const activeSessions = useMemo(
    () => aiSessions.filter((s) => s.status === 'active'),
    [aiSessions]
  );

  const requireRiskAcceptance = (action: () => void) => {
    if (wallet.riskAcknowledgedAtMs) {
      action();
      return;
    }
    pendingActionRef.current = action;
    setRiskChecked(false);
    setShowRiskModal(true);
  };

  const handleConfirmRisk = async () => {
    if (!riskChecked || riskBusy) return;
    setRiskBusy(true);
    try {
      await acknowledgeTradingRisk(profile.uid);
      setShowRiskModal(false);
      onNotify('success', 'Avertissement de risque validé. Vous pouvez maintenant trader.');
      const next = pendingActionRef.current;
      pendingActionRef.current = null;
      if (next) next();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setRiskBusy(false);
    }
  };

  const getLivePrice = (symbol: string, fallback: number): number => {
    const q = quotes.find((item) => item.symbol === symbol);
    return q && q.price > 0 ? q.price : fallback;
  };

  const handlePlaceManualOrder = async () => {
    if (!canInvestInTrading) {
      onNotify(
        'error',
        `Vous devez d’abord investir dans un palier de ${formatFCFA(TRADING_MIN_PLAN_REQUIRED_FCFA)} ou plus pour investir dans la partie Trading.`
      );
      return;
    }
    const quote = selectedQuote || quotes.find((q) => q.symbol === selectedSymbol);
    if (!quote) {
      onNotify('error', 'Veuillez attendre le chargement du cours en direct.');
      return;
    }
    const stake = Math.round(Number(orderStake));
    if (!Number.isFinite(stake) || stake < TRADING_MIN_ORDER_STAKE_FCFA) {
      onNotify(
        'error',
        `Mise minimale : ${formatFCFA(TRADING_MIN_ORDER_STAKE_FCFA)}.`
      );
      return;
    }
    if (wallet.availableBalance < stake) {
      onNotify(
        'error',
        `Solde Trading insuffisant. Rechargez dès ${formatFCFA(TRADING_MIN_DEPOSIT_FCFA)} (0 % frais).`
      );
      setSubTab('wallet');
      setWalletAction('deposit');
      return;
    }

    const slPct = Math.max(0.2, Math.min(50, Number(orderSlPct) || 2)) / 100;
    const tpPct = Math.max(0.2, Math.min(100, Number(orderTpPct) || 4)) / 100;
    const stopLossPrice =
      orderDirection === 'BUY' ? quote.price * (1 - slPct) : quote.price * (1 + slPct);
    const takeProfitPrice =
      orderDirection === 'BUY' ? quote.price * (1 + tpPct) : quote.price * (1 - tpPct);

    setOrderBusy(true);
    try {
      await openTradingOrder({
        userId: profile.uid,
        userName: profile.displayName,
        quote,
        direction: orderDirection,
        stakeFcfa: stake,
        stopLossPrice,
        takeProfitPrice,
        origin: 'manual',
      });
      onNotify(
        'success',
        `Ordre ${orderDirection === 'BUY' ? 'ACHAT' : 'VENTE'} ouvert sur ${quote.name} (${formatFCFA(stake)}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible d’ouvrir l’ordre.');
    } finally {
      setOrderBusy(false);
    }
  };

  const handleCloseOrder = async (order: TradingOrder, reason?: string) => {
    if (closingId) return;
    setClosingId(order.id);
    try {
      const livePrice = getLivePrice(order.symbol, order.entryPrice);
      const res = await closeTradingOrder({
        order,
        exitPrice: livePrice,
        exitReason: reason || 'Clôture manuelle au cours réel',
      });
      if (res.grossPnlFcfa > 0) {
        onNotify(
          'success',
          `Position clôturée : +${formatFCFA(res.traderNetFcfa)} net pour vous (part plateforme 30 % : ${formatFCFA(res.platformShareFcfa)}).`
        );
      } else {
        onNotify(
          'error',
          `Position clôturée : ${formatFCFA(res.traderNetFcfa)} (0 % prélevé par la plateforme sur les pertes).`
        );
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Clôture impossible.');
    } finally {
      setClosingId(null);
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (aiAnalyzing) return;
    const capital = Math.round(Number(aiCapital));
    if (!Number.isFinite(capital) || capital < TRADING_MIN_ORDER_STAKE_FCFA) {
      setAiError(`Montant minimum à analyser : ${formatFCFA(TRADING_MIN_ORDER_STAKE_FCFA)}.`);
      return;
    }
    setAiAnalyzing(true);
    setAiError(null);
    try {
      const analysis = await fetchTradingAiAnalysis({
        symbol: selectedSymbol,
        mode: aiMode,
        capitalFcfa: capital,
        target24hFcfa: aiMode === 'ai_target_24h' ? Math.max(0, Number(aiTarget24h) || 0) : undefined,
        range: '1d',
      });
      setAiAnalysis(analysis);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Analyse IA indisponible.');
      setAiAnalysis(null);
    } finally {
      setAiAnalyzing(false);
    }
  };

  const handleExecuteAiPlan = async () => {
    if (!canInvestInTrading) {
      onNotify(
        'error',
        `Vous devez d’abord investir dans un palier de ${formatFCFA(TRADING_MIN_PLAN_REQUIRED_FCFA)} ou plus pour utiliser le Trading IA.`
      );
      return;
    }
    if (!aiAnalysis || aiStarting) return;
    const quote = quotes.find((q) => q.symbol === aiAnalysis.symbol) || selectedQuote;
    if (!quote) {
      onNotify('error', 'Cours en direct indisponible pour cet actif.');
      return;
    }
    if (aiAnalysis.direction === 'HOLD') {
      onNotify('error', 'L’IA recommande d’attendre (HOLD) — aucun ordre placé.');
      return;
    }
    const capital = Math.round(Number(aiCapital));
    const sliceSize = Math.max(
      TRADING_MIN_ORDER_STAKE_FCFA,
      Math.round(capital * aiAnalysis.suggestedSliceRatio)
    );
    if (wallet.availableBalance < sliceSize) {
      onNotify(
        'error',
        `Solde Trading insuffisant (${formatFCFA(wallet.availableBalance)}) pour lancer la première micro-position (${formatFCFA(sliceSize)}).`
      );
      setSubTab('wallet');
      setWalletAction('deposit');
      return;
    }

    setAiStarting(true);
    try {
      const sessionId = await createTradingAiSession({
        userId: profile.uid,
        mode: aiMode,
        symbol: aiAnalysis.symbol,
        capitalAllocatedFcfa: capital,
        target24hFcfa: aiMode === 'ai_target_24h' ? Number(aiTarget24h) || 0 : undefined,
        realismLevel: aiAnalysis.realismLevel,
        sliceSizeFcfa: Math.min(sliceSize, capital),
        maxSlices: aiAnalysis.suggestedSlices,
        globalStopLossFcfa: Math.round(capital * aiAnalysis.globalStopLossRatio),
        rationale: aiAnalysis.summary,
      });

      await openTradingOrder({
        userId: profile.uid,
        userName: profile.displayName,
        quote,
        direction: aiAnalysis.direction,
        stakeFcfa: Math.min(sliceSize, wallet.availableBalance),
        stopLossPrice: aiAnalysis.stopLoss,
        takeProfitPrice: aiAnalysis.takeProfit,
        origin: aiMode,
        sessionId,
      });

      await updateTradingAiSession(
        {
          id: sessionId,
          slicesExecuted: 0,
          realizedPnlFcfa: 0,
          status: 'active',
          rationale: aiAnalysis.summary,
        },
        { slicesExecuted: 1 }
      );

      onNotify(
        'success',
        `Session ${MODE_LABELS[aiMode].title} activée : micro-position ${aiAnalysis.direction} de ${formatFCFA(Math.min(sliceSize, wallet.availableBalance))} placée sur ${quote.name}.`
      );
      setSubTab('terminal');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lancement IA impossible.');
    } finally {
      setAiStarting(false);
    }
  };

  const handleStopSession = async (session: TradingAiSession) => {
    try {
      await updateTradingAiSession(session, { status: 'stopped' });
      onNotify('success', `Session IA sur ${session.symbol} arrêtée.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur d’arrêt.');
    }
  };

  const handleWalletSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (walletBusy) return;
    const amt = Math.round(Number(amountInput));
    setCheckoutUrl(null);

    setWalletBusy(true);
    try {
      if (walletAction === 'deposit') {
        if (!canInvestInTrading) {
          throw new Error(
            `Recharge Trading réservée aux membres ayant déjà investi dans un palier de ${formatFCFA(TRADING_MIN_PLAN_REQUIRED_FCFA)} ou plus.`
          );
        }
        if (!Number.isFinite(amt) || amt < TRADING_MIN_DEPOSIT_FCFA) {
          throw new Error(
            `Montant minimum de recharge Trading : ${formatFCFA(TRADING_MIN_DEPOSIT_FCFA)} (0 % frais).`
          );
        }

        if (depositChannel === 'online' && paymentGatewayState.isConfigured) {
          const idempotencyKey = generateIdempotencyKey();
          const email = auth.currentUser?.email || `${profile.uid}@koracapital.local`;
          const networkMap: Record<string, string> = {
            mtn: 'MTN',
            orange: 'ORANGE',
            airtel: 'AIRTEL',
            moov: 'MOOV',
            muni: 'MUNI',
          };
          let refCode = `TRD-${idempotencyKey.slice(0, 10).toUpperCase()}`;

          try {
            const res = await initiateSoftpayDeposit({
              userId: profile.uid,
              userName: profile.displayName,
              idempotencyKey,
              amount: amt,
              currency: 'XAF',
              country: profile.countryCode,
              network: networkMap[operator] || 'MTN',
              phone,
              email,
              feeChargeMode: gatewaySettings.feeChargeMode,
              purpose: 'trading',
            });
            if (res.id) refCode = `MOB-${res.id.slice(-8).toUpperCase()}`;
            if (res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url)) {
              setCheckoutUrl(res.checkout_url);
            }
          } catch {
            const hosted = await initiateHostedCheckoutDeposit({
              userId: profile.uid,
              userName: profile.displayName,
              amount: amt,
              currency: 'XAF',
              country: profile.countryCode,
              phone,
              email,
              feeChargeMode: gatewaySettings.feeChargeMode,
              purpose: 'trading',
            });
            if (hosted.id) refCode = `CHK-${hosted.id.slice(-8).toUpperCase()}`;
            if (hosted.checkout_url && isSafeHttpsCheckoutUrl(hosted.checkout_url)) {
              setCheckoutUrl(hosted.checkout_url);
            }
          }

          await submitTradingDepositRequest({
            userId: profile.uid,
            userName: profile.displayName,
            countryCode: profile.countryCode,
            operator,
            phoneNumber: phone,
            channel: 'online',
            amount: amt,
            paymentReference: refCode,
          });

          onNotify(
            'success',
            `Paiement Mobile Money initié (${formatFCFA(amt)}, 0 % frais). Votre portefeuille Trading sera crédité dès confirmation.`
          );
        } else {
          await submitTradingDepositRequest({
            userId: profile.uid,
            userName: profile.displayName,
            countryCode: profile.countryCode,
            operator,
            phoneNumber: phone,
            channel: 'manual',
            amount: amt,
            paymentReference: manualRef,
          });
          setManualRef('');
          onNotify(
            'success',
            `Demande de recharge Trading (${formatFCFA(amt)}, 0 % frais) envoyée pour validation.`
          );
        }
      } else {
        if (!Number.isFinite(amt) || amt < TRADING_MIN_WITHDRAWAL_FCFA) {
          throw new Error(
            `Montant minimum de retrait Trading : ${formatFCFA(TRADING_MIN_WITHDRAWAL_FCFA)}.`
          );
        }
        const res = await submitTradingWithdrawalRequest({
          userId: profile.uid,
          userName: profile.displayName,
          countryCode: profile.countryCode,
          operator,
          phoneNumber: phone,
          amountGross: amt,
          customHolidays,
        });
        onNotify(
          'success',
          `Retrait Trading enregistré : ${formatFCFA(res.amountNet)} net (${formatFCFA(res.feeAmount)} frais 15 %) · ${res.scheduledLabel} · Réf. ${res.reference}.`
        );
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setWalletBusy(false);
    }
  };

  const wdrAmountNum = Math.max(0, Math.round(Number(amountInput) || 0));
  const wdrFeePreview = Math.round(wdrAmountNum * TRADING_WITHDRAWAL_FEE_RATE);
  const wdrNetPreview = Math.max(0, wdrAmountNum - wdrFeePreview);

  const activeQuote = selectedQuote || quotes.find((q) => q.symbol === selectedSymbol) || null;
  const targetRatioPct =
    Number(aiCapital) > 0 ? ((Number(aiTarget24h) || 0) / Number(aiCapital)) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Dedicated Trading Sub-Dashboard Header */}
      <section className="rounded-2xl bg-gradient-to-r from-[#EFF6FF] via-[#FFFFFF] to-[#FFFFFF] border border-[#BFDBFE] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onBackToMainDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E40AF] hover:text-[#1E40AF] mb-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Retour tableau de bord KoraCapital</span>
            </button>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight font-display">
              Espace Trading &amp; Pilote IA (Portefeuille dédié)
            </h2>
            <p className="text-xs text-[#475569] leading-relaxed max-w-3xl">
              Trading interne indexé sur les vrais cours mondiaux (aucun courtier externe). Recharge dès <strong>1 000 FCFA (0 % frais)</strong> · Retrait dès <strong>1 000 FCFA (15 % frais)</strong> · Partage des gains : <strong>70 % trader / 30 % plateforme</strong> (0 % sur les pertes).
            </p>
          </div>
          {!wallet.riskAcknowledgedAtMs && (
            <button
              type="button"
              onClick={() => requireRiskAcceptance(() => {})}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-4 h-4 text-amber-800" />
              <span>Accepter l’avertissement de risque</span>
            </button>
          )}
        </div>

        {/* Dedicated Trading Wallet KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[11px] text-[#64748B] block">Solde Trading disponible</span>
            <span className="text-lg sm:text-xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-1 block">
              {formatFCFA(wallet.availableBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[11px] text-[#64748B] block">Capital engagé (ordres ouverts)</span>
            <span className="text-lg sm:text-xl font-extrabold text-[#1E40AF] font-mono tabular-nums mt-1 block">
              {formatFCFA(wallet.lockedBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[11px] text-[#64748B] block">P&amp;L net réalisé (70 % trader)</span>
            <span
              className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums mt-1 block ${
                wallet.totalRealizedPnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {wallet.totalRealizedPnl >= 0 ? '+' : ''}
              {formatFCFA(wallet.totalRealizedPnl)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[11px] text-[#64748B] block">Part plateforme 30 % &amp; frais 15 %</span>
            <span className="text-sm sm:text-base font-bold text-[#1E293B] font-mono tabular-nums mt-1.5 block">
              {formatFCFA(wallet.totalProfitSharePaid + wallet.totalWithdrawalFeesPaid)}
            </span>
          </div>
        </div>

        {!canInvestInTrading && (
          <div className="rounded-xl bg-amber-50 border border-[#BFDBFE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-[#1E40AF]" />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[#1E40AF]">
                  Investissement Trading verrouillé (palier de {formatFCFA(TRADING_MIN_PLAN_REQUIRED_FCFA)} requis)
                </p>
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Seuls les membres ayant déjà investi dans un palier de <strong>{formatFCFA(TRADING_MIN_PLAN_REQUIRED_FCFA)} ou plus</strong> peuvent recharger le portefeuille Trading, ouvrir des ordres ou lancer le Trading IA. Progression actuelle : <strong className="font-mono text-[#0F172A]">{formatFCFA(profile.totalInvested || 0)}</strong>.
                </p>
              </div>
            </div>
            {onGoToInvestments && (
              <button
                type="button"
                onClick={onGoToInvestments}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 hover:brightness-105"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Voir les paliers</span>
              </button>
            )}
          </div>
        )}

        {/* Sub-dashboard Navigation */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
          {(
            [
              { id: 'terminal', label: `Terminal & Ordres (${openOrders.length})`, icon: <TrendingUp className="w-3.5 h-3.5" /> },
              { id: 'ai', label: 'Trading IA (3 modes)', icon: <Bot className="w-3.5 h-3.5" /> },
              { id: 'wallet', label: 'Recharge & Retrait', icon: <Wallet className="w-3.5 h-3.5" /> },
              { id: 'history', label: `Historique (${closedOrders.length})`, icon: <History className="w-3.5 h-3.5" /> },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? 'bg-[#1E40AF] text-white'
                  : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* TAB 1: TERMINAL & MANUAL ORDERS */}
      {subTab === 'terminal' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 min-w-0">
              <LiveMarketSection
                compactMode
                initialSymbol={selectedSymbol}
                onQuotesUpdated={setQuotes}
                onQuoteSelected={handleQuoteSelected}
              />
            </div>

            {/* Order Ticket */}
            <div className="xl:col-span-4 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">Ticket d’ordre</h3>
                  <p className="text-[11px] text-[#64748B]">
                    Exécution instantanée au cours réel du marché
                  </p>
                </div>
                {activeQuote && (
                  <span className="text-sm font-extrabold font-mono text-[#1E40AF]">
                    {formatPrice(activeQuote.price, activeQuote.currency)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOrderDirection('BUY')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
                    orderDirection === 'BUY'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-[#FFFFFF] text-[#475569] border-[#E2E8F0]'
                  }`}
                >
                  <TrendingUp className="w-4 h-4" />
                  <span>ACHAT (Hausse)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderDirection('SELL')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
                    orderDirection === 'SELL'
                      ? 'bg-rose-500 text-white border-rose-400'
                      : 'bg-[#FFFFFF] text-[#475569] border-[#E2E8F0]'
                  }`}
                >
                  <TrendingDown className="w-4 h-4" />
                  <span>VENTE (Baisse)</span>
                </button>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-[#475569] font-semibold block">
                  Mise en FCFA (min {TRADING_MIN_ORDER_STAKE_FCFA} FCFA)
                </label>
                <input
                  type="number"
                  min={TRADING_MIN_ORDER_STAKE_FCFA}
                  step={50}
                  value={orderStake}
                  onChange={(e) => setOrderStake(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[500, 1000, 2500, 5000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOrderStake(String(val))}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-[11px] font-mono text-[#475569] hover:border-[#BFDBFE] cursor-pointer"
                    >
                      {val.toLocaleString('fr-FR')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#64748B] block mb-1">
                    Stop-Loss (%)
                  </label>
                  <input
                    type="number"
                    min={0.2}
                    max={50}
                    step={0.2}
                    value={orderSlPct}
                    onChange={(e) => setOrderSlPct(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs font-mono text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#64748B] block mb-1">
                    Take-Profit (%)
                  </label>
                  <input
                    type="number"
                    min={0.2}
                    max={100}
                    step={0.2}
                    value={orderTpPct}
                    onChange={(e) => setOrderTpPct(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs font-mono text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-3 text-[11px] text-[#475569] space-y-1">
                <div className="flex justify-between">
                  <span>Partage sur gain</span>
                  <strong className="text-emerald-700">70 % vous / 30 % plateforme</strong>
                </div>
                <div className="flex justify-between">
                  <span>Prélèvement sur perte</span>
                  <strong className="text-[#0F172A]">0 % (perte max = mise)</strong>
                </div>
              </div>

              <button
                type="button"
                disabled={orderBusy || !activeQuote}
                onClick={() => requireRiskAcceptance(() => void handlePlaceManualOrder())}
                className="w-full py-3 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
              >
                {orderBusy
                  ? 'Ouverture de la position...'
                  : `Placer ${orderDirection === 'BUY' ? 'ACHAT' : 'VENTE'} · ${activeQuote?.name || selectedSymbol}`}
              </button>

              <button
                type="button"
                onClick={() => setSubTab('ai')}
                className="w-full py-2.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] text-xs font-bold hover:bg-[#EFF6FF] cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Laisser l’IA analyser &amp; trader</span>
              </button>
            </div>
          </div>

          {/* Open Positions */}
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">
              Positions ouvertes ({openOrders.length})
            </h3>
            {openOrders.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4 text-center">
                Aucune position ouverte. Utilisez le ticket d’ordre ou le Pilote IA pour commencer.
              </p>
            ) : (
              <div className="space-y-3">
                {openOrders.map((order) => {
                  const livePrice = getLivePrice(order.symbol, order.entryPrice);
                  const live = calculateUnrealizedOrderPnl(order, livePrice);
                  return (
                    <div
                      key={order.id}
                      className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-extrabold ${
                              order.direction === 'BUY' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {order.direction === 'BUY' ? 'ACHAT' : 'VENTE'}
                          </span>
                          <span className="font-bold text-[#0F172A]">{order.name}</span>
                          <span className="font-mono text-[#64748B]">{order.symbol}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-[#1E40AF] font-semibold">
                            {order.origin === 'manual' ? 'Manuel' : MODE_LABELS[order.origin].title}
                          </span>
                        </div>
                        <p className="text-[#64748B] font-mono tabular-nums">
                          Mise {formatFCFA(order.stakeFcfa)} · Entrée {livePrice ? order.entryPrice.toFixed(2) : '—'} · Cours actuel {livePrice.toFixed(2)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <div className="text-right font-mono tabular-nums">
                          <p
                            className={`text-sm font-extrabold ${
                              live.traderNetFcfa >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {live.traderNetFcfa >= 0 ? '+' : ''}
                            {formatFCFA(live.traderNetFcfa)} net
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            {live.grossPnlFcfa > 0
                              ? `Part plateforme 30 % : ${formatFCFA(live.platformShareFcfa)}`
                              : `${live.returnPct.toFixed(2)} %`}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={closingId === order.id}
                          onClick={() => void handleCloseOrder(order)}
                          className="px-4 py-2 rounded-xl bg-[#F1F5F9] hover:bg-[#F1F5F9] text-[#0F172A] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          {closingId === order.id ? 'Clôture...' : 'Clôturer'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AI TRADING STUDIO (ALL 3 MODES) */}
      {subTab === 'ai' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="text-lg font-extrabold text-[#0F172A] font-display">
                Pilote de Trading IA (Modes 1, 2 et 3)
              </h3>
              <p className="text-xs text-[#64748B] mt-1">
                Choisissez votre mode d’assistance : l’IA analyse les vraies bougies techniques, fractionne les mises pour limiter le risque et applique un stop-loss global. Partage : 70 % pour vous / 30 % plateforme uniquement sur les gains.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['ai_auto_sl', 'ai_signals', 'ai_target_24h'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setAiMode(m);
                    setAiAnalysis(null);
                  }}
                  className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                    aiMode === m
                      ? 'bg-[#F1F5F9] border-[#BFDBFE]'
                      : 'bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#CBD5E1]'
                  }`}
                >
                  <p className="text-xs font-bold text-[#0F172A]">{MODE_LABELS[m].title}</p>
                  <p className="text-[11px] text-[#64748B] mt-1 leading-snug">
                    {MODE_LABELS[m].subtitle}
                  </p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1.5">
                  Actif boursier à analyser
                </label>
                <select
                  value={selectedSymbol}
                  onChange={(e) => {
                    setSelectedSymbol(e.target.value);
                    setAiAnalysis(null);
                  }}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A]"
                >
                  {quotes.length === 0 ? (
                    <option value="GC=F">Or (XAU/USD) · GC=F</option>
                  ) : (
                    quotes.map((q) => (
                      <option key={q.symbol} value={q.symbol}>
                        {q.name} ({q.symbol}) · {formatPrice(q.price, q.currency)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1.5">
                  Montant investi pour la session (FCFA)
                </label>
                <input
                  type="number"
                  min={TRADING_MIN_ORDER_STAKE_FCFA}
                  step={100}
                  value={aiCapital}
                  onChange={(e) => setAiCapital(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs font-mono text-[#0F172A]"
                />
              </div>
            </div>

            {aiMode === 'ai_target_24h' && (
              <div className="rounded-xl bg-[#FFFFFF] border border-[#BFDBFE] p-4 space-y-2.5">
                <label className="text-xs font-bold text-[#1E40AF] block">
                  Combien voulez-vous gagner en 24h selon votre montant investi ?
                </label>
                <input
                  type="number"
                  min={50}
                  step={50}
                  value={aiTarget24h}
                  onChange={(e) => setAiTarget24h(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A]"
                />
                <p className="text-[11px] text-[#64748B]">
                  Objectif demandé : <strong className="text-[#0F172A]">{targetRatioPct.toFixed(1)} %</strong> du capital en 24h. Plus l’objectif est élevé, plus la volatilité et le risque de perte augmentent.
                </p>
              </div>
            )}

            {aiError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={aiAnalyzing}
              onClick={() => requireRiskAcceptance(() => void handleAnalyzeWithAi())}
              className="w-full py-3 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Bot className="w-4 h-4" />
              <span>
                {aiAnalyzing
                  ? 'Analyse IA des cours en cours...'
                  : 'Analyser le marché avec l’IA'}
              </span>
            </button>

            {aiAnalysis && (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[#64748B]">Signal IA sur {aiAnalysis.name}</p>
                    <p
                      className={`text-xl font-extrabold font-mono ${
                        aiAnalysis.direction === 'BUY'
                          ? 'text-emerald-700'
                          : aiAnalysis.direction === 'SELL'
                          ? 'text-rose-700'
                          : 'text-amber-800'
                      }`}
                    >
                      {aiAnalysis.direction} · Confiance {aiAnalysis.confidence} %
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      aiAnalysis.realismLevel === 'prudent'
                        ? 'text-emerald-700'
                        : aiAnalysis.realismLevel === 'ambitious'
                        ? 'text-amber-800'
                        : 'text-rose-700'
                    }`}
                  >
                    Profil {aiAnalysis.realismLevel === 'prudent'
                      ? 'Prudent'
                      : aiAnalysis.realismLevel === 'ambitious'
                      ? 'Ambitieux'
                      : 'Risque élevé'}
                  </span>
                </div>

                <p className="text-xs text-[#1E293B] leading-relaxed">{aiAnalysis.summary}</p>
                <p className="text-xs text-amber-800/90 leading-relaxed">
                  {aiAnalysis.realismMessage}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] font-mono tabular-nums">
                  <div className="rounded-lg bg-[#FFFFFF] p-2.5">
                    <span className="text-[#64748B] block">Entrée</span>
                    <strong className="text-[#0F172A]">{aiAnalysis.entryPrice.toFixed(2)}</strong>
                  </div>
                  <div className="rounded-lg bg-[#FFFFFF] p-2.5">
                    <span className="text-[#64748B] block">Stop-Loss</span>
                    <strong className="text-rose-700">{aiAnalysis.stopLoss.toFixed(2)}</strong>
                  </div>
                  <div className="rounded-lg bg-[#FFFFFF] p-2.5">
                    <span className="text-[#64748B] block">Take-Profit</span>
                    <strong className="text-emerald-700">{aiAnalysis.takeProfit.toFixed(2)}</strong>
                  </div>
                  <div className="rounded-lg bg-[#FFFFFF] p-2.5">
                    <span className="text-[#64748B] block">Micro-trades</span>
                    <strong className="text-[#1E40AF]">
                      {aiAnalysis.suggestedSlices} tranches
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={aiStarting || aiAnalysis.direction === 'HOLD'}
                    onClick={() => requireRiskAcceptance(() => void handleExecuteAiPlan())}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {aiStarting
                        ? 'Activation...'
                        : aiMode === 'ai_signals'
                        ? 'Valider et exécuter cet ordre'
                        : 'Démarrer le pilote IA (1re micro-position)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiAnalysis(null)}
                    className="py-2.5 px-4 rounded-xl border border-[#E2E8F0] text-[#475569] text-xs font-semibold cursor-pointer"
                  >
                    Ignorer
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Active AI Sessions */}
          <div className="xl:col-span-5 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">
              Sessions IA actives ({activeSessions.length})
            </h3>
            {activeSessions.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6 text-center leading-relaxed">
                Aucune session IA en cours. Lancez une analyse IA à gauche pour activer un mode assisté avec stop-loss automatique.
              </p>
            ) : (
              <div className="space-y-3">
                {activeSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#FFFFFF] border border-[#BFDBFE] p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        {MODE_LABELS[s.mode].title} · {s.symbol}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleStopSession(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <Square className="w-3 h-3" />
                        <span>Arrêter</span>
                      </button>
                    </div>
                    <p className="text-[#64748B] font-mono">
                      Capital {formatFCFA(s.capitalAllocatedFcfa)} · Tranches {s.slicesExecuted}/{s.maxSlices} · SL global {formatFCFA(s.globalStopLossFcfa)}
                    </p>
                    {s.target24hFcfa ? (
                      <p className="text-[#1E40AF] font-mono">
                        Objectif 24h : +{formatFCFA(s.target24hFcfa)}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TRADING WALLET (0% DEPOSIT, 15% WITHDRAWAL) */}
      {subTab === 'wallet' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleWalletSubmit}
            className="lg:col-span-7 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-5"
          >
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setWalletAction('deposit');
                  setAmountInput('1000');
                }}
                className={`py-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  walletAction === 'deposit'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Recharger (0 % frais)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWalletAction('withdraw');
                  setAmountInput('1000');
                }}
                className={`py-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  walletAction === 'withdraw'
                    ? 'bg-[#1E40AF] text-white'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                <span>Retirer (15 % frais)</span>
              </button>
            </div>

            {walletAction === 'deposit' && (
              <div className="flex flex-wrap gap-2">
                {paymentGatewayState.isConfigured && (
                  <button
                    type="button"
                    onClick={() => setDepositChannel('online')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      depositChannel === 'online'
                        ? 'bg-[#F1F5F9] border-[#BFDBFE] text-[#0F172A]'
                        : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#64748B]'
                    }`}
                  >
                    Paiement Mobile Money en ligne
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDepositChannel('manual')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    depositChannel === 'manual'
                      ? 'bg-[#F1F5F9] border-[#BFDBFE] text-[#0F172A]'
                      : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#64748B]'
                  }`}
                >
                  Dépôt avec référence Mobile Money
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[#475569] font-semibold block mb-1.5">
                  Montant en FCFA (minimum 1 000 FCFA)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={100}
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A]"
                />
              </div>
              <div>
                <label className="text-xs text-[#475569] font-semibold block mb-1.5">
                  Opérateur Mobile Money ({countryInfo.name})
                </label>
                <select
                  value={operator}
                  onChange={(e) => setOperator(e.target.value as MobileOperatorId)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A]"
                >
                  {fallbackOperators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs text-[#475569] font-semibold block mb-1.5">
                Numéro Mobile Money ({getCountryByCode(profile.countryCode).dialCode})
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A]"
              />
            </div>

            {walletAction === 'deposit' && depositChannel === 'manual' && (
              <div>
                <label className="text-xs text-[#475569] font-semibold block mb-1.5">
                  Référence de transaction Mobile Money
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="Ex. MP241227.1234.A12345"
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A]"
                />
              </div>
            )}

            {walletAction === 'withdraw' && (
              <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 text-xs space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between text-[#475569]">
                  <span>Montant brut demandé</span>
                  <span>{formatFCFA(wdrAmountNum)}</span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>Frais plateforme (15 %)</span>
                  <span>-{formatFCFA(wdrFeePreview)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold pt-1.5 border-t border-[#E2E8F0]">
                  <span>Net reçu Mobile Money</span>
                  <span>{formatFCFA(wdrNetPreview)}</span>
                </div>
                <div
                  className={`mt-2 rounded-xl border p-3 leading-relaxed ${
                    withdrawalWindow.mode === 'closed_holiday'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : withdrawalWindow.mode === 'open'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>{withdrawalWindow.badgeLabel}</span>
                    <span className="font-mono tabular-nums">{withdrawalWindow.watTimeLabel}</span>
                  </div>
                  <p className="mt-1 opacity-90">{withdrawalWindow.shortReason}</p>
                </div>
              </div>
            )}

            {checkoutUrl && (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full text-center py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-bold"
              >
                Ouvrir la page de paiement sécurisée
              </a>
            )}

            <button
              type="submit"
              disabled={walletBusy || (walletAction === 'withdraw' && !withdrawalWindow.canSubmitRequest)}
              className="w-full py-3 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {walletBusy
                ? 'Traitement...'
                : walletAction === 'deposit'
                  ? 'Recharger mon portefeuille Trading'
                  : !withdrawalWindow.canSubmitRequest
                    ? 'Retraits fermés · Jour férié'
                    : withdrawalWindow.mode === 'open'
                      ? 'Confirmer le retrait Trading (1h–2h)'
                      : 'Mettre en file pour lundi 08h WAT'}
            </button>
          </form>

          <div className="lg:col-span-5 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4 text-xs">
            <h3 className="text-base font-bold text-[#0F172A]">Conditions du portefeuille Trading</h3>
            <div className="space-y-2.5 text-[#475569] leading-relaxed">
              <p className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Portefeuille strictement séparé de vos investissements KoraCapital classiques.</span>
              </p>
              <p className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>Recharge dès 1 000 FCFA avec <strong>0 % de frais de dépôt</strong>.</span>
              </p>
              <p className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                <span>Retrait dès 1 000 FCFA avec <strong>15 % de frais</strong>.</span>
              </p>
              <p className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1E40AF] shrink-0 mt-0.5" />
                <span>Partage des bénéfices : <strong>70 % trader / 30 % plateforme</strong> (0 % sur les pertes).</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: HISTORY */}
      {subTab === 'history' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3 overflow-x-auto">
            <h3 className="text-base font-bold text-[#0F172A]">Positions clôturées ({closedOrders.length})</h3>
            <table className="w-full text-left border-collapse text-xs min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                  <th className="py-2.5 pr-4">Actif</th>
                  <th className="py-2.5 px-3">Sens</th>
                  <th className="py-2.5 px-3 text-right">Mise</th>
                  <th className="py-2.5 px-3 text-right">Brut</th>
                  <th className="py-2.5 px-3 text-right">Part plateforme (30 %)</th>
                  <th className="py-2.5 pl-3 text-right">Net trader (70 %)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                {closedOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 pr-4 font-sans text-[#0F172A] font-semibold">{o.name}</td>
                    <td className={`py-3 px-3 font-bold ${o.direction === 'BUY' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {o.direction}
                    </td>
                    <td className="py-3 px-3 text-right text-[#475569]">{formatFCFA(o.stakeFcfa)}</td>
                    <td className={`py-3 px-3 text-right ${(o.grossPnlFcfa ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatFCFA(o.grossPnlFcfa ?? 0)}
                    </td>
                    <td className="py-3 px-3 text-right text-amber-800">
                      {formatFCFA(o.platformShareFcfa ?? 0)}
                    </td>
                    <td className={`py-3 pl-3 text-right font-bold ${(o.traderNetFcfa ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatFCFA(o.traderNetFcfa ?? 0)}
                    </td>
                  </tr>
                ))}
                {closedOrders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center font-sans text-[#64748B]">
                      Aucun trade clôturé pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0F172A]">Recharges Trading ({deposits.length})</h3>
              {deposits.length === 0 ? (
                <p className="text-[#64748B]">Aucune recharge enregistrée.</p>
              ) : (
                deposits.map((d) => (
                  <div key={d.id} className="flex justify-between py-2 border-b border-[#E2E8F0] last:border-0">
                    <div>
                      <p className="font-semibold text-[#0F172A]">{formatFCFA(d.amount)} (0 % frais)</p>
                      <p className="text-[11px] font-mono text-[#64748B]">{d.paymentReference}</p>
                    </div>
                    <span className={d.status === 'approved' ? 'text-emerald-700' : d.status === 'rejected' ? 'text-rose-700' : 'text-amber-800'}>
                      {d.status === 'approved' ? 'Crédité' : d.status === 'rejected' ? 'Rejeté' : 'En attente'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0F172A]">Retraits Trading ({withdrawals.length})</h3>
              {withdrawals.length === 0 ? (
                <p className="text-[#64748B]">Aucun retrait enregistré.</p>
              ) : (
                withdrawals.map((w) => (
                  <div key={w.id} className="flex justify-between py-2 border-b border-[#E2E8F0] last:border-0">
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {formatFCFA(w.amountNet)} net <span className="text-[#64748B]">(frais {formatFCFA(w.feeAmount)})</span>
                      </p>
                      <p className="text-[11px] font-mono text-[#64748B]">{w.reference}</p>
                    </div>
                    <span className={w.status === 'paid' ? 'text-emerald-700' : w.status === 'rejected' ? 'text-rose-700' : 'text-amber-800'}>
                      {w.status === 'paid' ? 'Payé' : w.status === 'rejected' ? 'Remboursé' : 'En attente'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY PROFESSIONAL RISK DISCLAIMER MODAL */}
      {showRiskModal && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-xs flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="max-w-lg w-full max-h-[92dvh] overflow-y-auto rounded-2xl bg-[#FFFFFF] border border-amber-500/45 p-5 sm:p-6 space-y-4 my-auto">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#0F172A] font-display">
                  Avertissement professionnel sur les risques
                </h3>
                <p className="text-xs text-amber-800 mt-0.5">
                  Lecture et acceptation obligatoires avant de trader
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 text-xs text-[#1E293B] leading-relaxed space-y-2.5">
              <p>
                Le trading sur actifs financiers comporte un <strong>risque réel de perte partielle ou totale</strong> du capital engagé. Les analyses et micro-positions assistées par intelligence artificielle ne garantissent jamais de gains futurs.
              </p>
              <p>
                Cet espace fonctionne sur un <strong>registre interne indexé sur les vrais cours du marché</strong> (aucun courtier boursier externe connecté). Les gains nets réalisés sont répartis à <strong>70 % pour vous et 30 % pour la plateforme</strong> ; la plateforme prélève 0 % sur les pertes et vos pertes sont strictement plafonnées à votre mise.
              </p>
              <p>
                N’engagez que des sommes que vous pouvez vous permettre de perdre.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={riskChecked}
                onChange={(e) => setRiskChecked(e.target.checked)}
                className="mt-0.5 accent-[#1E40AF]"
              />
              <span>
                J’ai lu et compris que le trading comporte des risques de perte réelle en capital et que l’assistance IA ne garantit aucun bénéfice.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowRiskModal(false);
                  pendingActionRef.current = null;
                }}
                className="px-4 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#475569] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!riskChecked || riskBusy}
                onClick={() => void handleConfirmRisk()}
                className="px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {riskBusy ? 'Enregistrement...' : 'J’accepte et je continue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
