import {
  AdminAuditLogEntry,
  DoubleEntryJournalEntry,
  SasPayConfigState,
} from '../../types/enterprise';
import {
  FinancialTransaction,
  InvestmentContract,
  InvestmentPlan,
  ReferralCommission,
  SupportTicket,
  UserProfile,
} from '../../types/kora';

export interface KoraBackendPort {
  readonly engine: 'firestore-client' | 'postgresql-express-api';
  fetchUserProfile(uid: string): Promise<UserProfile | null>;
  fetchContracts(uid: string): Promise<InvestmentContract[]>;
  fetchTransactions(uid: string, limitCount?: number): Promise<FinancialTransaction[]>;
  fetchReferrals(uid: string): Promise<ReferralCommission[]>;
  fetchSupportTickets(uid: string): Promise<SupportTicket[]>;
  postInvestmentSubscription(profile: UserProfile, plan: InvestmentPlan): Promise<string>;
  getDoubleEntryLedger(uid: string): Promise<DoubleEntryJournalEntry[]>;
  getPaymentGatewayState(): SasPayConfigState;
  fetchAdminAuditLogs?(actorUid: string): Promise<AdminAuditLogEntry[]>;
}
