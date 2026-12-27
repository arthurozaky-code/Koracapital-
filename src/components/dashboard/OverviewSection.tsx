import React from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Headphones,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatFCFA,
  INVESTMENT_PLANS,
  MIN_WITHDRAWAL_FCFA,
} from '../../constants/koraData';
import { ReconciledWalletMetrics } from '../../services/ledgerReconciliation';
import { DashboardNotification, SasPayConfigState } from '../../types/enterprise';
import {
  DashboardTab,
  FinancialTransaction,
  InvestmentContract,
  ReferralCommission,
  UserProfile,
} from '../../types/kora';
import {
  AssetAllocationDonut,
  CashflowComparisonChart,
  PortfolioEvolutionChart,
} from '../Charts4K';
import { ProductImage } from '../ProductImage';

interface OverviewSectionProps {
  profile: UserProfile;
  reconciled: ReconciledWalletMetrics;
  contracts: InvestmentContract[];
  transactions: FinancialTransaction[];
  referrals: ReferralCommission[];
  notifications: DashboardNotification[];
  pawaPayState: SasPayConfigState;
  loadingData: boolean;
  is4K: boolean;
  chartPeriod: 7 | 30 | 90;
  onPeriodChange: (days: 7 | 30 | 90) => void;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  nowMs: number;
  onNavigate: (tab: DashboardTab, quickWalletMode?: 'deposit' | 'withdraw') => void;
  onMarkOneRead: (id: string) => void;
}

