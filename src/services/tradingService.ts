import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  TRADING_MIN_DEPOSIT_FCFA,
  TRADING_MIN_ORDER_STAKE_FCFA,
  TRADING_MIN_WITHDRAWAL_FCFA,
  TRADING_WITHDRAWAL_FEE_RATE,
} from '../constants/koraData';
import { secureRandomToken, secureUuid } from '../utils/cryptoRandom';
import { calculateUnrealizedOrderPnl } from '../utils/tradingMath';
import {
  CemacCountryCode,
  MarketQuote,
  MobileOperatorId,
  PlatformHoliday,
  TradingAiAnalysis,
  TradingAiMode,
  TradingAiSession,
  TradingAiSessionStatus,
  TradingDepositRequest,
  TradingDirection,
  TradingOrder,
  TradingWallet,
  TradingWithdrawalRequest,
} from '../types/kora';
import { getWithdrawalWindowStatus } from '../utils/cemacSchedule';
import { apiUrl } from '../utils/apiUrl';
import { MarketRangeKey } from './marketService';

export const TRADING_MIN_PLAN_REQUIRED_FCFA = 3500;

async function assertTradingInvestmentEligibility(userId: string): Promise<void> {
  const userSnap = await getDoc(doc(db, 'users', userId));
  const totalInvested = userSnap.exists() ? Number(userSnap.data()?.totalInvested || 0) : 0;
  if (!Number.isFinite(totalInvested) || totalInvested < TRADING_MIN_PLAN_REQUIRED_FCFA) {
    throw new Error(
      `Accès Trading réservé aux membres ayant déjà investi dans un palier de ${TRADING_MIN_PLAN_REQUIRED_FCFA.toLocaleString('fr-FR')} FCFA ou plus.`
    );
  }
}

const SERVER_TRADING_API_ENABLED = import.meta.env.VITE_SERVER_ADMIN_IAM === 'true';

async function callTradingApi<T>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<{ fallback: true } | { fallback: false; data: T }> {
  if (!SERVER_TRADING_API_ENABLED) {
    return { fallback: true };
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Connexion requise pour cette opération Trading.');
  }
  let token = '';
  try {
    token = await user.getIdToken();
  } catch {
    return { fallback: true };
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(endpoint), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { fallback: true };
  }

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 503 && payload.code === 'admin_firestore_unavailable') {
    return { fallback: true };
  }
  if (!res.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : `Opération Trading refusée (${res.status}).`
    );
  }
  return { fallback: false, data: payload as T };
}

export {
  calculateUnrealizedOrderPnl,
  computeBollinger,
  computeEMA,
  computeRSI,
  computeSentiment,
  computeSMA,
} from '../utils/tradingMath';
export type { BollingerPoint, MarketSentiment } from '../utils/tradingMath';

export function generateTradingRef(prefix: string): string {
  const rand = secureRandomToken(6);
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

export function makeSafeDocId(prefix: string): string {
  const rand = secureUuid().replace(/-/g, '').slice(0, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

// ============================================================================
// SERVER AI ANALYST
// ============================================================================

export async function fetchTradingAiAnalysis(params: {
  symbol: string;
  mode: Exclude<TradingAiMode, 'manual'>;
  capitalFcfa: number;
  target24hFcfa?: number;
  range?: MarketRangeKey;
}): Promise<TradingAiAnalysis> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Connexion requise pour lancer l’analyse IA.');
  }
  const token = await user.getIdToken();
  const res = await fetch(apiUrl('/api/trading/ai-analyze'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : `Analyse IA indisponible (${res.status}).`
    );
  }
  return payload as unknown as TradingAiAnalysis;
}

// ============================================================================
// TRADING WALLET & RISK DISCLAIMER
// ============================================================================

export async function ensureTradingWallet(userId: string): Promise<TradingWallet> {
  const ref = doc(db, 'tradingWallets', userId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        userId,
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
      };
    }

    await setDoc(ref, {
      userId,
      availableBalance: 0,
      lockedBalance: 0,
      totalDeposited: 0,
      totalWithdrawn: 0,
      totalWithdrawalFeesPaid: 0,
      totalProfitSharePaid: 0,
      totalRealizedPnl: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      userId,
      availableBalance: 0,
      lockedBalance: 0,
      totalDeposited: 0,
      totalWithdrawn: 0,
      totalWithdrawalFeesPaid: 0,
      totalProfitSharePaid: 0,
      totalRealizedPnl: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tradingWallets/${userId}`);
    throw err;
  }
}

export async function acknowledgeTradingRisk(userId: string): Promise<void> {
  await ensureTradingWallet(userId);
  const ref = doc(db, 'tradingWallets', userId);
  try {
    await updateDoc(ref, {
      riskAcknowledgedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingWallets/${userId}`);
    throw err;
  }
}

