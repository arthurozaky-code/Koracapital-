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
  SasPayConfigState,
  SasPayDiagnosticReport,
  SasPayFeeChargeMode,
  SasPayPaymentRecord,
  SasPayPaymentStatus,
  SasPayPayoutMode,
  SasPaySettings,
} from '../types/enterprise';
import { CemacCountryCode } from '../types/kora';
import { secureUuid } from '../utils/cryptoRandom';
import { apiUrl } from '../utils/apiUrl';

export interface SasPayApiResponsePayload {
  id: string;
  slug?: string;
  payment_id?: string;
  status: SasPayPaymentStatus;
  rawStatus?: string;
  amount: string | null;
  charged: string | null;
  net_amount: string | null;
  currency: string | null;
  fee_charge_mode: SasPayFeeChargeMode | null;
  checkout_url?: string;
  otp_required?: boolean;
  canCredit?: boolean;
  webhookConfirmed?: boolean;
  idempotencyKey?: string;
}

export interface SasPayClientError extends Error {
  code?: string;
  status?: number;
  retryable?: boolean;
}

export const DEFAULT_SASPAY_SETTINGS: SasPaySettings = {
  feeChargeMode: 'DEDUCTED',
  payoutMode: 'manual_approval',
  manualDepositFallback: true,
  updatedAtMs: Date.now(),
};

export function formatSasPayDecimal(amount: number | string): string {
  const num = typeof amount === 'string' ? Number(amount.replace(',', '.')) : amount;
  if (!Number.isFinite(num) || num <= 0) return '0.00';
  const cents = Math.round(num * 100);
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

export function generateIdempotencyKey(): string {
  return secureUuid();
}

export function isSafeHttpsCheckoutUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseDecimalFcfa(value?: string | null): number {
  if (!value) return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

async function authFetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Connexion requise pour effectuer cette opération.');
  }
  const token = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (init?.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(apiUrl(url), { ...init, headers });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!res.ok) {
    const err = new Error(
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : `Erreur serveur (${res.status}).`
    ) as SasPayClientError;
    err.status = res.status;
    err.code = typeof payload.code === 'string' ? payload.code : undefined;
    err.retryable = Boolean(payload.retryable);
    throw err;
  }

  return payload as T;
}

export async function fetchSasPayServerConfig(): Promise<SasPayConfigState> {
  try {
    const data = await authFetchJson<{
      configured: boolean;
      environment: SasPayConfigState['environment'];
      baseUrlHost?: string;
      webhookSecretConfigured?: boolean;
      appUrlConfigured?: boolean;
    }>('/api/saspay/config');
    return {
      isConfigured: Boolean(data.configured),
      environment: data.environment || 'unconfigured',
      baseUrlHost: data.baseUrlHost,
      webhookSecretConfigured: Boolean(data.webhookSecretConfigured),
      appUrlConfigured: Boolean(data.appUrlConfigured),
      supportedCountries: ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'],
    };
  } catch {
    return {
      isConfigured: false,
      environment: 'unconfigured',
      supportedCountries: ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'],
    };
  }
}

export async function fetchSasPayRates(): Promise<unknown> {
  return authFetchJson<{ data: unknown }>('/api/saspay/rates');
}

