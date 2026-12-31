export type CemacCountryCode = 'CM' | 'GA' | 'CG' | 'TD' | 'CF' | 'GQ';

export type DisplayCurrencyCode =
  | 'XAF'
  | 'XOF'
  | 'EUR'
  | 'USD'
  | 'GBP'
  | 'CAD'
  | 'NGN'
  | 'MAD'
  | 'ZAR'
  | 'CHF'
  | 'AED'
  | 'BRL'
  | 'CNY';

export type MobileOperatorId = 'orange' | 'mtn' | 'airtel' | 'moov';

export type PlanId = 'starter' | 'essor' | 'horizon' | 'elite' | 'prestige' | 'souverain' | (string & {});

export type TransactionType =
  | 'deposit'
  | 'withdrawal'
  | 'daily_gain'
  | 'investment'
  | 'referral_bonus'
  | 'staff_salary';

export type SupportCategory = 'deposit' | 'withdrawal' | 'daily_gain' | 'referral' | 'account';

// Note: 'security' is intentionally removed from all user-facing and admin menus.
export type DashboardTab =
  | 'overview'
  | 'news'
  | 'portfolio'
  | 'investments'
  | 'wallet'
  | 'market'
  | 'trading'
  | 'community'
  | 'referrals'
  | 'ambassador'
  | 'employee_workspace'
  | 'employee_branch'
  | 'employee_contract'
  | 'mobile_app'
  | 'history'
  | 'documents'
  | 'settings'
  | 'assistant'
  | 'support';

export type AdminTab =
  | 'overview'
  | 'deposits'
  | 'saspay'
  | 'users'
  | 'employee_reports'
  | 'hr_employees'
  | 'group_alerts'
  | 'ledger'
  | 'ambassadors'
  | 'moderation'
  | 'anticheat'
  | 'trading_admin'
  | 'visitors_holidays'
  | 'products'
  | 'support';

export type DisplayDensity = 'standard' | 'uhd4k';

export interface CemacCountry {
  code: CemacCountryCode;
  name: string;
  dialCode: string;
  capital: string;
  operators: MobileOperatorId[];
}

export interface GlobalCountry {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  dialCode: string;
  region: string;
  defaultCurrency: DisplayCurrencyCode;
  isCemac?: boolean;
  operators: MobileOperatorId[];
}

export interface MobileOperator {
  id: MobileOperatorId;
  name: string;
  shortName: string;
  accentHex: string;
  badgeTextHex: string;
  ussdHint: string;
}

export interface InvestmentPlan {
  id: PlanId;
  name: string;
  sector: string;
  tagline: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  totalReturn: number;
  dailyRatePercent: number;
  imageUrl: string;
  riskLabel: string;
  audience: string;
}

export interface ReferralQuotaTier {
  tier: 5 | 10 | 100;
  level: 1 | 2 | 3;
  label: string;
  bonusAmount: number;
  unlocksAmbassador: boolean;
  description: string;
}

export interface UserProfile {
  uid: string;
  /** Unique platform registration identifier (e.g. KC-M-849201). */
  memberId?: string;
  displayName: string;
  email: string;
  countryCode: CemacCountryCode | string;
  countryName?: string;
  dialCode?: string;
  displayCurrency?: DisplayCurrencyCode;
  phoneNumber: string;
  preferredOperator: MobileOperatorId;
  referralCode: string;
  referredByUid?: string;
  referredByCode?: string;
  /** Hash of mandatory secret employee team code provided at registration (no employee PII exposed). */
  employeeCodeHash?: string;
  employeeCodeMasked?: string;
  hasActiveInvestment?: boolean;
  parentSponsorUid?: string;
  grandParentSponsorUid?: string;
  /** Legacy mirror of withdrawBalance for compatibility with pre-existing documents. */
  balance: number;
  /** Dedicated Deposit Wallet — funded only by verified deposits, used exclusively to invest. */
  depositBalance?: number;
  /** Dedicated Withdrawal Wallet — receives daily gains, referral rewards & ambassador salary. Never reinvestable. */
  withdrawBalance?: number;
  totalInvested: number;
  totalEarned: number;
  totalReferralEarned: number;
  totalStaffEarned?: number;
  totalDeposited: number;
  totalWithdrawn: number;
  investedReferralsCount?: number;
  isAmbassador?: boolean;
  isEmployee?: boolean;
  employeePositionId?: EmployeePositionId;
  /** True once the one-time locked 500 FCFA welcome bonus has been credited on first verified deposit. */
  welcomeBonusClaimed?: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export type DepositRequestStatus = 'pending' | 'approved' | 'rejected';

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  countryCode: CemacCountryCode;
  operator: MobileOperatorId;
  phoneNumber: string;
  amount: number;
  targetPlanId?: PlanId;
  paymentReference: string;
  proofImageDataUrl?: string;
  status: DepositRequestStatus;
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
  reviewedAtMs?: number;
}