// ============================================================================
// TRADING DEPOSITS (MIN 1 000 FCFA, 0% FEE)
// ============================================================================

export async function submitTradingDepositRequest(params: {
  userId: string;
  userName: string;
  countryCode: string;
  operator: MobileOperatorId;
  phoneNumber: string;
  channel: 'online' | 'manual';
  amount: number;
  paymentReference: string;
  proofImageDataUrl?: string;
}): Promise<string> {
  const cleanAmount = Math.round(params.amount);
  if (cleanAmount < TRADING_MIN_DEPOSIT_FCFA || cleanAmount > 10_000_000) {
    throw new Error(
      `Le montant minimum de recharge Trading est de ${TRADING_MIN_DEPOSIT_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }
  const cleanRef = params.paymentReference.trim().slice(0, 80);
  if (cleanRef.length < 4) {
    throw new Error('Référence de paiement invalide (4 caractères minimum).');
  }

  await assertTradingInvestmentEligibility(params.userId);
  await ensureTradingWallet(params.userId);
  const id = makeSafeDocId('tdep');
  const ref = doc(db, 'tradingDeposits', id);

  try {
    await setDoc(ref, {
      userId: params.userId,
      userName: params.userName.trim().slice(0, 80) || 'Membre',
      countryCode: params.countryCode,
      operator: params.operator,
      phoneNumber: params.phoneNumber.trim().slice(0, 24),
      channel: params.channel,
      amount: cleanAmount,
      feeAmount: 0,
      netAmount: cleanAmount,
      paymentReference: cleanRef,
      ...(params.proofImageDataUrl ? { proofImageDataUrl: params.proofImageDataUrl } : {}),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tradingDeposits/${id}`);
    throw err;
  }
}

// ============================================================================
// TRADING WITHDRAWALS (MIN 1 000 FCFA, 15% FEE TO ADMIN)
// ============================================================================

export async function submitTradingWithdrawalRequest(params: {
  userId: string;
  userName: string;
  countryCode: string;
  operator: MobileOperatorId;
  phoneNumber: string;
  amountGross: number;
  customHolidays?: PlatformHoliday[];
}): Promise<{
  id: string;
  feeAmount: number;
  amountNet: number;
  reference: string;
  payoutWindow: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day';
  scheduledLabel: string;
}> {
  const gross = Math.round(params.amountGross);
  if (gross < TRADING_MIN_WITHDRAWAL_FCFA || gross > 10_000_000) {
    throw new Error(
      `Le montant minimum de retrait Trading est de ${TRADING_MIN_WITHDRAWAL_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }
  const windowStatus = getWithdrawalWindowStatus(
    Date.now(),
    params.countryCode,
    params.customHolidays || []
  );
  if (!windowStatus.canSubmitRequest) {
    throw new Error(windowStatus.shortReason);
  }
  const payoutWindow: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day' =
    windowStatus.mode === 'open'
      ? 'immediate_1_2h'
      : windowStatus.mode === 'queued_weekend'
        ? 'queued_monday_08h'
        : 'queued_next_business_day';
  const scheduledLabel =
    windowStatus.mode === 'open'
      ? 'Traitement estimé : 1h à 2h'
      : `En file d’attente pour ${windowStatus.nextOpeningLabel}`;

  const feeAmount = Math.round(gross * TRADING_WITHDRAWAL_FEE_RATE);
  const amountNet = gross - feeAmount;
  const id = makeSafeDocId('twdr');
  const ledgerId = makeSafeDocId('tfee_w');
  const reference = generateTradingRef('TRW');

  const walletRef = doc(db, 'tradingWallets', params.userId);
  const withdrawalRef = doc(db, 'tradingWithdrawals', id);
  const ledgerRef = doc(db, 'tradingFeeLedger', ledgerId);

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('Portefeuille Trading introuvable. Rechargez d’abord votre compte.');
      }
      const wData = wSnap.data();
      const avail = Number(wData.availableBalance ?? 0);
      if (avail < gross) {
        throw new Error(
          `Solde Trading disponible insuffisant (${avail.toLocaleString('fr-FR')} FCFA).`
        );
      }

      tx.update(walletRef, {
        availableBalance: avail - gross,
        totalWithdrawn: Number(wData.totalWithdrawn ?? 0) + gross,
        totalWithdrawalFeesPaid: Number(wData.totalWithdrawalFeesPaid ?? 0) + feeAmount,
        updatedAt: serverTimestamp(),
      });

      tx.set(withdrawalRef, {
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Membre',
        countryCode: params.countryCode,
        operator: params.operator,
        phoneNumber: params.phoneNumber.trim().slice(0, 24),
        amountGross: gross,
        feeAmount,
        amountNet,
        reference,
        status: 'pending',
        payoutWindow,
        scheduledForMs: windowStatus.nextOpeningUtcMs,
        scheduledLabel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        feeType: 'withdrawal_fee_15',
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Membre',
        sourceId: id,
        baseAmountFcfa: gross,
        feeAmountFcfa: feeAmount,
        description: `Frais de retrait Trading 15 % (${reference})`,
        createdAt: serverTimestamp(),
      });
    });

    return { id, feeAmount, amountNet, reference, payoutWindow, scheduledLabel };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tradingWithdrawals/${id}`);
    throw err;
  }
}

