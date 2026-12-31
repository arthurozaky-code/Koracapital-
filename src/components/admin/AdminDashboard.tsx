import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  Award,
  Bell,
  Briefcase,
  CalendarOff,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  Flag,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  AMBASSADOR_UNLOCK_QUOTA,
  DEFAULT_EMPLOYEE_POSITIONS,
  formatFCFA,
  getCountryByCode,
  getCurrentMonthKey,
  getDepositBalance,
  getWithdrawBalance,
  MOBILE_OPERATORS,
} from '../../constants/koraData';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase';
import {
  approveDepositRequest,
  moderateCommunityProof,
  payAmbassadorMonthlySalary,
  rejectDepositRequest,
  replySupportTicketAsAdmin,
  resolveSecurityEvent,
  runAiAuditOnProof,
  updateReportStatus,
} from '../../services/adminService';
import {
  AdminAlert,
  AdminTab,
  CommunityProof,
  CommunityProofKind,
  CommunityReport,
  DepositRequest,
  EmployeeContract,
  EmployeePositionConfig,
  EmployeePositionId,
  FinancialTransaction,
  InvestmentContract,
  SecurityEvent,
  StaffGroup,
  StaffGroupApprovalStatus,
  StaffGroupType,
  StaffPayrollRecord,
  SupportTicket,
  TradingDepositRequest,
  TradingFeeLedgerEntry,
  TradingWithdrawalRequest,
  TransactionType,
  UserProfile,
} from '../../types/kora';
import { isLarsonAdmin } from '../../utils/authRoles';
import { apiUrl } from '../../utils/apiUrl';
import { DEFAULT_SASPAY_SETTINGS, fetchSasPayServerConfig } from '../../services/saspayService';
import {
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPayPayoutRecord,
  SasPaySettings,
} from '../../types/enterprise';
import { useAdminPushAutoSync } from '../../hooks/useAdminPushAutoSync';
import { AdminEmployeeReportsSection } from './AdminEmployeeReportsSection';
import { AdminHrGroupsSection } from './AdminHrGroupsSection';
import { AdminProductsSection } from './AdminProductsSection';
import { AdminSasPaySection } from './AdminSasPaySection';
import { AdminSignupAlertsCard } from './AdminSignupAlertsCard';
import { AdminTradingNewsSection } from './AdminTradingNewsSection';
import { AdminVisitorsHolidaysSection } from './AdminVisitorsHolidaysSection';

interface AdminDashboardProps {
  adminEmail: string;
  emailVerified: boolean;
  onSwitchToClientView: () => void;
  onSignOut: () => Promise<void>;
}

