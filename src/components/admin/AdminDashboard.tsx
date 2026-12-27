import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Eye,
  Flag,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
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
  TransactionType,
  UserProfile,
} from '../../types/kora';
import { isLarsonAdmin } from '../../utils/authRoles';
import { DEFAULT_SASPAY_SETTINGS, fetchSasPayServerConfig } from '../../services/saspayService';
import {
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPayPayoutRecord,
  SasPaySettings,
} from '../../types/enterprise';
import { AdminHrGroupsSection } from './AdminHrGroupsSection';
import { AdminSasPaySection } from './AdminSasPaySection';

interface AdminDashboardProps {
  adminEmail: string;
  emailVerified: boolean;
  onSwitchToClientView: () => void;
  onSignOut: () => Promise<void>;
}

const ADMIN_NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Vue globale', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
  { id: 'deposits', label: 'Validation dépôts', icon: <ArrowDownToLine className="w-4 h-4 shrink-0" /> },
  { id: 'saspay', label: 'SasPay & Passerelle', icon: <CreditCard className="w-4 h-4 shrink-0" /> },
  { id: 'users', label: 'Utilisateurs & Soldes', icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: 'ambassadors', label: 'Ambassadeurs & Paie', icon: <Award className="w-4 h-4 shrink-0" /> },
  { id: 'hr_employees', label: 'RH & Postes (50)', icon: <Briefcase className="w-4 h-4 shrink-0" /> },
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
  if (typeof val === 'number') return val;
  return Date.now();
}