// ============================================================================
// TRADING ORDERS (OPEN & CLOSE WITH ATOMIC 70/30 SPLIT)
// ============================================================================

export async function openTradingOrder(params: {
  userId: string;
  userName: string;
  quote: Pick<MarketQuote, 'symbol' | 'name' | 'category' | 'price'>;
  direction: TradingDirection;
  stakeFcfa: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
  origin: TradingAiMode;
  sessionId?: string;
}): Promise<string> {
  const stake = Math.round(params.stakeFcfa);
  if (stake < TRADING_MIN_ORDER_STAKE_FCFA || stake > 5_000_000) {
    throw new Error(
      `La mise minimum par ordre est de ${TRADING_MIN_ORDER_STAKE_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }
  if (!Number.isFinite(params.quote.price) || params.quote.price <= 0) {
    throw new Error('Cours du marché indisponible pour cet actif.');
  }

  // Authoritative server order creation using live backend market quote (safe fallback if IAM pending)
  const serverAttempt = await callTradingApi<{ orderId: string }>(
    '/api/trading/orders/open',
    {
      userName: params.userName,
      symbol: params.quote.symbol,
      direction: params.direction,
      stakeFcfa: stake,
      stopLossPrice: params.stopLossPrice,
      takeProfitPrice: params.takeProfitPrice,
      origin: params.origin,
      sessionId: params.sessionId,
    }
  );
  if (!serverAttempt.fallback) {
    return serverAttempt.data.orderId;
  }

  await assertTradingInvestmentEligibility(params.userId);
  const orderId = makeSafeDocId('tord');
  const walletRef = doc(db, 'tradingWallets', params.userId);
  const orderRef = doc(db, 'tradingOrders', orderId);

  try {
    await runTransaction(db, async (tx) => {
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('Initialisez et rechargez votre portefeuille Trading avant de placer un ordre.');
      }
      const wData = wSnap.data();
      const avail = Number(wData.availableBalance ?? 0);
      const locked = Number(wData.lockedBalance ?? 0);
      if (avail < stake) {
        throw new Error(
          `Solde disponible insuffisant (${avail.toLocaleString('fr-FR')} FCFA) pour une mise de ${stake.toLocaleString('fr-FR')} FCFA.`
        );
      }

      tx.update(walletRef, {
        availableBalance: avail - stake,
        lockedBalance: locked + stake,
        updatedAt: serverTimestamp(),
      });

      const payload: Record<string, unknown> = {
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Membre',
        symbol: params.quote.symbol.slice(0, 24),
        name: params.quote.name.slice(0, 80),
        category: params.quote.category,
        direction: params.direction,
        stakeFcfa: stake,
        entryPrice: params.quote.price,
        origin: params.origin,
        status: 'open',
        openedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.stopLossPrice && params.stopLossPrice > 0) {
        payload.stopLossPrice = Number(params.stopLossPrice);
      }
      if (params.takeProfitPrice && params.takeProfitPrice > 0) {
        payload.takeProfitPrice = Number(params.takeProfitPrice);
      }
      if (params.sessionId) {
        payload.sessionId = params.sessionId.slice(0, 128);
      }

      tx.set(orderRef, payload);
    });

    return orderId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tradingOrders/${orderId}`);
    throw err;
  }
}

