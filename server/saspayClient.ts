import crypto from 'crypto';

/**
 * Default SasPay REST API v1 base URL (OpenAPI source of truth).
 * Can be overridden ONLY with an explicit HTTPS SasPay origin via SASPAY_BASE_URL.
 */
export const DEFAULT_SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

const ALLOWED_SASPAY_HOSTS = new Set([
  'api.saspay.me',
  'sandbox-api.saspay.me',
]);

export type SasPayEnvironment = 'unconfigured' | 'test' | 'live' | 'custom';
export type SasPayFeeChargeMode = 'DEDUCTED' | 'ADD_ON';
export type SasPayPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

export interface SasPayRuntimeConfig {
  configured: boolean;
  environment: SasPayEnvironment;
  baseUrl: string;
  baseUrlHost: string;
  webhookSecretConfigured: boolean;
  appUrlConfigured: boolean;
  appUrl?: string;
}

export interface SasPayNormalizedErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string[]>;
}

export class SasPayApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields?: Record<string, string[]>;
  public readonly retryable: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    fields?: Record<string, string[]>;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = 'SasPayApiError';
    this.status = params.status;
    this.code = params.code;
    this.fields = params.fields;
    this.retryable = Boolean(params.retryable);
  }
}

export function resolveSasPayBaseUrl(): string {
  const raw = (process.env.SASPAY_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_SASPAY_BASE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || !ALLOWED_SASPAY_HOSTS.has(parsed.hostname)) {
      return DEFAULT_SASPAY_BASE_URL;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return DEFAULT_SASPAY_BASE_URL;
  }
}

export function getSasPayApiKey(): string | null {
  const key = (process.env.SASPAY_API_KEY || '').trim();
  return key.length > 0 ? key : null;
}

export function getSasPayWebhookSecret(): string | null {
  const secret = (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
  return secret.length > 0 ? secret : null;
}

export function getSasPayAppUrl(): string | undefined {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!raw || raw === 'MY_APP_URL') return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export function getSasPayConfig(): SasPayRuntimeConfig {
  const key = getSasPayApiKey();
  const baseUrl = resolveSasPayBaseUrl();
  let baseUrlHost = 'api.saspay.me';
  try {
    baseUrlHost = new URL(baseUrl).hostname;
  } catch {
    baseUrlHost = 'api.saspay.me';
  }

  let environment: SasPayEnvironment = 'unconfigured';
  if (key) {
    if (key.startsWith('sk_live_')) environment = 'live';
    else if (key.startsWith('sk_test_')) environment = 'test';
    else environment = 'custom';
  }

  const appUrl = getSasPayAppUrl();

  return {
    configured: Boolean(key),
    environment,
    baseUrl,
    baseUrlHost,
    webhookSecretConfigured: Boolean(getSasPayWebhookSecret()),
    appUrlConfigured: Boolean(appUrl),
    appUrl,
  };
}

/**
 * Formats any numeric or string amount strictly as a 2-decimal string (e.g. "2500.00").
 * Never sends a floating-point number to SasPay.
 */
export function formatSasPayAmount(amount: string | number): string {
  const str = typeof amount === 'string' ? amount.trim().replace(',', '.') : String(amount);
  const parsed = Number(str);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new SasPayApiError({
      status: 400,
      code: 'invalid_amount',
      message: 'Le montant doit être un nombre positif valide.',
    });
  }
  // Convert to integer cents via rounding to avoid floating representation artifacts
  const cents = Math.round(parsed * 100);
  if (cents <= 0) {
    throw new SasPayApiError({
      status: 400,
      code: 'invalid_amount',
      message: 'Le montant doit être supérieur à zéro.',
    });
  }
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

export function sanitizeIdempotencyKey(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^[a-zA-Z0-9_\-:.]{8,128}$/.test(trimmed)) {
      return trimmed;
    }
  }
  throw new SasPayApiError({
    status: 400,
    code: 'missing_idempotency_key',
    message: 'Un en-tête Idempotency-Key valide (8 à 128 caractères) est obligatoire pour cette opération.',
  });
}

export function sanitizeCheckoutUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function parseDecimalOrNull(val: unknown): string | null {
  if (typeof val === 'string' && /^\d+(\.\d{1,4})?$/.test(val.trim())) {
    const n = Number(val.trim());
    if (Number.isFinite(n)) return formatSasPayAmount(n);
  }
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    const cents = Math.round(val * 100);
    const whole = Math.floor(cents / 100);
    const frac = String(cents % 100).padStart(2, '0');
    return `${whole}.${frac}`;
  }
  return null;
}