export async function initiateSoftpayDeposit(params: {
  userId: string;
  userName: string;
  idempotencyKey: string;
  amount: number;
  currency: string;
  country: string;
  network: string;
  phone: string;
  email: string;
  feeChargeMode: SasPayFeeChargeMode;
  otp?: string;
  purpose?: 'standard' | 'trading';
}): Promise<SasPayApiResponsePayload> {
  const parts = params.userName.trim().split(/\s+/);
  const firstName = parts[0] || 'Client';
  const lastName = parts.slice(1).join(' ') || firstName;
  const amountStr = formatSasPayDecimal(params.amount);
  const isTrading = params.purpose === 'trading';

  const response = await authFetchJson<SasPayApiResponsePayload>('/api/saspay/softpay', {
    method: 'POST',
    headers: {
      'Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify({
      idempotencyKey: params.idempotencyKey,
      amount: amountStr,
      currency: params.currency,
      country: params.country,
      network: params.network,
      fee_charge_mode: params.feeChargeMode,
      purpose: isTrading ? 'trading' : 'standard',
      otp: params.otp || undefined,
      description: isTrading
        ? `Recharge Portefeuille Trading KoraCapital (${amountStr} ${params.currency})`
        : `Dépôt Portefeuille KoraCapital (${amountStr} ${params.currency})`,
      customer: {
        email: params.email,
        first_name: firstName,
        last_name: lastName,
        phone: params.phone,
      },
    }),
  });

  if (response.id) {
    try {
      await setDoc(doc(db, 'saspayPayments', response.id), {
        paymentId: response.id,
        flowType: 'softpay',
        userId: params.userId,
        userName: params.userName.slice(0, 80),
        idempotencyKey: params.idempotencyKey,
        amount: amountStr,
        ...(response.charged ? { charged: formatSasPayDecimal(response.charged) } : {}),
        ...(response.net_amount ? { netAmount: formatSasPayDecimal(response.net_amount) } : {}),
        feeChargeMode: params.feeChargeMode,
        currency: (response.currency || params.currency).toUpperCase(),
        country: params.country,
        network: params.network,
        phone: params.phone.slice(0, 24),
        ...(response.checkout_url && isSafeHttpsCheckoutUrl(response.checkout_url)
          ? { checkoutUrl: response.checkout_url.slice(0, 512) }
          : {}),
        status: 'PENDING',
        credited: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `saspayPayments/${response.id}`);
    }
  }

  return response;
}

