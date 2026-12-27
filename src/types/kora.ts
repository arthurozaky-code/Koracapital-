export type CemacCountryCode = 'CM' | 'GA' | 'CG' | 'TD' | 'CF' | 'GQ';

export type MobileOperatorId = 'orange' | 'mtn' | 'airtel' | 'moov';

export type PlanId = 'starter' | 'essor' | 'horizon' | 'elite' | 'prestige' | 'souverain';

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
  | 'portfolio'
  | 'investments'
  | 'wallet'
  | 'market'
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
  | 'hr_employees'
  | 'group_alerts'
  | 'ledger'
  | 'ambassadors'
  | 'moderation'
  | 'anticheat'
  | 'support';

export type DisplayDensity = 'standard' | 'uhd4k';

export interface CemacCountry {
  code: CemacCountryCode;
  name: string;
  dialCode: string;
  capital: string;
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
  displayName: string;
  email: string;
  countryCode: CemacCountryCode;
  phoneNumber: string;
  preferredOperator: MobileOperatorId;
  referralCode: string;
  referredByUid?: string;
  referredByCode?: string;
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
  status: CommunityProofStatus;
  reportCount: number;
  moderationNote?: string;
  moderatedBy?: string;
  aiAudit?: ProofAiAudit;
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
