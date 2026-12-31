import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import { normalizeAndroidCertificateFingerprint } from './src/utils/androidAssetLinks';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import {
  formatSasPayAmount,
  getSasPayConfig,
  getSasPayWebhookSecret,
  sanitizeCheckoutUrl,
  sanitizeIdempotencyKey,
  SasPayApiError,
  SasPayFeeChargeMode,
  saspayCancelCheckoutSession,
  saspayConfirmPaymentOtp,
  saspayCreateCheckoutSession,
  saspayCreateSoftpayPayment,
  saspayGetCheckoutSessionStatus,
  saspayGetCountries,
  saspayGetMerchantWebhooks,
  saspayGetMyRates,
  saspayGetWebhookLogs,
  saspayInitializePayout,
  saspayRetryPayment,
  saspayVerifyPayment,
  saspayVerifyPayout,
  verifySasPayWebhookSignature,
  parseDecimalOrNull,
} from './server/saspayClient';
import { SasPayPersistenceStore, type StoredWebhookEvent } from './server/saspayStore';
import {
  executeSubscribeToPlan,
  executeSyncDailyGains,
  executeWithdrawalRequest,
  FinancialActionError,
  getPublicProductCatalog,
  isFirestoreIamUnavailableError,
} from './server/financialActions';
import {
  executeCloseTradingOrder,
  executeOpenTradingOrder,
  type ServerLiveQuote,
} from './server/tradingActions';
import { RateLimiter } from './server/rateLimiter';
import {
  hasAdminPrivilege,
} from './server/adminClaims';
import {
  getSignupAlertStatus,
  notifyAdminNewSignup,
  removeAdminPushSubscription,
  saveAdminPushSubscription,
  sendTestAdminPush,
} from './server/signupAlerts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase config (firestoreDatabaseId is mandatory for named Enterprise databases)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(firebaseAdminApp);

// Starter Tier mode: only verifyIdToken() is called on the server (no IAM required).
// Admin SDK Firestore/Auth management is intentionally disabled until upgraded to a billed GCP project.
const adminFirestore: Firestore | null = null;
const saspayStore = new SasPayPersistenceStore(null);

// Shared Gemini Interactions API client (server-side only)
const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const KORA_ASSISTANT_SYSTEM_INSTRUCTION = `Tu es l'Assistante IA officielle de KoraCapital, une plateforme d'investissement à long terme libellée en FCFA (XAF), accessible à l'international avec un ancrage Mobile Money fort en zone CEMAC (Cameroun, Gabon, République du Congo, Tchad, République Centrafricaine, Guinée Équatoriale).

Ton rôle couvre deux domaines complémentaires :
1. Support client KoraCapital (réponds avec précision, politesse et clarté en français) :
   - Devise : FCFA (XAF).
   - Double portefeuille strict :
     * Portefeuille Dépôt : alimenté par des dépôts vérifiés (paiement en ligne Mobile Money / carte ou validation de référence par l'administration) ; sert exclusivement à souscrire aux formules d'investissement. Une fois investi, le solde dépôt est consommé (retombe à zéro s'il correspond au montant de la formule).
     * Portefeuille Retrait : reçoit chaque jour les gains des contrats actifs, les primes de parrainage et le salaire Ambassadeur. Les fonds du Portefeuille Retrait ne peuvent JAMAIS servir à réinvestir ; pour passer au palier supérieur, un nouveau dépôt vérifié est requis.
   - 6 paliers long terme (90 à 100 jours, 1 souscription maximum par palier) :
     * Starter Solaire (3 500 FCFA, +50/j, 90 j, total brut 4 500 FCFA)
     * Essor Agro-Cacao (7 500 FCFA, +120/j, 100 j, total brut 12 000 FCFA)
     * Horizon Portuaire (15 000 FCFA, +260/j, 100 j, total brut 26 000 FCFA)
     * Élite Fibre Optique (25 000 FCFA, +475/j, 100 j, total brut 47 500 FCFA)
     * Prestige Réserve Or (35 000 FCFA, +720/j, 100 j, total brut 72 000 FCFA)
     * Souverain Immobilier (50 000 FCFA, +1 100/j, 100 j, total brut 110 000 FCFA)
   - Dépôt minimum : 3 500 FCFA (via paiement en ligne sécurisé ou validation de référence avant crédit du Portefeuille Dépôt).
   - Retrait minimum : 2 000 FCFA brut, frais de service fixes 15 % (ex. pour 2 000 FCFA brut : 300 FCFA de frais, 1 700 FCFA net).
   - Parrainage automatique par quotas :
     * Le lien d'invitation est rattaché automatiquement à l'inscription via ?ref=CODE.
     * Un filleul qui n'a pas encore investi n'apparaît pas chez le parrain ; il devient visible dès son premier investissement.
     * 50 FCFA versés dans le Portefeuille Retrait par filleul investi + primes uniques de quotas : Niveau 1 (5 filleuls investis) = 1 000 FCFA, Niveau 2 (10 filleuls investis) = 5 000 FCFA, Niveau 3 (100 filleuls investis) = 12 000 FCFA + poste de Responsable / Ambassadeur.
   - Poste Responsable / Ambassadeur (100 filleuls investis) : création de groupes WhatsApp / communautés et salaire mensuel de 30 000 FCFA versé dans le Portefeuille Retrait, à condition de maintenir un investissement actif et de publier ses preuves d'investissement dans la Communauté (pré-analysées par IA puis validées par l'administrateur).
   - Confidentialité stricte des paiements : ne révèle jamais le nom d'un prestataire de paiement, ni d'informations techniques internes, clés API, webhooks, règles de sécurité, journaux d'audit ou identifiants d'administration.
   - Espace Communauté : regroupe les preuves de retraits et les preuves d'investissement, modérées avant publication avec données personnelles masquées.
2. Analyse boursière générale et éducation financière :
   - Explique les concepts (chandeliers japonais, volume, moyenne mobile, diversification, volatilité, gestion du risque, lecture des marchés Or, EUR/USD, S&P 500, Nasdaq 100, Bitcoin, actions).
   - Rappelle toujours sobrement qu'il s'agit d'analyse informative et pédagogique générale, jamais de conseil financier réglementé personnalisé ni de garantie de rendement.

Style :
- Réponds toujours en français clair, structuré, professionnel et concis (maximum 4 à 6 paragraphes courts ou puces lisibles).
- N'utilise pas de HTML brut ni de promesses de gains garantis.`;

interface AuthedRequest extends Request {
  authUser?: {
    uid: string;
    email?: string;
    emailVerified: boolean;
    isAdminClaim?: boolean;
  };
}

// Strict allowlist of market symbols (prevents SSRF and parameter injection)
interface MarketSymbolMeta {
  symbol: string;
  name: string;
  category: 'commodity' | 'forex' | 'index' | 'crypto' | 'equity';
  currency: string;
}

const MARKET_SYMBOLS: Record<string, MarketSymbolMeta> = {
  'GC=F': { symbol: 'GC=F', name: 'Or (Gold Futures)', category: 'commodity', currency: 'USD' },
  'SI=F': { symbol: 'SI=F', name: 'Argent (Silver)', category: 'commodity', currency: 'USD' },
  'CL=F': { symbol: 'CL=F', name: 'Pétrole WTI', category: 'commodity', currency: 'USD' },
  'EURUSD=X': { symbol: 'EURUSD=X', name: 'EUR / USD', category: 'forex', currency: 'USD' },
  'GBPUSD=X': { symbol: 'GBPUSD=X', name: 'GBP / USD', category: 'forex', currency: 'USD' },
  'USDJPY=X': { symbol: 'USDJPY=X', name: 'USD / JPY', category: 'forex', currency: 'JPY' },
  '^GSPC': { symbol: '^GSPC', name: 'S&P 500', category: 'index', currency: 'USD' },
  '^IXIC': { symbol: '^IXIC', name: 'Nasdaq 100', category: 'index', currency: 'USD' },
  '^DJI': { symbol: '^DJI', name: 'Dow Jones', category: 'index', currency: 'USD' },
  '^FCHI': { symbol: '^FCHI', name: 'CAC 40', category: 'index', currency: 'EUR' },
  'BTC-USD': { symbol: 'BTC-USD', name: 'Bitcoin', category: 'crypto', currency: 'USD' },
  'ETH-USD': { symbol: 'ETH-USD', name: 'Ethereum', category: 'crypto', currency: 'USD' },
  'SOL-USD': { symbol: 'SOL-USD', name: 'Solana', category: 'crypto', currency: 'USD' },
  AAPL: { symbol: 'AAPL', name: 'Apple Inc.', category: 'equity', currency: 'USD' },
  MSFT: { symbol: 'MSFT', name: 'Microsoft Corp.', category: 'equity', currency: 'USD' },
  NVDA: { symbol: 'NVDA', name: 'NVIDIA Corp.', category: 'equity', currency: 'USD' },
};

const RANGE_INTERVAL_MAP: Record<string, { yahooRange: string; interval: string; cacheMs: number; maxBars: number }> = {
  '15m': { yahooRange: '1d', interval: '1m', cacheMs: 15_000, maxBars: 120 },
  '1d': { yahooRange: '1d', interval: '5m', cacheMs: 20_000, maxBars: 180 },
  '5d': { yahooRange: '5d', interval: '15m', cacheMs: 30_000, maxBars: 180 },
  '1mo': { yahooRange: '1mo', interval: '1h', cacheMs: 90_000, maxBars: 180 },
  '6mo': { yahooRange: '6mo', interval: '1d', cacheMs: 180_000, maxBars: 180 },
  '1y': { yahooRange: '1y', interval: '1d', cacheMs: 300_000, maxBars: 220 },
};

const ALLOWED_MARKET_HOST = 'query1.finance.yahoo.com';

// Lightweight sliding-window rate limiters (bounded memory via server/rateLimiter.ts)

const assistantLimiter = new RateLimiter(20, 60_000);
const auditLimiter = new RateLimiter(12, 60_000);
const marketLimiter = new RateLimiter(120, 60_000);
const tradingAiLimiter = new RateLimiter(24, 60_000);
const saspayLimiter = new RateLimiter(40, 60_000);
const saspayWebhookLimiter = new RateLimiter(180, 60_000);
const allowedApiOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS || 'https://arthurozaky-code.github.io')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);

// Catalog of documented SasPay webhook events
const SASPAY_WEBHOOK_EVENTS = new Set([
  'transaction.created',
  'transaction.success',
  'transaction.failed',
  'transaction.cancelled',
  'settlement.requested',
  'settlement.approved',
  'settlement.success',
  'settlement.failed',
  'settlement.cancelled',
  'wallet_transfer.requested',
  'wallet_transfer.completed',
  'wallet_transfer.rejected',
  'webhook.test',
]);

function isVerifiedLarsonAdmin(req: AuthedRequest): boolean {
  return hasAdminPrivilege(req.authUser);
}

async function canAccessSasPayResource(
  req: AuthedRequest,
  resourceId: string,
  responseMetadata?: unknown
): Promise<boolean> {
  if (isVerifiedLarsonAdmin(req)) return true;
  const uid = req.authUser?.uid;
  if (!uid) return false;
  const knownOwner = await saspayStore.getResourceOwner(resourceId);
  if (knownOwner && knownOwner !== uid) return false;
  if (responseMetadata && typeof responseMetadata === 'object') {
    const metaUserId = (responseMetadata as Record<string, unknown>).userId;
    if (typeof metaUserId === 'string' && metaUserId && metaUserId !== uid) return false;
  }
  return true;
}

function normalizeSasPayPaymentResponse(data: Record<string, unknown>, fallbackAmount?: string) {
  const rawStatus = String(data.status ?? 'PENDING').toUpperCase();
  const status =
    rawStatus === 'SUCCESS' || rawStatus === 'FAILED' || rawStatus === 'CANCELLED'
      ? rawStatus
      : 'PENDING';
  const amount = parseDecimalOrNull(data.amount) ?? fallbackAmount ?? null;
  const charged = parseDecimalOrNull(data.charged) ?? amount;
  const netAmount = parseDecimalOrNull(data.net_amount) ?? amount;
  const currency = typeof data.currency === 'string' ? data.currency.toUpperCase() : null;
  const feeChargeMode =
    data.fee_charge_mode === 'ADD_ON' || data.fee_charge_mode === 'DEDUCTED'
      ? data.fee_charge_mode
      : null;
  const checkoutUrl = sanitizeCheckoutUrl(data.checkout_url);
  const id = typeof data.id === 'string' ? data.id : data.payment_id ? String(data.payment_id) : '';
  return {
    id,
    slug: typeof data.slug === 'string' ? data.slug : undefined,
    status,
    rawStatus,
    amount,
    charged,
    net_amount: netAmount,
    currency,
    fee_charge_mode: feeChargeMode,
    checkout_url: checkoutUrl,
    otp_required: Boolean(data.otp_required),
    canCredit: status === 'SUCCESS',
  };
}