export async function initiateHostedCheckoutDeposit(params: {
  userId: string;
  userName: string;
  amount: number;
  currency: string;
  country: string;
  phone: string;
  email: string;
  feeChargeMode: SasPayFeeChargeMode;
  purpose?: 'standard' | 'trading';
}): Promise<SasPayApiResponsePayload> {
  const idempotencyKey = generateIdempotencyKey();
  const amountStr = formatSasPayDecimal(params.amount);
  const isTrading = params.purpose === 'trading';

  const response = await authFetchJson<SasPayApiResponsePayload>('/api/saspay/checkout-sessions', {
    method: 'POST',
    body: JSON.stringify({
      amount: amountStr,
      currency: params.currency,
      country: params.country,
      customer_email: params.email,
      customer_name: params.userName,
      customer_phone: params.phone,
      fee_charge_mode: params.feeChargeMode,
      purpose: isTrading ? 'trading' : 'standard',
      description: isTrading
        ? `Recharge Portefeuille Trading KoraCapital (${amountStr} ${params.currency})`
        : `Dépôt Portefeuille KoraCapital (${amountStr} ${params.currency})`,
    }),
  });

  if (response.id) {
    try {
      await setDoc(doc(db, 'saspayPayments', response.id), {
        paymentId: response.id,
        flowType: 'checkout',
        userId: params.userId,
        userName: params.userName.slice(0, 80),
        idempotencyKey,
        amount: amountStr,
        ...(response.charged ? { charged: formatSasPayDecimal(response.charged) } : {}),
        ...(response.net_amount ? { netAmount: formatSasPayDecimal(response.net_amount) } : {}),
        feeChargeMode: params.feeChargeMode,
        currency: (response.currency || params.currency).toUpperCase(),
        country: params.country,
        phone: params.phone.slice(0, 24),
        ...(response.checkout_url && isSafeHttpsCheckoutUrl(response.checkout_url)
          ? { checkoutUrl: response.checkout_url.slice(0, 512) }
          : {}),
        status: 'PENDING',
        credited: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `saspayPayments/${response.id}`);
    }
  }

  return response;
}

export async function confirmSasPayOtp(paymentId: string, otp: string): Promise<SasPayApiResponsePayload> {
  return authFetchJson<SasPayApiResponsePayload>(
    `/api/saspay/payments/${encodeURIComponent(paymentId)}/confirm-otp`,
    {
      method: 'POST',
      body: JSON.stringify({ otp }),
    }
  );
}

export async function retrySasPayPayment(
  paymentId: string,
  idempotencyKey: string
): Promise<SasPayApiResponsePayload> {
  const res = await authFetchJson<SasPayApiResponsePayload>(
    `/api/saspay/payments/${encodeURIComponent(paymentId)}/retry`,
    {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({ idempotencyKey }),
    }
  );
  await updateDoc(doc(db, 'saspayPayments', paymentId), {
    status: res.status === 'SUCCESS' ? 'SUCCESS' : res.status === 'FAILED' ? 'FAILED' : 'PENDING',
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return res;
}

export async function verifyAndSyncSasPayPayment(
  record: Pick<SasPayPaymentRecord, 'paymentId' | 'flowType' | 'credited'>
): Promise<SasPayApiResponsePayload> {
  const res =
    record.flowType === 'checkout'
      ? await authFetchJson<SasPayApiResponsePayload>(
          `/api/saspay/checkout-sessions/${encodeURIComponent(record.paymentId)}/status`
        )
      : await authFetchJson<SasPayApiResponsePayload>(
          `/api/saspay/payments/${encodeURIComponent(record.paymentId)}/verify`
        );

  if (!record.credited) {
    const patch: Record<string, unknown> = {
      status: res.status,
      updatedAt: serverTimestamp(),
    };
    if (res.charged) patch.charged = formatSasPayDecimal(res.charged);
    if (res.net_amount) patch.netAmount = formatSasPayDecimal(res.net_amount);
    if (res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url)) {
      patch.checkoutUrl = res.checkout_url.slice(0, 512);
    }
    await updateDoc(doc(db, 'saspayPayments', record.paymentId), patch).catch(() => {});
  }

  return res;
}

export async function cancelSasPayCheckoutSession(sessionId: string): Promise<SasPayApiResponsePayload> {
  const res = await authFetchJson<SasPayApiResponsePayload>(
    `/api/saspay/checkout-sessions/${encodeURIComponent(sessionId)}/cancel`,
    { method: 'POST', body: JSON.stringify({}) }
  );
  await updateDoc(doc(db, 'saspayPayments', sessionId), {
    status: 'CANCELLED',
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return res;
}

/**
 * Admin-only (verified zakylarson6@gmail.com): Reconcile a SasPay payment that returned SUCCESS
 * from GET /payments/{id}/verify/ and credit the user's Deposit Wallet strictly once using net_amount.
 */
export async function adminReconcileAndCreditSasPayPayment(
  record: SasPayPaymentRecord,
  adminEmail: string
): Promise<{ netCreditedFcfa: number; alreadyCredited: boolean }> {
  // Always re-verify live against SasPay before crediting!
  const verify =
    record.flowType === 'checkout'
      ? await authFetchJson<SasPayApiResponsePayload>(
          `/api/saspay/checkout-sessions/${encodeURIComponent(record.paymentId)}/status`
        )
      : await authFetchJson<SasPayApiResponsePayload>(
          `/api/saspay/payments/${encodeURIComponent(record.paymentId)}/verify`
        );

  if (verify.status !== 'SUCCESS') {
    throw new Error(
      `Crédit refusé : le statut SasPay actuel est "${verify.status}" (seul SUCCESS autorise le crédit).`
    );
  }

  const netAmountStr = formatSasPayDecimal(verify.net_amount || record.netAmount || record.amount);
  const chargedStr = formatSasPayDecimal(verify.charged || record.charged || record.amount);
  const netCreditFcfa = parseDecimalFcfa(netAmountStr);
  if (netCreditFcfa < 1000) {
    throw new Error(`Montant net invalide (${netAmountStr}). Vérification manuelle requise.`);
  }

  const payRef = doc(db, 'saspayPayments', record.paymentId);
  const userRef = doc(db, 'users', record.userId);
  const txId = `SASPAY_DEP_${record.paymentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`;
  const txRef = doc(db, 'transactions', txId);

  let alreadyCredited = false;
  await runTransaction(db, async (tx) => {
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists()) {
      throw new Error('Enregistrement saspayPayments introuvable.');
    }
    const pData = paySnap.data();
    if (pData.credited === true) {
      alreadyCredited = true;
      return;
    }

    const userSnap = await tx.get(userRef);
    if (!userSnap.exists()) {
      throw new Error('Compte utilisateur introuvable.');
    }
    const uData = userSnap.data();
    const prevDepositBal = Number(uData.depositBalance ?? 0);
    const prevTotalDeposited = Number(uData.totalDeposited ?? 0);

    tx.update(payRef, {
      status: 'SUCCESS',
      charged: chargedStr,
      netAmount: netAmountStr,
      credited: true,
      creditedBy: adminEmail,
      creditedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(userRef, {
      depositBalance: prevDepositBal + netCreditFcfa,
      totalDeposited: prevTotalDeposited + netCreditFcfa,
      updatedAt: serverTimestamp(),
    });

    tx.set(txRef, {
      userId: record.userId,
      type: 'deposit',
      amountGross: netCreditFcfa,
      feeAmount: 0,
      amountNet: netCreditFcfa,
      operator: record.network || 'saspay',
      phoneNumber: record.phone || '',
      reference: `SASPAY-${record.paymentId.slice(-8).toUpperCase()}`,
      status: 'completed',
      description: `Dépôt SasPay vérifié (facturé ${chargedStr} ${record.currency}, net ${netAmountStr})`,
      createdAt: serverTimestamp(),
    });
  });

  return { netCreditedFcfa: alreadyCredited ? 0 : netCreditFcfa, alreadyCredited };
}

export async function adminInitializeSasPayPayout(params: {
  userId: string;
  userName: string;
  userEmail: string;
  withdrawalTxId?: string;
  idempotencyKey: string;
  amount: number;
  currency: string;
  country: string;
  method: string;
  recipientMsisdn: string;
  feeChargeMode?: SasPayFeeChargeMode;
  adminEmail: string;
}): Promise<SasPayApiResponsePayload> {
  const parts = params.userName.trim().split(/\s+/);
  const firstName = parts[0] || 'Client';
  const lastName = parts.slice(1).join(' ') || firstName;
  const amountStr = formatSasPayDecimal(params.amount);

  const response = await authFetchJson<SasPayApiResponsePayload>('/api/saspay/payouts/initialize', {
    method: 'POST',
    headers: {
      'Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify({
      idempotencyKey: params.idempotencyKey,
      amount: amountStr,
      currency: params.currency,
      country: params.country,
      method: params.method,
      fee_charge_mode: params.feeChargeMode,
      recipient: {
        msisdn: params.recipientMsisdn,
      },
      customer: {
        email: params.userEmail,
        first_name: firstName,
        last_name: lastName,
        phone: params.recipientMsisdn,
      },
      description: `Retrait KoraCapital ${params.userName} (${amountStr} ${params.currency})`,
    }),
  });

  const docId = response.id || `PO-${Date.now()}`;
  await setDoc(doc(db, 'saspayPayouts', docId), {
    payoutId: docId,
    userId: params.userId,
    userName: params.userName.slice(0, 80),
    ...(params.withdrawalTxId ? { withdrawalTxId: params.withdrawalTxId } : {}),
    idempotencyKey: params.idempotencyKey,
    amount: amountStr,
    ...(response.charged ? { charged: formatSasPayDecimal(response.charged) } : {}),
    ...(response.net_amount ? { netAmount: formatSasPayDecimal(response.net_amount) } : {}),
    currency: params.currency.toUpperCase(),
    country: params.country.toUpperCase(),
    method: params.method,
    recipientMsisdn: params.recipientMsisdn.slice(0, 24),
    status: response.status,
    triggeredBy: params.adminEmail,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `saspayPayouts/${docId}`));

  return response;
}

export async function adminVerifySasPayPayout(payoutId: string): Promise<SasPayApiResponsePayload> {
  const res = await authFetchJson<SasPayApiResponsePayload>(
    `/api/saspay/payouts/${encodeURIComponent(payoutId)}/verify`
  );
  await updateDoc(doc(db, 'saspayPayouts', payoutId), {
    status: res.status,
    ...(res.charged ? { charged: formatSasPayDecimal(res.charged) } : {}),
    ...(res.net_amount ? { netAmount: formatSasPayDecimal(res.net_amount) } : {}),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return res;
}

export async function fetchSasPayAdminDiagnostics(): Promise<SasPayDiagnosticReport> {
  return authFetchJson<SasPayDiagnosticReport>('/api/saspay/admin/diagnostics');
}

export async function saveSasPaySettings(params: {
  feeChargeMode: SasPayFeeChargeMode;
  payoutMode: SasPayPayoutMode;
  manualDepositFallback: boolean;
  adminEmail: string;
}): Promise<void> {
  const ref = doc(db, 'saspaySettings', 'global');
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, {
      feeChargeMode: params.feeChargeMode,
      payoutMode: params.payoutMode,
      manualDepositFallback: params.manualDepositFallback,
      updatedBy: params.adminEmail,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      feeChargeMode: params.feeChargeMode,
      payoutMode: params.payoutMode,
      manualDepositFallback: params.manualDepositFallback,
      updatedBy: params.adminEmail,
      updatedAt: serverTimestamp(),
    });
  }
}
