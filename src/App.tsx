import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { syncDailyGainsAndReferralBonuses } from './services/koraService';
import { DEFAULT_SASPAY_SETTINGS, fetchSasPayServerConfig } from './services/saspayService';
import { DEFAULT_EMPLOYEE_POSITIONS } from './constants/koraData';
import {
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPaySettings,
} from './types/enterprise';
import {
  DepositRequest,
  EmployeeContract,
  EmployeePositionConfig,
  FinancialTransaction,
  InvestmentContract,
  InvestmentPlan,
  ReferralCommission,
  ReferralMilestoneClaim,
  StaffGroup,
  StaffPayrollRecord,
  SupportTicket,
  UserProfile,
} from './types/kora';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { AuthOnboardingModal } from './components/AuthOnboardingModal';
import { Dashboard4K } from './components/Dashboard4K';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { OfflineIndicator } from './components/PWAInstallButton';
import { isLarsonAdmin } from './utils/authRoles';

export const PENDING_REF_STORAGE_KEY = 'kora_pending_ref';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function readStoredReferralCode(): string {
  try {
    const raw = window.localStorage.getItem(PENDING_REF_STORAGE_KEY) || '';
    const clean = raw.trim().toUpperCase();
    return /^[A-Z0-9_-]{6,24}$/.test(clean) ? clean : '';
  } catch {
    return '';
  }
}

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);

  const [viewMode, setViewMode] = useState<'landing' | 'dashboard' | 'admin'>('landing');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [initialReferralCode, setInitialReferralCode] = useState(() => readStoredReferralCode());

  const [contracts, setContracts] = useState<InvestmentContract[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [referrals, setReferrals] = useState<ReferralCommission[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositRequest[]>([]);
  const [referralMilestones, setReferralMilestones] = useState<ReferralMilestoneClaim[]>([]);
  const [staffGroups, setStaffGroups] = useState<StaffGroup[]>([]);
  const [allStaffGroups, setAllStaffGroups] = useState<StaffGroup[]>([]);
  const [staffPayroll, setStaffPayroll] = useState<StaffPayrollRecord[]>([]);
  const [employeePositions, setEmployeePositions] = useState<EmployeePositionConfig[]>(DEFAULT_EMPLOYEE_POSITIONS);
  const [myEmployeeContract, setMyEmployeeContract] = useState<EmployeeContract | null>(null);
  const [activeEmployeeCount, setActiveEmployeeCount] = useState<number>(0);
  const [saspayConfig, setSaspayConfig] = useState<SasPayConfigState>({
    isConfigured: false,
    environment: 'unconfigured',
    supportedCountries: ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'],
  });
  const [saspaySettings, setSaspaySettings] = useState<SasPaySettings>(DEFAULT_SASPAY_SETTINGS);
  const [saspayPayments, setSaspayPayments] = useState<SasPayPaymentRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [hasAutoSyncedUid, setHasAutoSyncedUid] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref && /^[A-Z0-9_-]{6,24}$/i.test(ref.trim())) {
      const clean = ref.trim().toUpperCase();
      setInitialReferralCode(clean);
      try {
        window.localStorage.setItem(PENDING_REF_STORAGE_KEY, clean);
      } catch {
        // Ignore storage quota errors
      }
    } else {
      const stored = readStoredReferralCode();
      if (stored) setInitialReferralCode(stored);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileChecked(false);
        setContracts([]);
        setTransactions([]);
        setReferrals([]);
        setDepositRequests([]);
        setReferralMilestones([]);
        setStaffGroups([]);
        setAllStaffGroups([]);
        setStaffPayroll([]);
        setEmployeePositions(DEFAULT_EMPLOYEE_POSITIONS);
        setMyEmployeeContract(null);
        setActiveEmployeeCount(0);
        setTickets([]);
        setHasAutoSyncedUid(null);
        setViewMode('landing');
      }
    });
    return unsubscribe;
  }, []);

  const uid = authUser?.uid;
  const userIsAdmin = isLarsonAdmin(authUser?.email, authUser?.emailVerified);

  // Subscribe to user profile document
  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingData(true);
    const userPath = `users/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          setProfileChecked(true);
          setAuthModalOpen(false);
          setViewMode((prev) => {
            if (prev === 'dashboard') return 'dashboard';
            return isLarsonAdmin(authUser?.email, authUser?.emailVerified)
              ? 'admin'
              : 'dashboard';
          });
        } else {
          setProfile(null);
          setProfileChecked(true);
          if (isLarsonAdmin(authUser?.email, authUser?.emailVerified)) {
            setViewMode('admin');
          } else {
            setAuthModalOpen(true);
          }
        }
        setLoadingData(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    );
    return unsubscribe;
  }, [authReady, uid, authUser?.email, authUser?.emailVerified]);

  // Auto-sync elapsed daily gains and unclaimed referral bonuses once per session
  useEffect(() => {
    if (!uid || !profile || hasAutoSyncedUid === uid) return;
    setHasAutoSyncedUid(uid);
    void syncDailyGainsAndReferralBonuses(uid).catch((err) => {
      console.error('Auto sync warning:', err);
    });
  }, [uid, profile, hasAutoSyncedUid]);

  // Subscribe to investments, transactions, referrals, and support tickets
  useEffect(() => {
    if (!authReady || !uid || !profile) return;

    const invQuery = query(
      collection(db, 'investments'),
      where('userId', '==', uid),
      limit(50)
    );
    const unsubInv = onSnapshot(
      invQuery,
      (snap) => {
        const list: InvestmentContract[] = snap.docs.map((d) => {
          const data = d.data();
          const startedAtMs = toMillis(data.startedAt);
          const lastCreditedAtMs = toMillis(data.lastCreditedAt);
          const nextCreditAtMs = toMillis(data.nextCreditAt);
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
            startedAtMs,
            lastCreditedAtMs,
            nextCreditAtMs,
          };
        });
        list.sort((a, b) => b.startedAtMs - a.startedAtMs);
        setContracts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'investments');
      }
    );

    const txQuery = query(
      collection(db, 'transactions'),
      where('userId', '==', uid),
      limit(250)
    );
    const unsubTx = onSnapshot(
      txQuery,
      (snap) => {
        const list: FinancialTransaction[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            type: data.type,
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
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'transactions');
      }
    );

    const refQuery = query(
      collection(db, 'referrals'),
      where('sponsorUid', '==', uid),
      limit(100)
    );
    const unsubRef = onSnapshot(
      refQuery,
      (snap) => {
        const list: ReferralCommission[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            sponsorUid: String(data.sponsorUid),
            referredUid: String(data.referredUid),
            referredName: String(data.referredName),
            level: Number(data.level) as 1 | 2 | 3,
            ratePercent: Number(data.ratePercent) as 10 | 5 | 2,
            investmentAmount: Number(data.investmentAmount),
            bonusAmount: Number(data.bonusAmount),
            planName: String(data.planName),
            claimed: Boolean(data.claimed),
            createdAtMs: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReferrals(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'referrals');
      }
    );

    const depReqQuery = query(
      collection(db, 'depositRequests'),
      where('userId', '==', uid),
      limit(50)
    );
    const unsubDepReqs = onSnapshot(
      depReqQuery,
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
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'depositRequests');
      }
    );

    const milestoneQuery = query(
      collection(db, 'referralMilestones'),
      where('userId', '==', uid),
      limit(10)
    );
    const unsubMilestones = onSnapshot(
      milestoneQuery,
      (snap) => {
        const list: ReferralMilestoneClaim[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            tier: Number(data.tier) as 5 | 10 | 100,
            bonusAmount: Number(data.bonusAmount),
            unlocksAmbassador: Boolean(data.unlocksAmbassador),
            createdAtMs: toMillis(data.createdAt),
          };
        });
        setReferralMilestones(list);
      },
      () => {
        // Non-blocking fallback
      }
    );

    const groupQuery = query(
      collection(db, 'staffGroups'),
      limit(150)
    );
    const unsubGroups = onSnapshot(
      groupQuery,
      (snap) => {
        const list: StaffGroup[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: String(data.ownerUid),
            ownerName: String(data.ownerName),
            name: String(data.name),
            platform: data.platform,
            inviteUrl: String(data.inviteUrl),
            memberCountEstimate: Number(data.memberCountEstimate || 0),
            groupType: data.groupType ? data.groupType : undefined,
            approvalStatus: data.approvalStatus ? data.approvalStatus : undefined,
            assignedGroupNumber: data.assignedGroupNumber ? String(data.assignedGroupNumber) : undefined,
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
            reviewedAtMs: data.reviewedAt ? toMillis(data.reviewedAt) : undefined,
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAllStaffGroups(list);
        setStaffGroups(list.filter((g) => g.ownerUid === uid));
      },
      () => {
        // Non-blocking fallback
      }
    );

    const posQuery = query(collection(db, 'employeePositions'), limit(10));
    const unsubPositions = onSnapshot(
      posQuery,
      (snap) => {
        if (snap.empty) {
          setEmployeePositions(DEFAULT_EMPLOYEE_POSITIONS);
          return;
        }
        const byId = new Map<string, EmployeePositionConfig>(
          DEFAULT_EMPLOYEE_POSITIONS.map((p) => [p.id, p])
        );
        snap.docs.forEach((d) => {
          const data = d.data();
          byId.set(d.id, {
            id: d.id as EmployeePositionConfig['id'],
            title: String(data.title),
            description: data.description ? String(data.description) : '',
            rank: (Number(data.rank) || 1) as 1 | 2 | 3 | 4,
            monthlySalaryFcfa: Number(data.monthlySalaryFcfa || 30000),
            maxSeats: Number(data.maxSeats || 1),
            employmentMode: 'full_time',
            capitalTargetFcfa: Number(data.capitalTargetFcfa || 0),
            profitTargetFcfa: Number(data.profitTargetFcfa || 0),
            minActiveInvestors: Number(data.minActiveInvestors || 10),
            aiProposal: data.aiProposal ? data.aiProposal : undefined,
            authorizedBy: data.authorizedBy ? String(data.authorizedBy) : undefined,
            authorizedAtMs: data.authorizedAt ? toMillis(data.authorizedAt) : undefined,
            updatedAtMs: toMillis(data.updatedAt),
          });
        });
        setEmployeePositions(Array.from(byId.values()).sort((a, b) => a.rank - b.rank));
      },
      () => {
        // Non-blocking fallback
      }
    );

    const unsubMyContract = onSnapshot(
      doc(db, 'employeeContracts', uid),
      (snap) => {
        if (!snap.exists()) {
          setMyEmployeeContract(null);
          return;
        }
        const data = snap.data();
        setMyEmployeeContract({
          id: snap.id,
          userId: String(data.userId),
          userName: String(data.userName),
          userEmail: String(data.userEmail),
          positionId: data.positionId,
          positionTitle: String(data.positionTitle),
          monthlySalaryFcfa: Number(data.monthlySalaryFcfa || 30000),
          contractNumber: String(data.contractNumber || 'PENDING'),
          origin: data.origin,
          status: data.status,
          fullTimeCommitment: Boolean(data.fullTimeCommitment),
          termsAccepted: Boolean(data.termsAccepted),
          termsAcceptedAtMs: data.termsAcceptedAt ? toMillis(data.termsAcceptedAt) : undefined,
          capitalTargetFcfa: Number(data.capitalTargetFcfa || 0),
          profitTargetFcfa: Number(data.profitTargetFcfa || 0),
          minActiveInvestors: Number(data.minActiveInvestors || 10),
          currentCapitalFcfa: Number(data.currentCapitalFcfa || 0),
          currentProfitFcfa: Number(data.currentProfitFcfa || 0),
          approvedBy: data.approvedBy ? String(data.approvedBy) : undefined,
          approvedAtMs: data.approvedAt ? toMillis(data.approvedAt) : undefined,
          adminNote: data.adminNote ? String(data.adminNote) : undefined,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        });
      },
      () => {
        // Non-blocking fallback
      }
    );

    const activeEmpQuery = query(
      collection(db, 'employeeContracts'),
      where('status', '==', 'active'),
      limit(60)
    );
    const unsubActiveEmpCount = onSnapshot(
      activeEmpQuery,
      (snap) => setActiveEmployeeCount(snap.size),
      () => {
        // Non-blocking fallback
      }
    );

    const payrollQuery = query(
      collection(db, 'staffPayroll'),
      where('staffUid', '==', uid),
      limit(24)
    );
    const unsubPayroll = onSnapshot(
      payrollQuery,
      (snap) => {
        const list: StaffPayrollRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            staffUid: String(data.staffUid),
            staffName: String(data.staffName),
            monthKey: String(data.monthKey),
            amount: Number(data.amount),
            positionId: data.positionId ? data.positionId : undefined,
            positionTitle: data.positionTitle ? String(data.positionTitle) : undefined,
            proofId: data.proofId ? String(data.proofId) : undefined,
            status: data.status,
            paidBy: String(data.paidBy),
            createdAtMs: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setStaffPayroll(list);
      },
      () => {
        // Non-blocking fallback
      }
    );

    const ticketQuery = query(
      collection(db, 'supportTickets'),
      where('userId', '==', uid),
      limit(50)
    );
    const unsubTickets = onSnapshot(
      ticketQuery,
      (snap) => {
        const list: SupportTicket[] = snap.docs.map((d) => {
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
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'supportTickets');
      }
    );

    void fetchSasPayServerConfig().then((cfg) => {
      setSaspayConfig(cfg);
    });

    let unsubSasPaySettings: (() => void) | undefined;
    let unsubSasPayPayments: (() => void) | undefined;

    if (userIsAdmin) {
      unsubSasPaySettings = onSnapshot(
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
        () => {
          // Non-blocking fallback
        }
      );

      const saspayPayQuery = query(
        collection(db, 'saspayPayments'),
        where('userId', '==', uid),
        limit(40)
      );
      unsubSasPayPayments = onSnapshot(
        saspayPayQuery,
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
        () => {
          // Non-blocking fallback
        }
      );
    } else {
      setSaspaySettings(DEFAULT_SASPAY_SETTINGS);
      setSaspayPayments([]);
    }

    return () => {
      unsubInv();
      unsubTx();
      unsubRef();
      unsubDepReqs();
      unsubMilestones();
      unsubGroups();
      unsubPositions();
      unsubMyContract();
      unsubActiveEmpCount();
      unsubPayroll();
      unsubSasPaySettings?.();
      unsubSasPayPayments?.();
      unsubTickets();
    };
  }, [authReady, uid, profile?.uid, userIsAdmin]);

  const handleGoogleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleOpenAuth = (_preselectedPlan?: InvestmentPlan) => {
    setAuthModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090D16] flex items-center justify-center text-slate-300">
        <div className="text-center space-y-3">
          <p className="text-lg font-bold text-white font-display tracking-tight">KoraCapital</p>
          <p className="text-xs text-slate-400">Initialisation de votre espace sécurisé...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {viewMode === 'admin' && authUser && userIsAdmin ? (
        <AdminDashboard
          adminEmail={authUser.email || ''}
          emailVerified={authUser.emailVerified}
          onSwitchToClientView={() => {
            if (profile) {
              setViewMode('dashboard');
            } else {
              setAuthModalOpen(true);
            }
          }}
          onSignOut={handleSignOut}
        />
      ) : viewMode === 'dashboard' && authUser && profile ? (
        <Dashboard4K
          profile={profile}
          contracts={contracts}
          transactions={transactions}
          referrals={referrals}
          depositRequests={depositRequests}
          referralMilestones={referralMilestones}
          staffGroups={staffGroups}
          allStaffGroups={allStaffGroups}
          staffPayroll={staffPayroll}
          employeePositions={employeePositions}
          myEmployeeContract={myEmployeeContract}
          activeEmployeeCount={activeEmployeeCount}
          saspayConfig={saspayConfig}
          saspaySettings={saspaySettings}
          saspayPayments={saspayPayments}
          tickets={tickets}
          loadingData={loadingData}
          userPhotoUrl={authUser.photoURL ?? null}
          emailVerified={authUser.emailVerified}
          isAdmin={userIsAdmin}
          onOpenAdmin={userIsAdmin ? () => setViewMode('admin') : undefined}
          onBackToLanding={() => setViewMode('landing')}
          onSignOut={handleSignOut}
        />
      ) : (
        <LandingPage
          isAuthenticated={Boolean(authUser)}
          hasProfile={Boolean(profile)}
          onOpenAuth={handleOpenAuth}
          onGoToDashboard={() => setViewMode(userIsAdmin ? 'admin' : 'dashboard')}
        />
      )}

      <AuthOnboardingModal
        isOpen={
          authModalOpen ||
          (Boolean(authUser) && profileChecked && !profile && !userIsAdmin)
        }
        authUser={authUser}
        initialReferralCode={initialReferralCode}
        onGoogleSignIn={handleGoogleSignIn}
        onProfileCreated={(created) => {
          setProfile(created);
          setAuthModalOpen(false);
          setViewMode('dashboard');
        }}
        onClose={() => setAuthModalOpen(false)}
      />

      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