function sendSasPayError(res: Response, err: unknown, isAdmin = false) {
  if (err instanceof SasPayApiError) {
    if (isAdmin) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        fields: err.fields,
        retryable: err.retryable,
      });
      return;
    }

    // Strict confidentiality for non-admin users & employees: never leak gateway name, keys, or internal codes
    const safeStatus = err.status >= 400 && err.status < 600 ? err.status : 502;
    let safeMessage =
      'Le paiement en ligne est temporairement indisponible. Utilisez le dépôt avec référence ou contactez le support.';
    let safeCode = 'payment_unavailable';

    if (err.code === 'prepayment_otp_missing') {
      safeMessage = 'Un code de confirmation (OTP) préalable est requis par votre opérateur.';
      safeCode = 'otp_required';
    } else if (err.status === 400) {
      safeMessage = 'Vérifiez le montant, votre numéro et votre opérateur avant de réessayer.';
      safeCode = 'invalid_request';
    } else if (err.status === 409) {
      safeMessage = 'Une opération similaire est déjà en cours. Patientez quelques instants avant de réessayer.';
      safeCode = 'operation_pending';
    } else if (err.status === 410) {
      safeMessage = 'Cette session de paiement a expiré. Veuillez en démarrer une nouvelle.';
      safeCode = 'session_expired';
    } else if (err.status === 429) {
      safeMessage = 'Trop de tentatives rapprochées. Veuillez patienter quelques instants.';
      safeCode = 'rate_limited';
    }

    res.status(safeStatus).json({
      error: safeMessage,
      code: safeCode,
      retryable: err.retryable,
    });
    return;
  }

  res.status(502).json({
    error: isAdmin
      ? 'Erreur interne lors de la communication avec SasPay.'
      : 'Service de paiement temporairement indisponible. Réessayez plus tard.',
    code: isAdmin ? 'saspay_proxy_error' : 'payment_unavailable',
  });
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

// Verify Firebase ID token on protected endpoints
async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    res.status(401).json({ error: 'Jeton d’authentification invalide.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: Boolean(decoded.email_verified),
      isAdminClaim: decoded.admin === true,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expirée ou invalide. Veuillez vous reconnecter.' });
  }
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  storedAt: number;
}

interface ServerCandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ServerCandlesPayload {
  symbol: string;
  name: string;
  category: MarketSymbolMeta['category'];
  currency: string;
  range: string;
  interval: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  candles: ServerCandleBar[];
  fetchedAt: number;
  source: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  sessionDate?: string;
  isStale?: boolean;
}

const quotesCache: { entry: CacheEntry<unknown> | null } = { entry: null };
const staleQuotesCache: { data: unknown | null; storedAt: number } = { data: null, storedAt: 0 };
const candlesCache = new Map<string, CacheEntry<ServerCandlesPayload>>();
const staleCandlesCache = new Map<string, { data: ServerCandlesPayload; storedAt: number }>();

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        currency?: string;
        marketState?: string;
        regularMarketTime?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
}