export interface InvestmentContract {
  id: string;
  userId: string;
  planId: PlanId;
  planName: string;
  sector: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  daysCredited: number;
  totalReturnExpected: number;
  status: 'active' | 'completed';
  startedAtMs: number;
  lastCreditedAtMs: number;
  nextCreditAtMs: number;
}

export interface FinancialTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amountGross: number;
  feeAmount: number;
  amountNet: number;
  operator?: string;
  phoneNumber?: string;
  reference: string;
  status: 'completed' | 'pending';
  description: string;
  relatedLevel?: number;
  payoutWindow?: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day';
  scheduledForMs?: number;
  scheduledLabel?: string;
  createdAtMs: number;
}

export interface ReferralCommission {
  id: string;
  sponsorUid: string;
  referredUid: string;
  referredName: string;
  level: 1 | 2 | 3;
  ratePercent: number;
  investmentAmount: number;
  bonusAmount: number;
  planName: string;
  claimed: boolean;
  createdAtMs: number;
}

export interface ReferralMilestoneClaim {
  id: string;
  userId: string;
  tier: 5 | 10 | 100;
  bonusAmount: number;
  unlocksAmbassador: boolean;
  createdAtMs: number;
}

export type StaffGroupType = 'official_employee_branch' | 'client_group';
export type StaffGroupApprovalStatus = 'pending_admin_approval' | 'approved' | 'rejected';

