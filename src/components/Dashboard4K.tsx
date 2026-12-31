import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { X } from 'lucide-react';
import {
  buildReferralUrl,
  formatFCFA,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
} from '../constants/koraData';
import { db } from '../firebase';
import { checkActionVelocity, logSecurityEventSilently } from '../services/antiCheatService';
import {
  createSupportTicket,
  submitDepositRequest,
  subscribeToPlan,
  syncDailyGainsAndReferralBonuses,
  updateInvestorSettings,
  withdrawFunds,
} from '../services/koraService';
import {
  buildTransactionsCsv,
  reconcileWalletFromTransactions,
} from '../services/ledgerReconciliation';
import {
  DashboardNotification,
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPaySettings,
} from '../types/enterprise';
import {
  CemacCountryCode,
  CommunityProof,
  CommunityProofKind,
  DashboardTab,
  DepositRequest,
  DisplayDensity,
  EmployeeContract,
  EmployeePositionConfig,
  FinancialTransaction,
  InvestmentContract,
  InvestmentPlan,
  MobileOperatorId,
  PlanId,
  PlatformHoliday,
  ReferralCommission,
  ReferralMilestoneClaim,
  StaffGroup,
  StaffPayrollRecord,
  SupportCategory,
  SupportTicket,
  TransactionType,
  UserProfile,
} from '../types/kora';
import { DashboardHeader } from './dashboard/DashboardHeader';
import { DashboardSidebar } from './dashboard/DashboardSidebar';
import { InvestmentsSection } from './dashboard/InvestmentsSection';
import { OverviewSection } from './dashboard/OverviewSection';
import { LiveProofBanderole } from './LiveProofBanderole';
import { usePublicProofs } from '../hooks/usePublicProofs';
import {
  HistorySection,
  ReferralsSection,
  SettingsSection,
  SupportSection,
} from './dashboard/ReferralsHistorySection';
import { WalletSection } from './dashboard/WalletSection';

const AmbassadorSection = lazy(() =>
  import('./dashboard/AmbassadorSection').then((m) => ({ default: m.AmbassadorSection }))
);
const AssistantAISection = lazy(() =>
  import('./dashboard/AssistantAISection').then((m) => ({ default: m.AssistantAISection }))
);
const CommunitySection = lazy(() =>
  import('./dashboard/CommunitySection').then((m) => ({ default: m.CommunitySection }))
);
const DocumentsSection = lazy(() =>
  import('./dashboard/DocumentsSection').then((m) => ({ default: m.DocumentsSection }))
);
const EmployeeWorkspaceSection = lazy(() =>
  import('./dashboard/EmployeeWorkspaceSection').then((m) => ({
    default: m.EmployeeWorkspaceSection,
  }))
);
const LiveMarketSection = lazy(() =>
  import('./dashboard/LiveMarketSection').then((m) => ({ default: m.LiveMarketSection }))
);
const MobileAppSection = lazy(() =>
  import('./dashboard/MobileAppSection').then((m) => ({ default: m.MobileAppSection }))
);
const NewsSection = lazy(() =>
  import('./dashboard/NewsSection').then((m) => ({ default: m.NewsSection }))
);
const TradingDashboard = lazy(() =>
  import('./dashboard/TradingDashboard').then((m) => ({ default: m.TradingDashboard }))
);