function verdictStyle(verdict?: string): { label: string; cls: string } {
  if (verdict === 'coherent') return { label: 'Cohérent', cls: 'text-emerald-400' };
  if (verdict === 'suspicious') return { label: 'Suspect', cls: 'text-rose-400' };
  return { label: 'À vérifier', cls: 'text-amber-300' };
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
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  const currentMonthKey = getCurrentMonthKey();

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => setUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubDeposits = onSnapshot(
      query(collection(db, 'depositRequests'), limit(200)),
      (snap) => {
        const list: DepositRequest[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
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
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setDepositRequests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'depositRequests')
    );

    const unsubInv = onSnapshot(
      query(collection(db, 'investments'), limit(300)),
      (snap) => {
        setContracts(
          snap.docs.map((d) => {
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
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), limit(400)),
      (snap) => {
        const list = snap.docs.map((d) => {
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTransactions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubGroups = onSnapshot(
      query(collection(db, 'staffGroups'), limit(150)),
      (snap) => {
        setStaffGroups(
          snap.docs.map((d) => {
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
      },
      () => {}
    );

    const unsubPayroll = onSnapshot(
      query(collection(db, 'staffPayroll'), limit(200)),
      (snap) => {
        setStaffPayroll(
          snap.docs.map((d) => {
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
      },
      () => {}
    );

    const unsubPositions = onSnapshot(
      query(collection(db, 'employeePositions'), limit(10)),
      (snap) => {
        if (snap.empty) {
          setEmployeePositions(DEFAULT_EMPLOYEE_POSITIONS);
          return;
        }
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
        setEmployeePositions(
          Array.from(byId.values()).sort((a, b) => a.rank - b.rank)
        );
      },
      () => {}
    );

    const unsubEmployeeContracts = onSnapshot(
      query(collection(db, 'employeeContracts'), limit(100)),
      (snap) => {
        const list: EmployeeContract[] = snap.docs.map((d) => {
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setEmployeeContracts(list);
      },
      () => {}
    );

    const unsubAlerts = onSnapshot(
      query(collection(db, 'adminAlerts'), limit(100)),
      (snap) => {
        const list: AdminAlert[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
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
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAdminAlerts(list);
      },
      () => {}
    );

    const unsubProofs = onSnapshot(
      query(collection(db, 'communityProofs'), limit(120)),
      (snap) => {
        const list = snap.docs.map((d) => {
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
            status: data.status,
            reportCount: Number(data.reportCount || 0),
            moderationNote: data.moderationNote ? String(data.moderationNote) : undefined,
            moderatedBy: data.moderatedBy ? String(data.moderatedBy) : undefined,
            aiAudit: data.aiAudit,
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setProofs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communityProofs')
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'communityReports'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => {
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReports(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communityReports')
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'securityEvents'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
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
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSecurityEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'securityEvents')
    );

    const unsubTickets = onSnapshot(
      query(collection(db, 'supportTickets'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => {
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setTickets(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
    );

    void fetchSasPayServerConfig().then((cfg) => setSaspayConfig(cfg));

    const unsubSasPaySettings = onSnapshot(
      doc(db, 'saspaySettings', 'global'),
      (snap) => {
        if (!snap.exists()) {
          setSaspaySettings(DEFAULT_SASPAY_SETTINGS);
          return;
        }
        const d = snap.data();
        setSaspaySettings({
          feeChargeMode: d.feeChargeMode === 'ADD_ON' ? 'ADD_ON' : 'DEDUCTED',
          payoutMode: d.payoutMode === 'auto_payout' ? 'auto_payout' : 'manual_approval',
          manualDepositFallback: d.manualDepositFallback !== false,
          updatedBy: d.updatedBy ? String(d.updatedBy) : undefined,
          updatedAtMs: d.updatedAt ? toMillis(d.updatedAt) : Date.now(),
        });
      },
      () => {}
    );

    const unsubSasPayPayments = onSnapshot(
      query(collection(db, 'saspayPayments'), limit(150)),
      (snap) => {
        const list: SasPayPaymentRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            paymentId: String(data.paymentId || d.id),
            flowType: data.flowType === 'checkout' ? 'checkout' : 'softpay',
            userId: String(data.userId),
            userName: data.userName ? String(data.userName) : undefined,
            idempotencyKey: String(data.idempotencyKey || ''),
            amount: String(data.amount || '0.00'),
            charged: data.charged ? String(data.charged) : undefined,
            netAmount: data.netAmount ? String(data.netAmount) : undefined,
            feeChargeMode: data.feeChargeMode === 'ADD_ON' ? 'ADD_ON' : 'DEDUCTED',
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSaspayPayments(list);
      },
      () => {}
    );

    const unsubSasPayPayouts = onSnapshot(
      query(collection(db, 'saspayPayouts'), limit(150)),
      (snap) => {
        const list: SasPayPayoutRecord[] = snap.docs.map((d) => {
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
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSaspayPayouts(list);
      },
      () => {}
    );

    return () => {
      unsubUsers();
      unsubDeposits();
      unsubInv();
      unsubTx();
      unsubGroups();
      unsubPayroll();
      unsubPositions();
      unsubEmployeeContracts();
      unsubAlerts();
      unsubSasPaySettings();
      unsubSasPayPayments();
      unsubSasPayPayouts();
      unsubProofs();
      unsubReports();
      unsubEvents();
      unsubTickets();
    };
  }, []);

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
      await approveDepositRequest({
        request: req,
        adminEmail,
        adminNote: depositNotes[req.id] || 'Dépôt vérifié et crédité',
      });
      notify('success', `Dépôt de ${formatFCFA(req.amount)} crédité sur le Portefeuille Dépôt de ${req.userName}.`);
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
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Analyse IA indisponible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerate = async (proofId: string, status: 'approved' | 'rejected') => {
    setBusyId(proofId);
    try {
      await moderateCommunityProof({
        proofId,
        status,
        moderationNote: moderationNotes[proofId] || '',
        adminEmail,
      });
      notify(
        'success',
        status === 'approved'
          ? 'Preuve approuvée et publiée dans la Communauté.'
          : 'Preuve refusée / masquée.'
      );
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
                ? 'bg-[#D4AF37] text-[#090A0F]'
                : 'text-zinc-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.icon}
              <span className="truncate">{item.label}</span>
            </span>
            {badgeCount > 0 && (
              <span
                className={`text-[11px] font-mono font-bold tabular-nums ${
                  active ? 'text-[#090A0F]' : 'text-[#D4AF37]'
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
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex">
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:shrink-0 bg-[#0D0F17] border-r border-[#D4AF37]/20 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-white/10">
          <p className="text-lg font-extrabold tracking-tight text-white font-display">
            Kora<span className="text-[#D4AF37]">Capital</span>
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Direction · Larson</p>
        </div>

        {navContent(false)}

        <div className="p-3.5 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={onSwitchToClientView}
            className="w-full py-2.5 px-3 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
          >
            Basculer vers l’espace client
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-white/10 text-xs font-semibold text-zinc-300 hover:text-rose-200 hover:border-rose-500/40 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#0D0F17] border-r border-[#D4AF37]/25 h-full flex flex-col z-10">
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
              <span className="text-base font-extrabold text-white font-display">
                Kora<span className="text-[#D4AF37]">Capital</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {navContent(true)}
            <div className="p-3.5 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={onSwitchToClientView}
                className="w-full py-2.5 px-3 rounded-xl border border-white/15 text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                Espace client
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full py-2 px-3 rounded-xl border border-white/10 text-xs text-rose-200 cursor-pointer"
              >
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[#0B0D14]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-white/15 text-zinc-200 cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-white truncate font-display">
                {ADMIN_NAV_ITEMS.find((i) => i.id === activeTab)?.label}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">
                Session administrateur · {adminEmail}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSwitchToClientView}
            className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-semibold hover:bg-[#D4AF37]/10 cursor-pointer whitespace-nowrap"
          >
            Voir l’espace client
          </button>
        </header>

        {toast && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-[1600px] w-full mx-auto">
            <div
              className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between ${
                toast.type === 'success'
                  ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-100'
                  : 'bg-rose-950/70 border-rose-500/40 text-rose-100'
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
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-1.5">
                  <p className="text-xs text-zinc-400">Membres &amp; Double Portefeuille</p>
                  <p className="text-2xl font-extrabold text-white font-mono tabular-nums">
                    {users.length}
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    Dépôt : <span className="text-sky-300">{formatFCFA(kpis.totalDepositBalances)}</span> · Retrait : <span className="text-emerald-300">{formatFCFA(kpis.totalWithdrawBalances)}</span>
                  </p>
                </div>

                <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-1.5">
                  <p className="text-xs text-zinc-400">Capital actif (90–180 j)</p>
                  <p className="text-2xl font-extrabold text-white font-mono tabular-nums">
                    {formatFCFA(kpis.activeCapital)}
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    Engagements : {formatFCFA(kpis.dailyPayoutCommitment)} / jour
                  </p>
                </div>

                <div className="rounded-2xl bg-[#121520] border border-[#D4AF37]/35 p-5 space-y-1.5">
                  <p className="text-xs text-zinc-400">Revenus &amp; Marge plateforme</p>
                  <p className="text-2xl font-extrabold text-[#D4AF37] font-mono tabular-nums">
                    {formatFCFA(kpis.totalWithdrawalFees)}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Retenues 15 % sur retraits · Paie versée : {formatFCFA(kpis.totalStaffPaid)}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-1.5">
                  <p className="text-xs text-zinc-400">Actions prioritaires</p>
                  <p className="text-xs font-semibold text-sky-300 font-mono tabular-nums">
                    {kpis.pendingDepositsCount} dépôt(s) en attente ({formatFCFA(kpis.pendingDepositsSum)})
                  </p>
                  <p className="text-xs font-semibold text-amber-300 font-mono tabular-nums">
                    {kpis.pendingProofs} preuve(s) à valider
                  </p>
                  <p className="text-xs text-rose-300 font-mono tabular-nums">
                    {kpis.openEvents + kpis.openReports} alerte(s) · {kpis.openTickets} ticket(s)
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-3">
                <h2 className="text-sm font-bold text-white">
                  Synthèse trésorerie &amp; engagements ({currentMonthKey})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="rounded-xl bg-[#090A0F] border border-white/10 p-4">
                    <span className="text-zinc-400 block">Dépôts approuvés cumulés</span>
                    <span className="text-lg font-bold font-mono text-emerald-400 mt-1 block">
                      +{formatFCFA(kpis.totalDeposited)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#090A0F] border border-white/10 p-4">
                    <span className="text-zinc-400 block">Retraits nets effectués</span>
                    <span className="text-lg font-bold font-mono text-violet-300 mt-1 block">
                      -{formatFCFA(kpis.totalWithdrawnNet)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#090A0F] border border-white/10 p-4">
                    <span className="text-zinc-400 block">Charges mensuelles Ambassadeurs</span>
                    <span className="text-lg font-bold font-mono text-amber-300 mt-1 block">
                      {formatFCFA(kpis.monthlyPayrollLiability)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#090A0F] border border-white/10 p-4">
                    <span className="text-zinc-400 block">Responsables qualifiés (≥100)</span>
                    <span className="text-lg font-bold font-mono text-white mt-1 block">
                      {ambassadors.length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white">Dépôts récents à valider</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('deposits')}
                      className="text-xs font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      Ouvrir la file
                    </button>
                  </div>
                  {depositRequests.filter((d) => d.status === 'pending').length === 0 ? (
                    <p className="text-xs text-zinc-400 py-6 text-center">
                      Aucune demande de dépôt en attente.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {depositRequests
                        .filter((d) => d.status === 'pending')
                        .slice(0, 4)
                        .map((d) => (
                          <div key={d.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                {d.userName} · <span className="font-mono text-[#D4AF37]">{formatFCFA(d.amount)}</span>
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400 truncate">
                                Réf. {d.paymentReference} · {MOBILE_OPERATORS[d.operator]?.shortName}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('deposits')}
                              className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 text-[#D4AF37] text-xs font-semibold cursor-pointer"
                            >
                              Traiter
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white">Alertes anti-triche récentes</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('anticheat')}
                      className="text-xs font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      Voir tout
                    </button>
                  </div>
                  {securityEvents.length === 0 ? (
                    <p className="text-xs text-zinc-400 py-6 text-center">
                      Aucune anomalie enregistrée.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {securityEvents.slice(0, 4).map((ev) => (
                        <div key={ev.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">{ev.summary}</p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {ev.userDisplayName || ev.userId} · Sévérité {ev.severity}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              ev.resolved ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {ev.resolved ? 'Traité' : 'À revoir'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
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
                        ? 'bg-[#D4AF37] text-[#090A0F]'
                        : 'bg-[#121520] border border-white/10 text-zinc-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredDeposits.length === 0 ? (
                <div className="rounded-2xl bg-[#121520] border border-white/10 p-10 text-center text-xs text-zinc-400">
                  Aucune demande de dépôt dans cette file.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {filteredDeposits.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-4 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-white">
                            {req.userName}{' '}
                            <span className="font-mono text-[#D4AF37]">{formatFCFA(req.amount)}</span>
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                            {MOBILE_OPERATORS[req.operator]?.name} · {req.phoneNumber} · {getCountryByCode(req.countryCode).name}
                          </p>
                          <p className="text-[11px] text-zinc-300 mt-1">
                            Réf. paiement : <strong className="font-mono text-white">{req.paymentReference}</strong>
                            {req.targetPlanId ? ` · Palier visé : ${req.targetPlanId}` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            req.status === 'approved'
                              ? 'text-emerald-400'
                              : req.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-300'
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
                          className="w-full h-40 rounded-xl bg-[#090A0F] border border-white/10 overflow-hidden cursor-pointer relative group"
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
                        className="w-full bg-[#090A0F] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]"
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
            <div className="rounded-2xl bg-[#121520] border border-white/10 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">
                  Utilisateurs enregistrés ({filteredUsers.length})
                </h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Rechercher nom, e-mail, téléphone..."
                    className="pl-8 pr-3 py-2 bg-[#090A0F] border border-white/15 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-zinc-400">
                      <th className="py-2.5 pr-4">Client</th>
                      <th className="py-2.5 px-4">Pays / Téléphone</th>
                      <th className="py-2.5 px-4 text-right">Filleuls investis</th>
                      <th className="py-2.5 px-4 text-right">Portef. Dépôt</th>
                      <th className="py-2.5 px-4 text-right">Portef. Retrait</th>
                      <th className="py-2.5 pl-4 text-right">Investi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-white">
                            {u.displayName}
                            {u.isAmbassador && (
                              <span className="ml-2 text-[10px] font-bold text-[#D4AF37]">
                                AMBASSADEUR
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-zinc-400">{u.email}</p>
                        </td>
                        <td className="py-3 px-4 text-zinc-300">
                          {getCountryByCode(u.countryCode).name} ·{' '}
                          <span className="font-mono">{u.phoneNumber}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#D4AF37]">
                          {Number(u.investedReferralsCount ?? 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-sky-300">
                          {formatFCFA(getDepositBalance(u))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">
                          {formatFCFA(getWithdrawBalance(u))}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums text-zinc-300">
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
              <div className="rounded-2xl bg-[#121520] border border-[#D4AF37]/30 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Responsables / Ambassadeurs ({ambassadors.length})
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Débloqué à {AMBASSADOR_UNLOCK_QUOTA} filleuls investis · Salaire mensuel {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} ({currentMonthKey}) après vérification du contrat actif et de la preuve d’investissement.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#D4AF37]">
                  Charge mensuelle : {formatFCFA(kpis.monthlyPayrollLiability)}
                </span>
              </div>

              {ambassadors.length === 0 ? (
                <div className="rounded-2xl bg-[#121520] border border-white/10 p-10 text-center text-xs text-zinc-400">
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
                        className="rounded-2xl bg-[#121520] border border-white/10 p-5 space-y-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-white">{staff.displayName}</p>
                            <p className="text-[11px] text-zinc-400">
                              {staff.email} · {Number(staff.investedReferralsCount ?? 0)} filleuls investis
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-bold ${
                              alreadyPaid ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {alreadyPaid ? 'Payé ce mois' : 'En attente de paie'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-[11px]">
                          <div className="rounded-lg bg-[#090A0F] border border-white/10 p-3">
                            <span className="text-zinc-400 block">Contrat actif</span>
                            <span className={`font-bold ${hasActive ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {hasActive ? 'Conforme' : 'Aucun contrat actif'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-[#090A0F] border border-white/10 p-3">
                            <span className="text-zinc-400 block">Preuve d’investissement</span>
                            <span className="font-bold text-white">
                              {latestInvProof
                                ? `${latestInvProof.status === 'approved' ? 'Approuvée' : latestInvProof.status === 'rejected' ? 'Refusée' : 'En attente'}${latestInvProof.aiAudit ? ` · IA: ${verdictStyle(latestInvProof.aiAudit.verdict).label}` : ''}`
                                : 'Aucune soumise'}
                            </span>
                          </div>
                        </div>

                        {groups.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[11px] text-zinc-400 font-semibold">
                              Groupes ({groups.length}) :
                            </p>
                            {groups.map((g) => (
                              <a
                                key={g.id}
                                href={g.inviteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block text-[11px] text-[#D4AF37] hover:underline truncate"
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
                              ? 'bg-emerald-950/60 border border-emerald-500/35 text-emerald-300 cursor-not-allowed'
                              : 'bg-[#D4AF37] hover:brightness-110 text-[#090A0F]'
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
            <div className="rounded-2xl bg-[#121520] border border-white/10 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">
                  Journal global des opérations ({filteredTxs.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Référence ou client..."
                      className="pl-8 pr-3 py-2 bg-[#090A0F] border border-white/15 rounded-xl text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <select
                    value={txFilter}
                    onChange={(e) => setTxFilter(e.target.value as 'all' | TransactionType)}
                    className="px-3 py-2 bg-[#090A0F] border border-white/15 rounded-xl text-xs text-white focus:outline-none focus:border-[#D4AF37]"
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
                    <tr className="border-b border-white/10 text-[11px] text-zinc-400">
                      <th className="py-2.5 pr-4">Référence</th>
                      <th className="py-2.5 px-4">Client</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 pl-4 text-right">Montant net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredTxs.map((t) => (
                      <tr key={t.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono text-zinc-300">{t.reference}</td>
                        <td className="py-3 px-4 text-white font-medium">
                          {userMap.get(t.userId)?.displayName || t.userId.slice(0, 8)}
                        </td>
                        <td className="py-3 px-4 text-zinc-300">{TX_LABELS[t.type]}</td>
                        <td className="py-3 px-4 font-mono text-zinc-400">
                          {new Date(t.createdAtMs).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-white">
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
                          ? 'bg-[#D4AF37] text-[#090A0F]'
                          : 'bg-[#121520] border border-white/10 text-zinc-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#121520] border border-white/10 rounded-xl">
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
                        proofKindFilter === k.id ? 'bg-white/15 text-white' : 'text-zinc-400'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredProofs.length === 0 ? (
                <div className="rounded-2xl bg-[#121520] border border-white/10 p-10 text-center text-xs text-zinc-400">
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
                        className="rounded-2xl bg-[#121520] border border-white/10 overflow-hidden flex flex-col"
                      >
                        <div className="relative h-56 bg-[#090A0F]">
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
                              <p className="font-bold text-white">
                                {p.displayNameShort} ·{' '}
                                <span className="font-mono text-[#D4AF37]">
                                  {formatFCFA(p.amountNet)}
                                </span>
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                {p.proofKind === 'investment' ? `Investissement (${p.planName || 'Contrat'})` : `Retrait · ${p.maskedPhone}`} · {p.reference}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold ${
                                p.status === 'approved'
                                  ? 'text-emerald-400'
                                  : p.status === 'rejected'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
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
                          <div className="rounded-xl bg-[#090A0F] border border-white/10 p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                                Pré-analyse IA
                              </span>
                              <button
                                type="button"
                                disabled={busyId === `ai_${p.id}`}
                                onClick={() => void handleRunAiAudit(p)}
                                className="text-[11px] font-semibold text-[#D4AF37] hover:underline cursor-pointer disabled:opacity-50"
                              >
                                {busyId === `ai_${p.id}`
                                  ? 'Analyse...'
                                  : ai
                                  ? 'Relancer l’analyse IA'
                                  : 'Lancer l’analyse IA'}
                              </button>
                            </div>
                            {ai && vStyle ? (
                              <div className="space-y-1 text-[11px] text-zinc-300">
                                <p>
                                  Verdict : <strong className={vStyle.cls}>{vStyle.label}</strong> ({ai.confidence} %) · Montant lu : <span className="font-mono">{ai.extractedAmount}</span> · Réf. : <span className="font-mono">{ai.extractedReference}</span>
                                </p>
                                <p className="text-zinc-400">{ai.summary}</p>
                                {ai.flags.length > 0 && (
                                  <p className="text-rose-300">Anomalies : {ai.flags.join(' · ')}</p>
                                )}
                              </div>
                            ) : (
                              <p className="text-[11px] text-zinc-400">
                                Aucune pré-analyse IA enregistrée.
                              </p>
                            )}
                          </div>

                          {p.reportCount > 0 && (
                            <p className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                              <Flag className="w-3.5 h-3.5" />
                              <span>{p.reportCount} signalement(s) membre</span>
                            </p>
                          )}

                          {p.caption && <p className="text-xs text-zinc-300">{p.caption}</p>}

                          <input
                            type="text"
                            maxLength={300}
                            value={moderationNotes[p.id] ?? p.moderationNote ?? ''}
                            onChange={(e) =>
                              setModerationNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Note de modération (optionnelle)"
                            className="w-full bg-[#090A0F] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]"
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
              <div className="rounded-2xl bg-[#121520] border border-white/10 p-6 space-y-4">
                <h2 className="text-base font-bold text-white">
                  Alertes anti-triche ({securityEvents.length})
                </h2>
                {securityEvents.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-8 text-center">
                    Aucune tentative suspecte détectée.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {securityEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-white/10 bg-[#090A0F] p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-bold text-white">{ev.summary}</span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              ev.severity === 'high'
                                ? 'text-rose-400'
                                : ev.severity === 'medium'
                                ? 'text-amber-300'
                                : 'text-zinc-400'
                            }`}
                          >
                            {ev.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          {ev.userDisplayName || ev.userId} ·{' '}
                          {new Date(ev.createdAtMs).toLocaleString('fr-FR')}
                        </p>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            disabled={busyId === ev.id}
                            onClick={() => void handleResolveEvent(ev.id, !ev.resolved)}
                            className="px-3 py-1.5 rounded-lg border border-white/15 text-[11px] font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
                          >
                            {ev.resolved ? 'Réouvrir' : 'Marquer comme traité'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#121520] border border-white/10 p-6 space-y-4">
                <h2 className="text-base font-bold text-white">
                  Signalements Communauté ({reports.length})
                </h2>
                {reports.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-8 text-center">
                    Aucun signalement déposé par les membres.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reports.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-white/10 bg-[#090A0F] p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            Preuve <span className="font-mono text-[#D4AF37]">{r.proofId}</span>
                          </span>
                          <span className="text-[11px] font-semibold text-amber-300">
                            {r.status}
                          </span>
                        </div>
                        <p className="text-zinc-300">Motif : {r.reason}</p>
                        {r.details && <p className="text-zinc-400">{r.details}</p>}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleReportUpdate(r.id, 'reviewed')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600/80 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Examiné
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleReportUpdate(r.id, 'dismissed')}
                            className="px-3 py-1.5 rounded-lg border border-white/15 text-zinc-300 text-[11px] font-semibold cursor-pointer"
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
            <div className="rounded-2xl bg-[#121520] border border-white/10 p-6 space-y-4">
              <h2 className="text-base font-bold text-white">
                Tickets d’assistance ({tickets.length})
              </h2>
              {tickets.length === 0 ? (
                <p className="text-xs text-zinc-400 py-8 text-center">
                  Aucun ticket client ouvert pour le moment.
                </p>
              ) : (
                <div className="space-y-4">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-white/10 bg-[#090A0F] p-5 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-white">{t.subject}</p>
                          <p className="text-[11px] text-zinc-400">
                            {t.userName} · {getCountryByCode(t.countryCode).name} · {t.category}
                          </p>
                        </div>
                        <span
                          className={`font-semibold ${
                            t.status === 'answered' ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {t.status === 'answered' ? 'Répondu' : 'Ouvert'}
                        </span>
                      </div>
                      <p className="text-zinc-200 leading-relaxed">{t.message}</p>
                      {t.replyText && (
                        <div className="rounded-lg bg-[#121520] border border-[#D4AF37]/25 p-3 text-zinc-200">
                          <strong className="text-[#D4AF37]">Réponse officielle :</strong>{' '}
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
                          className="flex-1 bg-[#121520] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#D4AF37]"
                        />
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => void handleReplyTicket(t.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#090A0F] font-bold text-xs cursor-pointer disabled:opacity-50"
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
        </main>
      </div>

      {previewImage && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="max-w-3xl w-full bg-[#121520] border border-white/15 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white">{previewImage.title}</p>
                <p className="text-[11px] text-zinc-400 font-mono">{previewImage.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#090A0F] flex items-center justify-center">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