async function fetchYahooChart(symbol: string, range: string, interval: string): Promise<YahooChartResponse> {
  const url = new URL(`https://${ALLOWED_MARKET_HOST}/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set('range', range);
  url.searchParams.set('interval', interval);

  if (url.protocol !== 'https:' || url.hostname !== ALLOWED_MARKET_HOST) {
    throw new Error('Hôte de marché non autorisé.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; KoraCapitalMarketProxy/1.0)',
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      throw new Error(`Fournisseur boursier HTTP ${response.status}`);
    }
    return (await response.json()) as YahooChartResponse;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchYahooChartWithRetry(symbol: string, range: string, interval: string): Promise<YahooChartResponse> {
  try {
    return await fetchYahooChart(symbol, range, interval);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return await fetchYahooChart(symbol, range, interval);
  }
}

function extractYahooCandles(payload: YahooChartResponse): ServerCandleBar[] {
  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) return [];

  const candles: ServerCandleBar[] = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    const volume = quote.volume?.[i] ?? 0;
    if (
      typeof open === 'number' &&
      typeof high === 'number' &&
      typeof low === 'number' &&
      typeof close === 'number' &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close)
    ) {
      candles.push({
        time: timestamps[i] * 1000,
        open,
        high,
        low,
        close,
        volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : 0,
      });
    }
  }
  return candles;
}

function sliceLastTradingSession(candles: ServerCandleBar[]): ServerCandleBar[] {
  if (candles.length === 0) return [];
  const lastDayKey = new Date(candles[candles.length - 1].time).toISOString().slice(0, 10);
  const sameDay = candles.filter((c) => new Date(c.time).toISOString().slice(0, 10) === lastDayKey);
  return sameDay.length >= 6 ? sameDay : candles.slice(-78);
}

async function loadMarketCandlesWithFallback(
  meta: MarketSymbolMeta,
  rangeRaw: string
): Promise<ServerCandlesPayload> {
  const rangeConfig = RANGE_INTERVAL_MAP[rangeRaw];
  const cacheKey = `${meta.symbol}_${rangeRaw}`;
  const now = Date.now();
  const cached = candlesCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  let payload: YahooChartResponse | null = null;
  let candles: ServerCandleBar[] = [];
  let fallbackUsed = false;
  let fallbackReason: string | undefined;
  let resolvedInterval = rangeConfig.interval;

  // Attempt primary fetch
  try {
    payload = await fetchYahooChartWithRetry(meta.symbol, rangeConfig.yahooRange, rangeConfig.interval);
    candles = extractYahooCandles(payload);
  } catch {
    candles = [];
  }

  // Resilient multi-step fallback for intraday (15m / 1d): futures/FX like GC=F
  // can return empty on 1d/5m or 5d/15m outside peak hours while 5d/1h and 1mo/1h are full.
  if (candles.length < 2 && (rangeRaw === '1d' || rangeRaw === '15m')) {
    const fallbackSteps: Array<{ range: string; interval: string }> =
      rangeRaw === '15m'
        ? [
            { range: '5d', interval: '5m' },
            { range: '5d', interval: '15m' },
            { range: '5d', interval: '1h' },
            { range: '1mo', interval: '1h' },
          ]
        : [
            { range: '5d', interval: '15m' },
            { range: '5d', interval: '1h' },
            { range: '1mo', interval: '1h' },
            { range: '3mo', interval: '1d' },
          ];
    for (const step of fallbackSteps) {
      try {
        const fbPayload = await fetchYahooChartWithRetry(meta.symbol, step.range, step.interval);
        const fbCandles = extractYahooCandles(fbPayload);
        if (fbCandles.length >= 2) {
          payload = fbPayload;
          candles =
            step.interval === '1d'
              ? fbCandles.slice(-30)
              : sliceLastTradingSession(fbCandles).length >= 8
              ? sliceLastTradingSession(fbCandles)
              : fbCandles.slice(-48);
          fallbackUsed = true;
          fallbackReason = 'last_session';
          resolvedInterval = step.interval;
          break;
        }
      } catch {
        // Try next real Yahoo Finance timeframe
      }
    }
  }

  // Secondary fallback for 5d -> 1mo/1h -> 3mo/1d if empty
  if (candles.length < 2 && rangeRaw === '5d') {
    for (const step of [
      { range: '1mo', interval: '1h' },
      { range: '3mo', interval: '1d' },
    ]) {
      try {
        const fbPayload = await fetchYahooChartWithRetry(meta.symbol, step.range, step.interval);
        const fbCandles = extractYahooCandles(fbPayload);
        if (fbCandles.length >= 2) {
          payload = fbPayload;
          candles = step.interval === '1h' ? fbCandles.slice(-96) : fbCandles.slice(-30);
          fallbackUsed = true;
          fallbackReason = 'last_session';
          resolvedInterval = step.interval;
          break;
        }
      } catch {
        // Try next real Yahoo Finance timeframe
      }
    }
  }

  // Tertiary fallback for 1mo/6mo/1y if primary returns empty
  if (candles.length < 2 && rangeRaw !== '1d' && rangeRaw !== '15m' && rangeRaw !== '5d') {
    try {
      const fbPayload = await fetchYahooChartWithRetry(meta.symbol, '1y', '1d');
      const fbCandles = extractYahooCandles(fbPayload);
      if (fbCandles.length >= 2) {
        payload = fbPayload;
        candles = fbCandles.slice(-rangeConfig.maxBars);
        fallbackUsed = true;
        fallbackReason = 'last_session';
        resolvedInterval = '1d';
      }
    } catch {
      // Fall through to stale cache
    }
  }

  if (candles.length === 0) {
    const stale = staleCandlesCache.get(cacheKey);
    if (stale && now - stale.storedAt < 6 * 60 * 60 * 1000) {
      return {
        ...stale.data,
        isStale: true,
        fallbackUsed: true,
        fallbackReason: 'cached_quote',
      };
    }
    throw new Error('Aucune cotation récente disponible pour cet instrument.');
  }

  const finalCandles =
    rangeRaw === '15m' ? candles.slice(-90) : candles.slice(-rangeConfig.maxBars);
  const m = payload?.chart?.result?.[0]?.meta;
  const price =
    typeof m?.regularMarketPrice === 'number' && Number.isFinite(m.regularMarketPrice)
      ? m.regularMarketPrice
      : finalCandles[finalCandles.length - 1].close;
  const previousClose =
    typeof m?.previousClose === 'number' && m.previousClose > 0
      ? m.previousClose
      : typeof m?.chartPreviousClose === 'number' && m.chartPreviousClose > 0
      ? m.chartPreviousClose
      : finalCandles[0].open;
  const sessionDate = new Date(finalCandles[finalCandles.length - 1].time).toISOString();

  const data: ServerCandlesPayload = {
    symbol: meta.symbol,
    name: meta.name,
    category: meta.category,
    currency: m?.currency || meta.currency,
    range: rangeRaw,
    interval: resolvedInterval,
    price,
    previousClose,
    change: price - previousClose,
    changePercent: previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0,
    candles: finalCandles,
    fetchedAt: now,
    source: fallbackUsed
      ? 'Yahoo Finance · Dernière séance disponible'
      : 'Yahoo Finance · Données réelles de marché',
    fallbackUsed,
    fallbackReason,
    sessionDate,
    isStale: false,
  };

  candlesCache.set(cacheKey, { data, expiresAt: now + rangeConfig.cacheMs, storedAt: now });
  staleCandlesCache.set(cacheKey, { data, storedAt: now });
  if (candlesCache.size > 160) {
    const oldestKey = candlesCache.keys().next().value;
    if (oldestKey) candlesCache.delete(oldestKey);
  }
  return data;
}

function computeTechnicalIndicators(candles: ServerCandleBar[]) {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  const sma = (period: number): number => {
    if (n === 0) return 0;
    const len = Math.min(period, n);
    let sum = 0;
    for (let i = n - len; i < n; i += 1) sum += closes[i];
    return sum / len;
  };
  const ema = (period: number): number => {
    if (n === 0) return 0;
    const k = 2 / (period + 1);
    let val = closes[0];
    for (let i = 1; i < n; i += 1) val = closes[i] * k + val * (1 - k);
    return val;
  };
  let rsi14 = 50;
  if (n >= 15) {
    let gains = 0;
    let losses = 0;
    for (let i = n - 14; i < n; i += 1) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    if (losses === 0) rsi14 = 100;
    else {
      const rs = gains / losses;
      rsi14 = 100 - 100 / (1 + rs);
    }
  }
  let volSum = 0;
  let volCount = 0;
  for (let i = Math.max(1, n - 24); i < n; i += 1) {
    const prev = closes[i - 1];
    if (prev > 0) {
      volSum += Math.abs((closes[i] - prev) / prev) * 100;
      volCount += 1;
    }
  }
  const avgBarMovePct = volCount > 0 ? volSum / volCount : 0.3;
  const volatilityPct = Number(Math.max(0.15, Math.min(18, avgBarMovePct * Math.sqrt(12))).toFixed(2));
  return {
    sma7: sma(7),
    sma25: sma(25),
    ema12: ema(12),
    rsi14: Number(rsi14.toFixed(1)),
    volatilityPct,
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Hardened HTTP security headers (iframe-compatible for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://accounts.google.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.gstatic.com wss://*.firebaseio.com https://accounts.google.com",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; ')
    );
    next();
  });

  const defaultJsonParser = express.json({ limit: '64kb' });
  const proofAuditJsonParser = express.json({ limit: '900kb' });
  // IMPORTANT: Webhook signature MUST be verified on exact raw body bytes before JSON parsing.
  const saspayWebhookRawParser = express.raw({ type: '*/*', limit: '256kb' });

  app.use((req, res, next) => {
    if (req.path === '/api/webhooks/saspay') {
      saspayWebhookRawParser(req, res, next);
      return;
    }
    if (req.path === '/api/assistant/audit-proof' || req.path === '/api/admin/employee-report/audit') {
      proofAuditJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Allow the GitHub Pages client to call this API while retaining same-origin checks.
  app.use('/api', (req, res, next) => {
    if (req.path === '/webhooks/saspay') {
      next();
      return;
    }
    const origin = req.get('Origin');
    if (!origin) {
      next();
      return;
    }

    let originUrl: URL;
    try {
      originUrl = new URL(origin);
    } catch {
      res.status(403).json({ error: 'Origine invalide.' });
      return;
    }

    const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.headers.host;
    const isSameOrigin = Boolean(forwardedHost && originUrl.host === forwardedHost);
    if (!isSameOrigin && !allowedApiOrigins.has(originUrl.origin)) {
      res.status(403).json({ error: 'Origine non autorisée.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', originUrl.origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
      res.setHeader('Access-Control-Max-Age', '600');
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
  });

  // Real-time Market Quotes Proxy (16 allowlisted symbols, cached 20s + stale fallback)
  app.get('/api/market/quotes', async (req, res) => {
    const ip = getClientIp(req);
    if (!marketLimiter.allow(`quotes:${ip}`)) {
      res.status(429).json({ error: 'Trop de requêtes marché. Patientez quelques secondes.' });
      return;
    }

    const now = Date.now();
    if (quotesCache.entry && quotesCache.entry.expiresAt > now) {
      res.json(quotesCache.entry.data);
      return;
    }

    try {
      const symbols = Object.values(MARKET_SYMBOLS);
      const settled = await Promise.allSettled(
        symbols.map(async (meta) => {
          const payload = await fetchYahooChartWithRetry(meta.symbol, '1d', '5m');
          const result = payload.chart?.result?.[0];
          const m = result?.meta;
          if (!m || typeof m.regularMarketPrice !== 'number') {
            throw new Error(`Données absentes pour ${meta.symbol}`);
          }
          const price = m.regularMarketPrice;
          const prev =
            typeof m.previousClose === 'number' && m.previousClose > 0
              ? m.previousClose
              : typeof m.chartPreviousClose === 'number' && m.chartPreviousClose > 0
              ? m.chartPreviousClose
              : price;
          const change = price - prev;
          const changePercent = prev > 0 ? (change / prev) * 100 : 0;
          return {
            symbol: meta.symbol,
            name: meta.name,
            category: meta.category,
            currency: m.currency || meta.currency,
            price,
            previousClose: prev,
            change,
            changePercent,
            dayHigh: typeof m.regularMarketDayHigh === 'number' ? m.regularMarketDayHigh : price,
            dayLow: typeof m.regularMarketDayLow === 'number' ? m.regularMarketDayLow : price,
            volume: typeof m.regularMarketVolume === 'number' ? m.regularMarketVolume : 0,
            updatedAt: typeof m.regularMarketTime === 'number' ? m.regularMarketTime * 1000 : now,
            marketState: m.marketState || 'REGULAR',
          };
        })
      );

      const quotes = settled.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []));

      if (quotes.length === 0) {
        if (staleQuotesCache.data && now - staleQuotesCache.storedAt < 2 * 60 * 60 * 1000) {
          res.json(staleQuotesCache.data);
          return;
        }
        res.status(502).json({
          error: 'Flux boursier temporairement indisponible. Aucun cours simulé n’est affiché.',
        });
        return;
      }

      const data = {
        quotes,
        fetchedAt: now,
        source: 'Yahoo Finance · Cours réels de marché',
      };
      quotesCache.entry = { data, expiresAt: now + 20_000, storedAt: now };
      staleQuotesCache.data = data;
      staleQuotesCache.storedAt = now;
      res.json(data);
    } catch (err) {
      if (staleQuotesCache.data && now - staleQuotesCache.storedAt < 2 * 60 * 60 * 1000) {
        res.json(staleQuotesCache.data);
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur de récupération des cours boursiers.',
      });
    }
  });

  // Real-time OHLCV Candles Proxy (allowlisted symbol + resilient 1d->5d fallback)
  app.get('/api/market/candles', async (req, res) => {
    const ip = getClientIp(req);
    if (!marketLimiter.allow(`candles:${ip}`)) {
      res.status(429).json({ error: 'Limite de requêtes atteinte. Réessayez sous peu.' });
      return;
    }

    const symbolRaw = typeof req.query.symbol === 'string' ? req.query.symbol.trim() : 'GC=F';
    const rangeRaw = typeof req.query.range === 'string' ? req.query.range.trim() : '1d';

    const meta = MARKET_SYMBOLS[symbolRaw];
    if (!meta || !RANGE_INTERVAL_MAP[rangeRaw]) {
      res.status(400).json({ error: 'Symbole ou intervalle non pris en charge.' });
      return;
    }

    try {
      const data = await loadMarketCandlesWithFallback(meta, rangeRaw);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur de lecture des chandeliers boursiers.',
      });
    }
  });

  // Trading AI Analyst Endpoint (3 modes: ai_auto_sl, ai_signals, ai_target_24h)
  app.post('/api/trading/ai-analyze', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid || getClientIp(req);
    if (!tradingAiLimiter.allow(`trade_ai:${uid}`)) {
      res.status(429).json({
        error: 'Limite d’analyses IA atteinte. Patientez quelques instants avant de relancer.',
      });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'L’analyste IA de trading n’est pas configuré sur le serveur (clé API absente dans Settings > Secrets).',
      });
      return;
    }

    const body = (req.body || {}) as {
      symbol?: unknown;
      mode?: unknown;
      capitalFcfa?: unknown;
      target24hFcfa?: unknown;
      range?: unknown;
    };

    const symbolRaw = typeof body.symbol === 'string' ? body.symbol.trim() : 'GC=F';
    const meta = MARKET_SYMBOLS[symbolRaw];
    if (!meta) {
      res.status(400).json({ error: 'Actif non pris en charge.' });
      return;
    }

    const mode =
      body.mode === 'ai_auto_sl' || body.mode === 'ai_signals' || body.mode === 'ai_target_24h'
        ? body.mode
        : 'ai_signals';
    const capitalFcfa = Math.max(250, Math.min(10_000_000, Math.round(Number(body.capitalFcfa) || 1000)));
    const target24hFcfa =
      typeof body.target24hFcfa === 'number' && Number.isFinite(body.target24hFcfa) && body.target24hFcfa > 0
        ? Math.min(50_000_000, Math.round(body.target24hFcfa))
        : null;
    const rangeRaw =
      typeof body.range === 'string' && RANGE_INTERVAL_MAP[body.range] ? body.range : '1d';

    try {
      const marketData = await loadMarketCandlesWithFallback(meta, rangeRaw);
      const ind = computeTechnicalIndicators(marketData.candles);
      const price = marketData.price;
      const targetPct = target24hFcfa ? (target24hFcfa / capitalFcfa) * 100 : null;

      const modeLabel =
        mode === 'ai_auto_sl'
          ? 'Mode 1 — Pilote IA avec stop-loss automatique'
          : mode === 'ai_target_24h'
          ? 'Mode 3 — Pilote IA objectif 24h progressif'
          : 'Mode 2 — Signaux IA avec validation manuelle';

      const promptText = `Tu es l'analyste quantitatif IA de KoraCapital. Analyse CET actif à partir de véritables indicateurs de marché et réponds en JSON strict en français.

Actif : ${meta.name} (${meta.symbol}, ${meta.category})
Prix réel actuel : ${price} ${marketData.currency} (variation séance : ${marketData.changePercent.toFixed(2)}%)
Indicateurs calculés sur ${marketData.candles.length} chandeliers (${marketData.range}/${marketData.interval}) :
- SMA7 : ${ind.sma7.toFixed(4)}
- SMA25 : ${ind.sma25.toFixed(4)}
- EMA12 : ${ind.ema12.toFixed(4)}
- RSI(14) : ${ind.rsi14}
- Volatilité estimée : ${ind.volatilityPct}%

Contexte utilisateur :
- ${modeLabel}
- Capital alloué : ${capitalFcfa} FCFA
${target24hFcfa ? `- Objectif souhaité en 24h : ${target24hFcfa} FCFA (${targetPct?.toFixed(1)}% du capital investi)` : '- Pas d’objectif 24h fixe demandé.'}
- Partage plateforme en cas de gain : 30% plateforme / 70% tradeur.

Consignes de prudence et honnêteté :
1. Choisis "direction" parmi "BUY", "SELL" ou "HOLD" selon les indicateurs réels (ex. RSI suracheté > 70 prudence, croisement SMA7/SMA25, momentum).
2. Propose un "confidence" réaliste entre 35 et 88 (jamais 100).
3. Calcule "stopLossPct" (entre 0.4 et 3.5) et "takeProfitPct" (entre 0.8 et 6.0) cohérents avec la volatilité (${ind.volatilityPct}%).
4. Pour fractionner le risque (micro-trades progressifs), propose "suggestedSlices" (entier entre 2 et 6) et "globalStopLossRatio" (entre 0.05 et 0.25).
5. Évalue "realismLevel" : "prudent" (objectif <= 3% ou prudent), "ambitious" (3% à 10%), ou "high_risk" (> 10% ou marché très volatil).
6. Rédige "realismMessage" (1 à 2 phrases en français) en rappelant qu'il existe toujours un risque réel de perte et qu'aucun gain n'est garanti.
7. Rédige "summary" (2 phrases concises en français expliquant le signal par SMA7/SMA25/EMA12/RSI14).`;

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: promptText,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              direction: { type: 'string', enum: ['BUY', 'SELL', 'HOLD'] },
              confidence: { type: 'number' },
              stopLossPct: { type: 'number' },
              takeProfitPct: { type: 'number' },
              suggestedSlices: { type: 'integer' },
              globalStopLossRatio: { type: 'number' },
              realismLevel: { type: 'string', enum: ['prudent', 'ambitious', 'high_risk'] },
              realismMessage: { type: 'string' },
              summary: { type: 'string' },
            },
            required: [
              'direction',
              'confidence',
              'stopLossPct',
              'takeProfitPct',
              'suggestedSlices',
              'globalStopLossRatio',
              'realismLevel',
              'realismMessage',
              'summary',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Aucune analyse exploitable retournée par le moteur IA.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const direction =
        parsed.direction === 'BUY' || parsed.direction === 'SELL' ? parsed.direction : 'HOLD';
      const confidence = Math.max(30, Math.min(90, Math.round(Number(parsed.confidence) || 55)));
      const slPct = Math.max(0.35, Math.min(4.0, Number(parsed.stopLossPct) || 1.2));
      const tpPct = Math.max(0.7, Math.min(8.0, Number(parsed.takeProfitPct) || 2.4));
      const suggestedSlices = Math.max(2, Math.min(6, Math.round(Number(parsed.suggestedSlices) || 4)));
      const suggestedSliceRatio = Number((1 / suggestedSlices).toFixed(2));
      const globalStopLossRatio = Math.max(0.05, Math.min(0.25, Number(parsed.globalStopLossRatio) || 0.12));

      let realismLevel: 'prudent' | 'ambitious' | 'high_risk' =
        parsed.realismLevel === 'prudent' || parsed.realismLevel === 'high_risk'
          ? parsed.realismLevel
          : 'ambitious';
      if (targetPct !== null) {
        if (targetPct > 12) realismLevel = 'high_risk';
        else if (targetPct <= 3.5) realismLevel = 'prudent';
        else realismLevel = 'ambitious';
      }

      const isBuy = direction !== 'SELL';
      const stopLoss = isBuy ? price * (1 - slPct / 100) : price * (1 + slPct / 100);
      const takeProfit = isBuy ? price * (1 + tpPct / 100) : price * (1 - tpPct / 100);

      res.json({
        analysis: {
          symbol: meta.symbol,
          name: meta.name,
          direction,
          confidence,
          entryPrice: price,
          stopLoss,
          takeProfit,
          suggestedSliceRatio,
          suggestedSlices,
          globalStopLossRatio,
          realismLevel,
          realismMessage: String(
            parsed.realismMessage ||
              'Tout trading comporte un risque de perte partielle ou totale. L’objectif 24h reste indicatif et n’est jamais garanti.'
          ).slice(0, 320),
          summary: String(
            parsed.summary ||
              'Analyse basée sur les moyennes mobiles et le RSI actuels. Vérifiez les niveaux de stop-loss avant exécution.'
          ).slice(0, 420),
          indicators: {
            ...ind,
            price,
            currency: marketData.currency,
          },
          analyzedAt: new Date().toISOString(),
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'Quota d’analyse IA temporairement atteint.' });
        return;
      }
      res.status(502).json({
        error: 'L’analyse IA de marché est momentanément indisponible. Vous pouvez trader manuellement.',
      });
    }
  });

  // Professional AI Assistant endpoint (Firebase Auth verified + Gemini Interactions API)
  app.post('/api/assistant/chat', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid || getClientIp(req);
    if (!assistantLimiter.allow(`ai:${uid}`)) {
      res.status(429).json({
        error: 'Vous avez atteint la limite de messages par minute. Patientez quelques instants.',
      });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error:
          'Le service d’Assistante IA n’est pas encore configuré sur ce serveur (clé API absente dans Settings > Secrets).',
      });
      return;
    }

    const body = req.body as {
      messages?: Array<{ role?: unknown; text?: unknown }>;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Le message est requis.' });
      return;
    }

    const sanitizedTurns = body.messages
      .slice(-12)
      .filter(
        (m): m is { role: 'user' | 'assistant'; text: string } =>
          (m?.role === 'user' || m?.role === 'assistant') &&
          typeof m?.text === 'string' &&
          m.text.trim().length > 0
      )
      .map((m) => ({
        role: m.role,
        text: m.text.trim().slice(0, 1200),
      }));

    if (sanitizedTurns.length === 0 || sanitizedTurns[sanitizedTurns.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Format de conversation invalide.' });
      return;
    }

    try {
      const conversationInput = sanitizedTurns.map((turn) =>
        turn.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
      );

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: conversationInput,
        system_instruction: KORA_ASSISTANT_SYSTEM_INSTRUCTION,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          error: 'L’Assistante IA n’a retourné aucune réponse exploitable. Réessayez.',
        });
        return;
      }

      res.json({ reply, timestamp: Date.now() });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Quota de l’Assistante IA momentanément atteint. Veuillez réessayer dans un moment.',
        });
        return;
      }
      if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(502).json({
          error: 'Configuration API invalide côté serveur. Vérifiez le secret dans Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: 'Impossible de joindre l’Assistante IA pour le moment. Réessayez sous peu.',
      });
    }
  });

  // Multimodal AI Proof Pre-Analysis endpoint (Firebase Auth verified + structured JSON output)
  app.post('/api/assistant/audit-proof', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid || getClientIp(req);
    if (!auditLimiter.allow(`audit:${uid}`)) {
      res.status(429).json({
        error: 'Trop d’analyses demandées par minute. Veuillez patienter quelques secondes.',
      });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error:
          'La pré-analyse IA n’est pas encore disponible (clé API non configurée). La preuve sera examinée manuellement par l’administrateur.',
      });
      return;
    }

    const body = req.body as {
      imageDataUrl?: unknown;
      expectedAmount?: unknown;
      expectedReference?: unknown;
      proofKind?: unknown;
      planName?: unknown;
    };

    const rawUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(rawUrl);
    if (!match || rawUrl.length > 700_000) {
      res.status(400).json({ error: 'Capture image invalide ou trop volumineuse.' });
      return;
    }

    const mimeType = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
    const base64Data = match[2];
    const expectedAmount = Number(body?.expectedAmount);
    const expectedRef =
      typeof body?.expectedReference === 'string'
        ? body.expectedReference.trim().slice(0, 60)
        : '';
    const proofKind = body?.proofKind === 'investment' ? 'investment' : 'withdrawal';
    const planName =
      typeof body?.planName === 'string' ? body.planName.trim().slice(0, 60) : '';

    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || expectedAmount > 10_000_000) {
      res.status(400).json({ error: 'Montant attendu invalide.' });
      return;
    }

    const promptText = `Analyse cette capture d'écran soumise comme preuve ${
      proofKind === 'investment' ? "d'investissement" : 'de retrait'
    } sur KoraCapital (zone CEMAC, FCFA/XAF).
Données déclarées par le membre :
- Montant attendu : ${Math.round(expectedAmount)} FCFA
- Référence attendue : ${expectedRef || 'Non renseignée'}
${planName ? `- Formule associée : ${planName}\n` : ''}
Tâches :
1. Lis les informations visibles (montant, référence, opérateur, texte).
2. Vérifie la cohérence entre le montant/la référence visibles et les données déclarées.
3. Relève tout indice éventuel de retouche évidente, recadrage excessif, flou rendant la preuve illisible ou écran hors sujet.
4. Choisis un verdict strict :
   - "coherent" : preuve claire, montant/contexte cohérents et aucun signe évident de manipulation.
   - "needs_review" : image partiellement lisible, référence absente ou contexte ambigu nécessitant contrôle manuel.
   - "suspicious" : incohérence forte de montant, contenu hors sujet ou signe manifeste de montage.
Réponds uniquement selon le schéma JSON demandé, en français factuel et prudent (sans jamais accuser formellement sans preuve visuelle).`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdict: { type: 'string', enum: ['coherent', 'needs_review', 'suspicious'] },
              confidence: { type: 'number', description: 'Indice de confiance entre 0 et 100' },
              extractedAmount: { type: 'string', description: 'Montant lu sur la capture ou Non visible' },
              extractedReference: { type: 'string', description: 'Référence lue sur la capture ou Non visible' },
              flags: {
                type: 'array',
                items: { type: 'string' },
                description: 'Points de vigilance factuels (liste courte)',
              },
              summary: { type: 'string', description: 'Synthèse factuelle en 1 à 2 phrases en français' },
            },
            required: ['verdict', 'confidence', 'extractedAmount', 'extractedReference', 'flags', 'summary'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Aucune analyse exploitable retournée par le moteur IA.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        verdict?: unknown;
        confidence?: unknown;
        extractedAmount?: unknown;
        extractedReference?: unknown;
        flags?: unknown;
        summary?: unknown;
      };

      const verdict =
        parsed.verdict === 'coherent' || parsed.verdict === 'suspicious'
          ? parsed.verdict
          : 'needs_review';
      const confidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(100, Math.round(parsed.confidence)))
          : 50;
      const extractedAmount = String(parsed.extractedAmount ?? 'Non visible').slice(0, 80);
      const extractedReference = String(parsed.extractedReference ?? 'Non visible').slice(0, 80);
      const flags = Array.isArray(parsed.flags)
        ? parsed.flags.filter((f): f is string => typeof f === 'string').map((f) => f.slice(0, 120)).slice(0, 6)
        : [];
      const summary = String(parsed.summary ?? 'Revue manuelle recommandée par l’administrateur.').slice(0, 480);

      res.json({
        audit: {
          verdict,
          confidence,
          extractedAmount,
          extractedReference,
          flags,
          summary,
          checkedAt: new Date().toISOString(),
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'Quota d’analyse IA temporairement atteint.' });
        return;
      }
      res.status(502).json({
        error: 'Échec de la pré-analyse IA. La preuve reste soumise au contrôle manuel de l’administrateur.',
      });
    }
  });

  // Admin-only AI target suggestion for Phase 1 employee positions (50 seats total)
  const targetLimiter = new RateLimiter(12, 60_000);
  app.post('/api/assistant/suggest-position-targets', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const isAdminUser = hasAdminPrivilege(req.authUser);
    if (!isAdminUser) {
      res.status(403).json({ error: 'Accès réservé exclusivement à l’administrateur principal.' });
      return;
    }

    const uid = req.authUser?.uid || 'anon';
    if (!targetLimiter.allow(uid)) {
      res.status(429).json({ error: 'Trop de requêtes d’estimation IA. Patientez une minute.' });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'Le moteur IA n’est pas configuré sur le serveur. Définissez manuellement les objectifs du poste.',
      });
      return;
    }

    const body = (req.body || {}) as {
      positionId?: unknown;
      title?: unknown;
      monthlySalaryFcfa?: unknown;
      maxSeats?: unknown;
      activePlatformCapitalFcfa?: unknown;
      activeInvestorsCount?: unknown;
    };

    const positionId = typeof body.positionId === 'string' ? body.positionId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
    const monthlySalaryFcfa = Number(body.monthlySalaryFcfa);
    const maxSeats = Number(body.maxSeats);
    const activePlatformCapitalFcfa = Number.isFinite(Number(body.activePlatformCapitalFcfa))
      ? Math.max(0, Math.round(Number(body.activePlatformCapitalFcfa)))
      : 0;
    const activeInvestorsCount = Number.isFinite(Number(body.activeInvestorsCount))
      ? Math.max(0, Math.round(Number(body.activeInvestorsCount)))
      : 0;

    if (!['advisor', 'team_lead', 'supervisor', 'director'].includes(positionId) || !title) {
      res.status(400).json({ error: 'Poste Phase 1 invalide.' });
      return;
    }
    if (![30000, 60000, 100000, 150000].includes(monthlySalaryFcfa)) {
      res.status(400).json({ error: 'Rémunération mensuelle hors grille officielle (30 000 à 150 000 FCFA).' });
      return;
    }
    const cleanMaxSeats = Math.max(1, Math.min(50, Math.round(Number.isFinite(maxSeats) ? maxSeats : 1)));

    const promptText = `Tu es le conseiller financier IA interne de KoraCapital (zone CEMAC, FCFA/XAF).
Propose des objectifs mensuels réalistes et soutenables pour un poste à temps plein de la Phase 1 (plafond total de 50 employés).

Paramètres du poste :
- Titre du poste : ${title} (${positionId})
- Salaire mensuel brut versé à l'employé : ${monthlySalaryFcfa} FCFA
- Nombre maximal de places sur ce poste : ${cleanMaxSeats} (sur 50 employés au total)
- Contexte actuel plateforme : ${activePlatformCapitalFcfa} FCFA investis, ${activeInvestorsCount} comptes actifs.
- Économie unitaire : paliers long terme 90 à 100 jours (3 500 à 50 000 FCFA, gains +50 à +1 100 FCFA/j), frais de retrait 15 %, parrainage 50 FCFA/filleul investi + primes paliers.

Contraintes :
- L'objectif de bénéfice mensuel (profitTargetFcfa) doit au minimum couvrir le salaire du poste avec une marge saine (généralement 1,2x à 2,5x le salaire selon le rang).
- L'objectif de capital mensuel (capitalTargetFcfa) doit rester réaliste pour un employé à temps plein gérant jusqu'à 3 groupes clients (en plus de la branche officielle employés).
- L'objectif minActiveInvestors doit être un entier réaliste cohérent avec le rang (ex. 8 à 120).
- Réponds en JSON strict selon le schéma demandé, en français professionnel et prudent (ces chiffres restent une proposition soumise à autorisation finale de l'administrateur).`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: promptText,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              capitalTargetFcfa: { type: 'number', description: 'Objectif mensuel de capital mobilisé en FCFA' },
              profitTargetFcfa: { type: 'number', description: 'Objectif mensuel de bénéfice net plateforme en FCFA' },
              minActiveInvestors: { type: 'integer', description: 'Nombre minimal d’investisseurs actifs suivis' },
              rationale: { type: 'string', description: 'Justification concise en 1 à 2 phrases en français' },
            },
            required: ['capitalTargetFcfa', 'profitTargetFcfa', 'minActiveInvestors', 'rationale'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Aucune proposition exploitable retournée par le moteur IA.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        capitalTargetFcfa?: unknown;
        profitTargetFcfa?: unknown;
        minActiveInvestors?: unknown;
        rationale?: unknown;
      };

      const capitalTargetFcfa = Math.max(
        50000,
        Math.min(500_000_000, Math.round(Number(parsed.capitalTargetFcfa) || monthlySalaryFcfa * 8))
      );
      const profitTargetFcfa = Math.max(
        monthlySalaryFcfa,
        Math.min(100_000_000, Math.round(Number(parsed.profitTargetFcfa) || monthlySalaryFcfa * 1.3))
      );
      const minActiveInvestors = Math.max(
        1,
        Math.min(100000, Math.round(Number(parsed.minActiveInvestors) || 10))
      );
      const rationale = String(
        parsed.rationale ?? 'Proposition calibrée selon la rémunération et la Phase 1 (50 employés).'
      ).slice(0, 480);

      res.json({
        proposal: {
          capitalTargetFcfa,
          profitTargetFcfa,
          minActiveInvestors,
          rationale,
          suggestedAt: new Date().toISOString(),
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'Quota IA temporairement atteint.' });
        return;
      }
      res.status(502).json({
        error: 'Échec de génération des objectifs par l’IA. Vous pouvez ajuster les chiffres manuellement.',
      });
    }
  });

  // =========================================================================
  // AI NEWS & CEMAC TOURISM (100% AUTO: startup + 6h + daily stale refresh)
  // Manual refresh POST /api/news/generate is strictly Admin-only!
  // =========================================================================
  interface ServerNewsArticle {
    id: string;
    title: string;
    summary: string;
    body: string;
    category: 'economie_cemac' | 'tourisme';
    countryCode: 'CM' | 'GA' | 'CG' | 'TD' | 'CF' | 'GQ';
    location: string;
    imageKey: 'kribi' | 'loango' | 'city' | 'cemac' | 'vision' | 'community';
    readTime: string;
    publishedAt: string;
  }

  const newsLimiter = new RateLimiter(6, 10 * 60_000);
  const NEWS_AUTO_REFRESH_MS = 6 * 60 * 60 * 1000;
  const NEWS_STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
  const NEWS_ERROR_COOLDOWN_MS = 10 * 60 * 1000;

  let cachedNewsBatch: {
    articles: ServerNewsArticle[];
    generatedAt: string | null;
    generatedAtMs: number;
    source: 'ai' | 'empty';
  } = {
    articles: [],
    generatedAt: null,
    generatedAtMs: 0,
    source: 'empty',
  };
  let newsGenerationInFlight: Promise<void> | null = null;
  let lastNewsFailureMs = 0;

  async function executeNewsGeneration(): Promise<{
    articles: ServerNewsArticle[];
    generatedAt: string;
    source: 'ai';
  }> {
    if (!aiClient) {
      throw new Error('Le service éditorial automatique n’est pas encore configuré sur le serveur.');
    }

    const todayLabel = new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const promptText = `Tu es la rédaction éditoriale de KoraCapital Magazine, dédiée à la zone CEMAC (Cameroun CM, Gabon GA, République du Congo CG, Tchad TD, République Centrafricaine CF, Guinée Équatoriale GQ).
Date du jour : ${todayLabel}.

Génère exactement 6 articles originaux et soignés en français :
- 3 articles de catégorie "economie_cemac" : développement économique, infrastructures portuaires, énergies renouvelables, agro-industrie, finance inclusive, numérique et entrepreneuriat en Afrique centrale.
- 3 articles de catégorie "tourisme" : destinations emblématiques, écotourisme, plages, parcs nationaux, patrimoine culturel, gastronomie et hospitalité en zone CEMAC (par exemple Kribi, Parc national de Loango, Douala, Libreville, Brazzaville, Malabo, Bangui, N'Djamena).

Règles strictes :
- Ton éditorial élégant, informatif, positif et réaliste (aucune promesse de gain financier, aucune fausse citation officielle, aucun chiffre statistique inventé présenté comme un communiqué gouvernemental).
- Pour chaque article, choisis l'imageKey la plus pertinente parmi : "kribi", "loango", "city", "cemac", "vision", "community".
- Varie les pays (au moins 4 codes pays différents parmi CM, GA, CG, TD, CF, GQ).
- "title" : titre accrocheur (45 à 95 caractères).
- "summary" : chapô concis (120 à 200 caractères).
- "body" : corps complet de 3 paragraphes séparés par \\n\\n (500 à 900 caractères).
- "location" : ville ou site précis (ex. "Kribi, Cameroun").
- "readTime" : ex. "3 min".
Réponds uniquement selon le schéma JSON demandé.`;

    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      input: promptText,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            articles: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  body: { type: 'string' },
                  category: { type: 'string', enum: ['economie_cemac', 'tourisme'] },
                  countryCode: { type: 'string', enum: ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'] },
                  location: { type: 'string' },
                  imageKey: {
                    type: 'string',
                    enum: ['kribi', 'loango', 'city', 'cemac', 'vision', 'community'],
                  },
                  readTime: { type: 'string' },
                },
                required: [
                  'title',
                  'summary',
                  'body',
                  'category',
                  'countryCode',
                  'location',
                  'imageKey',
                  'readTime',
                ],
              },
            },
          },
          required: ['articles'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      throw new Error('Le moteur éditorial n’a retourné aucun article exploitable.');
    }

    const parsed = JSON.parse(rawJson) as { articles?: unknown };
    if (!Array.isArray(parsed.articles) || parsed.articles.length === 0) {
      throw new Error('Format de réponse éditoriale invalide.');
    }

    const allowedCountries = new Set(['CM', 'GA', 'CG', 'TD', 'CF', 'GQ']);
    const allowedImageKeys = new Set(['kribi', 'loango', 'city', 'cemac', 'vision', 'community']);
    const nowMs = Date.now();
    const generatedAt = new Date(nowMs).toISOString();

    const articles: ServerNewsArticle[] = parsed.articles
      .slice(0, 6)
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const rawCategory: ServerNewsArticle['category'] =
          item.category === 'tourisme' ? 'tourisme' : 'economie_cemac';
        const rawCountry = String(item.countryCode || 'CM').toUpperCase();
        const countryCode = (allowedCountries.has(rawCountry) ? rawCountry : 'CM') as ServerNewsArticle['countryCode'];
        const rawImg = String(item.imageKey || (rawCategory === 'tourisme' ? 'kribi' : 'cemac'));
        const imageKey = (allowedImageKeys.has(rawImg)
          ? rawImg
          : rawCategory === 'tourisme'
          ? 'kribi'
          : 'cemac') as ServerNewsArticle['imageKey'];

        return {
          id: `news-${nowMs.toString(36)}-${idx}`,
          title: String(item.title || 'Actualité Afrique Centrale').trim().slice(0, 120),
          summary: String(item.summary || '').trim().slice(0, 260),
          body: String(item.body || '').trim().slice(0, 2200),
          category: rawCategory,
          countryCode,
          location: String(item.location || 'Zone CEMAC').trim().slice(0, 80),
          imageKey,
          readTime: String(item.readTime || '3 min').trim().slice(0, 20),
          publishedAt: generatedAt,
        };
      })
      .filter((a) => a.title.length >= 4 && a.body.length >= 20);

    if (articles.length === 0) {
      throw new Error('Aucun article valide n’a pu être extrait.');
    }

    cachedNewsBatch = {
      articles,
      generatedAt,
      generatedAtMs: nowMs,
      source: 'ai',
    };
    return { articles, generatedAt, source: 'ai' };
  }

  function triggerNewsGenerationSingleFlight(force = false): Promise<void> {
    if (newsGenerationInFlight) return newsGenerationInFlight;
    if (!aiClient) return Promise.resolve();
    const now = Date.now();
    if (!force && now - lastNewsFailureMs < NEWS_ERROR_COOLDOWN_MS) {
      return Promise.resolve();
    }
    newsGenerationInFlight = executeNewsGeneration()
      .then(() => {
        lastNewsFailureMs = 0;
      })
      .catch((err) => {
        lastNewsFailureMs = Date.now();
        console.warn('Auto-news generation skipped:', err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        newsGenerationInFlight = null;
      });
    return newsGenerationInFlight;
  }

  // Schedule transparent background auto-generation (startup + every 6 hours)
  if (aiClient) {
    setTimeout(() => {
      void triggerNewsGenerationSingleFlight(true);
    }, 2000);
    setInterval(() => {
      void triggerNewsGenerationSingleFlight(true);
    }, NEWS_AUTO_REFRESH_MS);
  }

  app.get('/api/news/latest', requireFirebaseAuth, async (_req: AuthedRequest, res: Response) => {
    const isEmpty = cachedNewsBatch.articles.length === 0;
    const isStale =
      cachedNewsBatch.generatedAtMs > 0 &&
      Date.now() - cachedNewsBatch.generatedAtMs > NEWS_STALE_THRESHOLD_MS;

    if ((isEmpty || isStale) && aiClient) {
      void triggerNewsGenerationSingleFlight(false);
    }

    res.json({
      articles: cachedNewsBatch.articles,
      generatedAt: cachedNewsBatch.generatedAt,
      source: cachedNewsBatch.source,
      generating: Boolean(newsGenerationInFlight),
    });
  });

  // Strictly Admin-only manual news refresh
  app.post('/api/news/generate', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isVerifiedLarsonAdmin(req)) {
      res.status(403).json({
        error: 'La régénération manuelle des actualités est réservée à l’administrateur.',
      });
      return;
    }

    const uid = req.authUser?.uid || getClientIp(req);
    if (!newsLimiter.allow(`news:${uid}`)) {
      res.status(429).json({
        error: 'Actualisation trop rapprochée. Patientez quelques minutes avant de relancer.',
      });
      return;
    }

    if (!aiClient) {
      res.status(503).json({
        error: 'Le moteur IA d’actualités n’est pas encore configuré sur ce serveur (clé API absente).',
      });
      return;
    }

    try {
      const fresh = await executeNewsGeneration();
      lastNewsFailureMs = 0;
      res.json({ ...fresh, generating: false });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Quota de génération IA momentanément atteint. Réessayez plus tard.',
        });
        return;
      }
      res.status(502).json({
        error: msg || 'Impossible de générer les actualités IA pour le moment.',
      });
    }
  });

  // =========================================================================
  // SASPAY WEBHOOK RECEIVER (RAW BODY + HMAC SHA-256 + 300s REPLAY WINDOW)
  // =========================================================================
  app.get('/api/webhooks/saspay', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  app.post('/api/webhooks/saspay', async (req: Request, res: Response) => {
    if (!saspayWebhookLimiter.allow(getClientIp(req))) {
      res.status(429).json({ error: 'Trop de requêtes webhook.' });
      return;
    }

    const secret = getSasPayWebhookSecret();
    if (!secret) {
      res.status(503).json({ error: 'SASPAY_WEBHOOK_SECRET non configuré sur le serveur.' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8');
    const signature = req.header('x-webhook-signature');
    const timestamp = req.header('x-webhook-timestamp');
    const eventHeader = (req.header('x-webhook-event') || '').trim();

    const verification = verifySasPayWebhookSignature({
      rawBody,
      signature,
      timestamp,
      secret,
      maxAgeSeconds: 300,
    });

    if (!verification.valid) {
      res.status(401).json({
        error: 'Signature webhook SasPay invalide ou horodatage expiré.',
        code: verification.reason || 'invalid_webhook_signature',
      });
      return;
    }

    let payload: { event?: unknown; data?: unknown } = {};
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as { event?: unknown; data?: unknown };
    } catch {
      res.status(400).json({ error: 'Corps JSON webhook invalide.' });
      return;
    }

    const eventName =
      typeof payload.event === 'string' && payload.event.trim()
        ? payload.event.trim()
        : eventHeader;

    const eventHash = crypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from(`${timestamp || ''}.`, 'utf8'), rawBody]))
      .digest('hex');

    const isKnownEvent = SASPAY_WEBHOOK_EVENTS.has(eventName);
    const dataObj =
      payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
        ? (payload.data as Record<string, unknown>)
        : undefined;

    const referenceId =
      dataObj && typeof dataObj.id === 'string'
        ? dataObj.id
        : dataObj && typeof dataObj.payment_id === 'string'
        ? dataObj.payment_id
        : undefined;

    const receivedAtMs = Date.now();
    const isSettlementEvent = eventName.startsWith('settlement.');
    const record: StoredWebhookEvent = {
      eventId: eventHash.slice(0, 24),
      event: eventName || 'unknown',
      receivedAt: new Date(receivedAtMs).toISOString(),
      receivedAtMs,
      timestamp: timestamp || '',
      // Do NOT depend on exact shape of settlement.* data payloads
      referenceId: isSettlementEvent ? undefined : referenceId,
      status: !isSettlementEvent && dataObj && typeof dataObj.status === 'string'
        ? dataObj.status.toUpperCase()
        : undefined,
      currency: !isSettlementEvent && dataObj && typeof dataObj.currency === 'string'
        ? dataObj.currency.toUpperCase()
        : undefined,
      amount: !isSettlementEvent && dataObj ? parseDecimalOrNull(dataObj.amount) ?? undefined : undefined,
      charged: !isSettlementEvent && dataObj ? parseDecimalOrNull(dataObj.charged) ?? undefined : undefined,
      netAmount: !isSettlementEvent && dataObj ? parseDecimalOrNull(dataObj.net_amount) ?? undefined : undefined,
    };

    try {
      const claim = await saspayStore.recordWebhookEvent(eventHash, record);
      if (claim.duplicate) {
        res.status(200).json({ received: true, duplicate: true });
        return;
      }

      if (isKnownEvent && !isSettlementEvent && referenceId && dataObj) {
        const normalizedStatus = String(
          dataObj.status ??
            (eventName === 'transaction.success'
              ? 'SUCCESS'
              : eventName === 'transaction.failed'
              ? 'FAILED'
              : eventName === 'transaction.cancelled'
              ? 'CANCELLED'
              : 'PENDING')
        ).toUpperCase();

        await saspayStore.setVerifiedPaymentStatus(referenceId, {
          status: normalizedStatus,
          amount: parseDecimalOrNull(dataObj.amount),
          charged: parseDecimalOrNull(dataObj.charged),
          netAmount: parseDecimalOrNull(dataObj.net_amount),
          currency: typeof dataObj.currency === 'string' ? dataObj.currency.toUpperCase() : null,
          feeChargeMode:
            dataObj.fee_charge_mode === 'ADD_ON' || dataObj.fee_charge_mode === 'DEDUCTED'
              ? dataObj.fee_charge_mode
              : null,
          updatedAt: receivedAtMs,
          lastEventHash: eventHash,
        });
      }

      res.status(200).json({
        received: true,
        duplicate: false,
        event: eventName,
        persisted: claim.persisted,
      });
    } catch (err) {
      console.error('[SasPayWebhook] Failed to persist webhook event:', err);
      res.status(500).json({ error: 'Erreur interne lors de l’enregistrement du webhook.' });
    }
  });

  // =========================================================================
  // SASPAY SERVER-SIDE PROXY ROUTES (API KEY NEVER EXPOSED TO BROWSER)
  // =========================================================================
  app.get('/api/saspay/config', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const cfg = getSasPayConfig();
    if (!isVerifiedLarsonAdmin(req)) {
      // Strictly hide gateway identity, test/live environment, host, and webhook secret status from users & employees
      res.json({
        configured: cfg.configured,
      });
      return;
    }
    res.json({
      configured: cfg.configured,
      environment: cfg.environment,
      baseUrlHost: cfg.baseUrlHost,
      webhookSecretConfigured: cfg.webhookSecretConfigured,
      appUrlConfigured: cfg.appUrlConfigured,
    });
  });

  // Neutral public endpoint returning only currently eligible countries (provider stays strictly confidential).
  let eligibleCountriesCache: {
    expiresAt: number;
    countries: Array<{ code: string; name: string; currency: string }>;
  } | null = null;
  const EXCLUDED_PSEUDO_ISO = new Set(['XC', 'XX', 'XY']);

  app.get('/api/countries/eligible', async (req: Request, res: Response) => {
    if (!saspayLimiter.allow(`eligible-countries:${getClientIp(req)}`)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez quelques secondes.' });
      return;
    }
    const now = Date.now();
    if (eligibleCountriesCache && eligibleCountriesCache.expiresAt > now) {
      res.json({ countries: eligibleCountriesCache.countries });
      return;
    }
    try {
      const result = await saspayGetCountries();
      const rawList = Array.isArray(result.data) ? result.data : [];
      const countries = rawList
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .filter((item) => item.is_active === true)
        .map((item) => ({
          code: String(item.iso_code || '').trim().toUpperCase(),
          name: String(item.name || '').trim().slice(0, 64),
          currency: String(item.default_currency || 'USD').trim().toUpperCase().slice(0, 6),
        }))
        .filter(
          (item) =>
            /^[A-Z]{2}$/.test(item.code) &&
            !EXCLUDED_PSEUDO_ISO.has(item.code) &&
            item.name.length >= 2
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

      if (countries.length > 0) {
        eligibleCountriesCache = {
          expiresAt: now + 6 * 60 * 60 * 1000,
          countries,
        };
      }
      res.json({ countries });
    } catch {
      res.status(200).json({ countries: eligibleCountriesCache?.countries || [] });
    }
  });

  app.get('/api/saspay/countries', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isVerifiedLarsonAdmin(req)) {
      res.status(403).json({ error: 'Accès administrateur requis.', code: 'admin_required' });
      return;
    }
    if (!saspayLimiter.allow(`countries:${req.authUser?.uid || getClientIp(req)}`)) {
      res.status(429).json({ error: 'Limite de requêtes atteinte. Patientez quelques secondes.' });
      return;
    }
    try {
      const result = await saspayGetCountries();
      res.json({ data: result.data });
    } catch (err) {
      sendSasPayError(res, err, true);
    }
  });

  app.get('/api/saspay/rates', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isVerifiedLarsonAdmin(req)) {
      res.status(403).json({ error: 'Accès administrateur requis.', code: 'admin_required' });
      return;
    }
    if (!saspayLimiter.allow(`rates:${req.authUser?.uid || getClientIp(req)}`)) {
      res.status(429).json({ error: 'Limite de requêtes atteinte. Patientez quelques secondes.' });
      return;
    }
    try {
      const result = await saspayGetMyRates();
      res.json({ data: result.data });
    } catch (err) {
      sendSasPayError(res, err, true);
    }
  });

  app.post('/api/saspay/softpay', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!saspayLimiter.allow(`softpay:${req.authUser?.uid || getClientIp(req)}`)) {
      res.status(429).json({ error: 'Trop de tentatives de paiement. Patientez une minute.' });
      return;
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const idempotencyKey = sanitizeIdempotencyKey(
        req.header('idempotency-key') ?? body.idempotencyKey
      );
      const amountStr = formatSasPayAmount(body.amount as string | number);
      const isTradingPurpose = body.purpose === 'trading';
      const minDeposit = isTradingPurpose ? 1000 : 3500;
      if (Number(amountStr) < minDeposit) {
        res.status(400).json({
          error: isTradingPurpose
            ? 'La recharge minimum du portefeuille Trading est de 1 000 FCFA.'
            : 'Le dépôt minimum KoraCapital est de 3 500 FCFA.',
          code: 'min_deposit_violation',
        });
        return;
      }

      const currency = String(body.currency || 'XAF').trim().toUpperCase();
      const country = String(body.country || 'CM').trim().toUpperCase();
      const network = String(body.network || '').trim();
      if (!network || network.length > 64) {
        res.status(400).json({ error: 'Le réseau mobile money (network) est obligatoire.' });
        return;
      }

      const cust = (body.customer || {}) as Record<string, unknown>;
      const email = String(cust.email || req.authUser?.email || '').trim();
      const firstName = String(cust.first_name || '').trim().slice(0, 60);
      const lastName = String(cust.last_name || '').trim().slice(0, 60);
      const phone = String(cust.phone || '').trim();
      if (!email || !firstName || !phone) {
        res.status(400).json({ error: 'Informations client incomplètes (email, prénom, téléphone requis).' });
        return;
      }

      const feeChargeMode: SasPayFeeChargeMode | undefined =
        body.fee_charge_mode === 'ADD_ON' || body.fee_charge_mode === 'DEDUCTED'
          ? body.fee_charge_mode
          : 'DEDUCTED';

      const otp = typeof body.otp === 'string' && body.otp.trim() ? body.otp.trim().slice(0, 16) : undefined;
      const description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 180)
          : `Dépôt KoraCapital (${amountStr} ${currency})`;

      const result = await saspayCreateSoftpayPayment({
        idempotencyKey,
        amount: amountStr,
        currency,
        country,
        network,
        description,
        fee_charge_mode: feeChargeMode,
        preferred_gateway:
          typeof body.preferred_gateway === 'string' && body.preferred_gateway.trim()
            ? body.preferred_gateway.trim()
            : undefined,
        otp,
        customer: {
          email,
          first_name: firstName,
          last_name: lastName || firstName,
          phone,
        },
        metadata: {
          userId: req.authUser?.uid || '',
          platform: 'KoraCapital',
        },
      });

      const normalized = normalizeSasPayPaymentResponse(result.data, amountStr);
      if (normalized.id && req.authUser?.uid) {
        await saspayStore.bindResourceOwner(normalized.id, req.authUser.uid, 'payment');
      }
      res.status(200).json({
        ...normalized,
        idempotencyKey,
      });
    } catch (err) {
      sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
    }
  });

  app.post(
    '/api/saspay/payments/:paymentId/confirm-otp',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!saspayLimiter.allow(`otp:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Trop de tentatives OTP. Patientez quelques instants.' });
        return;
      }
      const paymentId = String(req.params.paymentId || '').trim();
      const otp = String((req.body || {}).otp || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(paymentId) || !otp || otp.length > 16) {
        res.status(400).json({ error: 'Identifiant de paiement ou code OTP invalide.' });
        return;
      }
      if (!(await canAccessSasPayResource(req, paymentId))) {
        res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayConfirmPaymentOtp({ paymentId, otp });
        res.json(normalizeSasPayPaymentResponse(result.data));
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  app.post(
    '/api/saspay/payments/:paymentId/retry',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!saspayLimiter.allow(`retry:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Trop de tentatives. Patientez quelques secondes.' });
        return;
      }
      const paymentId = String(req.params.paymentId || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(paymentId)) {
        res.status(400).json({ error: 'Identifiant de paiement invalide.' });
        return;
      }
      if (!(await canAccessSasPayResource(req, paymentId))) {
        res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const idempotencyKey = sanitizeIdempotencyKey(
          req.header('idempotency-key') ?? (req.body || {}).idempotencyKey
        );
        const result = await saspayRetryPayment({ paymentId, idempotencyKey });
        res.json({
          ...normalizeSasPayPaymentResponse(result.data),
          idempotencyKey,
        });
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  app.get(
    '/api/saspay/payments/:paymentId/verify',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!saspayLimiter.allow(`verify:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Trop de vérifications. Patientez quelques secondes.' });
        return;
      }
      const paymentId = String(req.params.paymentId || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(paymentId)) {
        res.status(400).json({ error: 'Identifiant de paiement invalide.' });
        return;
      }
      if (!(await canAccessSasPayResource(req, paymentId))) {
        res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayVerifyPayment(paymentId);
        if (!(await canAccessSasPayResource(req, paymentId, result.data.metadata))) {
          res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
          return;
        }
        const normalized = normalizeSasPayPaymentResponse(result.data);
        const webhookSnap = await saspayStore.getVerifiedPaymentStatus(paymentId);
        res.json({
          ...normalized,
          webhookConfirmed: Boolean(webhookSnap && webhookSnap.status === 'SUCCESS'),
        });
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  app.post(
    '/api/saspay/checkout-sessions',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!saspayLimiter.allow(`checkout:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Trop de sessions créées. Patientez une minute.' });
        return;
      }
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const amountStr = formatSasPayAmount(body.amount as string | number);
        const isTradingPurpose = body.purpose === 'trading';
        const minDeposit = isTradingPurpose ? 1000 : 3500;
        if (Number(amountStr) < minDeposit) {
          res.status(400).json({
            error: isTradingPurpose
              ? 'La recharge minimum du portefeuille Trading est de 1 000 FCFA.'
              : 'Le dépôt minimum KoraCapital est de 3 500 FCFA.',
            code: 'min_deposit_violation',
          });
          return;
        }
        const currency = String(body.currency || 'XAF').trim().toUpperCase();
        const customerEmail = String(body.customer_email || req.authUser?.email || '').trim();
        const customerName = String(body.customer_name || '').trim().slice(0, 120);
        if (!customerEmail || !customerName) {
          res.status(400).json({ error: 'Email et nom complet du client obligatoires.' });
          return;
        }

        const cfg = getSasPayConfig();
        const safeReturnUrl = cfg.appUrl ? `${cfg.appUrl}/?saspay_return=1` : undefined;
        const feeChargeMode: SasPayFeeChargeMode =
          body.fee_charge_mode === 'ADD_ON' ? 'ADD_ON' : 'DEDUCTED';

        const result = await saspayCreateCheckoutSession({
          amount: amountStr,
          currency,
          customer_email: customerEmail,
          customer_name: customerName,
          customer_phone:
            typeof body.customer_phone === 'string' && body.customer_phone.trim()
              ? body.customer_phone.trim()
              : undefined,
          country:
            typeof body.country === 'string' && body.country.trim()
              ? body.country.trim().toUpperCase()
              : undefined,
          description:
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim().slice(0, 180)
              : `Dépôt KoraCapital (${amountStr} ${currency})`,
          return_url: safeReturnUrl,
          fee_charge_mode: feeChargeMode,
          metadata: {
            userId: req.authUser?.uid || '',
            platform: 'KoraCapital',
          },
        });

        const normalized = normalizeSasPayPaymentResponse(result.data, amountStr);
        if (normalized.id && req.authUser?.uid) {
          await saspayStore.bindResourceOwner(normalized.id, req.authUser.uid, 'checkout_session');
        }
        res.json(normalized);
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  app.get(
    '/api/saspay/checkout-sessions/:sessionId/status',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!saspayLimiter.allow(`chkstat:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Limite de requêtes atteinte. Patientez quelques secondes.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(sessionId)) {
        res.status(400).json({ error: 'Identifiant de session invalide.' });
        return;
      }
      if (!(await canAccessSasPayResource(req, sessionId))) {
        res.status(403).json({ error: 'Session rattachée à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayGetCheckoutSessionStatus(sessionId);
        if (!(await canAccessSasPayResource(req, sessionId, result.data.metadata))) {
          res.status(403).json({ error: 'Session rattachée à un autre compte.', code: 'forbidden_resource' });
          return;
        }
        const linkedPaymentId =
          typeof result.data.payment_id === 'string' ? result.data.payment_id : undefined;
        if (linkedPaymentId && req.authUser?.uid) {
          const bound = await saspayStore.bindResourceOwner(
            linkedPaymentId,
            req.authUser.uid,
            'payment'
          );
          if (!bound) {
            res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
            return;
          }
        }
        res.json({
          ...normalizeSasPayPaymentResponse(result.data),
          payment_id: linkedPaymentId,
        });
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  app.post(
    '/api/saspay/checkout-sessions/:sessionId/cancel',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const sessionId = String(req.params.sessionId || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(sessionId)) {
        res.status(400).json({ error: 'Identifiant de session invalide.' });
        return;
      }
      if (!(await canAccessSasPayResource(req, sessionId))) {
        res.status(403).json({ error: 'Session rattachée à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayCancelCheckoutSession(sessionId);
        res.json(normalizeSasPayPaymentResponse(result.data));
      } catch (err) {
        sendSasPayError(res, err, isVerifiedLarsonAdmin(req));
      }
    }
  );

  // Payout initialization (admin-locked to verified zakylarson6@gmail.com to prevent unauthorized disbursements)
  app.post(
    '/api/saspay/payouts/initialize',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isVerifiedLarsonAdmin(req)) {
        res.status(403).json({
          error: 'Seul l’administrateur vérifié peut déclencher un retrait SasPay.',
          code: 'admin_required',
        });
        return;
      }
      if (!saspayLimiter.allow(`payout:${req.authUser?.uid || getClientIp(req)}`)) {
        res.status(429).json({ error: 'Limite de requêtes atteinte. Patientez quelques instants.' });
        return;
      }
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const idempotencyKey = sanitizeIdempotencyKey(
          req.header('idempotency-key') ?? body.idempotencyKey
        );
        const amountStr = formatSasPayAmount(body.amount as string | number);
        const currency = String(body.currency || '').trim().toUpperCase();
        const country = String(body.country || '').trim().toUpperCase();
        const method = String(body.method || '').trim();
        const recipient = (body.recipient || {}) as Record<string, unknown>;
        const msisdn = String(recipient.msisdn || '').trim();
        const cust = (body.customer || {}) as Record<string, unknown>;

        if (!currency || !country || !method || !msisdn) {
          res.status(400).json({
            error: 'amount, currency, country, method et recipient.msisdn sont obligatoires.',
          });
          return;
        }

        const feeChargeMode: SasPayFeeChargeMode | undefined =
          body.fee_charge_mode === 'ADD_ON' || body.fee_charge_mode === 'DEDUCTED'
            ? body.fee_charge_mode
            : undefined;

        const result = await saspayInitializePayout({
          idempotencyKey,
          amount: amountStr,
          currency,
          country,
          method,
          recipient: { ...recipient, msisdn },
          customer: {
            email: String(cust.email || '').trim() || 'beneficiaire@koracapital.local',
            first_name: String(cust.first_name || 'Client').trim().slice(0, 60),
            last_name: String(cust.last_name || 'KoraCapital').trim().slice(0, 60),
            phone: String(cust.phone || msisdn).trim(),
          },
          description:
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim().slice(0, 180)
              : `Retrait KoraCapital (${amountStr} ${currency})`,
          fee_charge_mode: feeChargeMode,
          preferred_gateway:
            typeof body.preferred_gateway === 'string' && body.preferred_gateway.trim()
              ? body.preferred_gateway.trim()
              : undefined,
          metadata: {
            initiatedBy: req.authUser?.email || '',
            platform: 'KoraCapital',
          },
        });

        res.json({
          ...normalizeSasPayPaymentResponse(result.data, amountStr),
          idempotencyKey,
        });
      } catch (err) {
        sendSasPayError(res, err, true);
      }
    }
  );

  app.get(
    '/api/saspay/payouts/:payoutId/verify',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isVerifiedLarsonAdmin(req)) {
        res.status(403).json({ error: 'Accès administrateur requis.', code: 'admin_required' });
        return;
      }
      const payoutId = String(req.params.payoutId || '').trim();
      if (!/^[a-zA-Z0-9_\-]{4,128}$/.test(payoutId)) {
        res.status(400).json({ error: 'Identifiant de retrait invalide.' });
        return;
      }
      try {
        const result = await saspayVerifyPayout(payoutId);
        res.json(normalizeSasPayPaymentResponse(result.data));
      } catch (err) {
        sendSasPayError(res, err, true);
      }
    }
  );

  app.get(
    '/api/saspay/admin/diagnostics',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isVerifiedLarsonAdmin(req)) {
        res.status(403).json({ error: 'Accès administrateur requis.', code: 'admin_required' });
        return;
      }
      const cfg = getSasPayConfig();
      const checks: Record<string, { ok: boolean; detail: string }> = {};

      try {
        const countries = await saspayGetCountries();
        const count = Array.isArray(countries.data) ? countries.data.length : 1;
        checks.countries = { ok: true, detail: `GET /countries/ accessible (${count})` };
      } catch (err) {
        checks.countries = {
          ok: false,
          detail: err instanceof SasPayApiError ? `${err.status} ${err.code}` : 'Erreur réseau',
        };
      }

      if (cfg.configured) {
        try {
          await saspayGetMyRates();
          checks.rates = { ok: true, detail: 'GET /pricing/my-rates/ authentifié' };
        } catch (err) {
          checks.rates = {
            ok: false,
            detail: err instanceof SasPayApiError ? `${err.status} ${err.code}: ${err.message}` : 'Échec',
          };
        }
        try {
          await saspayGetMerchantWebhooks();
          checks.webhooks = { ok: true, detail: 'GET /merchant-webhooks/ accessible' };
        } catch (err) {
          checks.webhooks = {
            ok: false,
            detail: err instanceof SasPayApiError ? `${err.status} ${err.code}` : 'Indisponible',
          };
        }
        try {
          await saspayGetWebhookLogs();
          checks.webhookLogs = { ok: true, detail: 'GET /webhook-logs/ accessible' };
        } catch (err) {
          checks.webhookLogs = {
            ok: false,
            detail: err instanceof SasPayApiError ? `${err.status} ${err.code}` : 'Indisponible',
          };
        }
      } else {
        checks.rates = { ok: false, detail: 'SASPAY_API_KEY absente sur le serveur' };
      }

      res.json({
        config: {
          configured: cfg.configured,
          environment: cfg.environment,
          baseUrlHost: cfg.baseUrlHost,
          webhookSecretConfigured: cfg.webhookSecretConfigured,
          appUrlConfigured: cfg.appUrlConfigured,
        },
        checks,
        persistence: saspayStore.getStatus(),
        recentWebhookEvents: await saspayStore.listRecentWebhookEvents(30),
        checkedAt: new Date().toISOString(),
      });
    }
  );

  // ============================================================================
  // CONFIDENTIAL EMPLOYEE TEAM CODE VAULT & ADMIN AI AUDITS
  // ============================================================================
  const configuredEmployeeCodeSecret = (process.env.EMPLOYEE_CODE_SECRET || '').trim();
  const hasPersistentEmployeeCodeSecret = configuredEmployeeCodeSecret.length >= 16;
  const isProductionEnv = process.env.NODE_ENV === 'production';
  if (!hasPersistentEmployeeCodeSecret) {
    console.warn(
      isProductionEnv
        ? '[KoraCapital][SECURITY] EMPLOYEE_CODE_SECRET manquant ou trop court (<16 car.) en production : les routes de signature/audit KCE/KCD sont bloquées (503) jusqu’à sa configuration.'
        : '[KoraCapital][DEV] EMPLOYEE_CODE_SECRET absent : clé temporaire en mémoire utilisée en développement uniquement.'
    );
  }
  const devFallbackEmployeeCodeSecret =
    !hasPersistentEmployeeCodeSecret && !isProductionEnv
      ? crypto.randomBytes(32).toString('hex')
      : '';
  const activeEmployeeCodeSecret = hasPersistentEmployeeCodeSecret
    ? configuredEmployeeCodeSecret
    : devFallbackEmployeeCodeSecret;
  const employeeCodeLimiter = new RateLimiter(30, 60_000);
  const adminEmployeeAiLimiter = new RateLimiter(20, 60_000);

  const EMPLOYEE_CODE_REGEX = /^(KCE|KCD)-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function generateOpaqueCodeSegment(): string {
    const bytes = crypto.randomBytes(4);
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return out;
  }

  function hashEmployeeCode(normalizedCode: string): string {
    return crypto.createHash('sha256').update(normalizedCode, 'utf8').digest('hex');
  }

  function maskEmployeeCode(normalizedCode: string): string {
    if (normalizedCode.length < 10) return 'KC*-****-****';
    return `${normalizedCode.slice(0, 5)}**-**${normalizedCode.slice(-2)}`;
  }

  function signEmployeeCodePayload(parts: {
    codeHash: string;
    employeeUid: string;
    contractNumber: string;
    positionId: string;
    countryCode: string;
    issuedAt: number;
    isDirectionCode: boolean;
  }): string {
    const canonical = [
      parts.codeHash,
      parts.employeeUid,
      parts.contractNumber,
      parts.positionId,
      parts.countryCode,
      String(parts.issuedAt),
      parts.isDirectionCode ? '1' : '0',
    ].join('|');
    return crypto.createHmac('sha256', activeEmployeeCodeSecret).update(canonical, 'utf8').digest('hex');
  }

  // Public opaque code normalization + SHA-256 hash (reveals ZERO employee data)
  app.post('/api/employee-code/hash', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!employeeCodeLimiter.allow(`code_hash:${ip}`)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez une minute.' });
      return;
    }
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!EMPLOYEE_CODE_REGEX.test(rawCode)) {
      res.status(400).json({
        validFormat: false,
        error: 'Format du code d’équipe invalide (attendu : KCE-XXXX-XXXX ou KCD-XXXX-XXXX).',
      });
      return;
    }
    res.json({
      validFormat: true,
      codeHash: hashEmployeeCode(rawCode),
      codeMasked: maskEmployeeCode(rawCode),
      kind: rawCode.startsWith('KCD-') ? 'direction' : 'employee',
    });
  });

  // Issue a cryptographically signed opaque Employee Team Code (Employee self or Admin Direction)
  app.post('/api/employee-code/issue', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (isProductionEnv && !hasPersistentEmployeeCodeSecret) {
      res.status(503).json({
        error: 'Configuration sécurité incomplète : EMPLOYEE_CODE_SECRET persistant requis en production.',
      });
      return;
    }
    const callerUid = req.authUser?.uid || '';
    if (!employeeCodeLimiter.allow(`code_issue:${callerUid}`)) {
      res.status(429).json({ error: 'Limite d’émission atteinte. Patientez quelques instants.' });
      return;
    }
    const body = (req.body || {}) as {
      employeeUid?: unknown;
      contractNumber?: unknown;
      positionId?: unknown;
      countryCode?: unknown;
      isDirectionCode?: unknown;
    };

    const isAdminCaller = isVerifiedLarsonAdmin(req);
    const requestedDirection = Boolean(body.isDirectionCode);
    if (requestedDirection && !isAdminCaller) {
      res.status(403).json({ error: 'Seule la Direction peut émettre un code officiel KCD.' });
      return;
    }

    const employeeUid =
      typeof body.employeeUid === 'string' && body.employeeUid.trim()
        ? body.employeeUid.trim().slice(0, 128)
        : callerUid;

    if (!isAdminCaller && employeeUid !== callerUid) {
      res.status(403).json({ error: 'Vous ne pouvez générer un code que pour votre propre compte.' });
      return;
    }

    const contractNumber =
      typeof body.contractNumber === 'string' && body.contractNumber.trim()
        ? body.contractNumber.trim().slice(0, 32)
        : requestedDirection
          ? 'KC-DIRECTION'
          : 'PENDING';
    const positionId =
      typeof body.positionId === 'string' &&
      ['advisor', 'team_lead', 'supervisor', 'director'].includes(body.positionId)
        ? body.positionId
        : 'advisor';
    const countryCode =
      typeof body.countryCode === 'string' && /^[A-Z]{2}$/.test(body.countryCode.trim().toUpperCase())
        ? body.countryCode.trim().toUpperCase()
        : 'CM';

    const prefix = requestedDirection ? 'KCD' : 'KCE';
    const code = `${prefix}-${generateOpaqueCodeSegment()}-${generateOpaqueCodeSegment()}`;
    const codeHash = hashEmployeeCode(code);
    const issuedAt = Date.now();
    const hmacSignature = signEmployeeCodePayload({
      codeHash,
      employeeUid,
      contractNumber,
      positionId,
      countryCode,
      issuedAt,
      isDirectionCode: requestedDirection,
    });

    res.json({
      code,
      codeHash,
      codeMasked: maskEmployeeCode(code),
      kind: requestedDirection ? 'direction' : 'employee',
      issuedAt,
      hmacSignature,
    });
  });

  // Admin-only secret Employee Code signature verification & AI anomaly audit
  app.post('/api/admin/employee-code/audit', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (isProductionEnv && !hasPersistentEmployeeCodeSecret) {
      res.status(503).json({
        error: 'Configuration sécurité incomplète : EMPLOYEE_CODE_SECRET persistant requis en production.',
      });
      return;
    }
    if (!isVerifiedLarsonAdmin(req)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    const uid = req.authUser?.uid || getClientIp(req);
    if (!adminEmployeeAiLimiter.allow(`code_audit:${uid}`)) {
      res.status(429).json({ error: 'Trop d’audits demandés. Patientez quelques instants.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const codeHash = typeof body.codeHash === 'string' ? body.codeHash.trim() : '';
    const employeeUid = typeof body.employeeUid === 'string' ? body.employeeUid.trim() : '';
    const employeeName = typeof body.employeeName === 'string' ? body.employeeName.trim().slice(0, 80) : '';
    const contractNumber = typeof body.contractNumber === 'string' ? body.contractNumber.trim().slice(0, 32) : '';
    const positionId = typeof body.positionId === 'string' ? body.positionId.trim() : 'advisor';
    const countryCode = typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : 'CM';
    const issuedAt = Number(body.issuedAt || 0);
    const isDirectionCode = Boolean(body.isDirectionCode);
    const hmacSignature = typeof body.hmacSignature === 'string' ? body.hmacSignature.trim() : '';
    const usesCount = Math.max(0, Number(body.usesCount || 0));
    const confirmedInvestorsCount = Math.max(0, Number(body.confirmedInvestorsCount || 0));

    if (
      !/^[a-f0-9]{64}$/.test(codeHash) ||
      !employeeUid ||
      !/^[a-f0-9]{64}$/.test(hmacSignature) ||
      !Number.isFinite(issuedAt) ||
      issuedAt <= 0
    ) {
      res.status(400).json({ error: 'Paramètres de code confidentiel invalides.' });
      return;
    }

    const expectedSig = signEmployeeCodePayload({
      codeHash,
      employeeUid,
      contractNumber,
      positionId,
      countryCode,
      issuedAt,
      isDirectionCode,
    });
    const sigMatches =
      expectedSig.length === hmacSignature.length &&
      crypto.timingSafeEqual(Buffer.from(expectedSig, 'hex'), Buffer.from(hmacSignature, 'hex'));

    let aiSummary = sigMatches
      ? 'Signature d’intégrité serveur valide. Aucune falsification détectée.'
      : 'Attention : signature serveur non concordante (clé modifiée ou rotation du secret serveur).';
    let riskLevel: 'low' | 'medium' | 'high' = sigMatches ? 'low' : 'high';
    let flags: string[] = sigMatches ? [] : ['signature_mismatch'];

    if (aiClient) {
      try {
        const conversionRate = usesCount > 0 ? Math.round((confirmedInvestorsCount / usesCount) * 100) : 0;
        const prompt = `Tu es l'auditeur de sécurité interne de KoraCapital (réservé à l'administrateur). Analyse ce code d'équipe employé et réponds en JSON strict en français.

Données décodées (confidentielles Admin/IA) :
- Employé : ${employeeName || employeeUid}
- Contrat : ${contractNumber}
- Poste : ${positionId}
- Pays/Zone : ${countryCode}
- Type : ${isDirectionCode ? 'Code officiel Direction' : 'Code employé individuel'}
- Signature HMAC serveur valide : ${sigMatches ? 'OUI' : 'NON'}
- Inscriptions rattachées : ${usesCount}
- Membres confirmés (ayant investi) : ${confirmedInvestorsCount} (${conversionRate}% conversion)

Évalue brièvement la fiabilité de ce code (risque d'inscriptions fictives/spam si beaucoup d'utilisations sans investissement, intégrité signature).`;

        const interaction = await aiClient.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
                flags: { type: 'array', items: { type: 'string' } },
                summary: { type: 'string' },
              },
              required: ['riskLevel', 'flags', 'summary'],
            },
          },
        });
        const raw = interaction.output_text?.trim();
        if (raw) {
          const parsed = JSON.parse(raw) as { riskLevel?: string; flags?: string[]; summary?: string };
          if (parsed.riskLevel === 'low' || parsed.riskLevel === 'medium' || parsed.riskLevel === 'high') {
            riskLevel = sigMatches ? parsed.riskLevel : 'high';
          }
          if (Array.isArray(parsed.flags)) {
            flags = Array.from(new Set([...flags, ...parsed.flags.map((f) => String(f).slice(0, 60))]));
          }
          if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
            aiSummary = parsed.summary.trim().slice(0, 400);
          }
        }
      } catch {
        // Keep cryptographic check result if AI temporarily unavailable
      }
    }

    res.json({
      signatureValid: sigMatches,
      riskLevel,
      flags,
      summary: aiSummary,
      decodedMetadata: {
        employeeUid,
        employeeName,
        contractNumber,
        positionId,
        countryCode,
        issuedAt,
        isDirectionCode,
      },
      checkedAt: new Date().toISOString(),
    });
  });

  // Admin-only AI Audit for Employee End-of-Day Reports (text + HTTPS links + Member IDs + optional screenshot)
  app.post('/api/admin/employee-report/audit', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isVerifiedLarsonAdmin(req)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    const uid = req.authUser?.uid || getClientIp(req);
    if (!adminEmployeeAiLimiter.allow(`report_audit:${uid}`)) {
      res.status(429).json({ error: 'Trop d’analyses demandées. Patientez quelques instants.' });
      return;
    }
    if (!aiClient) {
      res.status(503).json({
        error: 'L’audit IA des rapports n’est pas configuré (clé API absente dans Settings > Secrets).',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 1200) : '';
    const positionTitle = typeof body.positionTitle === 'string' ? body.positionTitle.trim().slice(0, 80) : '';
    const workDateKey = typeof body.workDateKey === 'string' ? body.workDateKey.trim().slice(0, 12) : '';
    const proofLinks = Array.isArray(body.proofLinks)
      ? body.proofLinks.filter((l): l is string => typeof l === 'string').slice(0, 5)
      : [];
    const prospectRefs = Array.isArray(body.prospectRefs)
      ? body.prospectRefs.filter((r): r is string => typeof r === 'string').slice(0, 15)
      : [];
    const checkedIn = Boolean(body.checkedIn);
    const strikesThisMonth = Math.max(0, Number(body.strikesThisMonth || 0));
    const rawImg = typeof body.screenshotDataUrl === 'string' ? body.screenshotDataUrl.trim() : '';
    const imgMatch = rawImg
      ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(rawImg)
      : null;

    if (rawImg && (!imgMatch || rawImg.length > 700_000)) {
      res.status(400).json({ error: 'Image de preuve invalide ou trop volumineuse.' });
      return;
    }

    const promptText = `Tu es l'auditeur RH IA de KoraCapital. Évalue la conformité de ce rapport journalier d'employé plein temps (07h00–19h00 WAT) et réponds en JSON strict en français.

Contexte :
- Poste : ${positionTitle || 'Employé plein temps'}
- Date ouvrée WAT : ${workDateKey}
- Pointage de présence effectué : ${checkedIn ? 'OUI' : 'NON'}
- Manquements déjà enregistrés ce mois-ci : ${strikesThisMonth} / 3
- Compte-rendu : ${summary || '(vide)'}
- Liens HTTPS fournis : ${proofLinks.length ? proofLinks.join(', ') : 'aucun'}
- Références prospects / ID membres : ${prospectRefs.length ? prospectRefs.join(', ') : 'aucune'}
- Capture d'écran jointe : ${imgMatch ? 'OUI (analyser la lisibilité et cohérence visuelle)' : 'NON'}

Règles d'évaluation :
- "compliant" : compte-rendu sérieux, présence pointée, preuves cohérentes.
- "needs_review" : preuves incomplètes ou méritant une vérification humaine rapide.
- "infraction" : absence de travail réel, rapport vide/factice, promesse de gain garanti, ou fraude évidente.
- "recommendedSanction" : "none", "warning" (1er ou 2e manquement), "salary_hold" (si >= 2 manquements précédents et nouvelle infraction), ou "suspension" (fraude ou récidive grave).`;

    try {
      const inputBlocks: Array<
        | { type: 'image'; mime_type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }
        | { type: 'text'; text: string }
      > = [];
      if (imgMatch) {
        inputBlocks.push({
          type: 'image',
          mime_type: imgMatch[1] as 'image/jpeg' | 'image/png' | 'image/webp',
          data: imgMatch[2],
        });
      }
      inputBlocks.push({ type: 'text', text: promptText });

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks.length === 1 ? promptText : inputBlocks,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdict: { type: 'string', enum: ['compliant', 'needs_review', 'infraction'] },
              confidence: { type: 'number' },
              flags: { type: 'array', items: { type: 'string' } },
              recommendedSanction: {
                type: 'string',
                enum: ['none', 'warning', 'salary_hold', 'suspension'],
              },
              summary: { type: 'string' },
            },
            required: ['verdict', 'confidence', 'flags', 'recommendedSanction', 'summary'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Aucune analyse exploitable retournée par le moteur IA.' });
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      res.json({
        audit: {
          verdict:
            parsed.verdict === 'compliant' || parsed.verdict === 'infraction'
              ? parsed.verdict
              : 'needs_review',
          confidence: Math.max(20, Math.min(99, Math.round(Number(parsed.confidence) || 65))),
          flags: Array.isArray(parsed.flags)
            ? parsed.flags.slice(0, 6).map((f) => String(f).slice(0, 80))
            : [],
          recommendedSanction:
            parsed.recommendedSanction === 'warning' ||
            parsed.recommendedSanction === 'salary_hold' ||
            parsed.recommendedSanction === 'suspension'
              ? parsed.recommendedSanction
              : 'none',
          summary: String(parsed.summary || 'Analyse terminée.').slice(0, 420),
          checkedAt: new Date().toISOString(),
        },
      });
    } catch {
      res.status(502).json({ error: 'Analyse IA indisponible pour le moment. Vérifiez manuellement.' });
    }
  });

  // =========================================================================
  // OFFICIAL PRODUCT CATALOG & ATOMIC FINANCIAL ACTIONS (P0-1)
  // =========================================================================
  const financialActionLimiter = new RateLimiter(30, 60_000);

  function sendFinancialError(res: Response, err: unknown): void {
    if (err instanceof FinancialActionError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    if (isFirestoreIamUnavailableError(err)) {
      console.warn('[FinancialActions] Admin Firestore unavailable (IAM/credentials). Signalling safe fallback.');
      res.status(503).json({
        error: 'Service financier serveur temporairement indisponible.',
        code: 'admin_firestore_unavailable',
      });
      return;
    }
    console.error('[FinancialActions] Unexpected error:', err);
    res.status(500).json({ error: 'Erreur interne lors de l’opération financière.', code: 'internal_error' });
  }

  app.get('/api/products', (_req: Request, res: Response) => {
    res.json({ products: getPublicProductCatalog() });
  });

  app.post('/api/investments/subscribe', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid;
    if (!uid || !req.authUser?.emailVerified) {
      res.status(403).json({ error: 'Vérifiez votre adresse email avant de souscrire.', code: 'email_not_verified' });
      return;
    }
    if (!financialActionLimiter.allow(`sub:${uid}`)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez quelques secondes.', code: 'rate_limited' });
      return;
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await executeSubscribeToPlan(adminFirestore, {
        uid,
        planId: String(body.planId || ''),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      });
      res.status(201).json({ ...result, source: 'server' });
    } catch (err) {
      sendFinancialError(res, err);
    }
  });

  app.post('/api/investments/sync-gains', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid;
    if (!uid || !req.authUser?.emailVerified) {
      res.status(403).json({ error: 'Vérifiez votre adresse email avant de synchroniser vos gains.', code: 'email_not_verified' });
      return;
    }
    if (!financialActionLimiter.allow(`sync:${uid}`)) {
      res.status(429).json({ error: 'Trop de synchronisations. Patientez quelques secondes.', code: 'rate_limited' });
      return;
    }
    try {
      const result = await executeSyncDailyGains(adminFirestore, { uid });
      res.json({ ...result, source: 'server' });
    } catch (err) {
      sendFinancialError(res, err);
    }
  });

  app.post('/api/withdrawals/request', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid;
    if (!uid || !req.authUser?.emailVerified) {
      res.status(403).json({ error: 'Vérifiez votre adresse email avant de demander un retrait.', code: 'email_not_verified' });
      return;
    }
    if (!financialActionLimiter.allow(`wdr:${uid}`)) {
      res.status(429).json({ error: 'Trop de demandes de retrait. Patientez quelques secondes.', code: 'rate_limited' });
      return;
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await executeWithdrawalRequest(adminFirestore, {
        uid,
        amount: body.amount,
        operator: body.operator,
        phoneNumber: body.phoneNumber,
      });
      res.status(201).json({ ...result, source: 'server' });
    } catch (err) {
      sendFinancialError(res, err);
    }
  });

  // =========================================================================
  // SERVER-AUTHORITATIVE TRADING 70/30 ORDER ROUTES (P0-2)
  // =========================================================================
  async function resolveServerMarketQuote(rawSymbol: string): Promise<ServerLiveQuote> {
    const symbol = rawSymbol.trim().toUpperCase();
    const meta = MARKET_SYMBOLS[symbol];
    if (!meta) {
      throw new FinancialActionError(400, 'unsupported_symbol', 'Symbole boursier non pris en charge.');
    }

    const now = Date.now();
    const cachedQuotes =
      quotesCache.entry && quotesCache.entry.expiresAt > now
        ? (quotesCache.entry.data as { quotes?: Array<{ symbol?: string; price?: number }> }).quotes
        : undefined;
    const hit = cachedQuotes?.find((q) => q.symbol === symbol && typeof q.price === 'number' && q.price > 0);
    if (hit && typeof hit.price === 'number') {
      return { symbol: meta.symbol, name: meta.name, category: meta.category, price: hit.price };
    }

    try {
      const payload = await fetchYahooChartWithRetry(meta.symbol, '1d', '5m');
      const price = payload.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
        return { symbol: meta.symbol, name: meta.name, category: meta.category, price };
      }
    } catch {
      // Fall back to recent stale cache only if fresh (< 2h)
    }

    if (staleQuotesCache.data && now - staleQuotesCache.storedAt < 2 * 60 * 60 * 1000) {
      const staleHit = (
        staleQuotesCache.data as { quotes?: Array<{ symbol?: string; price?: number }> }
      ).quotes?.find((q) => q.symbol === symbol && typeof q.price === 'number' && q.price > 0);
      if (staleHit && typeof staleHit.price === 'number') {
        return { symbol: meta.symbol, name: meta.name, category: meta.category, price: staleHit.price };
      }
    }

    throw new FinancialActionError(
      502,
      'market_unavailable',
      'Cours réel temporairement indisponible pour cet actif.'
    );
  }

  app.post('/api/trading/orders/open', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid;
    if (!uid || !req.authUser?.emailVerified) {
      res.status(403).json({ error: 'Vérifiez votre adresse email avant de placer un ordre.', code: 'email_not_verified' });
      return;
    }
    if (!financialActionLimiter.allow(`topen:${uid}`)) {
      res.status(429).json({ error: 'Trop d’ordres envoyés. Patientez quelques secondes.', code: 'rate_limited' });
      return;
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await executeOpenTradingOrder(
        adminFirestore,
        {
          uid,
          userName: typeof body.userName === 'string' ? body.userName : undefined,
          symbol: String(body.symbol || ''),
          direction: body.direction,
          stakeFcfa: body.stakeFcfa,
          stopLossPrice: body.stopLossPrice,
          takeProfitPrice: body.takeProfitPrice,
          origin: body.origin,
          sessionId: body.sessionId,
        },
        resolveServerMarketQuote
      );
      res.status(201).json({ ...result, source: 'server' });
    } catch (err) {
      sendFinancialError(res, err);
    }
  });

  app.post('/api/trading/orders/close', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid;
    if (!uid || !req.authUser?.emailVerified) {
      res.status(403).json({ error: 'Vérifiez votre adresse email avant de clôturer un ordre.', code: 'email_not_verified' });
      return;
    }
    if (!financialActionLimiter.allow(`tclose:${uid}`)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez quelques secondes.', code: 'rate_limited' });
      return;
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await executeCloseTradingOrder(
        adminFirestore,
        {
          uid,
          orderId: String(body.orderId || ''),
          exitReason: body.exitReason,
        },
        resolveServerMarketQuote
      );
      res.json({ ...result, source: 'server' });
    } catch (err) {
      sendFinancialError(res, err);
    }
  });

  app.post('/api/admin/claims/bootstrap', requireFirebaseAuth, (_req: AuthedRequest, res: Response) => {
    res.status(503).json({
      error: 'Custom Claims serveur indisponibles sur un projet Starter Tier sans IAM. La vérification admin repose sur firestore.rules.',
      code: 'starter_tier_no_iam',
    });
  });

  app.get('/api/admin/documentation/download', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (!hasAdminPrivilege(req.authUser)) {
      res.status(403).json({
        error: 'Téléchargement réservé exclusivement à l’administrateur vérifié.',
        code: 'admin_required',
      });
      return;
    }
    const docPath = path.resolve(__dirname, 'DOCUMENTATION_PLATEFORME.md');
    if (!fs.existsSync(docPath)) {
      res.status(404).json({ error: 'Document introuvable sur le serveur.' });
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="KoraCapital_Documentation_Complete.md"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(docPath);
  });

  const signupAlertLimiter = new RateLimiter(3, 60 * 60 * 1000);
  const adminPushLimiter = new RateLimiter(12, 60 * 1000);

  app.post('/api/notifications/new-signup', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser?.uid || 'anon';
    if (!signupAlertLimiter.allow(uid)) {
      res.status(429).json({ error: 'Trop de notifications rapprochées.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const displayName = typeof body.displayName === 'string' ? body.displayName.slice(0, 80) : '';
    const memberId = typeof body.memberId === 'string' ? body.memberId.slice(0, 32) : undefined;
    const countryCode = typeof body.countryCode === 'string' ? body.countryCode.slice(0, 8) : '';
    const countryName = typeof body.countryName === 'string' ? body.countryName.slice(0, 64) : undefined;

    try {
      const result = await notifyAdminNewSignup({
        uid,
        displayName,
        memberId,
        countryCode,
        countryName,
        email: req.authUser?.email || undefined,
      });
      res.json({ ok: true, ...result });
    } catch {
      res.status(500).json({ error: 'Échec non bloquant de la notification d’inscription.' });
    }
  });

  app.get('/api/admin/alerts/status', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (!hasAdminPrivilege(req.authUser)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    res.json(getSignupAlertStatus());
  });

  app.post('/api/admin/push/subscribe', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (!hasAdminPrivilege(req.authUser)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    const uid = req.authUser?.uid || 'admin';
    if (!adminPushLimiter.allow(uid)) {
      res.status(429).json({ error: 'Patientez quelques secondes avant de réessayer.' });
      return;
    }
    const saved = saveAdminPushSubscription(req.body);
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    res.json({ ok: true, activePushSubscriptions: saved.totalSubscriptions });
  });

  app.delete('/api/admin/push/subscribe', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    if (!hasAdminPrivilege(req.authUser)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const removed = removeAdminPushSubscription(body.endpoint);
    res.json({ ok: true, ...removed });
  });

  app.post('/api/admin/push/test', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!hasAdminPrivilege(req.authUser)) {
      res.status(403).json({ error: 'Accès réservé à l’administrateur vérifié.' });
      return;
    }
    const uid = req.authUser?.uid || 'admin';
    if (!adminPushLimiter.allow(`test_${uid}`)) {
      res.status(429).json({ error: 'Patientez quelques secondes avant un nouvel essai.' });
      return;
    }
    const result = await sendTestAdminPush();
    res.json({ ok: true, ...result });
  });

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const packageName = (process.env.ANDROID_PACKAGE_NAME || 'com.koracapital.cemac.app').trim();
    const rawFingerprint = (process.env.ANDROID_SHA256_CERT_FINGERPRINT || '').trim();
    const fingerprint = normalizeAndroidCertificateFingerprint(rawFingerprint);

    if (!fingerprint) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({
        error: 'Android Digital Asset Links non configurés.',
        code: 'android_assetlinks_not_configured',
      });
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          package_name: packageName,
          sha256_cert_fingerprints: [fingerprint],
        },
      },
    ]);
  });

  // Mount Vite middleware in dev, or serve dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`KoraCapital server running on http://0.0.0.0:${port}`);
  });
}

void createApp().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