export function decimalToIntegerFcfa(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = typeof val === 'string' ? Number(val.trim()) : val;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

/**
 * Verifies SasPay webhook signature on the EXACT raw body bytes received.
 * Formula: HMAC-SHA256(secret, `${timestamp}.${rawBody}`) hex lowercase.
 * Rejects timestamps deviating by more than 300 seconds from server clock.
 */
export function verifySasPayWebhookSignature(params: {
  rawBody: Buffer;
  signature: string | undefined;
  timestamp: string | undefined;
  secret: string;
  maxAgeSeconds?: number;
}): { valid: boolean; reason?: string } {
  const { rawBody, signature, timestamp, secret, maxAgeSeconds = 300 } = params;

  if (!secret) {
    return { valid: false, reason: 'webhook_secret_missing' };
  }
  if (!timestamp || !/^\d{9,13}$/.test(timestamp.trim())) {
    return { valid: false, reason: 'invalid_timestamp' };
  }
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature.trim())) {
    return { valid: false, reason: 'invalid_signature_format' };
  }

  const tsSec = Number(timestamp.trim());
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > maxAgeSeconds) {
    return { valid: false, reason: 'timestamp_expired' };
  }

  const prefix = Buffer.from(`${timestamp.trim()}.`, 'utf8');
  const signedPayload = Buffer.concat([prefix, rawBody]);
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex')
    .toLowerCase();

  const receivedHex = signature.trim().toLowerCase();
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(receivedHex, 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  if (!crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  return { valid: true };
}

function normalizeErrorPayload(status: number, raw: unknown): SasPayNormalizedErrorBody {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error as Record<string, unknown>;
      const code = typeof errObj.code === 'string' && errObj.code ? errObj.code : `http_${status}`;
      const message =
        typeof errObj.message === 'string' && errObj.message
          ? errObj.message
          : defaultFrenchMessageForStatus(status, code);
      return { code, message };
    }

    // Validation error shape: { field: ["message", ...] }
    const fields: Record<string, string[]> = {};
    const messages: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'success' || k === 'code') continue;
      if (Array.isArray(v) && v.every((i) => typeof i === 'string')) {
        fields[k] = v as string[];
        messages.push(`${k}: ${(v as string[]).join(', ')}`);
      } else if (typeof v === 'string' && v.trim()) {
        fields[k] = [v.trim()];
        messages.push(`${k}: ${v.trim()}`);
      }
    }
    if (messages.length > 0) {
      return {
        code: status === 422 ? 'unprocessable_entity' : 'validation_error',
        message: messages.join(' · ').slice(0, 400),
        fields,
      };
    }
  }

  return {
    code: `http_${status}`,
    message: defaultFrenchMessageForStatus(status, `http_${status}`),
  };
}

