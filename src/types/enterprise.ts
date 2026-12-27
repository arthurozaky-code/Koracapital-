import { CemacCountryCode, MobileOperatorId, TransactionType } from './kora';

export type CurrencyXAF = 'XAF';

export type LedgerAccountClass = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export type ChartOfAccountsCode =
  | '1010_CLEARING_MOBILE_MONEY'
  | '2010_USER_WALLET_LIABILITY'
  | '2020_INVESTED_PRINCIPAL_POOL'
  | '4010_PLATFORM_WITHDRAWAL_FEES'
  | '5010_DAILY_YIELD_EXPENSE'
  | '5020_REFERRAL_COMMISSION_EXPENSE'
  | '5030_STAFF_SALARY_EXPENSE';

export interface DoubleEntryLine {
  accountCode: ChartOfAccountsCode;
  accountLabel: string;
  accountClass: LedgerAccountClass;
  debitXaf: number;
  creditXaf: number;
}

export interface DoubleEntryJournalEntry {
  journalId: string;
  sourceTransactionId: string;
  sourceType: TransactionType;
  reference: string;
  currency: CurrencyXAF;
  postedAtMs: number;
  memo: string;
  lines: DoubleEntryLine[];
  isBalanced: boolean;
}

export type SasPayEnvironment = 'unconfigured' | 'test' | 'live' | 'custom';
export type SasPayFeeChargeMode = 'DEDUCTED' | 'ADD_ON';
export type SasPayPayoutMode = 'manual_approval' | 'auto_payout';
export type SasPayPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

export interface SasPayConfigState {
  isConfigured: boolean;
  environment: SasPayEnvironment;
  baseUrlHost?: string;
  webhookSecretConfigured?: boolean;
  appUrlConfigured?: boolean;
  supportedCountries: CemacCountryCode[];
}

export interface SasPaySettings {
  feeChargeMode: SasPayFeeChargeMode;
  payoutMode: SasPayPayoutMode;
  manualDepositFallback: boolean;
  updatedBy?: string;
  updatedAtMs: number;
}

export interface SasPayPaymentRecord {
  id: string;
  paymentId: string;
  flowType: 'softpay' | 'checkout';
  userId: string;
  userName?: string;
  idempotencyKey: string;
  amount: string;
  charged?: string;
  netAmount?: string;
  feeChargeMode: SasPayFeeChargeMode;
  currency: string;
  country: string;
  network?: string;
  phone?: string;
  checkoutUrl?: string;
  status: SasPayPaymentStatus;
  credited: boolean;
  creditedBy?: string;
  creditedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SasPayPayoutRecord {
  id: string;
  payoutId: string;
  userId: string;
  userName?: string;
  withdrawalTxId?: string;
  idempotencyKey: string;
  amount: string;
  charged?: string;
  netAmount?: string;
  currency: string;
  country: string;
  method: string;
  recipientMsisdn: string;
  status: SasPayPaymentStatus;
  errorCode?: string;
  triggeredBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SasPayWebhookEventView {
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

export interface SasPayDiagnosticReport {
  config: {
    configured: boolean;
    environment: SasPayEnvironment;
    baseUrlHost: string;
    webhookSecretConfigured: boolean;
    appUrlConfigured: boolean;
  };
  checks: Record<string, { ok: boolean; detail: string }>;
  recentWebhookEvents: SasPayWebhookEventView[];
  checkedAt: string;
}

export interface PawaPayConfigState {
  isConfigured: boolean;
  environment: 'unconfigured' | 'sandbox' | 'production';
  supportedCountries: CemacCountryCode[];
}

export interface PawaPayCorrespondentMapping {
  countryCode: CemacCountryCode;
  operatorId: MobileOperatorId;
  correspondentCode: string;
  currency: CurrencyXAF;
}

export interface PawaPayPaymentIntent {
  intentId: string;
  userId: string;
  direction: 'deposit' | 'payout';
  amountXaf: number;
  correspondent: PawaPayCorrespondentMapping;
  msisdn: string;
  status: 'REQUIRES_CONFIGURATION' | 'PENDING_PROVIDER' | 'COMPLETED' | 'FAILED';
}

export type AdminRole = 'SUPER_ADMIN' | 'FINANCE_CONTROLLER' | 'COMPLIANCE_OFFICER' | 'SUPPORT_AGENT';

export interface AdminAuditLogEntry {
  auditId: string;
  actorUid: string;
  actorRole: AdminRole;
  action: string;
  targetEntity: string;
  targetId: string;
  createdAtMs: number;
}

export interface DashboardNotification {
  id: string;
  category: 'gain' | 'wallet' | 'referral' | 'support' | 'system';
  title: string;
  message: string;
  timestampMs: number;
  amountLabel?: string;
  read: boolean;
}