function formatCountdown(nextCreditAtMs: number, nowMs: number): string {
  const diff = Math.max(0, nextCreditAtMs - nowMs);
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  profile,
  reconciled,
  contracts,
  transactions,
  referrals,
  notifications,
  pawaPayState,
  loadingData,
  is4K,
  chartPeriod,
  onPeriodChange,
  hideBalance,
  onToggleHideBalance,
  nowMs,
  onNavigate,
  onMarkOneRead,
}) => {
  const activeContracts = contracts.filter((c) => c.status === 'active');
  const activeCapital = activeContracts.reduce((sum, c) => sum + c.amount, 0);
  const dailyYieldRate = activeContracts.reduce((sum, c) => sum + c.dailyGain, 0);
  const totalRealizedGains =
    reconciled.confirmedDailyGains +
    reconciled.confirmedReferralBonuses +
    reconciled.confirmedStaffSalary;
  const expectedRemainingReturn = activeContracts.reduce((sum, c) => {
    const remainingDays = Math.max(0, c.durationDays - c.daysCredited);
    return sum + remainingDays * c.dailyGain;
  }, 0);
  const realizedRoiPercent =
    reconciled.confirmedInvestments > 0
      ? (totalRealizedGains / reconciled.confirmedInvestments) * 100
      : 0;

  const primaryContract = activeContracts[0] ?? null;
  const primaryPlanMeta = primaryContract
    ? INVESTMENT_PLANS.find((p) => p.id === primaryContract.planId) || INVESTMENT_PLANS[0]
    : null;
  const primaryPct = primaryContract
    ? Math.min(100, Math.round((primaryContract.daysCredited / primaryContract.durationDays) * 100))
    : 0;

  const displayAmount = (val: number) => (hideBalance ? '•••••• FCFA' : formatFCFA(val));

  return (
    <div className="space-y-6">
      {/* TOP HERO ROW: Strict Dual Wallets (Dépôt + Retrait) + 4 Colored Quick Actions */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Portefeuille Dépôt : Bleu Électrique (investissements uniquement) */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F62FE] via-[#0B46B8] to-[#082468] border border-blue-400/30 p-5 sm:p-6 flex flex-col justify-between shadow-lg shadow-blue-950/40">
            <div className="flex items-start justify-between gap-4 relative z-10">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <Wallet className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-blue-100">
                      Portefeuille Dépôt (Investissements)
                    </span>
                    <button
                      type="button"
                      onClick={onToggleHideBalance}
                      aria-label={hideBalance ? 'Afficher les soldes' : 'Masquer les soldes'}
                      className="p-1 rounded-md text-blue-100 hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight mt-1">
                    {displayAmount(reconciled.confirmedDepositBalance)}
                  </p>
                  <p className="text-[11px] text-blue-100/85 mt-1.5">
                    Alimenté par dépôts validés manuellement · Réservé aux souscriptions (non retirable)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Portefeuille Retrait : Vert Émeraude (gains, primes & salaire — non réinvestissable) */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#059669] via-[#047857] to-[#064E3B] border border-emerald-400/30 p-5 sm:p-6 flex flex-col justify-between shadow-lg shadow-emerald-950/40">
            <div className="flex items-start justify-between gap-4 relative z-10">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-emerald-100 block">
                    Portefeuille Retrait (Gains &amp; Primes)
                  </span>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight mt-1">
                    {displayAmount(reconciled.confirmedWithdrawBalance)}
                  </p>
                  <p className="text-[11px] text-emerald-100/85 mt-1.5">
                    Gains quotidiens, primes parrainage &amp; salaire Ambassadeur · Non réinvestissable
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Colored Quick Action Cards (Dépôts: Vert, Retraits: Violet, Investissements: Or, Parrainage: Orange) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('wallet', 'deposit')}
            className="rounded-2xl bg-gradient-to-br from-[#16A34A] to-[#14532D] border border-green-400/30 p-4 text-center flex flex-col items-center justify-center gap-2 hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <ArrowDownToLine className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-white block">Déposer</span>
              <span className="text-[11px] text-green-100/90 block mt-0.5">Créditer Dépôt</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('wallet', 'withdraw')}
            className="rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#4C1D95] border border-violet-400/30 p-4 text-center flex flex-col items-center justify-center gap-2 hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <ArrowUpFromLine className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-white block">Retirer</span>
              <span className="text-[11px] text-violet-100/90 block mt-0.5">
                Dès {formatFCFA(MIN_WITHDRAWAL_FCFA)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('investments')}
            className="rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#9A7215] border border-amber-200/40 p-4 text-center flex flex-col items-center justify-center gap-2 hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#081124]/20 flex items-center justify-center text-[#081124]">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-extrabold text-[#081124] block">Investir</span>
              <span className="text-[11px] font-medium text-[#1F1706] block mt-0.5">
                90–180 j (1×/palier)
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('referrals')}
            className="rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#9A3412] border border-orange-400/30 p-4 text-center flex flex-col items-center justify-center gap-2 hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-white block">Parrainer</span>
              <span className="text-[11px] text-orange-100/90 block mt-0.5">50 F + Paliers</span>
            </div>
          </button>
        </div>
      </section>

      {/* MIDDLE ROW: Chart + Colored Function Cards (left 8) & Active Investments Gold Card (right 4) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-4">
          <PortfolioEvolutionChart
            contracts={contracts}
            transactions={transactions}
            periodDays={chartPeriod}
            onPeriodChange={onPeriodChange}
            is4K={is4K}
          />

          {/* Functional Colored KPI Cards Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* Capital investi : Bleu nuit */}
            <div className="rounded-2xl bg-gradient-to-br from-[#10234A] to-[#081226] border border-blue-400/25 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-blue-200">Capital investi</span>
                <Wallet className="w-4 h-4 text-blue-300" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums">
                {displayAmount(activeCapital)}
              </p>
              <p className="text-[11px] text-blue-200/75">
                {activeContracts.length} contrat{activeContracts.length > 1 ? 's' : ''} actif{activeContracts.length > 1 ? 's' : ''}
              </p>
            </div>

            {/* Gains réalisés : Vert émeraude */}
            <div className="rounded-2xl bg-gradient-to-br from-[#065F46] to-[#043D2D] border border-emerald-400/25 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-emerald-100">Gains réalisés</span>
                <TrendingUp className="w-4 h-4 text-emerald-300" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums">
                {displayAmount(totalRealizedGains)}
              </p>
              <p className="text-[11px] text-emerald-200/80">
                ROI {realizedRoiPercent.toFixed(1)} %
              </p>
            </div>

            {/* Dépôts : Vert */}
            <div className="rounded-2xl bg-gradient-to-br from-[#15803D] to-[#14532D] border border-green-400/25 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-green-100">Dépôts</span>
                <ArrowDownToLine className="w-4 h-4 text-green-200" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums">
                {displayAmount(reconciled.confirmedDeposits)}
              </p>
              <p className="text-[11px] text-green-100/80">Total confirmé</p>
            </div>

            {/* Retraits : Violet */}
            <div className="rounded-2xl bg-gradient-to-br from-[#6D28D9] to-[#4C1D95] border border-violet-400/25 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-violet-100">Retraits</span>
                <ArrowUpFromLine className="w-4 h-4 text-violet-200" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums">
                {displayAmount(reconciled.confirmedWithdrawalsNet)}
              </p>
              <p className="text-[11px] text-violet-100/80">Net versé</p>
            </div>

            {/* Parrainage : Orange */}
            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#9A3412] border border-orange-400/25 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-orange-100">Parrainage</span>
                <Users className="w-4 h-4 text-orange-200" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums">
                {displayAmount(reconciled.confirmedReferralBonuses)}
              </p>
              <p className="text-[11px] text-orange-100/80">
                {referrals.length} commission{referrals.length > 1 ? 's' : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Mes Investissements (Gold Card) + Allocation Donut */}
        <div className="xl:col-span-4 space-y-6">
          {/* Investissements : Or */}
          <div className="rounded-2xl bg-gradient-to-br from-[#2B200B] via-[#181411] to-[#0B152A] border border-[#E6B949]/40 p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#E6B949]" />
                <h3 className="text-base font-bold text-white tracking-tight">
                  Mes investissements
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('investments')}
                className="text-xs font-semibold text-[#E6B949] hover:text-[#F6D377] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Voir tout</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingData ? (
              <div className="h-36 rounded-xl bg-white/5 animate-pulse" />
            ) : primaryContract && primaryPlanMeta ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-xl overflow-hidden border border-[#E6B949]/35 shrink-0 bg-[#081124]">
                    <ProductImage
                      src={primaryPlanMeta.imageUrl}
                      alt={primaryContract.planName}
                      sectorLabel={primaryContract.sector}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold text-[#E6B949] block">
                      Contrat actif ({activeContracts.length} en cours)
                    </span>
                    <h4 className="text-base font-extrabold text-white truncate">
                      {primaryContract.planName}
                    </h4>
                    <p className="text-xs text-slate-300 font-mono tabular-nums mt-0.5">
                      +{formatFCFA(primaryContract.dailyGain)} / jour · {formatFCFA(primaryContract.amount)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2.5 bg-black/40 border border-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#E6B949] to-[#B48327] rounded-full"
                      style={{ width: `${Math.max(4, primaryPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono tabular-nums">
                    <span>
                      Durée : {primaryContract.daysCredited} / {primaryContract.durationDays} j ({primaryPct} %)
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#E6B949]">
                      <Clock className="w-3 h-3" />
                      {formatCountdown(primaryContract.nextCreditAtMs, nowMs)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('investments')}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] hover:brightness-105 text-[#081124] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>Voir les détails</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#E6B949] block">
                    6 produits CEMAC disponibles
                  </span>
                  <h4 className="text-base font-bold text-white">
                    Aucun contrat actif pour le moment
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Choisissez un premier placement dès 3 500 FCFA avec suivi quotidien transparent de vos rendements.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('investments')}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] hover:brightness-105 text-[#081124] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>Explorer les investissements</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <AssetAllocationDonut contracts={contracts} />
        </div>
      </section>

      {/* BOTTOM ROW: Transactions + Financial Stats (left 7) & Important Notifications + Trust Card (right 5) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          {/* Dernières transactions */}
          <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Transactions récentes
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Derniers mouvements confirmés ou en attente sur votre compte
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-semibold text-[#38BDF8] hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Voir tout</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {transactions.length === 0 ? (
              <div className="border border-dashed border-white/15 rounded-xl p-6 text-center space-y-2">
                <p className="text-xs text-slate-300">
                  Aucune opération enregistrée dans votre grand livre pour le moment.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('wallet', 'deposit')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0F62FE] text-white text-xs font-semibold cursor-pointer"
                >
                  Enregistrer un premier dépôt
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {transactions.slice(0, 6).map((tx) => {
                  const isCredit =
                    tx.type === 'deposit' ||
                    tx.type === 'daily_gain' ||
                    tx.type === 'referral_bonus' ||
                    tx.type === 'staff_salary';
                  return (
                    <div
                      key={tx.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            tx.type === 'deposit'
                              ? 'bg-green-500/20 text-green-400'
                              : tx.type === 'withdrawal'
                              ? 'bg-violet-500/20 text-violet-300'
                              : tx.type === 'daily_gain'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : tx.type === 'referral_bonus'
                              ? 'bg-orange-500/20 text-orange-300'
                              : tx.type === 'staff_salary'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-amber-500/20 text-[#E6B949]'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownToLine className="w-4 h-4" />
                          ) : (
                            <ArrowUpFromLine className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {tx.description}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono truncate">
                            {new Date(tx.createdAtMs).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            · {tx.reference}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-bold font-mono tabular-nums block ${
                            isCredit ? 'text-emerald-400' : 'text-slate-100'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {hideBalance ? '••••' : formatFCFA(tx.amountNet)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {tx.status === 'completed' ? 'Confirmé' : 'En cours'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <CashflowComparisonChart transactions={transactions} />
        </div>

        <div className="xl:col-span-5 space-y-6">
          {/* Notifications importantes : Gris bleuté */}
          <div className="rounded-2xl bg-gradient-to-br from-[#23324D] to-[#141F33] border border-slate-400/25 p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-200" />
                <h3 className="text-base font-bold text-white tracking-tight">
                  Notifications importantes
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-300">
                {notifications.filter((n) => !n.read).length} non lue(s)
              </span>
            </div>

            <div className="space-y-2.5">
              {notifications.slice(0, 4).map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => onMarkOneRead(notif.id)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                    notif.read
                      ? 'bg-[#0E1729]/60 border-white/10 hover:bg-[#0E1729]'
                      : 'bg-[#0E1729] border-sky-400/35 hover:border-sky-300/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">{notif.title}</span>
                    {notif.amountLabel && (
                      <span className="text-[11px] font-mono font-bold text-[#E6B949] shrink-0 tabular-nums">
                        {notif.amountLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{notif.message}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Statistiques Financières */}
          <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 space-y-3">
            <h3 className="text-base font-bold text-white tracking-tight">
              Statistiques financières
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-white/10">
                <span className="text-slate-400">Placements cumulés confirmés</span>
                <span className="font-mono tabular-nums font-bold text-white">
                  {displayAmount(reconciled.confirmedInvestments)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-white/10">
                <span className="text-slate-400">Gains restants attendus (actifs)</span>
                <span className="font-mono tabular-nums font-bold text-[#E6B949]">
                  {displayAmount(expectedRemainingReturn)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-white/10">
                <span className="text-slate-400">Rythme contractuel journalier</span>
                <span className="font-mono tabular-nums font-bold text-emerald-400">
                  +{formatFCFA(dailyYieldRate)} / 24 h
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Intégrité du grand livre</span>
                <span
                  className={`font-semibold ${
                    reconciled.isLedgerConsistent ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {reconciled.isLedgerConsistent ? 'Synchronisé (0 écart)' : 'Écart détecté'}
                </span>
              </div>
            </div>
          </div>

          {/* KoraCapital Trust Card */}
          <div className="rounded-2xl bg-gradient-to-br from-[#0D3C96] via-[#0B2358] to-[#081226] border border-blue-400/25 p-5 lg:p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#E6B949]">KoraCapital</span>
              <span className="text-[11px] font-mono text-blue-200">
                Paiement sécurisé : {pawaPayState.isConfigured ? 'Disponible' : 'Sur validation'}
              </span>
            </div>
            <h3 className="text-base font-bold text-white leading-snug">
              Votre partenaire financier CEMAC transparent
            </h3>
            <p className="text-xs text-blue-100/85 leading-relaxed">
              {pawaPayState.isConfigured
                ? 'Chaque opération de dépôt est vérifiée de manière sécurisée avant crédit sur votre compte.'
                : 'Soldes calculés sur vos opérations confirmées. Les dépôts avec référence sont vérifiés avant crédit.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] font-bold text-xs hover:brightness-105 transition-all cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Parler à l’Assistante IA</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Trust Strip (Real Functional Actions, No Security Tab / No Fake Telemetry) */}
      <footer className="rounded-2xl bg-[#081226] border border-white/10 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-[#E6B949]" />
            <span>Assistante IA CEMAC</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#38BDF8]" />
            <span>Communauté des retraits</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Relevés et transparence</span>
          </button>
        </div>
        <span className="text-xs font-semibold italic text-[#E6B949]">
          KoraCapital — Ensemble vers la réussite · {profile.countryCode}
        </span>
      </footer>
    </div>
  );
};