export async function closeTradingOrder(params: {
  order: TradingOrder;
  exitPrice: number;
  exitReason?: string;
}): Promise<{
  grossPnlFcfa: number;
  platformShareFcfa: number;
  traderNetFcfa: number;
}> {
  const { order, exitPrice } = params;
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
    throw new Error('Prix de clôture invalide.');
  }

  // Authoritative server close using live backend market quote & 70/30 math (safe fallback if IAM pending)
  const serverAttempt = await callTradingApi<{
    grossPnlFcfa: number;
    platformShareFcfa: number;
    traderNetFcfa: number;
  }>('/api/trading/orders/close', {
    orderId: order.id,
    exitReason: params.exitReason,
  });
  if (!serverAttempt.fallback) {
    return {
      grossPnlFcfa: Number(serverAttempt.data.grossPnlFcfa || 0),
      platformShareFcfa: Number(serverAttempt.data.platformShareFcfa || 0),
      traderNetFcfa: Number(serverAttempt.data.traderNetFcfa || 0),
    };
  }

  const pnl = calculateUnrealizedOrderPnl(order, exitPrice);
  const walletRef = doc(db, 'tradingWallets', order.userId);
  const orderRef = doc(db, 'tradingOrders', order.id);
  const ledgerRef =
    pnl.platformShareFcfa > 0
      ? doc(db, 'tradingFeeLedger', makeSafeDocId('tfee_p'))
      : null;

  try {
    await runTransaction(db, async (tx) => {
      const oSnap = await tx.get(orderRef);
      if (!oSnap.exists() || oSnap.data().status !== 'open') {
        throw new Error('Cet ordre est déjà clôturé.');
      }
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('Portefeuille Trading introuvable.');
      }
      const wData = wSnap.data();
      const prevAvail = Number(wData.availableBalance ?? 0);
      const prevLocked = Number(wData.lockedBalance ?? 0);
      const releaseStake = Math.min(prevLocked, order.stakeFcfa);
      const creditBack = Math.max(0, order.stakeFcfa + pnl.traderNetFcfa);

      tx.update(orderRef, {
        status: 'closed',
        exitPrice,
        grossPnlFcfa: pnl.grossPnlFcfa,
        platformShareFcfa: pnl.platformShareFcfa,
        traderNetFcfa: pnl.traderNetFcfa,
        exitReason: (params.exitReason || 'Clôture manuelle au cours réel').slice(0, 120),
        closedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(walletRef, {
        availableBalance: prevAvail + creditBack,
        lockedBalance: Math.max(0, prevLocked - releaseStake),
        totalProfitSharePaid:
          Number(wData.totalProfitSharePaid ?? 0) + pnl.platformShareFcfa,
        totalRealizedPnl:
          Number(wData.totalRealizedPnl ?? 0) + pnl.traderNetFcfa,
        updatedAt: serverTimestamp(),
      });

      if (ledgerRef && pnl.platformShareFcfa > 0) {
        tx.set(ledgerRef, {
          feeType: 'profit_share_30',
          userId: order.userId,
          userName: order.userName.slice(0, 80) || 'Membre',
          sourceId: order.id,
          baseAmountFcfa: pnl.grossPnlFcfa,
          feeAmountFcfa: pnl.platformShareFcfa,
          description: `Part plateforme 30 % sur gain ${order.symbol} (${order.direction})`,
          createdAt: serverTimestamp(),
        });
      }
    });

    return {
      grossPnlFcfa: pnl.grossPnlFcfa,
      platformShareFcfa: pnl.platformShareFcfa,
      traderNetFcfa: pnl.traderNetFcfa,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingOrders/${order.id}`);
    throw err;
  }
}

// ============================================================================
// AI TRADING SESSIONS (MODES 1, 2, 3)
// ============================================================================

export async function createTradingAiSession(params: {
  userId: string;
  mode: Exclude<TradingAiMode, 'manual'>;
  symbol: string;
  capitalAllocatedFcfa: number;
  target24hFcfa?: number;
  realismLevel?: 'prudent' | 'ambitious' | 'high_risk';
  sliceSizeFcfa: number;
  maxSlices: number;
  globalStopLossFcfa: number;
  rationale: string;
}): Promise<string> {
  await assertTradingInvestmentEligibility(params.userId);
  const id = makeSafeDocId('tais');
  const ref = doc(db, 'tradingAiSessions', id);
  try {
    await setDoc(ref, {
      userId: params.userId,
      mode: params.mode,
      symbol: params.symbol.slice(0, 24),
      capitalAllocatedFcfa: Math.round(params.capitalAllocatedFcfa),
      ...(params.target24hFcfa !== undefined
        ? { target24hFcfa: Math.max(0, Math.round(params.target24hFcfa)) }
        : {}),
      ...(params.realismLevel ? { realismLevel: params.realismLevel } : {}),
      sliceSizeFcfa: Math.max(0, Math.round(params.sliceSizeFcfa)),
      slicesExecuted: 0,
      maxSlices: Math.max(1, Math.min(100, Math.round(params.maxSlices))),
      globalStopLossFcfa: Math.max(0, Math.round(params.globalStopLossFcfa)),
      realizedPnlFcfa: 0,
      status: 'active',
      rationale: params.rationale.slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tradingAiSessions/${id}`);
    throw err;
  }
}