function SectionLoadingCard() {
  return (
    <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-8 text-center text-xs text-[#64748B]">
      Chargement de la section…
    </div>
  );
}

interface Dashboard4KProps {
  profile: UserProfile;
  contracts: InvestmentContract[];
  transactions: FinancialTransaction[];
  referrals: ReferralCommission[];
  depositRequests: DepositRequest[];
  referralMilestones: ReferralMilestoneClaim[];
  staffGroups: StaffGroup[];
  allStaffGroups: StaffGroup[];
  staffPayroll: StaffPayrollRecord[];
  employeePositions: EmployeePositionConfig[];
  myEmployeeContract: EmployeeContract | null;
  activeEmployeeCount: number;
  saspayConfig: SasPayConfigState;
  saspaySettings: SasPaySettings;
  saspayPayments: SasPayPaymentRecord[];
  tickets: SupportTicket[];
  customHolidays?: PlatformHoliday[];
  initialTab?: DashboardTab;
  loadingData: boolean;
  userPhotoUrl?: string | null;
  emailVerified?: boolean;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  onBackToLanding: () => void;
  onSignOut: () => Promise<void>;
}

const TX_LABELS: Record<TransactionType, string> = {
  deposit: 'Dépôt validé',
  withdrawal: 'Retrait enregistré',
  daily_gain: 'Gain réalisé (24 h)',
  investment: 'Souscription pack',
  referral_bonus: 'Prime parrainage',
  staff_salary: 'Salaire Ambassadeur',
};

const ORDINARY_ALLOWED_TABS = new Set<DashboardTab>([
  'overview',
  'news',
  'portfolio',
  'investments',
  'wallet',
  'market',
  'trading',
  'history',
  'community',
  'referrals',
  'assistant',
  'mobile_app',
  'settings',
]);

export const Dashboard4K: React.FC<Dashboard4KProps> = ({
  profile,
  contracts,
  transactions,
  referrals,
  depositRequests,
  referralMilestones,
  staffGroups,
  allStaffGroups,
  staffPayroll,
  employeePositions,
  myEmployeeContract,
  activeEmployeeCount,
  saspayConfig,
  saspaySettings,
  saspayPayments,
  tickets,
  customHolidays = [],
  initialTab = 'overview',
  loadingData,
  userPhotoUrl = null,
  emailVerified = true,
  isAdmin = false,
  onOpenAdmin,
  onBackToLanding,
  onSignOut,
}) => {
  const isActiveEmployee = myEmployeeContract?.status === 'active';
  // Admin Console and Client Space are strictly separated: Admin sees ordinary Stagiaire dashboard unless holding an active employee contract.
  const canAccessEmployeeTools = isActiveEmployee;
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [tradingSymbol, setTradingSymbol] = useState<string>('GC=F');
  const [hasAutoRoutedEmployee, setHasAutoRoutedEmployee] = useState(false);

  useEffect(() => {
    if (isActiveEmployee && !hasAutoRoutedEmployee && initialTab === 'overview') {
      setHasAutoRoutedEmployee(true);
      setActiveTab('employee_workspace');
    }
  }, [isActiveEmployee, hasAutoRoutedEmployee, initialTab]);
  const [density, setDensity] = useState<DisplayDensity>('uhd4k');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chartPeriod, setChartPeriod] = useState<7 | 30 | 90>(7);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [hideBalance, setHideBalance] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Wallet states (manual deposit request + withdraw from Withdraw Wallet)
  const [walletMode, setWalletMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [walletAmount, setWalletAmount] = useState<string>('3500');
  const [walletOperator, setWalletOperator] = useState<MobileOperatorId>(profile.preferredOperator);
  const [walletPhone, setWalletPhone] = useState<string>(profile.phoneNumber);
  const [depositReference, setDepositReference] = useState<string>('');
  const [targetPlanId, setTargetPlanId] = useState<PlanId | ''>('');
  const [depositProofUrl, setDepositProofUrl] = useState<string>('');
  const [walletBusy, setWalletBusy] = useState(false);

  // Community deep-link state (used by Ambassador Hub button)
  const [communityInitialSubTab, setCommunityInitialSubTab] = useState<'gallery' | 'submit'>('gallery');
  const [communityInitialKind, setCommunityInitialKind] = useState<CommunityProofKind>('withdrawal');
  const [myInvestmentProofs, setMyInvestmentProofs] = useState<CommunityProof[]>([]);

  // Subscribe state
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);

  // Referral copy state
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);

  // History states
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');
  const [txSearch, setTxSearch] = useState('');
  const [ledgerViewMode, setLedgerViewMode] = useState<'ledger' | 'double_entry'>('ledger');

  // Support ticket states
  const [ticketCategory, setTicketCategory] = useState<SupportCategory>('withdrawal');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);

  // Profile settings state
  const [editName, setEditName] = useState(profile.displayName);
  const [editCountry, setEditCountry] = useState<string>(profile.countryCode);
  const [editOperator, setEditOperator] = useState<MobileOperatorId>(profile.preferredOperator);
  const [editPhone, setEditPhone] = useState(profile.phoneNumber);
  const [savingProfile, setSavingProfile] = useState(false);

  const storageKey = `kora_read_notifs_${profile.uid}`;
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')
        ? parsed
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Listen to user's investment proofs for Ambassador compliance checklist
  useEffect(() => {
    const q = query(
      collection(db, 'communityProofs'),
      where('userId', '==', profile.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId),
              displayNameShort: String(data.displayNameShort),
              countryCode: data.countryCode,
              operator: data.operator,
              maskedPhone: String(data.maskedPhone),
              proofKind: data.proofKind || 'withdrawal',
              transactionId: String(data.transactionId),
              reference: String(data.reference),
              amountNet: Number(data.amountNet),
              imageDataUrl: String(data.imageDataUrl),
              imageSha256: String(data.imageSha256),
              status: data.status,
              reportCount: Number(data.reportCount || 0),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
            } as CommunityProof;
          })
          .filter((p) => p.proofKind === 'investment');
        setMyInvestmentProofs(list);
      },
      () => {
        // Non-blocking
      }
    );
    return unsub;
  }, [profile.uid]);

  const pawaPayState = saspayConfig;

  const reconciled = useMemo(
    () => reconcileWalletFromTransactions(profile, transactions, contracts),
    [profile, transactions, contracts]
  );

  // Silent anti-cheat ledger integrity alert (visible exclusively in Larson's Admin Console)
  const [loggedMismatchUid, setLoggedMismatchUid] = useState<string | null>(null);
  useEffect(() => {
    if (
      !loadingData &&
      transactions.length > 0 &&
      !reconciled.isLedgerConsistent &&
      loggedMismatchUid !== profile.uid
    ) {
      setLoggedMismatchUid(profile.uid);
      void logSecurityEventSilently({
        userId: profile.uid,
        userDisplayName: profile.displayName,
        eventType: 'ledger_mismatch',
        severity: 'high',
        summary: `Écart de réconciliation détecté entre solde cumulé (${reconciled.confirmedDepositBalance + reconciled.confirmedWithdrawBalance} FCFA) et grand livre confirmé.`,
      });
    }
  }, [
    loadingData,
    transactions.length,
    reconciled.isLedgerConsistent,
    reconciled.confirmedDepositBalance,
    reconciled.confirmedWithdrawBalance,
    profile.uid,
    profile.displayName,
    loggedMismatchUid,
  ]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  };

  const notifications = useMemo<DashboardNotification[]>(() => {
    const items: DashboardNotification[] = [];

    depositRequests
      .filter((d) => d.status === 'pending')
      .slice(0, 3)
      .forEach((d) => {
        items.push({
          id: `depreq_${d.id}`,
          category: 'wallet',
          title: 'Dépôt en attente de validation',
          message: `Réf. ${d.paymentReference} — en cours de vérification manuelle par Larson.`,
          timestampMs: d.createdAtMs,
          amountLabel: formatFCFA(d.amount),
          read: readNotificationIds.includes(`depreq_${d.id}`),
        });
      });

    transactions.slice(0, 8).forEach((tx) => {
      const category =
        tx.type === 'daily_gain'
          ? 'gain'
          : tx.type === 'referral_bonus'
          ? 'referral'
          : 'wallet';
      items.push({
        id: `tx_${tx.id}`,
        category,
        title: TX_LABELS[tx.type],
        message: `${tx.description} (${tx.reference})`,
        timestampMs: tx.createdAtMs,
        amountLabel: `${tx.type === 'withdrawal' || tx.type === 'investment' ? '-' : '+'}${formatFCFA(tx.amountNet)}`,
        read: readNotificationIds.includes(`tx_${tx.id}`),
      });
    });

    referrals
      .filter((r) => !r.claimed)
      .slice(0, 3)
      .forEach((r) => {
        items.push({
          id: `ref_pending_${r.id}`,
          category: 'referral',
          title: 'Prime filleul investi prête',
          message: `${r.referredName} a activé ${r.planName}.`,
          timestampMs: r.createdAtMs,
          amountLabel: `+${formatFCFA(r.bonusAmount)}`,
          read: readNotificationIds.includes(`ref_pending_${r.id}`),
        });
      });

    tickets.slice(0, 4).forEach((t) => {
      if (t.replyText) {
        items.push({
          id: `ticket_${t.id}`,
          category: 'support',
          title: `Réponse support · ${t.subject}`,
          message: t.replyText,
          timestampMs: t.createdAtMs,
          read: readNotificationIds.includes(`ticket_${t.id}`),
        });
      }
    });

    items.sort((a, b) => b.timestampMs - a.timestampMs);

    if (items.length === 0) {
      items.push({
        id: 'sys_welcome',
        category: 'system',
        title: 'Double portefeuille prêt',
        message:
          'Soumettez une demande de dépôt vérifié pour créditer votre Portefeuille Dépôt et activer votre premier palier long terme.',
        timestampMs: nowMs,
        read: readNotificationIds.includes('sys_welcome'),
      });
    }

    return items.slice(0, 12);
  }, [depositRequests, transactions, referrals, tickets, readNotificationIds, nowMs]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const persistReadIds = (ids: string[]) => {
    setReadNotificationIds(ids);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(ids.slice(-100)));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleMarkAllRead = () => {
    const merged = Array.from(new Set([...readNotificationIds, ...notifications.map((n) => n.id)]));
    persistReadIds(merged);
  };

  const handleMarkOneRead = (id: string) => {
    if (!readNotificationIds.includes(id)) {
      persistReadIds([...readNotificationIds, id]);
    }
  };

  const handleNavigate = (tab: DashboardTab, quickWalletMode?: 'deposit' | 'withdraw') => {
    const targetTab =
      !canAccessEmployeeTools && !ORDINARY_ALLOWED_TABS.has(tab) ? 'overview' : tab;
    if (quickWalletMode) {
      setWalletMode(quickWalletMode);
      setWalletAmount(quickWalletMode === 'deposit' ? '3500' : '2000');
    }
    if (targetTab === 'community') {
      setCommunityInitialSubTab('gallery');
      setCommunityInitialKind('withdrawal');
    }
    setActiveTab(targetTab);
  };

  const handleGoToWalletDepositWithPlan = (planId?: PlanId, amount?: number) => {
    setWalletMode('deposit');
    setTargetPlanId(planId || '');
    setWalletAmount(String(amount || MIN_DEPOSIT_FCFA));
    setActiveTab('wallet');
  };

  const handleSyncGains = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncDailyGainsAndReferralBonuses(profile.uid);
      if (res.creditedGains > 0 || res.claimedBonuses > 0) {
        const parts: string[] = [];
        if (res.creditedGains > 0) {
          parts.push(`+${formatFCFA(res.creditedGains)} de gains (${res.creditedDays} j)`);
        }
        if (res.claimedBonuses > 0) {
          parts.push(`+${formatFCFA(res.claimedBonuses)} de primes parrainage`);
        }
        if (res.unlockedMilestones.length > 0) {
          parts.push(`palier(s) ${res.unlockedMilestones.join(', ')} débloqué(s)`);
        }
        showToast('success', `Portefeuille Retrait actualisé : ${parts.join(' et ')}.`);
      } else {
        showToast('success', 'Portefeuilles synchronisés : aucun nouveau cycle échu pour le moment.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erreur de synchronisation.');
    } finally {
      setSyncing(false);
    }
  };

  const handleWalletSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (walletBusy) return;
    const numericAmount = Math.round(Number(walletAmount));
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      showToast('error', 'Veuillez saisir un montant valide en FCFA.');
      return;
    }

    if (!checkActionVelocity(`wallet_${profile.uid}`, 6, 60_000)) {
      void logSecurityEventSilently({
        userId: profile.uid,
        userDisplayName: profile.displayName,
        eventType: 'velocity_alert',
        severity: 'high',
        summary: `Rafale suspecte d'opérations portefeuille détectée (${walletMode}).`,
      });
      showToast('error', 'Trop de requêtes rapprochées. Veuillez patienter un instant.');
      return;
    }

    setWalletBusy(true);
    try {
      if (walletMode === 'deposit') {
        if (numericAmount < MIN_DEPOSIT_FCFA) {
          throw new Error(`Le dépôt minimum est de ${formatFCFA(MIN_DEPOSIT_FCFA)}.`);
        }
        const reqId = await submitDepositRequest({
          profile,
          amount: numericAmount,
          operator: walletOperator,
          phoneNumber: walletPhone,
          paymentReference: depositReference,
          targetPlanId: targetPlanId || undefined,
          proofImageDataUrl: depositProofUrl || undefined,
        });
        setDepositReference('');
        setDepositProofUrl('');
        setTargetPlanId('');
        showToast(
          'success',
          `Demande de dépôt (${formatFCFA(numericAmount)}) soumise (${reqId}). Validation manuelle par Larson requise avant crédit du Portefeuille Dépôt.`
        );
      } else {
        if (numericAmount < MIN_WITHDRAWAL_FCFA) {
          throw new Error(`Le retrait minimum est de ${formatFCFA(MIN_WITHDRAWAL_FCFA)}.`);
        }
        if (numericAmount > reconciled.confirmedWithdrawBalance) {
          throw new Error('Votre solde du Portefeuille Retrait est insuffisant.');
        }
        const res = await withdrawFunds(profile.uid, numericAmount, walletOperator, walletPhone, {
          countryCode: profile.countryCode,
          customHolidays,
        });
        showToast(
          'success',
          `Retrait de ${formatFCFA(res.amountNet)} net enregistré (${formatFCFA(res.feeAmount)} frais 15 %) · ${res.scheduledLabel} · Réf. ${res.reference}.`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setWalletBusy(false);
    }
  };

  const handleSubscribe = async (plan: InvestmentPlan) => {
    if (subscribingPlanId) return;
    if (reconciled.confirmedDepositBalance < plan.amount) {
      handleGoToWalletDepositWithPlan(plan.id, plan.amount);
      showToast(
        'error',
        `Portefeuille Dépôt insuffisant pour ${plan.name}. Les gains du Portefeuille Retrait ne peuvent pas être réinvestis : soumettez un nouveau dépôt vérifié de ${formatFCFA(plan.amount)}.`
      );
      return;
    }

    setSubscribingPlanId(plan.id);
    try {
      const ref = await subscribeToPlan(profile, plan);
      showToast(
        'success',
        `Formule ${plan.name} activée (${formatFCFA(plan.dailyGain)}/j pendant ${plan.durationDays} j) · Réf. ${ref}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erreur lors de la souscription.');
    } finally {
      setSubscribingPlanId(null);
    }
  };

  const handleCopy = async (kind: 'code' | 'link', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('error', 'Impossible de copier dans le presse-papiers.');
    }
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (txFilter !== 'all' && tx.type !== txFilter) return false;
      if (txSearch.trim()) {
        const q = txSearch.toLowerCase();
        return (
          tx.reference.toLowerCase().includes(q) ||
          tx.description.toLowerCase().includes(q) ||
          (tx.operator || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, txFilter, txSearch]);

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(filteredTransactions.length > 0 ? filteredTransactions : transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `koracapital-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('success', 'Export CSV sécurisé téléchargé.');
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketBusy) return;
    setTicketBusy(true);
    try {
      await createSupportTicket({
        uid: profile.uid,
        userName: profile.displayName,
        countryCode: profile.countryCode,
        subject: ticketSubject,
        category: ticketCategory,
        message: ticketMessage,
      });
      setTicketSubject('');
      setTicketMessage('');
      showToast('success', 'Ticket envoyé et réponse enregistrée dans votre suivi.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Échec de création du ticket.');
    } finally {
      setTicketBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      await updateInvestorSettings(profile.uid, {
        displayName: editName,
        countryCode: editCountry,
        phoneNumber: editPhone,
        preferredOperator: editOperator,
      });
      showToast('success', 'Paramètres et coordonnées Mobile Money mis à jour.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setSavingProfile(false);
    }
  };

  const shareUrl = buildReferralUrl(profile.referralCode);

  const is4K = density === 'uhd4k';
  const { proofs: publicProofs } = usePublicProofs(18);
  const safeActiveTab: DashboardTab =
    !canAccessEmployeeTools && !ORDINARY_ALLOWED_TABS.has(activeTab)
      ? 'overview'
      : activeTab;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex pb-16 lg:pb-0">
      <DashboardSidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        mobileNavOpen={mobileNavOpen}
        onCloseMobileNav={() => setMobileNavOpen(false)}
        isLedgerConsistent={reconciled.isLedgerConsistent}
        confirmedBalance={reconciled.confirmedWithdrawBalance}
        hideBalance={hideBalance}
        isAdmin={isAdmin}
        isActiveEmployee={isActiveEmployee}
        employeeTitle={myEmployeeContract?.positionTitle}
        employeeContractNumber={myEmployeeContract?.contractNumber}
        onOpenAdmin={onOpenAdmin}
        onBackToLanding={onBackToLanding}
        onSignOut={onSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <DashboardHeader
          profile={profile}
          userPhotoUrl={userPhotoUrl}
          emailVerified={emailVerified}
          density={density}
          onChangeDensity={setDensity}
          notifications={notifications}
          unreadCount={unreadCount}
          onMarkAllRead={handleMarkAllRead}
          onMarkOneRead={handleMarkOneRead}
          syncing={syncing}
          onSyncGains={handleSyncGains}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onSelectTab={(tab) => handleNavigate(tab)}
          isAdmin={isAdmin}
          isActiveEmployee={isActiveEmployee}
          onOpenAdmin={onOpenAdmin}
          onBackToLanding={onBackToLanding}
          onSignOut={onSignOut}
        />

        <LiveProofBanderole
          compact
          proofs={publicProofs}
          onCtaClick={() => handleNavigate('community')}
        />

        {toast && (
          <div
            className={`mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4 animate-kora-enter ${
              is4K ? 'max-w-[2400px]' : 'max-w-[1440px]'
            }`}
          >
            <div
              className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Fermer la notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main
          className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-kora-enter ${
            safeActiveTab === 'market' || safeActiveTab === 'trading'
              ? 'max-w-none'
              : is4K
              ? 'max-w-[2400px]'
              : 'max-w-[1440px]'
          }`}
        >
          {safeActiveTab === 'overview' && (
            <OverviewSection
              profile={profile}
              reconciled={reconciled}
              contracts={contracts}
              transactions={transactions}
              referrals={referrals}
              notifications={notifications}
              pawaPayState={pawaPayState}
              loadingData={loadingData}
              is4K={is4K}
              chartPeriod={chartPeriod}
              onPeriodChange={setChartPeriod}
              hideBalance={hideBalance}
              onToggleHideBalance={() => setHideBalance((prev) => !prev)}
              nowMs={nowMs}
              canAccessEmployeeTools={canAccessEmployeeTools}
              onNavigate={handleNavigate}
              onMarkOneRead={handleMarkOneRead}
            />
          )}

          {safeActiveTab === 'news' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <NewsSection onNotify={showToast} />
            </Suspense>
          )}

          {(safeActiveTab === 'portfolio' || safeActiveTab === 'wallet') && (
            <WalletSection
              modeView={safeActiveTab}
              profile={profile}
              reconciled={reconciled}
              contracts={contracts}
              transactions={transactions}
              depositRequests={depositRequests}
              pawaPayState={pawaPayState}
              saspaySettings={saspaySettings}
              saspayPayments={saspayPayments}
              walletMode={walletMode}
              onChangeWalletMode={setWalletMode}
              walletAmount={walletAmount}
              onChangeWalletAmount={setWalletAmount}
              walletOperator={walletOperator}
              onChangeWalletOperator={setWalletOperator}
              walletPhone={walletPhone}
              onChangeWalletPhone={setWalletPhone}
              depositReference={depositReference}
              onChangeDepositReference={setDepositReference}
              targetPlanId={targetPlanId}
              onChangeTargetPlanId={setTargetPlanId}
              depositProofUrl={depositProofUrl}
              onChangeDepositProofUrl={setDepositProofUrl}
              walletBusy={walletBusy}
              customHolidays={customHolidays}
              nowMs={nowMs}
              onSubmitWallet={handleWalletSubmit}
              onNotify={showToast}
            />
          )}

          {safeActiveTab === 'investments' && (
            <InvestmentsSection
              depositBalance={reconciled.confirmedDepositBalance}
              withdrawBalance={reconciled.confirmedWithdrawBalance}
              contracts={contracts}
              subscribingPlanId={subscribingPlanId}
              nowMs={nowMs}
              onSubscribe={handleSubscribe}
              onGoToWalletDeposit={handleGoToWalletDepositWithPlan}
            />
          )}

          {safeActiveTab === 'referrals' && (
            <ReferralsSection
              profile={profile}
              referrals={referrals}
              milestones={referralMilestones}
              shareUrl={shareUrl}
              copiedKey={copiedKey}
              onCopy={handleCopy}
              canAccessEmployeeTools={canAccessEmployeeTools}
              onOpenAmbassador={() => handleNavigate('ambassador')}
            />
          )}

          {canAccessEmployeeTools && safeActiveTab === 'ambassador' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <AmbassadorSection
                profile={profile}
                contracts={contracts}
                staffGroups={staffGroups}
                staffPayroll={staffPayroll}
                myInvestmentProofs={myInvestmentProofs}
                isAdmin={isAdmin}
                onGoToCommunitySubmitInvestment={() => {
                  setCommunityInitialSubTab('submit');
                  setCommunityInitialKind('investment');
                  setActiveTab('community');
                }}
                onGoToInvestments={() => setActiveTab('investments')}
                onGoToReferrals={() => setActiveTab('referrals')}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {canAccessEmployeeTools &&
            (safeActiveTab === 'employee_workspace' ||
              safeActiveTab === 'employee_branch' ||
              safeActiveTab === 'employee_contract') && (
              <Suspense fallback={<SectionLoadingCard />}>
                <EmployeeWorkspaceSection
                  mode={
                    safeActiveTab === 'employee_branch'
                      ? 'branch'
                      : safeActiveTab === 'employee_contract'
                        ? 'contract'
                        : 'workspace'
                  }
                  profile={profile}
                  contracts={contracts}
                  positions={employeePositions}
                  myEmployeeContract={myEmployeeContract}
                  activeEmployeeCount={activeEmployeeCount}
                  allStaffGroups={allStaffGroups}
                  staffPayroll={staffPayroll}
                  myInvestmentProofs={myInvestmentProofs}
                  customHolidays={customHolidays}
                  onGoToInvestments={() => setActiveTab('investments')}
                  onGoToCommunitySubmitInvestment={() => {
                    setCommunityInitialSubTab('submit');
                    setCommunityInitialKind('investment');
                    setActiveTab('community');
                  }}
                  onGoToReferrals={() => setActiveTab('referrals')}
                  onNotify={showToast}
                />
              </Suspense>
            )}

          {safeActiveTab === 'mobile_app' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <MobileAppSection />
            </Suspense>
          )}

          {safeActiveTab === 'history' && (
            <HistorySection
              filteredTransactions={filteredTransactions}
              txFilter={txFilter}
              onChangeTxFilter={setTxFilter}
              txSearch={txSearch}
              onChangeTxSearch={setTxSearch}
              ledgerViewMode={ledgerViewMode}
              onChangeLedgerViewMode={setLedgerViewMode}
              onExportCsv={handleExportCsv}
            />
          )}

          {canAccessEmployeeTools && safeActiveTab === 'documents' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <DocumentsSection
                profile={profile}
                reconciled={reconciled}
                contracts={contracts}
                transactions={transactions}
                onExportCsv={handleExportCsv}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {safeActiveTab === 'market' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <LiveMarketSection
                onTradeSymbol={(symbol) => {
                  setTradingSymbol(symbol);
                  setActiveTab('trading');
                }}
              />
            </Suspense>
          )}

          {safeActiveTab === 'trading' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <TradingDashboard
                profile={profile}
                initialSymbol={tradingSymbol}
                paymentGatewayState={pawaPayState}
                gatewaySettings={saspaySettings}
                customHolidays={customHolidays}
                onBackToMainDashboard={() => setActiveTab('overview')}
                onGoToInvestments={() => setActiveTab('investments')}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {safeActiveTab === 'community' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <CommunitySection
                profile={profile}
                transactions={transactions}
                contracts={contracts}
                initialSubTab={communityInitialSubTab}
                initialSubmitKind={communityInitialKind}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {safeActiveTab === 'assistant' && (
            <Suspense fallback={<SectionLoadingCard />}>
              <AssistantAISection
                profile={profile}
                onOpenSupportTickets={() =>
                  canAccessEmployeeTools ? handleNavigate('support') : handleNavigate('assistant')
                }
              />
            </Suspense>
          )}

          {safeActiveTab === 'settings' && (
            <SettingsSection
              profile={profile}
              isActiveEmployee={isActiveEmployee}
              myEmployeeContract={myEmployeeContract}
              editName={editName}
              onChangeEditName={setEditName}
              editCountry={editCountry}
              onChangeEditCountry={setEditCountry}
              editOperator={editOperator}
              onChangeEditOperator={setEditOperator}
              editPhone={editPhone}
              onChangeEditPhone={setEditPhone}
              savingProfile={savingProfile}
              onSaveProfile={handleProfileSave}
              density={density}
              onChangeDensity={setDensity}
              hideBalance={hideBalance}
              onToggleHideBalance={() => setHideBalance((prev) => !prev)}
            />
          )}

          {canAccessEmployeeTools && safeActiveTab === 'support' && (
            <SupportSection
              tickets={tickets}
              ticketCategory={ticketCategory}
              onChangeCategory={setTicketCategory}
              ticketSubject={ticketSubject}
              onChangeSubject={setTicketSubject}
              ticketMessage={ticketMessage}
              onChangeMessage={setTicketMessage}
              ticketBusy={ticketBusy}
              onSubmitTicket={handleTicketSubmit}
            />
          )}
        </main>
      </div>
    </div>
  );
};
