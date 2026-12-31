import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { TRADING_MIN_ORDER_STAKE_FCFA } from '../src/constants/koraData';
import type { MarketQuote, TradingAiMode, TradingDirection } from '../src/types/kora';
import { secureUuid } from '../src/utils/cryptoRandom';
import { calculateUnrealizedOrderPnl } from '../src/utils/tradingMath';
import { FinancialActionError } from './financialActions';

export const TRADING_MIN_PLAN_REQUIRED_FCFA = 3500;
const MAX_ORDER_STAKE_FCFA = 5_000_000;
const VALID_DIRECTIONS = new Set<TradingDirection>(['BUY', 'SELL']);
const VALID_ORIGINS = new Set<TradingAiMode>(['manual', 'ai_auto_sl', 'ai_signals', 'ai_target_24h']);

export interface ServerLiveQuote {
  symbol: string;
  name: string;
  category: MarketQuote['category'];
  price: number;
}

export type QuoteResolver = (symbol: string) => Promise<ServerLiveQuote>;

function makeServerDocId(prefix: string): string {
  const rand = secureUuid().replace(/-/g, '').slice(0, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

function isValidOrderId(orderId: string): boolean {
  return /^[a-zA-Z0-9_\-]{4,128}$/.test(orderId);
}

export async function executeOpenTradingOrder(
  db: Firestore | null,
  params: {
    uid: string;
    userName?: string;
    symbol: string;
    direction: unknown;
    stakeFcfa: unknown;
    stopLossPrice?: unknown;
    takeProfitPrice?: unknown;
    origin?: unknown;
    sessionId?: unknown;
  },
  resolveLiveQuote: QuoteResolver
): Promise<{
  orderId: string;
  symbol: string;
  direction: TradingDirection;
  stakeFcfa: number;
  entryPrice: number;
}> {
  if (!db) {
    throw new FinancialActionError(
      503,
      'admin_firestore_unavailable',
      'Base de données serveur indisponible pour le Trading.'
    );
  }

  const symbol = String(params.symbol || '').trim().toUpperCase();
  if (!symbol || symbol.length > 24) {
    throw new FinancialActionError(400, 'invalid_symbol', 'Actif financier invalide.');
  }

  const direction = String(params.direction || '').trim().toUpperCase() as TradingDirection;
  if (!VALID_DIRECTIONS.has(direction)) {
    throw new FinancialActionError(400, 'invalid_direction', 'Direction d’ordre invalide (BUY ou SELL requis).');
  }

  const stake = Math.round(Number(params.stakeFcfa));
  if (!Number.isSafeInteger(stake) || stake < TRADING_MIN_ORDER_STAKE_FCFA || stake > MAX_ORDER_STAKE_FCFA) {
    throw new FinancialActionError(
      400,
      'invalid_stake',
      `La mise doit être comprise entre ${TRADING_MIN_ORDER_STAKE_FCFA.toLocaleString('fr-FR')} et ${MAX_ORDER_STAKE_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }

  const originCandidate = String(params.origin || 'manual').trim() as TradingAiMode;
  const origin: TradingAiMode = VALID_ORIGINS.has(originCandidate) ? originCandidate : 'manual';

  // Fetch authoritative market price server-side (never trust client-supplied entryPrice)
  const liveQuote = await resolveLiveQuote(symbol);
  if (!Number.isFinite(liveQuote.price) || liveQuote.price <= 0) {
    throw new FinancialActionError(502, 'market_unavailable', 'Cours réel indisponible pour cet actif.');
  }

  const orderId = makeServerDocId('tord');
  const userRef = db.collection('users').doc(params.uid);
  const walletRef = db.collection('tradingWallets').doc(params.uid);
  const orderRef = db.collection('tradingOrders').doc(orderId);

  const stopLoss = Number(params.stopLossPrice);
  const takeProfit = Number(params.takeProfitPrice);
  const cleanSessionId =
    typeof params.sessionId === 'string' && params.sessionId.trim()
      ? params.sessionId.trim().slice(0, 128)
      : undefined;

  await db.runTransaction(async (tx) => {
    const [userSnap, walletSnap] = await Promise.all([tx.get(userRef), tx.get(walletRef)]);
    const totalInvested = userSnap.exists ? Number((userSnap.data() || {}).totalInvested ?? 0) : 0;
    if (!Number.isFinite(totalInvested) || totalInvested < TRADING_MIN_PLAN_REQUIRED_FCFA) {
      throw new FinancialActionError(
        403,
        'trading_eligibility_required',
        `Accès Trading réservé aux membres ayant déjà investi dans un palier de ${TRADING_MIN_PLAN_REQUIRED_FCFA.toLocaleString('fr-FR')} FCFA ou plus.`
      );
    }

    if (!walletSnap.exists) {
      throw new FinancialActionError(
        400,
        'trading_wallet_missing',
        'Initialisez et rechargez votre portefeuille Trading avant de placer un ordre.'
      );
    }

    const wData = (walletSnap.data() || {}) as Record<string, unknown>;
    const avail = Number(wData.availableBalance ?? 0);
    const locked = Number(wData.lockedBalance ?? 0);
    if (!Number.isFinite(avail) || avail < stake) {
      throw new FinancialActionError(
        400,
        'insufficient_trading_balance',
        `Solde disponible insuffisant (${avail.toLocaleString('fr-FR')} FCFA) pour une mise de ${stake.toLocaleString('fr-FR')} FCFA.`
      );
    }

    const resolvedName = String(
      params.userName || (userSnap.data() || {}).displayName || 'Membre'
    )
      .trim()
      .slice(0, 80);

    tx.update(walletRef, {
      availableBalance: avail - stake,
      lockedBalance: locked + stake,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const payload: Record<string, unknown> = {
      userId: params.uid,
      userName: resolvedName || 'Membre',
      symbol: liveQuote.symbol.slice(0, 24),
      name: liveQuote.name.slice(0, 80),
      category: liveQuote.category,
      direction,
      stakeFcfa: stake,
      entryPrice: liveQuote.price,
      origin,
      status: 'open',
      openedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (Number.isFinite(stopLoss) && stopLoss > 0) {
      payload.stopLossPrice = stopLoss;
    }
    if (Number.isFinite(takeProfit) && takeProfit > 0) {
      payload.takeProfitPrice = takeProfit;
    }
    if (cleanSessionId) {
      payload.sessionId = cleanSessionId;
    }

    tx.set(orderRef, payload);
  });

  return {
    orderId,
    symbol: liveQuote.symbol,
    direction,
    stakeFcfa: stake,
    entryPrice: liveQuote.price,
  };
}

export async function executeCloseTradingOrder(
  db: Firestore | null,
  params: {
    uid: string;
    orderId: string;
    exitReason?: unknown;
  },
  resolveLiveQuote: QuoteResolver
): Promise<{
  exitPrice: number;
  grossPnlFcfa: number;
  platformShareFcfa: number;
  traderNetFcfa: number;
}> {
  if (!db) {
    throw new FinancialActionError(
      503,
      'admin_firestore_unavailable',
      'Base de données serveur indisponible pour le Trading.'
    );
  }

  const orderId = String(params.orderId || '').trim();
  if (!isValidOrderId(orderId)) {
    throw new FinancialActionError(400, 'invalid_order_id', 'Identifiant d’ordre invalide.');
  }

  const orderRef = db.collection('tradingOrders').doc(orderId);
  const walletRef = db.collection('tradingWallets').doc(params.uid);

  // Pre-read order to validate ownership & fetch authoritative live market exit price
  const preSnap = await orderRef.get();
  if (!preSnap.exists) {
    throw new FinancialActionError(404, 'order_not_found', 'Ordre introuvable.');
  }
  const preData = (preSnap.data() || {}) as Record<string, unknown>;
  if (String(preData.userId || '') !== params.uid) {
    throw new FinancialActionError(403, 'forbidden_resource', 'Cet ordre appartient à un autre compte.');
  }
  if (preData.status !== 'open') {
    throw new FinancialActionError(409, 'order_already_closed', 'Cet ordre est déjà clôturé.');
  }

  const symbol = String(preData.symbol || '').trim().toUpperCase();
  const liveQuote = await resolveLiveQuote(symbol);
  if (!Number.isFinite(liveQuote.price) || liveQuote.price <= 0) {
    throw new FinancialActionError(502, 'market_unavailable', 'Cours réel de clôture indisponible.');
  }

  const exitReason = String(params.exitReason || 'Clôture manuelle au cours réel serveur')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 120);

  let outcome = {
    exitPrice: liveQuote.price,
    grossPnlFcfa: 0,
    platformShareFcfa: 0,
    traderNetFcfa: 0,
  };

  await db.runTransaction(async (tx) => {
    const [oSnap, wSnap] = await Promise.all([tx.get(orderRef), tx.get(walletRef)]);
    if (!oSnap.exists) {
      throw new FinancialActionError(404, 'order_not_found', 'Ordre introuvable.');
    }
    const oData = (oSnap.data() || {}) as Record<string, unknown>;
    if (String(oData.userId || '') !== params.uid) {
      throw new FinancialActionError(403, 'forbidden_resource', 'Cet ordre appartient à un autre compte.');
    }
    if (oData.status !== 'open') {
      throw new FinancialActionError(409, 'order_already_closed', 'Cet ordre est déjà clôturé.');
    }
    if (!wSnap.exists) {
      throw new FinancialActionError(404, 'trading_wallet_missing', 'Portefeuille Trading introuvable.');
    }

    const stakeFcfa = Number(oData.stakeFcfa ?? 0);
    const entryPrice = Number(oData.entryPrice ?? 0);
    const direction = (String(oData.direction || 'BUY').toUpperCase() === 'SELL'
      ? 'SELL'
      : 'BUY') as TradingDirection;

    const pnl = calculateUnrealizedOrderPnl(
      { direction, stakeFcfa, entryPrice },
      liveQuote.price
    );

    const wData = (wSnap.data() || {}) as Record<string, unknown>;
    const prevAvail = Number(wData.availableBalance ?? 0);
    const prevLocked = Number(wData.lockedBalance ?? 0);
    const releaseStake = Math.min(prevLocked, stakeFcfa);
    const creditBack = Math.max(0, stakeFcfa + pnl.traderNetFcfa);

    tx.update(orderRef, {
      status: 'closed',
      exitPrice: liveQuote.price,
      grossPnlFcfa: pnl.grossPnlFcfa,
      platformShareFcfa: pnl.platformShareFcfa,
      traderNetFcfa: pnl.traderNetFcfa,
      exitReason: exitReason || 'Clôture manuelle au cours réel serveur',
      closedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(walletRef, {
      availableBalance: prevAvail + creditBack,
      lockedBalance: Math.max(0, prevLocked - releaseStake),
      totalProfitSharePaid: Number(wData.totalProfitSharePaid ?? 0) + pnl.platformShareFcfa,
      totalRealizedPnl: Number(wData.totalRealizedPnl ?? 0) + pnl.traderNetFcfa,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (pnl.platformShareFcfa > 0) {
      const ledgerRef = db.collection('tradingFeeLedger').doc(makeServerDocId('tfee_p'));
      tx.set(ledgerRef, {
        feeType: 'profit_share_30',
        userId: params.uid,
        userName: String(oData.userName || 'Membre').slice(0, 80),
        sourceId: orderId,
        baseAmountFcfa: pnl.grossPnlFcfa,
        feeAmountFcfa: pnl.platformShareFcfa,
        description: `Part plateforme 30 % sur gain ${symbol} (${direction})`,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    outcome = {
      exitPrice: liveQuote.price,
      grossPnlFcfa: pnl.grossPnlFcfa,
      platformShareFcfa: pnl.platformShareFcfa,
      traderNetFcfa: pnl.traderNetFcfa,
    };
  });

  return outcome;
}
