import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase public config (only projectId is required for stateless verifyIdToken — no IAM needed)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(firebaseAdminApp);

// Shared Gemini Interactions API client (server-side only)
const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const KORA_ASSISTANT_SYSTEM_INSTRUCTION = `Tu es l'Assistante IA officielle de KoraCapital, une plateforme d'investissement à long terme dédiée à la zone CEMAC (Cameroun, Gabon, République du Congo, Tchad, République Centrafricaine, Guinée Équatoriale).

Ton rôle couvre deux domaines complémentaires :
1. Support client KoraCapital (réponds avec précision, politesse et clarté en français) :
   - Devise : FCFA (XAF).
   - Double portefeuille strict :
     * Portefeuille Dépôt : alimenté par des dépôts vérifiés (paiement en ligne Mobile Money / carte ou validation de référence par l'administration) ; sert exclusivement à souscrire aux formules d'investissement. Une fois investi, le solde dépôt est consommé (retombe à zéro s'il correspond au montant de la formule).
     * Portefeuille Retrait : reçoit chaque jour les gains des contrats actifs, les primes de parrainage et le salaire Ambassadeur. Les fonds du Portefeuille Retrait ne peuvent JAMAIS servir à réinvestir ; pour passer au palier supérieur, un nouveau dépôt vérifié est requis.
   - 6 paliers long terme (90 à 180 jours, 1 souscription maximum par palier) :
     * Starter Solaire (3 500 FCFA, +50/j, 90 j, total brut 4 500 FCFA)
     * Essor Agro-Cacao (7 500 FCFA, +100/j, 105 j, total brut 10 500 FCFA)
     * Horizon Portuaire (15 000 FCFA, +190/j, 120 j, total brut 22 800 FCFA)
     * Élite Fibre Optique (25 000 FCFA, +300/j, 135 j, total brut 40 500 FCFA)
     * Prestige Réserve Or (35 000 FCFA, +410/j, 150 j, total brut 61 500 FCFA)
     * Souverain Immobilier (50 000 FCFA, +560/j, 180 j, total brut 100 800 FCFA)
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
  'EURUSD=X': { symbol: 'EURUSD=X', name: 'EUR / USD', category: 'forex', currency: 'USD' },
  '^GSPC': { symbol: '^GSPC', name: 'S&P 500', category: 'index', currency: 'USD' },
  '^IXIC': { symbol: '^IXIC', name: 'Nasdaq 100', category: 'index', currency: 'USD' },
  'BTC-USD': { symbol: 'BTC-USD', name: 'Bitcoin', category: 'crypto', currency: 'USD' },
  'ETH-USD': { symbol: 'ETH-USD', name: 'Ethereum', category: 'crypto', currency: 'USD' },
  AAPL: { symbol: 'AAPL', name: 'Apple Inc.', category: 'equity', currency: 'USD' },
  MSFT: { symbol: 'MSFT', name: 'Microsoft Corp.', category: 'equity', currency: 'USD' },
  NVDA: { symbol: 'NVDA', name: 'NVIDIA Corp.', category: 'equity', currency: 'USD' },
};

const RANGE_INTERVAL_MAP: Record<string, { interval: string; cacheMs: number }> = {
  '1d': { interval: '5m', cacheMs: 20_000 },
  '5d': { interval: '15m', cacheMs: 30_000 },
  '1mo': { interval: '1h', cacheMs: 90_000 },
  '6mo': { interval: '1d', cacheMs: 180_000 },
  '1y': { interval: '1d', cacheMs: 300_000 },
};

const ALLOWED_MARKET_HOST = 'query1.finance.yahoo.com';

// Lightweight sliding-window rate limiter (bounded memory)
class RateLimiter {
  private buckets = new Map<string, number[]>();
  constructor(private maxRequests: number, private windowMs: number) {}

  allow(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const list = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= this.maxRequests) {
      this.buckets.set(key, list);
      return false;
    }
    list.push(now);
    this.buckets.set(key, list);
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.length === 0 || v[v.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }
    return true;
  }
}

const assistantLimiter = new RateLimiter(20, 60_000);
const auditLimiter = new RateLimiter(12, 60_000);
const marketLimiter = new RateLimiter(90, 60_000);
const saspayLimiter = new RateLimiter(40, 60_000);
const saspayWebhookLimiter = new RateLimiter(180, 60_000);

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

interface StoredWebhookEvent {
  eventId: string;
  event: string;
  receivedAt: string;
  timestamp: string;
  referenceId?: string;
  status?: string;
  currency?: string;
  amount?: string;
  charged?: string;
  netAmount?: string;
}

const processedWebhookIds = new Map<string, number>();
const recentWebhookEvents: StoredWebhookEvent[] = [];
const saspayResourceOwners = new Map<string, string>();
const verifiedPaymentStatuses = new Map<
  string,
  {
    status: string;
    amount: string | null;
    charged: string | null;
    netAmount: string | null;
    currency: string | null;
    feeChargeMode: string | null;
    updatedAt: number;
  }
>();

function pruneSasPayMemoryCaches() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  if (processedWebhookIds.size > 2000) {
    for (const [k, ts] of processedWebhookIds.entries()) {
      if (ts < cutoff) processedWebhookIds.delete(k);
    }
  }
  if (verifiedPaymentStatuses.size > 2000) {
    for (const [k, v] of verifiedPaymentStatuses.entries()) {
      if (v.updatedAt < cutoff) verifiedPaymentStatuses.delete(k);
    }
  }
}

function isVerifiedLarsonAdmin(req: AuthedRequest): boolean {
  const email = (req.authUser?.email || '').toLowerCase();
  return Boolean(req.authUser?.emailVerified && email === 'zakylarson6@gmail.com');
}

function canAccessSasPayResource(
  req: AuthedRequest,
  resourceId: string,
  responseMetadata?: unknown
): boolean {
  if (isVerifiedLarsonAdmin(req)) return true;
  const uid = req.authUser?.uid;
  if (!uid) return false;
  const knownOwner = saspayResourceOwners.get(resourceId);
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
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expirée ou invalide. Veuillez vous reconnecter.' });
  }
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const quotesCache: { entry: CacheEntry<unknown> | null } = { entry: null };
const candlesCache = new Map<string, CacheEntry<unknown>>();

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
  const timeout = setTimeout(() => controller.abort(), 7000);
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
    if (req.path === '/api/assistant/audit-proof') {
      proofAuditJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Basic origin check for browser API mutations (skip signed server-to-server webhook endpoint)
  app.use('/api', (req, res, next) => {
    if (req.path === '/webhooks/saspay') {
      next();
      return;
    }
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      const origin = req.headers.origin;
      if (origin) {
        try {
          const originHost = new URL(origin).host;
          const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
            ? req.headers['x-forwarded-host'].split(',')[0].trim()
            : req.headers.host;
          if (forwardedHost && originHost !== forwardedHost) {
            res.status(403).json({ error: 'Origine non autorisée.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Origine invalide.' });
          return;
        }
      }
    }
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
  });

  // Real-time Market Quotes Proxy (allowlisted symbols, cached 20s)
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
          const payload = await fetchYahooChart(meta.symbol, '1d', '5m');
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
      quotesCache.entry = { data, expiresAt: now + 20_000 };
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur de récupération des cours boursiers.',
      });
    }
  });

  // Real-time OHLCV Candles Proxy (allowlisted symbol + range)
  app.get('/api/market/candles', async (req, res) => {
    const ip = getClientIp(req);
    if (!marketLimiter.allow(`candles:${ip}`)) {
      res.status(429).json({ error: 'Limite de requêtes atteinte. Réessayez sous peu.' });
      return;
    }

    const symbolRaw = typeof req.query.symbol === 'string' ? req.query.symbol.trim() : 'GC=F';
    const rangeRaw = typeof req.query.range === 'string' ? req.query.range.trim() : '1d';

    const meta = MARKET_SYMBOLS[symbolRaw];
    const rangeConfig = RANGE_INTERVAL_MAP[rangeRaw];

    if (!meta || !rangeConfig) {
      res.status(400).json({ error: 'Symbole ou intervalle non pris en charge.' });
      return;
    }

    const cacheKey = `${meta.symbol}_${rangeRaw}`;
    const now = Date.now();
    const cached = candlesCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.json(cached.data);
      return;
    }

    try {
      const payload = await fetchYahooChart(meta.symbol, rangeRaw, rangeConfig.interval);
      const result = payload.chart?.result?.[0];
      const timestamps = result?.timestamp ?? [];
      const quote = result?.indicators?.quote?.[0];
      const m = result?.meta;

      if (!quote || timestamps.length === 0) {
        res.status(502).json({
          error: 'Aucune bougie historique retournée par le fournisseur pour cet actif.',
        });
        return;
      }

      const candles: Array<{
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
      }> = [];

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

      if (candles.length === 0) {
        res.status(502).json({
          error: 'Séries OHLC incomplètes pour cet instrument.',
        });
        return;
      }

      const price = typeof m?.regularMarketPrice === 'number' ? m.regularMarketPrice : candles[candles.length - 1].close;
      const previousClose =
        typeof m?.previousClose === 'number' && m.previousClose > 0
          ? m.previousClose
          : typeof m?.chartPreviousClose === 'number' && m.chartPreviousClose > 0
          ? m.chartPreviousClose
          : candles[0].open;

      const data = {
        symbol: meta.symbol,
        name: meta.name,
        category: meta.category,
        currency: m?.currency || meta.currency,
        range: rangeRaw,
        interval: rangeConfig.interval,
        price,
        previousClose,
        change: price - previousClose,
        changePercent: previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0,
        candles: candles.slice(-180),
        fetchedAt: now,
        source: 'Yahoo Finance · Données réelles de marché',
      };

      candlesCache.set(cacheKey, { data, expiresAt: now + rangeConfig.cacheMs });
      if (candlesCache.size > 100) {
        const oldestKey = candlesCache.keys().next().value;
        if (oldestKey) candlesCache.delete(oldestKey);
      }

      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur de lecture des chandeliers boursiers.',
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
    const email = (req.authUser?.email || '').toLowerCase();
    const isAdminUser = Boolean(req.authUser?.emailVerified && email === 'zakylarson6@gmail.com');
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
- Économie unitaire : paliers long terme 90 à 180 jours (3 500 à 50 000 FCFA), frais de retrait 15 %, parrainage 50 FCFA/filleul investi + primes paliers.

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
  // SASPAY WEBHOOK RECEIVER (RAW BODY + HMAC SHA-256 + 300s REPLAY WINDOW)
  // =========================================================================
  app.get('/api/webhooks/saspay', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  app.post('/api/webhooks/saspay', (req: Request, res: Response) => {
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

    pruneSasPayMemoryCaches();
    if (processedWebhookIds.has(eventHash)) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }
    processedWebhookIds.set(eventHash, Date.now());

    // Acknowledge rapidly (2xx), then process safely in background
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

    const isSettlementEvent = eventName.startsWith('settlement.');
    const record: StoredWebhookEvent = {
      eventId: eventHash.slice(0, 24),
      event: eventName || 'unknown',
      receivedAt: new Date().toISOString(),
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

    recentWebhookEvents.unshift(record);
    if (recentWebhookEvents.length > 100) {
      recentWebhookEvents.length = 100;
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

      verifiedPaymentStatuses.set(referenceId, {
        status: normalizedStatus,
        amount: parseDecimalOrNull(dataObj.amount),
        charged: parseDecimalOrNull(dataObj.charged),
        netAmount: parseDecimalOrNull(dataObj.net_amount),
        currency: typeof dataObj.currency === 'string' ? dataObj.currency.toUpperCase() : null,
        feeChargeMode:
          dataObj.fee_charge_mode === 'ADD_ON' || dataObj.fee_charge_mode === 'DEDUCTED'
            ? dataObj.fee_charge_mode
            : null,
        updatedAt: Date.now(),
      });
    }

    res.status(200).json({ received: true, duplicate: false, event: eventName });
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

  app.get('/api/saspay/countries', async (req: Request, res: Response) => {
    if (!saspayLimiter.allow(`countries:${getClientIp(req)}`)) {
      res.status(429).json({ error: 'Limite de requêtes atteinte. Patientez quelques secondes.' });
      return;
    }
    try {
      const result = await saspayGetCountries();
      res.json({ data: result.data });
    } catch (err) {
      sendSasPayError(res, err, false);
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
      if (Number(amountStr) < 3500) {
        res.status(400).json({ error: 'Le dépôt minimum KoraCapital est de 3 500 FCFA.', code: 'min_deposit_violation' });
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
        saspayResourceOwners.set(normalized.id, req.authUser.uid);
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
      if (!canAccessSasPayResource(req, paymentId)) {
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
      if (!canAccessSasPayResource(req, paymentId)) {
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
      if (!canAccessSasPayResource(req, paymentId)) {
        res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayVerifyPayment(paymentId);
        if (!canAccessSasPayResource(req, paymentId, result.data.metadata)) {
          res.status(403).json({ error: 'Paiement rattaché à un autre compte.', code: 'forbidden_resource' });
          return;
        }
        const normalized = normalizeSasPayPaymentResponse(result.data);
        const webhookSnap = verifiedPaymentStatuses.get(paymentId);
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
        if (Number(amountStr) < 3500) {
          res.status(400).json({ error: 'Le dépôt minimum KoraCapital est de 3 500 FCFA.', code: 'min_deposit_violation' });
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
          saspayResourceOwners.set(normalized.id, req.authUser.uid);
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
      if (!canAccessSasPayResource(req, sessionId)) {
        res.status(403).json({ error: 'Session rattachée à un autre compte.', code: 'forbidden_resource' });
        return;
      }
      try {
        const result = await saspayGetCheckoutSessionStatus(sessionId);
        if (!canAccessSasPayResource(req, sessionId, result.data.metadata)) {
          res.status(403).json({ error: 'Session rattachée à un autre compte.', code: 'forbidden_resource' });
          return;
        }
        const linkedPaymentId =
          typeof result.data.payment_id === 'string' ? result.data.payment_id : undefined;
        if (linkedPaymentId && req.authUser?.uid) {
          saspayResourceOwners.set(linkedPaymentId, req.authUser.uid);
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
      if (!canAccessSasPayResource(req, sessionId)) {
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
        recentWebhookEvents: recentWebhookEvents.slice(0, 30),
        checkedAt: new Date().toISOString(),
      });
    }
  );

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