const ADMIN_NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Vue globale', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'products', label: 'Catalogue Produits', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
  { id: 'visitors_holidays', label: 'Visites, Missions & Fériés', icon: <CalendarOff className="w-4 h-4 shrink-0" /> },
  { id: 'deposits', label: 'Validation dépôts', icon: <ArrowDownToLine className="w-4 h-4 shrink-0" /> },
  { id: 'trading_admin', label: 'Trading & Actualités IA', icon: <Sparkles className="w-4 h-4 shrink-0" /> },
  { id: 'saspay', label: 'SasPay & Passerelle', icon: <CreditCard className="w-4 h-4 shrink-0" /> },
  { id: 'users', label: 'Utilisateurs & Soldes', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'ambassadors', label: 'Ambassadeurs & Paie', icon: <Award className="w-4 h-4 shrink-0" /> },
  { id: 'hr_employees', label: 'RH & Postes (50)', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
  { id: 'employee_reports', label: 'Rapports, Codes & Discipline', icon: <FileCheck2 className="w-4 h-4 shrink-0" /> },
  { id: 'group_alerts', label: 'Alertes & Groupes', icon: <Bell className="w-4 h-4 shrink-0" /> },
  { id: 'ledger', label: 'Opérations globales', icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
  { id: 'moderation', label: 'Modération Communauté', icon: <ImageIcon className="w-4 h-4 shrink-0" /> },
  { id: 'anticheat', label: 'Anti-triche & Signalements', icon: <AlertTriangle className="w-4 h-4 shrink-0" /> },
  { id: 'support', label: 'Support clients', icon: <MessageSquare className="w-4 h-4 shrink-0" /> },
];

const TX_LABELS: Record<TransactionType, string> = {
  deposit: 'Dépôt validé',
  withdrawal: 'Retrait',
  daily_gain: 'Gain 24h',
  investment: 'Souscription',
  referral_bonus: 'Parrainage',
  staff_salary: 'Salaire Ambassadeur',
};

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function verdictStyle(verdict?: string): { label: string; cls: string } {
  if (verdict === 'coherent') return { label: 'Cohérent', cls: 'text-emerald-700' };
  if (verdict === 'suspicious') return { label: 'Suspect', cls: 'text-rose-700' };
  return { label: 'À vérifier', cls: 'text-amber-800' };
}

export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => {
  if (!isLarsonAdmin(props.adminEmail, props.emailVerified)) {
    return null;
  }
  return <AdminDashboardInner {...props} />;
};

const AdminDashboardInner: React.FC<AdminDashboardProps> = ({
  adminEmail,
  onSwitchToClientView,
  onSignOut,
}) => {
  useAdminPushAutoSync(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [downloadingDoc, setDownloadingDoc] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleDownloadDocumentation = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) {
      setToast({ type: 'error', text: 'Session administrateur expirée. Reconnectez-vous.' });
      return;
    }
    setDownloadingDoc(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch(apiUrl('/api/admin/documentation/download'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Erreur HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'KoraCapital_Documentation_Complete.md';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast({ type: 'success', text: 'Documentation complète téléchargée.' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de télécharger le dossier.',
      });
    } finally {
      setDownloadingDoc(false);
    }
  }, []);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositRequest[]>([]);
  const [contracts, setContracts] = useState<InvestmentContract[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [staffGroups, setStaffGroups] = useState<StaffGroup[]>([]);
  const [staffPayroll, setStaffPayroll] = useState<StaffPayrollRecord[]>([]);
  const [employeePositions, setEmployeePositions] = useState<EmployeePositionConfig[]>(
    DEFAULT_EMPLOYEE_POSITIONS
  );
  const [employeeContracts, setEmployeeContracts] = useState<EmployeeContract[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminAlert[]>([]);
  const [saspayConfig, setSaspayConfig] = useState<SasPayConfigState>({
    isConfigured: false,
    environment: 'unconfigured',
    supportedCountries: ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'],
  });
  const [saspaySettings, setSaspaySettings] = useState<SasPaySettings>(DEFAULT_SASPAY_SETTINGS);
  const [saspayPayments, setSaspayPayments] = useState<SasPayPaymentRecord[]>([]);
  const [saspayPayouts, setSaspayPayouts] = useState<SasPayPayoutRecord[]>([]);
  const [proofs, setProofs] = useState<CommunityProof[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [tradingDeposits, setTradingDeposits] = useState<TradingDepositRequest[]>([]);
  const [tradingWithdrawals, setTradingWithdrawals] = useState<TradingWithdrawalRequest[]>([]);
  const [tradingFeeLedger, setTradingFeeLedger] = useState<TradingFeeLedgerEntry[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');
  const [depositFilter, setDepositFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [depositNotes, setDepositNotes] = useState<Record<string, string>>({});
  const [proofFilter, setProofFilter] = useState<'pending_review' | 'approved' | 'rejected' | 'all'>('pending_review');
  const [proofKindFilter, setProofKindFilter] = useState<'all' | CommunityProofKind>('all');

  const [previewImage, setPreviewImage] = useState<{ title: string; subtitle: string; url: string } | null>(null);
  const [moderationNotes, setModerationNotes] = useState<Record<string, string>>({});
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<number | null>(null);

  const currentMonthKey = getCurrentMonthKey();

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const mapDepositDoc = (id: string, data: Record<string, any>): DepositRequest => ({
    id,
    userId: String(data.userId),
    userName: String(data.userName),
    countryCode: data.countryCode,
    operator: data.operator,
    phoneNumber: String(data.phoneNumber),
    amount: Number(data.amount),
    targetPlanId: data.targetPlanId ? data.targetPlanId : undefined,
    paymentReference: String(data.paymentReference),
    proofImageDataUrl: data.proofImageDataUrl ? String(data.proofImageDataUrl) : undefined,
    status: data.status,
    adminNote: data.adminNote ? String(data.adminNote) : undefined,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
    reviewedAtMs: data.reviewedAt ? toMillis(data.reviewedAt) : undefined,
  });

  const mapAlertDoc = (id: string, data: Record<string, any>): AdminAlert => ({
    id,
    alertType: data.alertType,
    severity: data.severity,
    userId: String(data.userId),
    userName: String(data.userName),
    targetId: String(data.targetId),
    title: String(data.title),
    message: String(data.message),
    read: Boolean(data.read),
    resolvedBy: data.resolvedBy ? String(data.resolvedBy) : undefined,
    createdAtMs: toMillis(data.createdAt),
    resolvedAtMs: data.resolvedAt ? toMillis(data.resolvedAt) : undefined,
  });

  const mapSecurityEventDoc = (id: string, data: Record<string, any>): SecurityEvent => ({
    id,
    userId: String(data.userId),
    userDisplayName: data.userDisplayName ? String(data.userDisplayName) : undefined,
    eventType: data.eventType,
    severity: data.severity,
    summary: String(data.summary),
    resolved: Boolean(data.resolved),
    resolutionNote: data.resolutionNote ? String(data.resolutionNote) : undefined,
    resolvedBy: data.resolvedBy ? String(data.resolvedBy) : undefined,
    createdAtMs: toMillis(data.createdAt),
    resolvedAtMs: data.resolvedAt ? toMillis(data.resolvedAt) : undefined,
  });

  // Bounded on-demand refresh across all admin collections (avoids 19 simultaneous real-time streams)
  const refreshAdminData = useCallback(async () => {
    setRefreshing(true);
    let failedCount = 0;
    const reportRefreshError = (reason: unknown, path: string) => {
      failedCount += 1;
      try {
        handleFirestoreError(reason, OperationType.LIST, path);
      } catch {
        // Logged by handleFirestoreError; continue hydrating remaining collections.
      }
    };

    try {
      const results = await Promise.allSettled([
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'depositRequests'), limit(200))),
        getDocs(query(collection(db, 'investments'), limit(300))),
        getDocs(query(collection(db, 'transactions'), limit(400))),
        getDocs(query(collection(db, 'staffGroups'), limit(150))),
        getDocs(query(collection(db, 'staffPayroll'), limit(200))),
        getDocs(query(collection(db, 'employeePositions'), limit(10))),
        getDocs(query(collection(db, 'employeeContracts'), limit(100))),
        getDocs(query(collection(db, 'adminAlerts'), limit(100))),
        getDocs(query(collection(db, 'communityProofs'), limit(120))),
        getDocs(query(collection(db, 'communityReports'), limit(150))),
        getDocs(query(collection(db, 'securityEvents'), limit(150))),
        getDocs(query(collection(db, 'supportTickets'), limit(150))),
        getDoc(doc(db, 'saspaySettings', 'global')),
        getDocs(query(collection(db, 'saspayPayments'), limit(150))),
        getDocs(query(collection(db, 'saspayPayouts'), limit(150))),
        getDocs(query(collection(db, 'tradingDeposits'), limit(150))),
        getDocs(query(collection(db, 'tradingWithdrawals'), limit(150))),
        getDocs(query(collection(db, 'tradingFeeLedger'), limit(200))),
        fetchSasPayServerConfig(),
      ]);

      const [
        usersRes,
        depositsRes,
        invRes,
        txRes,
        groupsRes,
        payrollRes,
        posRes,
        empContractsRes,
        alertsRes,
        proofsRes,
        reportsRes,
        eventsRes,
        ticketsRes,
        sasSettingsRes,
        sasPayRes,
        sasPayoutsRes,
        trDepRes,
        trWdrRes,
        trFeesRes,
        sasCfgRes,
      ] = results;

      if (usersRes.status === 'fulfilled') {
        setUsers(usersRes.value.docs.map((d) => d.data() as UserProfile));
      } else {
        reportRefreshError(usersRes.reason, 'users');
      }

      if (depositsRes.status === 'fulfilled') {
        const list = depositsRes.value.docs
          .map((d) => mapDepositDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setDepositRequests(list);
      } else {
        reportRefreshError(depositsRes.reason, 'depositRequests');
      }

      if (invRes.status === 'fulfilled') {
        setContracts(
          invRes.value.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              planId: data.planId,
              planName: String(data.planName),
              sector: String(data.sector),
              amount: Number(data.amount),
              dailyGain: Number(data.dailyGain),
              durationDays: Number(data.durationDays),
              daysCredited: Number(data.daysCredited),
              totalReturnExpected: Number(data.totalReturnExpected),
              status: data.status,
              startedAtMs: toMillis(data.startedAt),
              lastCreditedAtMs: toMillis(data.lastCreditedAt),
              nextCreditAtMs: toMillis(data.nextCreditAt),
            };
          })
        );
      } else {
        reportRefreshError(invRes.reason, 'investments');
      }

      if (txRes.status === 'fulfilled') {
        const list = txRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              type: data.type as TransactionType,
              amountGross: Number(data.amountGross),
              feeAmount: Number(data.feeAmount),
              amountNet: Number(data.amountNet),
              operator: data.operator ? String(data.operator) : undefined,
              phoneNumber: data.phoneNumber ? String(data.phoneNumber) : undefined,
              reference: String(data.reference),
              status: data.status,
              description: String(data.description),
              relatedLevel: data.relatedLevel ? Number(data.relatedLevel) : undefined,
              createdAtMs: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTransactions(list);
      } else {
        reportRefreshError(txRes.reason, 'transactions');
      }

      if (groupsRes.status === 'fulfilled') {
        setStaffGroups(
          groupsRes.value.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerUid: String(data.ownerUid),
              ownerName: String(data.ownerName),
              name: String(data.name),
              platform: data.platform,
              inviteUrl: String(data.inviteUrl),
              memberCountEstimate: Number(data.memberCountEstimate || 0),
              groupType: data.groupType as StaffGroupType | undefined,
              approvalStatus: data.approvalStatus as StaffGroupApprovalStatus | undefined,
              assignedGroupNumber: data.assignedGroupNumber
                ? String(data.assignedGroupNumber)
                : undefined,
              adminNote: data.adminNote ? String(data.adminNote) : undefined,
              reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
              reviewedAtMs: data.reviewedAt ? toMillis(data.reviewedAt) : undefined,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
        );
      }

      if (payrollRes.status === 'fulfilled') {
        setStaffPayroll(
          payrollRes.value.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              staffUid: String(data.staffUid),
              staffName: String(data.staffName),
              monthKey: String(data.monthKey),
              amount: Number(data.amount),
              positionId: data.positionId as EmployeePositionId | undefined,
              positionTitle: data.positionTitle ? String(data.positionTitle) : undefined,
              proofId: data.proofId ? String(data.proofId) : undefined,
              status: data.status,
              paidBy: String(data.paidBy),
              createdAtMs: toMillis(data.createdAt),
            };
          })
        );
      }

      if (posRes.status === 'fulfilled') {
        const snap = posRes.value;
        if (snap.empty) {
          setEmployeePositions(DEFAULT_EMPLOYEE_POSITIONS);
        } else {
          const byId = new Map<string, EmployeePositionConfig>();
          DEFAULT_EMPLOYEE_POSITIONS.forEach((p) => byId.set(p.id, p));
          snap.docs.forEach((d) => {
            const data = d.data();
            const posId = (data.id || d.id) as EmployeePositionId;
            const fallback = byId.get(posId);
            if (!fallback) return;
            byId.set(posId, {
              ...fallback,
              title: data.title ? String(data.title) : fallback.title,
              description: data.description ? String(data.description) : fallback.description,
              rank: (Number(data.rank) || fallback.rank) as 1 | 2 | 3 | 4,
              monthlySalaryFcfa: Number(data.monthlySalaryFcfa) || fallback.monthlySalaryFcfa,
              maxSeats: Number(data.maxSeats) || fallback.maxSeats,
              employmentMode: 'full_time',
              capitalTargetFcfa: Number(data.capitalTargetFcfa) || fallback.capitalTargetFcfa,
              profitTargetFcfa: Number(data.profitTargetFcfa) || fallback.profitTargetFcfa,
              minActiveInvestors: Number(data.minActiveInvestors) || fallback.minActiveInvestors,
              aiProposal: data.aiProposal
                ? {
                    capitalTargetFcfa: Number(data.aiProposal.capitalTargetFcfa || 0),
                    profitTargetFcfa: Number(data.aiProposal.profitTargetFcfa || 0),
                    minActiveInvestors: Number(data.aiProposal.minActiveInvestors || 0),
                    rationale: String(data.aiProposal.rationale || ''),
                    suggestedAt: String(data.aiProposal.suggestedAt || ''),
                  }
                : undefined,
              authorizedBy: data.authorizedBy ? String(data.authorizedBy) : undefined,
              authorizedAtMs: data.authorizedAt ? toMillis(data.authorizedAt) : undefined,
              updatedAtMs: data.updatedAt ? toMillis(data.updatedAt) : fallback.updatedAtMs,
            });
          });
          setEmployeePositions(Array.from(byId.values()).sort((a, b) => a.rank - b.rank));
        }
      }

      if (empContractsRes.status === 'fulfilled') {
        const list: EmployeeContract[] = empContractsRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              userName: String(data.userName),
              userEmail: String(data.userEmail),
              positionId: data.positionId as EmployeePositionId,
              positionTitle: String(data.positionTitle),
              monthlySalaryFcfa: Number(data.monthlySalaryFcfa || 0),
              contractNumber: String(data.contractNumber || ''),
              origin: data.origin,
              status: data.status,
              fullTimeCommitment: Boolean(data.fullTimeCommitment),
              termsAccepted: Boolean(data.termsAccepted),
              termsAcceptedAtMs: data.termsAcceptedAt ? toMillis(data.termsAcceptedAt) : undefined,
              capitalTargetFcfa: Number(data.capitalTargetFcfa || 0),
              profitTargetFcfa: Number(data.profitTargetFcfa || 0),
              minActiveInvestors: Number(data.minActiveInvestors || 0),
              currentCapitalFcfa: Number(data.currentCapitalFcfa || 0),
              currentProfitFcfa: Number(data.currentProfitFcfa || 0),
              approvedBy: data.approvedBy ? String(data.approvedBy) : undefined,
              approvedAtMs: data.approvedAt ? toMillis(data.approvedAt) : undefined,
              adminNote: data.adminNote ? String(data.adminNote) : undefined,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setEmployeeContracts(list);
      }

      if (alertsRes.status === 'fulfilled') {
        const list = alertsRes.value.docs
          .map((d) => mapAlertDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAdminAlerts(list);
      }

      if (proofsRes.status === 'fulfilled') {
        const list = proofsRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              displayNameShort: String(data.displayNameShort),
              countryCode: data.countryCode,
              operator: data.operator,
              maskedPhone: String(data.maskedPhone),
              proofKind: (data.proofKind as CommunityProofKind) || 'withdrawal',
              transactionId: String(data.transactionId),
              contractId: data.contractId ? String(data.contractId) : undefined,
              planName: data.planName ? String(data.planName) : undefined,
              reference: String(data.reference),
              amountNet: Number(data.amountNet),
              imageDataUrl: String(data.imageDataUrl),
              imageSha256: String(data.imageSha256),
              caption: data.caption ? String(data.caption) : undefined,
              testimonialQuote: data.testimonialQuote ? String(data.testimonialQuote) : undefined,
              status: data.status,
              reportCount: Number(data.reportCount || 0),
              moderationNote: data.moderationNote ? String(data.moderationNote) : undefined,
              moderatedBy: data.moderatedBy ? String(data.moderatedBy) : undefined,
              aiAudit: data.aiAudit,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setProofs(list);
      } else {
        reportRefreshError(proofsRes.reason, 'communityProofs');
      }

      if (reportsRes.status === 'fulfilled') {
        const list = reportsRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              proofId: String(data.proofId),
              reporterUid: String(data.reporterUid),
              reason: data.reason,
              details: data.details ? String(data.details) : undefined,
              status: data.status,
              createdAtMs: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReports(list);
      } else {
        reportRefreshError(reportsRes.reason, 'communityReports');
      }

      if (eventsRes.status === 'fulfilled') {
        const list = eventsRes.value.docs
          .map((d) => mapSecurityEventDoc(d.id, d.data()))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSecurityEvents(list);
      } else {
        reportRefreshError(eventsRes.reason, 'securityEvents');
      }

      if (ticketsRes.status === 'fulfilled') {
        const list = ticketsRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              userName: String(data.userName),
              countryCode: data.countryCode,
              subject: String(data.subject),
              category: data.category,
              message: String(data.message),
              status: data.status,
              replyText: data.replyText ? String(data.replyText) : undefined,
              createdAtMs: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTickets(list);
      } else {
        reportRefreshError(ticketsRes.reason, 'supportTickets');
      }

      if (sasSettingsRes.status === 'fulfilled') {
        const snap = sasSettingsRes.value;
        if (!snap.exists()) {
          setSaspaySettings(DEFAULT_SASPAY_SETTINGS);
        } else {
          const d = snap.data();
          setSaspaySettings({
            feeChargeMode: d.feeChargeMode === 'ADD_ON' ? 'ADD_ON' : 'DEDUCTED',
            payoutMode: d.payoutMode === 'auto_payout' ? 'auto_payout' : 'manual_approval',
            manualDepositFallback: d.manualDepositFallback !== false,
            updatedBy: d.updatedBy ? String(d.updatedBy) : undefined,
            updatedAtMs: d.updatedAt ? toMillis(d.updatedAt) : 0,
          });
        }
      }

      if (sasPayRes.status === 'fulfilled') {
        const list: SasPayPaymentRecord[] = sasPayRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              paymentId: String(data.paymentId || d.id),
              flowType: (data.flowType === 'checkout' ? 'checkout' : 'softpay') as
                | 'checkout'
                | 'softpay',
              userId: String(data.userId),
              userName: data.userName ? String(data.userName) : undefined,
              idempotencyKey: String(data.idempotencyKey || ''),
              amount: String(data.amount || '0.00'),
              charged: data.charged ? String(data.charged) : undefined,
              netAmount: data.netAmount ? String(data.netAmount) : undefined,
              feeChargeMode: (data.feeChargeMode === 'ADD_ON' ? 'ADD_ON' : 'DEDUCTED') as
                | 'ADD_ON'
                | 'DEDUCTED',
              currency: String(data.currency || 'XAF'),
              country: String(data.country || 'CM'),
              network: data.network ? String(data.network) : undefined,
              phone: data.phone ? String(data.phone) : undefined,
              checkoutUrl: data.checkoutUrl ? String(data.checkoutUrl) : undefined,
              status: data.status || 'PENDING',
              credited: Boolean(data.credited),
              creditedBy: data.creditedBy ? String(data.creditedBy) : undefined,
              creditedAtMs: data.creditedAt ? toMillis(data.creditedAt) : undefined,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSaspayPayments(list);
      }

      if (sasPayoutsRes.status === 'fulfilled') {
        const list: SasPayPayoutRecord[] = sasPayoutsRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              payoutId: String(data.payoutId || d.id),
              userId: String(data.userId),
              userName: data.userName ? String(data.userName) : undefined,
              withdrawalTxId: data.withdrawalTxId ? String(data.withdrawalTxId) : undefined,
              idempotencyKey: String(data.idempotencyKey || ''),
              amount: String(data.amount || '0.00'),
              charged: data.charged ? String(data.charged) : undefined,
              netAmount: data.netAmount ? String(data.netAmount) : undefined,
              currency: String(data.currency || 'XAF'),
              country: String(data.country || 'CM'),
              method: String(data.method || ''),
              recipientMsisdn: String(data.recipientMsisdn || ''),
              status: data.status || 'PENDING',
              errorCode: data.errorCode ? String(data.errorCode) : undefined,
              triggeredBy: String(data.triggeredBy || ''),
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSaspayPayouts(list);
      }

      if (trDepRes.status === 'fulfilled') {
        const list: TradingDepositRequest[] = trDepRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              userName: String(data.userName || ''),
              countryCode: data.countryCode,
              operator: data.operator,
              phoneNumber: String(data.phoneNumber || ''),
              channel: (data.channel === 'online' ? 'online' : 'manual') as 'online' | 'manual',
              amount: Number(data.amount ?? 0),
              feeAmount: Number(data.feeAmount ?? 0),
              netAmount: Number(data.netAmount ?? 0),
              paymentReference: String(data.paymentReference || ''),
              proofImageDataUrl: data.proofImageDataUrl
                ? String(data.proofImageDataUrl)
                : undefined,
              status: data.status,
              adminNote: data.adminNote ? String(data.adminNote) : undefined,
              reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTradingDeposits(list);
      }

      if (trWdrRes.status === 'fulfilled') {
        const list: TradingWithdrawalRequest[] = trWdrRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              userName: String(data.userName || ''),
              countryCode: data.countryCode,
              operator: data.operator,
              phoneNumber: String(data.phoneNumber || ''),
              amountGross: Number(data.amountGross ?? 0),
              feeAmount: Number(data.feeAmount ?? 0),
              amountNet: Number(data.amountNet ?? 0),
              reference: String(data.reference || ''),
              status: data.status,
              adminNote: data.adminNote ? String(data.adminNote) : undefined,
              reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
              createdAtMs: toMillis(data.createdAt),
              updatedAtMs: toMillis(data.updatedAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTradingWithdrawals(list);
      }

      if (trFeesRes.status === 'fulfilled') {
        const list: TradingFeeLedgerEntry[] = trFeesRes.value.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              feeType: data.feeType,
              userId: String(data.userId),
              userName: String(data.userName || ''),
              sourceId: String(data.sourceId || ''),
              baseAmountFcfa: Number(data.baseAmountFcfa ?? 0),
              feeAmountFcfa: Number(data.feeAmountFcfa ?? 0),
              description: String(data.description || ''),
              createdAtMs: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTradingFeeLedger(list);
      }

      if (sasCfgRes.status === 'fulfilled') {
        setSaspayConfig(sasCfgRes.value);
      }

      setLastRefreshedAt(Date.now());
      if (failedCount > 0) {
        notify(
          'error',
          `${failedCount} collection(s) n’ont pas pu être actualisées. Les autres données restent disponibles.`
        );
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshAdminData();

    // Keep ONLY 3 targeted live queues for urgent operational notifications
    const unsubPendingDeposits = onSnapshot(
      query(collection(db, 'depositRequests'), where('status', '==', 'pending'), limit(60)),
      (snap) => {
        const livePending = snap.docs.map((d) => mapDepositDoc(d.id, d.data()));
        setDepositRequests((prev) => {
          const nonPending = prev.filter((item) => item.status !== 'pending');
          return [...livePending, ...nonPending].sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'depositRequests')
    );

    const unsubUnreadAlerts = onSnapshot(
      query(collection(db, 'adminAlerts'), where('read', '==', false), limit(50)),
      (snap) => {
        const liveUnread = snap.docs.map((d) => mapAlertDoc(d.id, d.data()));
        setAdminAlerts((prev) => {
          const readItems = prev.filter((item) => item.read);
          return [...liveUnread, ...readItems].sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
      },
      () => {}
    );

    const unsubOpenEvents = onSnapshot(
      query(collection(db, 'securityEvents'), where('resolved', '==', false), limit(50)),
      (snap) => {
        const liveOpen = snap.docs.map((d) => mapSecurityEventDoc(d.id, d.data()));
        setSecurityEvents((prev) => {
          const resolvedItems = prev.filter((item) => item.resolved);
          return [...liveOpen, ...resolvedItems].sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'securityEvents')
    );

    return () => {
      unsubPendingDeposits();
      unsubUnreadAlerts();
      unsubOpenEvents();
    };
  }, [refreshAdminData]);

  const ambassadors = useMemo(
    () =>
      users.filter(
        (u) => u.isAmbassador || Number(u.investedReferralsCount ?? 0) >= AMBASSADOR_UNLOCK_QUOTA
      ),
    [users]
  );

  const kpis = useMemo(() => {
    const totalDepositBalances = users.reduce((s, u) => s + getDepositBalance(u), 0);
    const totalWithdrawBalances = users.reduce((s, u) => s + getWithdrawBalance(u), 0);
    const totalDeposited = transactions
      .filter((t) => t.type === 'deposit' && t.status === 'completed')
      .reduce((s, t) => s + t.amountGross, 0);
    const totalWithdrawnNet = transactions
      .filter((t) => t.type === 'withdrawal')
      .reduce((s, t) => s + t.amountNet, 0);
    const totalWithdrawalFees = transactions
      .filter((t) => t.type === 'withdrawal')
      .reduce((s, t) => s + t.feeAmount, 0);
    const totalStaffPaid = transactions
      .filter((t) => t.type === 'staff_salary')
      .reduce((s, t) => s + t.amountNet, 0);
    const activeContracts = contracts.filter((c) => c.status === 'active');
    const activeCapital = activeContracts.reduce((s, c) => s + c.amount, 0);
    const dailyPayoutCommitment = activeContracts.reduce((s, c) => s + c.dailyGain, 0);
    const pendingDepositsList = depositRequests.filter((d) => d.status === 'pending');
    const pendingDepositsSum = pendingDepositsList.reduce((s, d) => s + d.amount, 0);
    const pendingProofs = proofs.filter((p) => p.status === 'pending_review').length;
    const openReports = reports.filter((r) => r.status === 'open').length;
    const openEvents = securityEvents.filter((e) => !e.resolved).length;
    const openTickets = tickets.filter((t) => t.status === 'open').length;
    const unreadAlertsCount = adminAlerts.filter((a) => !a.read).length;
    const pendingGroupsCount = staffGroups.filter(
      (g) => g.approvalStatus === 'pending_admin_approval'
    ).length;
    const pendingContractsCount = employeeContracts.filter(
      (c) => c.status === 'pending_approval'
    ).length;
    const monthlyPayrollLiability = ambassadors.length * AMBASSADOR_MONTHLY_SALARY_FCFA;

    return {
      totalDepositBalances,
      totalWithdrawBalances,
      totalDeposited,
      totalWithdrawnNet,
      totalWithdrawalFees,
      totalStaffPaid,
      activeCapital,
      dailyPayoutCommitment,
      pendingDepositsCount: pendingDepositsList.length,
      pendingDepositsSum,
      pendingProofs,
      openReports,
      openEvents,
      openTickets,
      unreadAlertsCount,
      pendingGroupsCount,
      pendingContractsCount,
      monthlyPayrollLiability,
    };
  }, [
    users,
    depositRequests,
    transactions,
    contracts,
    proofs,
    reports,
    securityEvents,
    tickets,
    ambassadors.length,
    adminAlerts,
    staffGroups,
    employeeContracts,
  ]);

  const userMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const filteredDeposits = useMemo(() => {
    if (depositFilter === 'all') return depositRequests;
    return depositRequests.filter((d) => d.status === depositFilter);
  }, [depositRequests, depositFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phoneNumber.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredTxs = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txFilter !== 'all' && t.type !== txFilter) return false;
      if (!q) return true;
      return (
        t.reference.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (userMap.get(t.userId)?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, txSearch, userMap]);

  const filteredProofs = useMemo(() => {
    return proofs.filter((p) => {
      if (proofFilter !== 'all' && p.status !== proofFilter) return false;
      if (proofKindFilter !== 'all' && (p.proofKind || 'withdrawal') !== proofKindFilter) return false;
      return true;
    });
  }, [proofs, proofFilter, proofKindFilter]);

  const handleApproveDeposit = async (req: DepositRequest) => {
    setBusyId(req.id);
    try {
      const { bonusApplied } = await approveDepositRequest({
        request: req,
        adminEmail,
        adminNote: depositNotes[req.id] || 'Dépôt vérifié et crédité',
      });
      notify(
        'success',
        bonusApplied > 0
          ? `Dépôt de ${formatFCFA(req.amount)} + bonus bienvenue ${formatFCFA(bonusApplied)} verrouillé crédités sur le Portefeuille Dépôt de ${req.userName}.`
          : `Dépôt de ${formatFCFA(req.amount)} crédité sur le Portefeuille Dépôt de ${req.userName}.`
      );
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur lors de l’approbation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectDeposit = async (reqId: string) => {
    setBusyId(reqId);
    try {
      await rejectDepositRequest({
        requestId: reqId,
        adminEmail,
        adminNote: depositNotes[reqId] || 'Référence de paiement non confirmée',
      });
      notify('success', 'Demande de dépôt refusée.');
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur lors du refus.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayAmbassador = async (staff: UserProfile, latestProofId?: string) => {
    setBusyId(staff.uid);
    try {
      await payAmbassadorMonthlySalary({
        staffUid: staff.uid,
        staffName: staff.displayName,
        monthKey: currentMonthKey,
        proofId: latestProofId,
        adminEmail,
      });
      notify(
        'success',
        `Salaire mensuel de ${formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} (${currentMonthKey}) versé à ${staff.displayName}.`
      );
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur lors du versement.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunAiAudit = async (proof: CommunityProof) => {
    setBusyId(`ai_${proof.id}`);
    try {
      const audit = await runAiAuditOnProof(proof);
      notify('success', `Pré-analyse IA terminée : ${verdictStyle(audit.verdict).label} (${audit.confidence} %).`);
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Analyse IA indisponible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerate = async (proofId: string, status: 'approved' | 'rejected') => {
    setBusyId(proofId);
    const targetProof = proofs.find((item) => item.id === proofId);
    try {
      await moderateCommunityProof({
        proofId,
        status,
        moderationNote: moderationNotes[proofId] || '',
        adminEmail,
        proof: targetProof,
      });
      notify(
        'success',
        status === 'approved'
          ? 'Preuve approuvée et publiée pour les membres et les invités.'
          : 'Preuve refusée et retirée du fil public.'
      );
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur de modération.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveEvent = async (eventId: string, resolved: boolean) => {
    setBusyId(eventId);
    try {
      await resolveSecurityEvent({
        eventId,
        resolved,
        resolutionNote: resolved ? 'Vérifié par Larson' : '',
        adminEmail,
      });
      notify('success', resolved ? 'Alerte marquée comme traitée.' : 'Alerte réouverte.');
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportUpdate = async (reportId: string, status: 'reviewed' | 'dismissed') => {
    setBusyId(reportId);
    try {
      await updateReportStatus(reportId, status);
      notify('success', 'Statut du signalement mis à jour.');
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const replyText = ticketReplies[ticketId] || '';
    if (replyText.trim().length < 3) {
      notify('error', 'Veuillez saisir une réponse (3 caractères minimum).');
      return;
    }
    setBusyId(ticketId);
    try {
      await replySupportTicketAsAdmin({
        ticketId,
        replyText,
        status: 'answered',
      });
      setTicketReplies((prev) => ({ ...prev, [ticketId]: '' }));
      notify('success', 'Réponse officielle enregistrée.');
      void refreshAdminData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erreur lors de la réponse.');
    } finally {
      setBusyId(null);
    }
  };

  const navContent = (closeOnPick: boolean) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Menu administration">
      {ADMIN_NAV_ITEMS.map((item) => {
        const active = activeTab === item.id;
        const badgeCount =
          item.id === 'deposits'
            ? kpis.pendingDepositsCount
            : item.id === 'moderation'
            ? kpis.pendingProofs
            : item.id === 'anticheat'
            ? kpis.openEvents + kpis.openReports
            : item.id === 'saspay'
            ? saspayPayments.filter((p) => p.status === 'SUCCESS' && !p.credited).length
            : item.id === 'hr_employees'
            ? kpis.pendingContractsCount
            : item.id === 'group_alerts'
            ? kpis.unreadAlertsCount + kpis.pendingGroupsCount
            : item.id === 'support'
            ? kpis.openTickets
            : 0;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveTab(item.id);
              if (closeOnPick) setMobileOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[#1E40AF] text-white'
                : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.icon}
              <span className="truncate">{item.label}</span>
            </span>
            {badgeCount > 0 && (
              <span
                className={`text-[11px] font-mono font-bold tabular-nums ${
                  active ? 'text-white' : 'text-[#1E40AF]'
                }`}
              >
                {badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex">
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:shrink-0 bg-[#FFFFFF] border-r border-[#E2E8F0] sticky top-0 h-[100dvh]">
        <div className="px-5 py-5 border-b border-[#E2E8F0]">
          <p className="text-lg font-extrabold tracking-tight text-[#0F172A] font-display">
            Kora<span className="text-[#1E40AF]">Capital</span>
          </p>
          <p className="text-[11px] text-[#475569] mt-0.5">Direction · Larson</p>
        </div>

        {navContent(false)}

        <div className="p-3.5 border-t border-[#E2E8F0] space-y-2">
          <button
            type="button"
            onClick={onSwitchToClientView}
            className="w-full py-2.5 px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#1E293B] cursor-pointer"
          >
            Basculer vers l’espace client
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#475569] hover:text-rose-700 hover:border-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#0F172A]/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#FFFFFF] border-r border-[#E2E8F0] h-full flex flex-col z-10">
            <div className="px-4 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <span className="text-base font-extrabold text-[#0F172A] font-display">
                Kora<span className="text-[#1E40AF]">Capital</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {navContent(true)}
            <div className="p-3.5 border-t border-[#E2E8F0] space-y-2">
              <button
                type="button"
                onClick={onSwitchToClientView}
                className="w-full py-2.5 px-3 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-[#1E293B] cursor-pointer"
              >
                Espace client
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full py-2 px-3 rounded-xl border border-[#E2E8F0] text-xs text-rose-700 cursor-pointer"
              >
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[#F8FAFC]/95 backdrop-blur-md border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#E2E8F0] text-[#1E293B] cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] truncate font-display">
                {ADMIN_NAV_ITEMS.find((i) => i.id === activeTab)?.label}
              </h1>
              <p className="text-[11px] text-[#64748B] truncate">
                Session administrateur · {adminEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAdminData()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#1E293B] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title={
                lastRefreshedAt
                  ? `Dernière actualisation : ${new Date(lastRefreshedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Actualiser les données'
              }
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{refreshing ? 'Actualisation…' : 'Actualiser'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadDocumentation()}
              disabled={downloadingDoc}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#1E293B] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Télécharger la documentation complète (KoraCapital_Documentation_Complete.md)"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{downloadingDoc ? 'Téléchargement…' : 'Docs (.md)'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToClientView}
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl border border-[#BFDBFE] text-[#1E40AF] text-xs font-semibold hover:bg-[#EFF6FF] cursor-pointer whitespace-nowrap"
            >
              Voir l’espace client
            </button>
          </div>
        </header>

        {toast && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-[1600px] w-full mx-auto">
            <div
              className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <span>{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto space-y-6">
          {/* OVERVIEW — Simplified Shopify × Private Bank Hybrid */}
          {activeTab === 'overview' && (
            <div className="rounded-2xl bg-[#F8FAFC] text-[#0F172A] p-5 sm:p-7 space-y-6 border border-[#E2E8F0]">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#1E40AF]">
                    Tableau de bord exécutif
                  </p>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] font-display mt-1">
                    Bonjour Larson — Vue essentielle
                  </h2>
                </div>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  Période : {currentMonthKey} · Trésorerie retenues : {formatFCFA(kpis.totalWithdrawalFees)}
                </p>
              </div>

              {/* 4 Clean KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-1.5">
                  <p className="text-xs font-medium text-slate-500">Volume dépôts vérifiés</p>
                  <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
                    {formatFCFA(kpis.totalDeposited)}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Capital actif : {formatFCFA(kpis.activeCapital)}
                  </p>
                </div>

                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-1.5">
                  <p className="text-xs font-medium text-slate-500">Membres inscrits</p>
                  <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
                    {users.length}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Ambassadeurs : {ambassadors.length}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('deposits')}
                  className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#BFDBFE] p-5 space-y-1.5 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-500">Dépôts en attente</p>
                  <p className="text-2xl font-extrabold text-[#1E40AF] font-mono tabular-nums">
                    {kpis.pendingDepositsCount}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {formatFCFA(kpis.pendingDepositsSum)} à vérifier
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('moderation')}
                  className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#BFDBFE] p-5 space-y-1.5 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-medium text-slate-500">Preuves &amp; retraits à valider</p>
                  <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
                    {kpis.pendingProofs}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {kpis.openTickets} ticket(s) · {kpis.openEvents + kpis.openReports} signalement(s)
                  </p>
                </button>
              </div>

              {/* 4 Quick Actions */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('deposits')}
                  className="flex items-center gap-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] px-4 py-3 text-left text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <ArrowDownToLine className="w-4 h-4 text-[#1E40AF] shrink-0" />
                  <span>Valider les dépôts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('products')}
                  className="flex items-center gap-2.5 rounded-xl bg-white hover:border-[#BFDBFE] border border-slate-200 px-4 py-3 text-left text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer"
                >
                  <Briefcase className="w-4 h-4 text-[#1E40AF] shrink-0" />
                  <span>Catalogue produits</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('moderation')}
                  className="flex items-center gap-2.5 rounded-xl bg-white hover:border-[#BFDBFE] border border-slate-200 px-4 py-3 text-left text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer"
                >
                  <FileCheck2 className="w-4 h-4 text-[#1E40AF] shrink-0" />
                  <span>Modérer les preuves</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadDocumentation()}
                  disabled={downloadingDoc}
                  className="flex items-center gap-2.5 rounded-xl bg-white hover:border-[#BFDBFE] border border-slate-200 px-4 py-3 text-left text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-[#0F172A] shrink-0" />
                  <span>{downloadingDoc ? 'Téléchargement…' : 'Télécharger docs (.md)'}</span>
                </button>
              </div>

              {/* Clean Chronological Activity Feed */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-bold text-[#0F172A]">Dépôts en attente</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('deposits')}
                      className="text-xs font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      Tout voir
                    </button>
                  </div>
                  {depositRequests.filter((d) => d.status === 'pending').length === 0 ? (
                    <p className="text-xs text-slate-500 py-5 text-center">
                      Tout est à jour — aucun dépôt en attente.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {depositRequests
                        .filter((d) => d.status === 'pending')
                        .slice(0, 5)
                        .map((d) => (
                          <div key={d.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A] truncate">
                                {d.userName} · <span className="font-mono text-[#1E40AF] tabular-nums">{formatFCFA(d.amount)}</span>
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {d.paymentReference} · {MOBILE_OPERATORS[d.operator]?.shortName}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('deposits')}
                              className="px-3 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer hover:bg-[#FFFFFF]"
                            >
                              Traiter
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </section>

                <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-bold text-[#0F172A]">Preuves &amp; témoignages à valider</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('moderation')}
                      className="text-xs font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      Modérer
                    </button>
                  </div>
                  {proofs.filter((p) => p.status === 'pending_review').length === 0 ? (
                    <p className="text-xs text-slate-500 py-5 text-center">
                      Aucune preuve en attente de modération.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {proofs
                        .filter((p) => p.status === 'pending_review')
                        .slice(0, 5)
                        .map((p) => (
                          <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A] truncate">
                                {p.displayNameShort} ·{' '}
                                <span className="font-mono text-emerald-700 tabular-nums">
                                  {formatFCFA(p.amountNet)}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {p.proofKind === 'investment' ? 'Investissement' : 'Retrait'} · {MOBILE_OPERATORS[p.operator]?.shortName}
                                {p.testimonialQuote ? ` · « ${p.testimonialQuote.slice(0, 40)} »` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('moderation')}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#0F172A] text-xs font-semibold cursor-pointer hover:border-[#1E40AF]"
                            >
                              Vérifier
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Background Signup Alerts Card (Resend Email + Web Push PWA) */}
              <AdminSignupAlertsCard />
            </div>
          )}

          {/* DEPOSIT REQUESTS APPROVAL QUEUE */}
          {activeTab === 'deposits' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'pending', label: `En attente (${kpis.pendingDepositsCount})` },
                    { id: 'approved', label: 'Approuvés' },
                    { id: 'rejected', label: 'Refusés' },
                    { id: 'all', label: 'Tous' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDepositFilter(f.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      depositFilter === f.id
                        ? 'bg-[#1E40AF] text-white'
                        : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredDeposits.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-10 text-center text-xs text-[#64748B]">
                  Aucune demande de dépôt dans cette file.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {filteredDeposits.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#0F172A]">
                            {req.userName}{' '}
                            <span className="font-mono text-[#1E40AF]">{formatFCFA(req.amount)}</span>
                          </p>
                          <p className="text-[11px] text-[#64748B] mt-0.5 font-mono">
                            {MOBILE_OPERATORS[req.operator]?.name} · {req.phoneNumber} · {getCountryByCode(req.countryCode).name}
                          </p>
                          <p className="text-[11px] text-[#475569] mt-1">
                            Réf. paiement : <strong className="font-mono text-[#0F172A]">{req.paymentReference}</strong>
                            {req.targetPlanId ? ` · Palier visé : ${req.targetPlanId}` : ''}
                          </p>
                          {req.status === 'pending' &&
                            req.amount >= 3500 &&
                            userMap.get(req.userId)?.welcomeBonusClaimed !== true &&
                            Number(userMap.get(req.userId)?.totalDeposited || 0) === 0 && (
                              <p className="text-[11px] text-emerald-700 font-medium mt-1">
                                1er dépôt éligible : +500 FCFA bonus bienvenue verrouillé ajouté automatiquement au Portefeuille Dépôt.
                              </p>
                            )}
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            req.status === 'approved'
                              ? 'text-emerald-700'
                              : req.status === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-800'
                          }`}
                        >
                          {req.status === 'approved'
                            ? 'Crédité'
                            : req.status === 'rejected'
                            ? 'Refusé'
                            : 'En attente'}
                        </span>
                      </div>

                      {req.proofImageDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImage({
                              title: `Justificatif dépôt — ${req.userName}`,
                              subtitle: `${formatFCFA(req.amount)} · Réf. ${req.paymentReference}`,
                              url: req.proofImageDataUrl!,
                            })
                          }
                          className="w-full h-40 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden cursor-pointer relative group"
                        >
                          <img
                            src={req.proofImageDataUrl}
                            alt={`Justificatif ${req.paymentReference}`}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      )}

                      <input
                        type="text"
                        maxLength={300}
                        value={depositNotes[req.id] ?? req.adminNote ?? ''}
                        onChange={(e) =>
                          setDepositNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Note de vérification (optionnelle)"
                        className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-zinc-500 focus:outline-none focus:border-[#BFDBFE]"
                      />

                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleApproveDeposit(req)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approuver &amp; créditer Dépôt</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleRejectDeposit(req.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Refuser</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* USERS */}
          {activeTab === 'users' && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#0F172A]">
                  Utilisateurs enregistrés ({filteredUsers.length})
                </h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Rechercher nom, e-mail, téléphone..."
                    className="pl-8 pr-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs text-[#0F172A] placeholder-zinc-500 focus:outline-none focus:border-[#BFDBFE]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                      <th className="py-2.5 pr-4">Client</th>
                      <th className="py-2.5 px-4">Pays / Téléphone</th>
                      <th className="py-2.5 px-4 text-right">Filleuls investis</th>
                      <th className="py-2.5 px-4 text-right">Portef. Dépôt</th>
                      <th className="py-2.5 px-4 text-right">Portef. Retrait</th>
                      <th className="py-2.5 pl-4 text-right">Investi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-[#0F172A]">
                            {u.displayName}
                            {u.isAmbassador && (
                              <span className="ml-2 text-[10px] font-bold text-[#1E40AF]">
                                AMBASSADEUR
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#64748B]">{u.email}</p>
                        </td>
                        <td className="py-3 px-4 text-[#475569]">
                          {getCountryByCode(u.countryCode).name} ·{' '}
                          <span className="font-mono">{u.phoneNumber}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1E40AF]">
                          {Number(u.investedReferralsCount ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#1E40AF]">
                          {formatFCFA(getDepositBalance(u))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {formatFCFA(getWithdrawBalance(u))}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums text-[#475569]">
                          {formatFCFA(u.totalInvested)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AMBASSADORS & PAYROLL */}
          {activeTab === 'ambassadors' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Responsables / Ambassadeurs ({ambassadors.length})
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Débloqué à {AMBASSADOR_UNLOCK_QUOTA} filleuls investis · Salaire mensuel {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} ({currentMonthKey}) après vérification du contrat actif et de la preuve d’investissement.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#1E40AF]">
                  Charge mensuelle : {formatFCFA(kpis.monthlyPayrollLiability)}
                </span>
              </div>

              {ambassadors.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-10 text-center text-xs text-[#64748B]">
                  Aucun membre n’a encore atteint le quota de {AMBASSADOR_UNLOCK_QUOTA} filleuls investis.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {ambassadors.map((staff) => {
                    const hasActive = contracts.some(
                      (c) => c.userId === staff.uid && c.status === 'active'
                    );
                    const groups = staffGroups.filter((g) => g.ownerUid === staff.uid);
                    const latestInvProof = proofs.find(
                      (p) => p.userId === staff.uid && p.proofKind === 'investment'
                    );
                    const alreadyPaid = staffPayroll.some(
                      (pay) => pay.staffUid === staff.uid && pay.monthKey === currentMonthKey
                    );
                    return (
                      <div
                        key={staff.uid}
                        className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#0F172A]">{staff.displayName}</p>
                            <p className="text-[11px] text-[#64748B]">
                              {staff.email} · {Number(staff.investedReferralsCount ?? 0)} filleuls investis
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-bold ${
                              alreadyPaid ? 'text-emerald-700' : 'text-amber-800'
                            }`}
                          >
                            {alreadyPaid ? 'Payé ce mois' : 'En attente de paie'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-[11px]">
                          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                            <span className="text-[#64748B] block">Contrat actif</span>
                            <span className={`font-bold ${hasActive ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {hasActive ? 'Conforme' : 'Aucun contrat actif'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                            <span className="text-[#64748B] block">Preuve d’investissement</span>
                            <span className="font-bold text-[#0F172A]">
                              {latestInvProof
                                ? `${latestInvProof.status === 'approved' ? 'Approuvée' : latestInvProof.status === 'rejected' ? 'Refusée' : 'En attente'}${latestInvProof.aiAudit ? ` · IA: ${verdictStyle(latestInvProof.aiAudit.verdict).label}` : ''}`
                                : 'Aucune soumise'}
                            </span>
                          </div>
                        </div>

                        {groups.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[11px] text-[#64748B] font-semibold">
                              Groupes ({groups.length}) :
                            </p>
                            {groups.map((g) => (
                              <a
                                key={g.id}
                                href={g.inviteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block text-[11px] text-[#1E40AF] hover:underline truncate"
                              >
                                {g.name} ({g.platform}, ~{g.memberCountEstimate} membres)
                              </a>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={alreadyPaid || busyId === staff.uid}
                          onClick={() => void handlePayAmbassador(staff, latestInvProof?.id)}
                          className={`w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${
                            alreadyPaid
                              ? 'bg-emerald-50 border border-emerald-200 text-emerald-700 cursor-not-allowed'
                              : 'bg-[#1E40AF] hover:brightness-110 text-white'
                          }`}
                        >
                          {alreadyPaid
                            ? `Déjà versé pour ${currentMonthKey}`
                            : `Verser ${formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} (${currentMonthKey})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* GLOBAL LEDGER */}
          {activeTab === 'ledger' && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#0F172A]">
                  Journal global des opérations ({filteredTxs.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Référence ou client..."
                      className="pl-8 pr-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                    />
                  </div>
                  <select
                    value={txFilter}
                    onChange={(e) => setTxFilter(e.target.value as 'all' | TransactionType)}
                    className="px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                  >
                    <option value="all">Tous types</option>
                    <option value="deposit">Dépôts validés</option>
                    <option value="withdrawal">Retraits</option>
                    <option value="investment">Souscriptions</option>
                    <option value="daily_gain">Gains 24h</option>
                    <option value="referral_bonus">Parrainage</option>
                    <option value="staff_salary">Salaire Ambassadeur</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                      <th className="py-2.5 pr-4">Référence</th>
                      <th className="py-2.5 px-4">Client</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 pl-4 text-right">Montant net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredTxs.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 pr-4 font-mono text-[#475569]">{t.reference}</td>
                        <td className="py-3 px-4 text-[#0F172A] font-medium">
                          {userMap.get(t.userId)?.displayName || t.userId.slice(0, 8)}
                        </td>
                        <td className="py-3 px-4 text-[#475569]">{TX_LABELS[t.type]}</td>
                        <td className="py-3 px-4 font-mono text-[#64748B]">
                          {new Date(t.createdAtMs).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-[#0F172A]">
                          {formatFCFA(t.amountNet)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* COMMUNITY MODERATION WITH AI AUDIT */}
          {activeTab === 'moderation' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'pending_review', label: `En attente (${kpis.pendingProofs})` },
                      { id: 'approved', label: 'Publiées' },
                      { id: 'rejected', label: 'Refusées' },
                      { id: 'all', label: 'Toutes' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setProofFilter(f.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        proofFilter === f.id
                          ? 'bg-[#1E40AF] text-white'
                          : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
                  {(
                    [
                      { id: 'all', label: 'Toutes' },
                      { id: 'withdrawal', label: 'Retraits' },
                      { id: 'investment', label: 'Investissements' },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setProofKindFilter(k.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        proofKindFilter === k.id ? 'bg-[#F1F5F9] text-[#0F172A]' : 'text-[#64748B]'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredProofs.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-10 text-center text-xs text-[#64748B]">
                  Aucune capture dans cette file de modération.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {filteredProofs.map((p) => {
                    const ai = p.aiAudit;
                    const vStyle = ai ? verdictStyle(ai.verdict) : null;
                    return (
                      <div
                        key={p.id}
                        className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] overflow-hidden flex flex-col"
                      >
                        <div className="relative h-56 bg-[#F8FAFC]">
                          <img
                            src={p.imageDataUrl}
                            alt={`Preuve ${p.reference}`}
                            className="w-full h-full object-contain"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                title: `${p.displayNameShort} · ${p.proofKind === 'investment' ? 'Investissement' : 'Retrait'}`,
                                subtitle: `${formatFCFA(p.amountNet)} · ${p.reference}`,
                                url: p.imageDataUrl,
                              })
                            }
                            className="absolute top-3 right-3 p-2 rounded-lg bg-black/70 text-white hover:bg-black cursor-pointer"
                            aria-label="Agrandir"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="p-5 space-y-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-[#0F172A]">
                                {p.displayNameShort} ·{' '}
                                <span className="font-mono text-[#1E40AF]">
                                  {formatFCFA(p.amountNet)}
                                </span>
                              </p>
                              <p className="text-[11px] font-mono text-[#64748B] mt-0.5">
                                {p.proofKind === 'investment' ? `Investissement (${p.planName || 'Contrat'})` : `Retrait · ${p.maskedPhone}`} · {p.reference}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold ${
                                p.status === 'approved'
                                  ? 'text-emerald-700'
                                  : p.status === 'rejected'
                                  ? 'text-rose-700'
                                  : 'text-amber-800'
                              }`}
                            >
                              {p.status === 'approved'
                                ? 'Publiée'
                                : p.status === 'rejected'
                                ? 'Refusée'
                                : 'En attente'}
                            </span>
                          </div>

                          {/* AI Multimodal Pre-Analysis Panel */}
                          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E293B]">
                                <Sparkles className="w-3.5 h-3.5 text-[#1E40AF]" />
                                Pré-analyse IA
                              </span>
                              <button
                                type="button"
                                disabled={busyId === `ai_${p.id}`}
                                onClick={() => void handleRunAiAudit(p)}
                                className="text-[11px] font-semibold text-[#1E40AF] hover:underline cursor-pointer disabled:opacity-50"
                              >
                                {busyId === `ai_${p.id}`
                                  ? 'Analyse...'
                                  : ai
                                  ? 'Relancer l’analyse IA'
                                  : 'Lancer l’analyse IA'}
                              </button>
                            </div>
                            {ai && vStyle ? (
                              <div className="space-y-1 text-[11px] text-[#475569]">
                                <p>
                                  Verdict : <strong className={vStyle.cls}>{vStyle.label}</strong> ({ai.confidence} %) · Montant lu : <span className="font-mono">{ai.extractedAmount}</span> · Réf. : <span className="font-mono">{ai.extractedReference}</span>
                                </p>
                                <p className="text-[#64748B]">{ai.summary}</p>
                                {ai.flags.length > 0 && (
                                  <p className="text-rose-700">Anomalies : {ai.flags.join(' · ')}</p>
                                )}
                              </div>
                            ) : (
                              <p className="text-[11px] text-[#64748B]">
                                Aucune pré-analyse IA enregistrée.
                              </p>
                            )}
                          </div>

                          {p.reportCount > 0 && (
                            <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5">
                              <Flag className="w-3.5 h-3.5" />
                              <span>{p.reportCount} signalement(s) membre</span>
                            </p>
                          )}

                          {p.caption && <p className="text-xs text-[#475569]">{p.caption}</p>}

                          <input
                            type="text"
                            maxLength={300}
                            value={moderationNotes[p.id] ?? p.moderationNote ?? ''}
                            onChange={(e) =>
                              setModerationNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Note de modération (optionnelle)"
                            className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-zinc-500 focus:outline-none focus:border-[#BFDBFE]"
                          />

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => void handleModerate(p.id, 'approved')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approuver &amp; Publier</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => void handleModerate(p.id, 'rejected')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Refuser / Masquer</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ANTI-CHEAT & REPORTS */}
          {activeTab === 'anticheat' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
                <h2 className="text-base font-bold text-[#0F172A]">
                  Alertes anti-triche ({securityEvents.length})
                </h2>
                {securityEvents.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-8 text-center">
                    Aucune tentative suspecte détectée.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {securityEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0F172A]">{ev.summary}</span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              ev.severity === 'high'
                                ? 'text-rose-700'
                                : ev.severity === 'medium'
                                ? 'text-amber-800'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {ev.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          {ev.userDisplayName || ev.userId} ·{' '}
                          {new Date(ev.createdAtMs).toLocaleString('fr-FR')}
                        </p>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            disabled={busyId === ev.id}
                            onClick={() => void handleResolveEvent(ev.id, !ev.resolved)}
                            className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-[11px] font-semibold text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                          >
                            {ev.resolved ? 'Réouvrir' : 'Marquer comme traité'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
                <h2 className="text-base font-bold text-[#0F172A]">
                  Signalements Communauté ({reports.length})
                </h2>
                {reports.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-8 text-center">
                    Aucun signalement déposé par les membres.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reports.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0F172A]">
                            Preuve <span className="font-mono text-[#1E40AF]">{r.proofId}</span>
                          </span>
                          <span className="text-[11px] font-semibold text-amber-800">
                            {r.status}
                          </span>
                        </div>
                        <p className="text-[#475569]">Motif : {r.reason}</p>
                        {r.details && <p className="text-[#64748B]">{r.details}</p>}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleReportUpdate(r.id, 'reviewed')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600/80 text-[#0F172A] text-[11px] font-semibold cursor-pointer"
                          >
                            Examiné
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleReportUpdate(r.id, 'dismissed')}
                            className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-[#475569] text-[11px] font-semibold cursor-pointer"
                          >
                            Classer sans suite
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUPPORT TICKETS */}
          {activeTab === 'support' && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#0F172A]">
                Tickets d’assistance ({tickets.length})
              </h2>
              {tickets.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">
                  Aucun ticket client ouvert pour le moment.
                </p>
              ) : (
                <div className="space-y-4">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#0F172A]">{t.subject}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {t.userName} · {getCountryByCode(t.countryCode).name} · {t.category}
                          </p>
                        </div>
                        <span
                          className={`font-semibold ${
                            t.status === 'answered' ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {t.status === 'answered' ? 'Répondu' : 'Ouvert'}
                        </span>
                      </div>
                      <p className="text-[#1E293B] leading-relaxed">{t.message}</p>
                      {t.replyText && (
                        <div className="rounded-lg bg-[#FFFFFF] border border-[#BFDBFE] p-3 text-[#1E293B]">
                          <strong className="text-[#1E40AF]">Réponse officielle :</strong>{' '}
                          {t.replyText}
                        </div>
                      )}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          maxLength={1500}
                          value={ticketReplies[t.id] || ''}
                          onChange={(e) =>
                            setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="Rédiger une réponse officielle..."
                          className="flex-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-zinc-500 focus:outline-none focus:border-[#BFDBFE]"
                        />
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => void handleReplyTicket(t.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Répondre</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(activeTab === 'hr_employees' || activeTab === 'group_alerts') && (
            <AdminHrGroupsSection
              mode={activeTab}
              adminUid={auth.currentUser?.uid || ''}
              adminEmail={adminEmail}
              users={users}
              positions={employeePositions}
              contracts={employeeContracts}
              staffGroups={staffGroups}
              staffPayroll={staffPayroll}
              alerts={adminAlerts}
              totalPlatformCapital={kpis.activeCapital}
              onNotify={notify}
            />
          )}

          {activeTab === 'trading_admin' && (
            <AdminTradingNewsSection
              adminEmail={adminEmail}
              deposits={tradingDeposits}
              withdrawals={tradingWithdrawals}
              feeLedger={tradingFeeLedger}
              onNotify={notify}
            />
          )}

          {activeTab === 'saspay' && (
            <AdminSasPaySection
              adminEmail={adminEmail}
              saspayConfig={saspayConfig}
              saspaySettings={saspaySettings}
              payments={saspayPayments}
              payouts={saspayPayouts}
              users={users}
              onNotify={notify}
            />
          )}

          {activeTab === 'visitors_holidays' && (
            <AdminVisitorsHolidaysSection
              adminEmail={adminEmail}
              onNotify={notify}
            />
          )}

          {activeTab === 'products' && <AdminProductsSection />}

          {activeTab === 'employee_reports' && (
            <AdminEmployeeReportsSection
              adminUid={auth.currentUser?.uid || ''}
              adminEmail={adminEmail}
              contracts={employeeContracts}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {previewImage && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/55 flex items-center justify-center p-4">
          <div className="max-w-3xl w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">{previewImage.title}</p>
                <p className="text-[11px] text-[#64748B] font-mono">{previewImage.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#F8FAFC] max-h-[75dvh] overflow-auto flex items-center justify-center">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-w-full max-h-[68dvh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