function defaultFrenchMessageForStatus(status: number, code: string): string {
  if (status === 400) return 'Requête SasPay invalide : vérifiez les champs transmis.';
  if (status === 401) return 'Clé API SasPay absente, invalide ou expirée (ne pas réessayer).';
  if (status === 403) {
    if (code === 'ip_not_whitelisted') {
      return 'Adresse IP du serveur non autorisée dans votre tableau de bord SasPay (ip_not_whitelisted).';
    }
    return 'Accès refusé par SasPay (compte suspendu, ressource non rattachée ou IP non whitelistée).';
  }
  if (status === 404) return 'Ressource SasPay introuvable.';
  if (status === 409) {
    return 'Conflit d’idempotence ou opération déjà en cours. Vérifiez le statut avant toute nouvelle tentative.';
  }
  if (status === 410) return 'Cette session ou ce lien de paiement SasPay a expiré.';
  if (status === 422) {
    if (code === 'insufficient_balance') {
      return 'Solde marchand SasPay insuffisant pour exécuter ce retrait.';
    }
    if (code === 'currency_country_mismatch') {
      return 'La devise ne correspond pas au pays bénéficiaire (aucune conversion automatique sur les retraits).';
    }
    if (code === 'prepayment_otp_missing') {
      return 'Ce réseau exige un code OTP pré-généré par le client avant le paiement.';
    }
    return 'Opération refusée en l’état par SasPay (422).';
  }
  if (status === 429) {
    return 'Limite de requêtes SasPay atteinte (300 req/min). Veuillez patienter quelques secondes.';
  }
  return `Erreur API SasPay (HTTP ${status}).`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saspayRequest<T = Record<string, unknown>>(params: {
  method: 'GET' | 'POST';
  path: string;
  requiresAuth?: boolean;
  body?: Record<string, unknown>;
  idempotencyKey?: string;
  allowRateLimitRetry?: boolean;
  maxRetries?: number;
}): Promise<{ data: T; raw: Record<string, unknown>; httpStatus: number }> {
  const {
    method,
    path,
    requiresAuth = true,
    body,
    idempotencyKey,
    allowRateLimitRetry = false,
    maxRetries = 2,
  } = params;

  const apiKey = getSasPayApiKey();
  if (requiresAuth && !apiKey) {
    throw new SasPayApiError({
      status: 503,
      code: 'saspay_unconfigured',
      message: 'Passerelle SasPay non configurée sur le serveur (SASPAY_API_KEY manquante).',
    });
  }

  const baseUrl = resolveSasPayBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const fullUrl = new URL(`${baseUrl}${normalizedPath}`);

  if (fullUrl.protocol !== 'https:' || !ALLOWED_SASPAY_HOSTS.has(fullUrl.hostname)) {
    throw new SasPayApiError({
      status: 400,
      code: 'invalid_saspay_host',
      message: 'Hôte API SasPay non autorisé.',
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'KoraCapital-SasPayServer/1.0',
  };
  if (requiresAuth && apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (body) {
    headers['Content-Type'] = 'application/json';
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = sanitizeIdempotencyKey(idempotencyKey);
  }

  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let response: Response;
    try {
      response = await fetch(fullUrl.toString(), {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timeout);
      throw new SasPayApiError({
        status: 502,
        code: 'network_error',
        message: 'Impossible de joindre l’API SasPay. Réessayez avec la même Idempotency-Key.',
        retryable: true,
      });
    } finally {
      clearTimeout(timeout);
    }

    let parsed: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (response.status === 429 && allowRateLimitRetry && attempt < maxRetries) {
      attempt += 1;
      const retryAfterHeader = Number(response.headers.get('retry-after'));
      const waitMs =
        Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
          ? Math.min(retryAfterHeader * 1000, 8000)
          : 600 * Math.pow(2, attempt);
      await sleep(waitMs);
      continue;
    }

    if (!response.ok) {
      const normalized = normalizeErrorPayload(response.status, parsed);
      const message =
        normalized.message || defaultFrenchMessageForStatus(response.status, normalized.code);
      throw new SasPayApiError({
        status: response.status,
        code: normalized.code,
        message:
          response.status === 403 && normalized.code === 'ip_not_whitelisted'
            ? defaultFrenchMessageForStatus(403, 'ip_not_whitelisted')
            : response.status === 422 &&
              ['insufficient_balance', 'currency_country_mismatch', 'prepayment_otp_missing'].includes(
                normalized.code
              )
            ? defaultFrenchMessageForStatus(422, normalized.code)
            : message,
        fields: normalized.fields,
        retryable: response.status === 429,
      });
    }

    const rawObj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    if (rawObj.success === false) {
      const normalized = normalizeErrorPayload(Number(rawObj.code) || 422, rawObj);
      throw new SasPayApiError({
        status: Number(rawObj.code) || 422,
        code: normalized.code,
        message: normalized.message,
        fields: normalized.fields,
      });
    }

    const unwrapped = (rawObj.data !== undefined ? rawObj.data : rawObj) as T;
    return { data: unwrapped, raw: rawObj, httpStatus: response.status };
  }
}

export async function saspayGetCountries() {
  return saspayRequest<unknown>({
    method: 'GET',
    path: '/countries/',
    requiresAuth: false,
    allowRateLimitRetry: true,
  });
}

export async function saspayGetMyRates() {
  return saspayRequest<unknown>({
    method: 'GET',
    path: '/pricing/my-rates/',
    requiresAuth: true,
    allowRateLimitRetry: true,
  });
}

export interface SasPayCustomerPayload {
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
}

export async function saspayCreateSoftpayPayment(params: {
  idempotencyKey: string;
  amount: string | number;
  currency: string;
  country: string;
  network: string;
  customer: SasPayCustomerPayload;
  description?: string;
  fee_charge_mode?: SasPayFeeChargeMode;
  preferred_gateway?: string;
  otp?: string;
  metadata?: Record<string, unknown>;
}) {
  const payload: Record<string, unknown> = {
    amount: formatSasPayAmount(params.amount),
    currency: params.currency.trim().toUpperCase(),
    country: params.country.trim().toUpperCase(),
    network: params.network.trim(),
    customer: params.customer,
  };
  if (params.description) payload.description = params.description.slice(0, 200);
  if (params.fee_charge_mode) payload.fee_charge_mode = params.fee_charge_mode;
  if (params.preferred_gateway) payload.preferred_gateway = params.preferred_gateway;
  if (params.otp) payload.otp = params.otp.trim();
  if (params.metadata) payload.metadata = params.metadata;

  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: '/payments/softpay/',
    requiresAuth: true,
    body: payload,
    idempotencyKey: params.idempotencyKey,
    allowRateLimitRetry: false,
  });
}

export async function saspayConfirmPaymentOtp(params: { paymentId: string; otp: string }) {
  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: `/payments/${encodeURIComponent(params.paymentId)}/confirm-otp/`,
    requiresAuth: true,
    body: { otp: params.otp.trim() },
    allowRateLimitRetry: false,
  });
}