export interface StaffGroup {
  id: string;
  ownerUid: string;
  ownerName: string;
  name: string;
  platform: 'whatsapp' | 'telegram' | 'other';
  inviteUrl: string;
  memberCountEstimate: number;
  groupType?: StaffGroupType;
  approvalStatus?: StaffGroupApprovalStatus;
  assignedGroupNumber?: string;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StaffPayrollRecord {
  id: string;
  staffUid: string;
  staffName: string;
  monthKey: string;
  amount: number;
  positionId?: EmployeePositionId;
  positionTitle?: string;
  proofId?: string;
  status: 'paid';
  paidBy: string;
  createdAtMs: number;
}

export type EmployeePositionId = 'advisor' | 'team_lead' | 'supervisor' | 'director';

export interface EmployeePositionAiProposal {
  capitalTargetFcfa: number;
  profitTargetFcfa: number;
  minActiveInvestors: number;
  rationale: string;
  suggestedAt: string;
}

export interface EmployeePositionConfig {
  id: EmployeePositionId;
  title: string;
  description: string;
  rank: 1 | 2 | 3 | 4;
  monthlySalaryFcfa: number;
  maxSeats: number;
  employmentMode: 'full_time';
  capitalTargetFcfa: number;
  profitTargetFcfa: number;
  minActiveInvestors: number;
  aiProposal?: EmployeePositionAiProposal;
  authorizedBy?: string;
  authorizedAtMs?: number;
  updatedAtMs: number;
}

export type EmployeeContractOrigin = 'quota_100' | 'admin_nomination';
export type EmployeeContractStatus = 'pending_approval' | 'active' | 'suspended' | 'ended';

export interface EmployeeContract {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  positionId: EmployeePositionId;
  positionTitle: string;
  monthlySalaryFcfa: number;
  contractNumber: string;
  origin: EmployeeContractOrigin;
  status: EmployeeContractStatus;
  fullTimeCommitment: boolean;
  termsAccepted: boolean;
  termsAcceptedAtMs?: number;
  capitalTargetFcfa: number;
  profitTargetFcfa: number;
  minActiveInvestors: number;
  currentCapitalFcfa: number;
  currentProfitFcfa: number;
  approvedBy?: string;
  approvedAtMs?: number;
  adminNote?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AdminAlertType =
  | 'group_created'
  | 'employee_application'
  | 'employee_contract_signed';

export interface AdminAlert {
  id: string;
  alertType: AdminAlertType;
  severity: 'info' | 'warning' | 'urgent';
  userId: string;
  userName: string;
  targetId: string;
  title: string;
  message: string;
  read: boolean;
  resolvedBy?: string;
  createdAtMs: number;
  resolvedAtMs?: number;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  countryCode: CemacCountryCode;
  subject: string;
  category: SupportCategory;
  message: string;
  status: 'open' | 'answered' | 'closed';
  replyText?: string;
  createdAtMs: number;
}

export type CommunityProofStatus = 'pending_review' | 'approved' | 'rejected';
export type CommunityProofKind = 'withdrawal' | 'investment';
export type AiAuditVerdict = 'coherent' | 'needs_review' | 'suspicious';

export interface ProofAiAudit {
  verdict: AiAuditVerdict;
  confidence: number;
  extractedAmount: string;
  extractedReference: string;
  flags: string[];
  summary: string;
  checkedAt: string;
}

export interface CommunityProof {
  id: string;
  userId: string;
  displayNameShort: string;
  countryCode: CemacCountryCode;
  operator: MobileOperatorId;
  maskedPhone: string;
  proofKind?: CommunityProofKind;
  transactionId: string;
  contractId?: string;
  planName?: string;
  reference: string;
  amountNet: number;
  imageDataUrl: string;
  imageSha256: string;
  caption?: string;
  testimonialQuote?: string;
  status: CommunityProofStatus;
  reportCount: number;
  moderationNote?: string;
  moderatedBy?: string;
  aiAudit?: ProofAiAudit;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Public anonymized record readable by guests (no PII, no userId, no email, no imageDataUrl). */
export interface PublicVerifiedProof {
  id: string;
  displayNameShort: string;
  countryCode: CemacCountryCode;
  operator: MobileOperatorId;
  maskedPhone: string;
  proofKind: CommunityProofKind;
  amountNet: number;
  planName?: string;
  testimonialQuote?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type CommunityReportReason =
  | 'edited_image'
  | 'duplicate'
  | 'wrong_amount'
  | 'privacy_leak'
  | 'other';

export interface CommunityReport {
  id: string;
  proofId: string;
  reporterUid: string;
  reason: CommunityReportReason;
  details?: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAtMs: number;
}

export type SecurityEventType =
  | 'duplicate_proof'
  | 'velocity_alert'
  | 'clock_skew'
  | 'ledger_mismatch'
  | 'community_report'
  | 'invalid_withdrawal';

export interface SecurityEvent {
  id: string;
  userId: string;
  userDisplayName?: string;
  eventType: SecurityEventType;
  severity: 'low' | 'medium' | 'high';
  summary: string;
  resolved: boolean;
  resolutionNote?: string;
  resolvedBy?: string;
  createdAtMs: number;
  resolvedAtMs?: number;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  category: 'commodity' | 'forex' | 'index' | 'crypto' | 'equity';
  currency: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  updatedAt: number;
  marketState: string;
}

export interface MarketCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAtMs: number;
}

export type CommunityPostCategory = 'discussion' | 'experience' | 'question' | 'conseil';

export interface CommunityPost {
  id: string;
  authorUid: string;
  authorDisplayName: string;
  countryCode: CemacCountryCode;
  category: CommunityPostCategory;
  content: string;
  status: 'published' | 'hidden';
  reportCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type NewsCategory = 'economie_cemac' | 'tourisme';

export type NewsImageKey = 'kribi' | 'loango' | 'city' | 'cemac' | 'vision' | 'community';

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: NewsCategory;
  countryCode: CemacCountryCode;
  location: string;
  imageKey: NewsImageKey;
  readTime: string;
  publishedAt: string;
}

// ============================================================================
// DEDICATED IN-APP TRADING & AI TRADING (70/30 PROFIT SPLIT, 0% DEP, 15% WDR)
// ============================================================================

export type TradingDirection = 'BUY' | 'SELL';

export type TradingAiMode = 'manual' | 'ai_auto_sl' | 'ai_signals' | 'ai_target_24h';

export type TradingOrderStatus = 'open' | 'closed';

export type TradingRequestStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface TradingWallet {
  userId: string;
  availableBalance: number;
  lockedBalance: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalWithdrawalFeesPaid: number;
  totalProfitSharePaid: number;
  totalRealizedPnl: number;
  riskAcknowledgedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TradingDepositRequest {
  id: string;
  userId: string;
  userName: string;
  countryCode: CemacCountryCode;
  operator: MobileOperatorId;
  phoneNumber: string;
  channel: 'online' | 'manual';
  amount: number;
  feeAmount: number;
  netAmount: number;
  paymentReference: string;
  proofImageDataUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
  reviewedAtMs?: number;
}

export interface TradingWithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  countryCode: CemacCountryCode;
  operator: MobileOperatorId;
  phoneNumber: string;
  amountGross: number;
  feeAmount: number;
  amountNet: number;
  reference: string;
  status: 'pending' | 'paid' | 'rejected';
  payoutWindow?: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day';
  scheduledForMs?: number;
  scheduledLabel?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
  reviewedAtMs?: number;
}

export interface TradingOrder {
  id: string;
  userId: string;
  userName: string;
  symbol: string;
  name: string;
  category: MarketQuote['category'];
  direction: TradingDirection;
  stakeFcfa: number;
  entryPrice: number;
  stopLossPrice?: number;
  takeProfitPrice?: number;
  origin: TradingAiMode;
  sessionId?: string;
  status: TradingOrderStatus;
  exitPrice?: number;
  grossPnlFcfa?: number;
  platformShareFcfa?: number;
  traderNetFcfa?: number;
  exitReason?: string;
  openedAtMs: number;
  closedAtMs?: number;
  updatedAtMs: number;
}

export type TradingAiSessionStatus =
  | 'active'
  | 'paused'
  | 'stopped'
  | 'target_reached'
  | 'stop_hit';

export interface TradingAiSession {
  id: string;
  userId: string;
  mode: Exclude<TradingAiMode, 'manual'>;
  symbol: string;
  capitalAllocatedFcfa: number;
  target24hFcfa?: number;
  realismLevel?: 'prudent' | 'ambitious' | 'high_risk';
  sliceSizeFcfa: number;
  slicesExecuted: number;
  maxSlices: number;
  globalStopLossFcfa: number;
  realizedPnlFcfa: number;
  status: TradingAiSessionStatus;
  rationale: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TradingFeeLedgerEntry {
  id: string;
  feeType: 'withdrawal_fee_15' | 'profit_share_30';
  userId: string;
  userName: string;
  sourceId: string;
  baseAmountFcfa: number;
  feeAmountFcfa: number;
  description: string;
  createdAtMs: number;
}

export interface TradingAiAnalysis {
  symbol: string;
  name: string;
  direction: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  suggestedSliceRatio: number;
  suggestedSlices: number;
  globalStopLossRatio: number;
  realismLevel: 'prudent' | 'ambitious' | 'high_risk';
  realismMessage: string;
  summary: string;
  indicators: {
    rsi14: number;
    sma7: number;
    sma25: number;
    ema12: number;
    volatilityPct: number;
    price: number;
    currency: string;
  };
  analyzedAt: string;
}

// ============================================================================
// PLATFORM SCHEDULE, HOLIDAYS, ANONYMOUS FIRST-VISIT ALERTS & EMPLOYEE MISSIONS
// ============================================================================

export interface PlatformHoliday {
  id: string;
  dateKey: string; // YYYY-MM-DD
  name: string;
  countryCode: CemacCountryCode | 'ALL';
  recurring: boolean;
  createdBy: string;
  createdAtMs: number;
}

export interface VisitorAlert {
  id: string;
  visitorId: string; // Anonymous localStorage UUID (NO PII)
  deviceType: 'mobile' | 'tablet' | 'desktop';
  language: string;
  entryPath: string;
  referrerHost: string;
  hasReferralCode: boolean;
  read: boolean;
  createdAtMs: number;
}

export interface EmployeeMissionTemplate {
  id: string;
  positionId: EmployeePositionId;
  title: string;
  description: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  requiredForPayroll: boolean;
  targetMetricLabel: string;
}

export type EmployeeMissionLogStatus = 'pending_review' | 'approved' | 'rejected';

export interface EmployeeMissionLog {
  id: string;
  userId: string;
  userName: string;
  contractId: string;
  positionId: EmployeePositionId;
  missionId: string;
  missionTitle: string;
  monthKey: string; // YYYY-MM (WAT)
  workDateKey: string; // YYYY-MM-DD (WAT)
  summary: string;
  evidenceUrl?: string;
  status: EmployeeMissionLogStatus;
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
  reviewedAtMs?: number;
}

// ============================================================================
// CONFIDENTIAL EMPLOYEE TEAM CODES, ATTENDANCE, DAILY REPORTS & DISCIPLINE
// ============================================================================

export type EmployeeCodeKind = 'employee' | 'direction';

export interface EmployeeCodeAiAudit {
  signatureValid: boolean;
  riskLevel: 'low' | 'medium' | 'high';
  flags: string[];
  summary: string;
  checkedAt: string;
}

/** Stored strictly in Admin-only vault collection `employeeInviteCodesPrivate`. */
export interface EmployeeInviteCodePrivate {
  codeHash: string;
  codeValue: string;
  codeMasked: string;
  kind: EmployeeCodeKind;
  employeeUid: string;
  employeeName: string;
  employeeMemberId: string;
  contractNumber: string;
  positionId: EmployeePositionId;
  positionTitle: string;
  countryCode: string;
  hmacSignature: string;
  active: boolean;
  usesCount: number;
  confirmedInvestorsCount: number;
  lastAiAudit?: EmployeeCodeAiAudit;
  issuedAtMs: number;
  updatedAtMs: number;
}

/** Public minimal check doc `employeeInviteCodeChecks/{codeHash}` (no PII, no list). */
export interface EmployeeInviteCodeCheck {
  active: boolean;
  kind: EmployeeCodeKind;
  updatedAtMs: number;
}

/** Locked attribution created at registration `employeeCodeAttributions/{userUid}`. */
export interface EmployeeCodeAttribution {
  userUid: string;
  memberId: string;
  codeHash: string;
  codeMasked: string;
  teamOwnerUid: string;
  kind: EmployeeCodeKind;
  createdAtMs: number;
}

/** Materialized team member `employeeTeamMembers/{memberUid}` created ONLY after first investment. */
export interface EmployeeTeamMember {
  memberUid: string;
  memberId: string;
  ownerUid: string;
  codeHash: string;
  displayNameShort: string;
  countryCode: string;
  firstPlanName: string;
  investedAmount: number;
  status: 'active';
  activatedAtMs: number;
}

/** Daily attendance check-in `employeeAttendance/{userId_YYYY-MM-DD}`. */
export interface EmployeeAttendanceRecord {
  id: string;
  userId: string;
  userName: string;
  memberId: string;
  contractId: string;
  positionId: EmployeePositionId;
  workDateKey: string;
  monthKey: string;
  checkInTimeLabel: string;
  status: 'present' | 'late' | 'absent' | 'excused';
  note?: string;
  createdAtMs: number;
}

export interface EmployeeDailyReportAiAudit {
  verdict: 'compliant' | 'needs_review' | 'infraction';
  confidence: number;
  flags: string[];
  recommendedSanction: 'none' | 'warning' | 'salary_hold' | 'suspension';
  summary: string;
  checkedAt: string;
}

export type EmployeeDailyReportStatus = 'pending_review' | 'approved' | 'rejected' | 'infraction';

/** End-of-day employee report with all 3 proof types (`employeeDailyReports`). */
export interface EmployeeDailyReport {
  id: string;
  userId: string;
  userName: string;
  memberId: string;
  contractId: string;
  positionId: EmployeePositionId;
  positionTitle: string;
  workDateKey: string;
  monthKey: string;
  checkedIn: boolean;
  summary: string;
  screenshotDataUrl?: string;
  proofLinks: string[];
  prospectRefs: string[];
  status: EmployeeDailyReportStatus;
  aiAudit?: EmployeeDailyReportAiAudit;
  adminNote?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
  reviewedAtMs?: number;
}

export type DisciplinaryActionType = 'warning' | 'salary_hold' | 'suspension' | 'cleared';

/** Progressive disciplinary record `employeeDisciplinaryRecords`. */
export interface EmployeeDisciplinaryRecord {
  id: string;
  userId: string;
  userName: string;
  contractNumber: string;
  monthKey: string;
  workDateKey: string;
  reason: string;
  sourceType: 'missed_attendance' | 'missed_report' | 'invalid_proof' | 'rule_violation' | 'ai_flag';
  sourceId?: string;
  actionType: DisciplinaryActionType;
  strikeNumber: number;
  aiFlagged: boolean;
  aiRecommendation?: string;
  decidedBy: string;
  active: boolean;
  createdAtMs: number;
}