export async function updateTradingAiSession(
  session: Pick<TradingAiSession, 'id' | 'slicesExecuted' | 'realizedPnlFcfa' | 'status' | 'rationale'>,
  patch: Partial<{
    slicesExecuted: number;
    realizedPnlFcfa: number;
    status: TradingAiSessionStatus;
    rationale: string;
  }>
): Promise<void> {
  const ref = doc(db, 'tradingAiSessions', session.id);
  try {
    await updateDoc(ref, {
      slicesExecuted: patch.slicesExecuted ?? session.slicesExecuted,
      realizedPnlFcfa: patch.realizedPnlFcfa ?? session.realizedPnlFcfa,
      status: patch.status ?? session.status,
      rationale: (patch.rationale ?? session.rationale).slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingAiSessions/${session.id}`);
    throw err;
  }
}

// ============================================================================
// ADMIN HELPERS (TRADING DEPOSITS & WITHDRAWALS)
// ============================================================================

export async function adminApproveTradingDeposit(
  deposit: TradingDepositRequest,
  adminEmail: string,
  adminNote?: string
): Promise<void> {
  const depRef = doc(db, 'tradingDeposits', deposit.id);
  const walletRef = doc(db, 'tradingWallets', deposit.userId);

  try {
    await runTransaction(db, async (tx) => {
      const dSnap = await tx.get(depRef);
      if (!dSnap.exists() || dSnap.data().status !== 'pending') {
        throw new Error('Cette demande de recharge n’est plus en attente.');
      }
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('Portefeuille Trading introuvable pour cet utilisateur.');
      }
      const wData = wSnap.data();

      tx.update(walletRef, {
        availableBalance: Number(wData.availableBalance ?? 0) + deposit.amount,
        totalDeposited: Number(wData.totalDeposited ?? 0) + deposit.amount,
        updatedAt: serverTimestamp(),
      });

      tx.update(depRef, {
        status: 'approved',
        reviewedBy: adminEmail,
        ...(adminNote ? { adminNote: adminNote.slice(0, 240) } : {}),
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingDeposits/${deposit.id}`);
    throw err;
  }
}

export async function adminRejectTradingDeposit(
  depositId: string,
  adminEmail: string,
  adminNote?: string
): Promise<void> {
  const depRef = doc(db, 'tradingDeposits', depositId);
  try {
    await updateDoc(depRef, {
      status: 'rejected',
      reviewedBy: adminEmail,
      ...(adminNote ? { adminNote: adminNote.slice(0, 240) } : {}),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingDeposits/${depositId}`);
    throw err;
  }
}

export async function adminMarkTradingWithdrawalPaid(
  withdrawalId: string,
  adminEmail: string,
  adminNote?: string
): Promise<void> {
  const wRef = doc(db, 'tradingWithdrawals', withdrawalId);
  try {
    await updateDoc(wRef, {
      status: 'paid',
      reviewedBy: adminEmail,
      ...(adminNote ? { adminNote: adminNote.slice(0, 240) } : {}),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingWithdrawals/${withdrawalId}`);
    throw err;
  }
}

export async function adminRejectTradingWithdrawal(
  withdrawal: TradingWithdrawalRequest,
  adminEmail: string,
  adminNote?: string
): Promise<void> {
  const wdRef = doc(db, 'tradingWithdrawals', withdrawal.id);
  const walletRef = doc(db, 'tradingWallets', withdrawal.userId);
  try {
    await runTransaction(db, async (tx) => {
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists() || wdSnap.data().status !== 'pending') {
        throw new Error('Cette demande de retrait n’est plus en attente.');
      }
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error('Portefeuille Trading introuvable.');
      }
      const wData = wSnap.data();

      tx.update(walletRef, {
        availableBalance: Number(wData.availableBalance ?? 0) + withdrawal.amountGross,
        totalWithdrawn: Math.max(0, Number(wData.totalWithdrawn ?? 0) - withdrawal.amountGross),
        totalWithdrawalFeesPaid: Math.max(
          0,
          Number(wData.totalWithdrawalFeesPaid ?? 0) - withdrawal.feeAmount
        ),
        updatedAt: serverTimestamp(),
      });

      tx.update(wdRef, {
        status: 'rejected',
        reviewedBy: adminEmail,
        ...(adminNote ? { adminNote: adminNote.slice(0, 240) } : {}),
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tradingWithdrawals/${withdrawal.id}`);
    throw err;
  }
}