export async function saspayRetryPayment(params: { paymentId: string; idempotencyKey: string }) {
  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: `/payments/${encodeURIComponent(params.paymentId)}/retry/`,
    requiresAuth: true,
    body: {},
    idempotencyKey: params.idempotencyKey,
    allowRateLimitRetry: false,
  });
}

export async function saspayVerifyPayment(paymentId: string) {
  return saspayRequest<Record<string, unknown>>({
    method: 'GET',
    path: `/payments/${encodeURIComponent(paymentId)}/verify/`,
    requiresAuth: true,
    allowRateLimitRetry: true,
    maxRetries: 2,
  });
}

export async function saspayCreateCheckoutSession(params: {
  amount: string | number;
  currency: string;
  customer_email: string;
  customer_name: string;
  description?: string;
  country?: string;
  customer_phone?: string;
  return_url?: string;
  fee_charge_mode?: SasPayFeeChargeMode;
  metadata?: Record<string, unknown>;
  expires_at?: string;
}) {
  const payload: Record<string, unknown> = {
    amount: formatSasPayAmount(params.amount),
    currency: params.currency.trim().toUpperCase(),
    customer_email: params.customer_email.trim(),
    customer_name: params.customer_name.trim(),
  };
  if (params.description) payload.description = params.description.slice(0, 200);
  if (params.country) payload.country = params.country.trim().toUpperCase();
  if (params.customer_phone) payload.customer_phone = params.customer_phone.trim();
  if (params.return_url) payload.return_url = params.return_url;
  if (params.fee_charge_mode) payload.fee_charge_mode = params.fee_charge_mode;
  if (params.metadata) payload.metadata = params.metadata;
  if (params.expires_at) payload.expires_at = params.expires_at;

  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: '/checkout-sessions/',
    requiresAuth: true,
    body: payload,
    allowRateLimitRetry: false,
  });
}

export async function saspayGetCheckoutSessionStatus(sessionId: string) {
  return saspayRequest<Record<string, unknown>>({
    method: 'GET',
    path: `/checkout-sessions/${encodeURIComponent(sessionId)}/status/`,
    requiresAuth: true,
    allowRateLimitRetry: true,
  });
}

export async function saspayCancelCheckoutSession(sessionId: string) {
  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: `/checkout-sessions/${encodeURIComponent(sessionId)}/cancel/`,
    requiresAuth: true,
    body: {},
    allowRateLimitRetry: false,
  });
}

export async function saspayInitializePayout(params: {
  idempotencyKey: string;
  amount: string | number;
  currency: string;
  country: string;
  method: string;
  recipient: { msisdn: string; [key: string]: unknown };
  customer: SasPayCustomerPayload;
  description?: string;
  fee_charge_mode?: SasPayFeeChargeMode;
  preferred_gateway?: string;
  metadata?: Record<string, unknown>;
}) {
  const payload: Record<string, unknown> = {
    amount: formatSasPayAmount(params.amount),
    currency: params.currency.trim().toUpperCase(),
    country: params.country.trim().toUpperCase(),
    method: params.method.trim(),
    recipient: params.recipient,
    customer: params.customer,
  };
  if (params.description) payload.description = params.description.slice(0, 200);
  if (params.fee_charge_mode) payload.fee_charge_mode = params.fee_charge_mode;
  if (params.preferred_gateway) payload.preferred_gateway = params.preferred_gateway;
  if (params.metadata) payload.metadata = params.metadata;

  return saspayRequest<Record<string, unknown>>({
    method: 'POST',
    path: '/payouts/initialize/',
    requiresAuth: true,
    body: payload,
    idempotencyKey: params.idempotencyKey,
    allowRateLimitRetry: false,
  });
}

export async function saspayVerifyPayout(payoutId: string) {
  return saspayRequest<Record<string, unknown>>({
    method: 'GET',
    path: `/payouts/${encodeURIComponent(payoutId)}/verify/`,
    requiresAuth: true,
    allowRateLimitRetry: true,
  });
}

export async function saspayGetMerchantWebhooks() {
  return saspayRequest<unknown>({
    method: 'GET',
    path: '/merchant-webhooks/',
    requiresAuth: true,
    allowRateLimitRetry: true,
  });
}

export async function saspayGetWebhookLogs() {
  return saspayRequest<unknown>({
    method: 'GET',
    path: '/webhook-logs/',
    requiresAuth: true,
    allowRateLimitRetry: true,
  });
}
