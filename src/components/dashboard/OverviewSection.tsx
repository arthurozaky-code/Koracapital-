import React from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Bell,
  Bot,
  CandlestickChart,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Headphones,
  Newspaper,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatFCFA,
  MIN_WITHDRAWAL_FCFA,
} from '../../constants/koraData';
import { useProductCatalog } from '../../hooks/useProductCatalog';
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
import { KoraBannerCarousel } from './KoraBannerCarousel';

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
  canAccessEmployeeTools?: boolean;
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
  canAccessEmployeeTools = false,
  onNavigate,
  onMarkOneRead,
}) => {
  const { allProducts } = useProductCatalog();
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
    ? allProducts.find((p) => p.id === primaryContract.planId) || allProducts[0]
    : null;
  const primaryPct = primaryContract
    ? Math.min(100, Math.round((primaryContract.daysCredited / primaryContract.durationDays) * 100))
    : 0;

  const displayAmount = (val: number) => (hideBalance ? '•••••• FCFA' : formatFCFA(val));

  return (
    <div className="space-y-6">
      {/* TOP CORPORATE CAROUSEL: Visible, auto-scrolling KoraCapital presentation */}
      <KoraBannerCarousel onNavigate={(tab) => onNavigate(tab)} />

      {/* DUAL WALLETS + 5 QUICK ACTIONS (including Actualités IA & Trading 4K) */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Portefeuille Dépôt : Bleu Royal sobre */}
          <div className="relative overflow-hidden rounded-2xl bg-[#1E40AF] border border-[#1E3A8A] p-5 sm:p-6 flex flex-col justify-between shadow-sm">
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
                  <p className="text-[11px] text-blue-100 mt-1.5">
                    Alimenté par dépôts validés · Réservé aux souscriptions (non retirable)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Portefeuille Retrait : Vert Émeraude institutionnel */}
          <div className="relative overflow-hidden rounded-2xl bg-[#047857] border border-[#065F46] p-5 sm:p-6 flex flex-col justify-between shadow-sm">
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
                  <p className="text-[11px] text-emerald-100 mt-1.5">
                    Gains quotidiens, primes parrainage &amp; salaire Ambassadeur · Non réinvestissable
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 5 Clean Quick Action Cards (Déposer, Retirer, Investir, Trading 4K, Actualités IA) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('wallet', 'deposit')}
            className="rounded-2xl bg-[#FFFFFF] hover:bg-[#F1F5F9] border border-emerald-200 p-4 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
              <ArrowDownToLine className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-[#0F172A] block whitespace-nowrap">Déposer</span>
              <span className="text-[11px] text-[#64748B] block mt-0.5">Créditer Dépôt</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('wallet', 'withdraw')}
            className="rounded-2xl bg-[#FFFFFF] hover:bg-[#F8FAFC] border border-violet-200 p-4 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center text-violet-700">
              <ArrowUpFromLine className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-[#0F172A] block whitespace-nowrap">Retirer</span>
              <span className="text-[11px] text-[#475569] block mt-0.5">
                Dès {formatFCFA(MIN_WITHDRAWAL_FCFA)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('investments')}
            className="rounded-2xl bg-[#1E40AF] hover:bg-[#1D4ED8] p-4 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-extrabold text-white block whitespace-nowrap">Investir</span>
              <span className="text-[11px] font-medium text-blue-100 block mt-0.5">
                90–100 j · 6 packs
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('trading')}
            className="rounded-2xl bg-[#FFFFFF] hover:bg-[#F1F5F9] border border-[#BFDBFE] p-4 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-[#1E40AF]">
              <CandlestickChart className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-[#0F172A] block whitespace-nowrap">Trading IA</span>
              <span className="text-[11px] text-[#64748B] block mt-0.5">4K · 70/30</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('news')}
            className="col-span-2 sm:col-span-1 rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#FFFFFF] hover:from-[#DBEAFE] border border-[#BFDBFE] p-4 text-center flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-[#1E40AF]">
              <Newspaper className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-[#1E40AF] block whitespace-nowrap">Actualités</span>
              <span className="text-[11px] text-[#475569] block mt-0.5">Tourisme &amp; CEMAC</span>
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
            {/* Capital investi */}
            <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#1E40AF]">Capital investi</span>
                <Wallet className="w-4 h-4 text-[#1E40AF]" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
                {displayAmount(activeCapital)}
              </p>
              <p className="text-[11px] text-[#1E3A8A]">
                {activeContracts.length} contrat{activeContracts.length > 1 ? 's' : ''} actif{activeContracts.length > 1 ? 's' : ''}
              </p>
            </div>

            {/* Gains réalisés */}
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-emerald-800">Gains réalisés</span>
                <TrendingUp className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
                {displayAmount(totalRealizedGains)}
              </p>
              <p className="text-[11px] text-emerald-800">
                ROI {realizedRoiPercent.toFixed(1)} %
              </p>
            </div>

            {/* Dépôts */}
            <div className="rounded-2xl bg-green-50 border border-green-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-green-800">Dépôts</span>
                <ArrowDownToLine className="w-4 h-4 text-green-700" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
                {displayAmount(reconciled.confirmedDeposits)}
              </p>
              <p className="text-[11px] text-green-800">Total confirmé</p>
            </div>

            {/* Retraits */}
            <div className="rounded-2xl bg-violet-50 border border-violet-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-violet-800">Retraits</span>
                <ArrowUpFromLine className="w-4 h-4 text-violet-700" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
                {displayAmount(reconciled.confirmedWithdrawalsNet)}
              </p>
              <p className="text-[11px] text-violet-800">Net versé</p>
            </div>

            {/* Parrainage */}
            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-orange-50 border border-orange-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-orange-800">Parrainage</span>
                <Users className="w-4 h-4 text-orange-700" />
              </div>
              <p className="text-base sm:text-lg font-extrabold text-[#0F172A] font-mono tabular-nums">
                {displayAmount(reconciled.confirmedReferralBonuses)}
              </p>
              <p className="text-[11px] text-orange-800">
                {referrals.length} commission{referrals.length > 1 ? 's' : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Mes Investissements (Gold Card) + Allocation Donut */}
        <div className="xl:col-span-4 space-y-6">
          {/* Investissements : Or */}
          <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFC] to-[#FFFFFF] border border-[#BFDBFE] p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#1E40AF]" />
                <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
                  Mes investissements
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('investments')}
                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Voir tout</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingData ? (
              <div className="h-36 rounded-xl bg-[#F8FAFC] animate-pulse" />
            ) : primaryContract && primaryPlanMeta ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-xl overflow-hidden border border-[#BFDBFE] shrink-0 bg-[#FFFFFF]">
                    <ProductImage
                      src={primaryPlanMeta.imageUrl}
                      alt={primaryContract.planName}
                      sectorLabel={primaryContract.sector}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold text-[#1E40AF] block">
                      Contrat actif ({activeContracts.length} en cours)
                    </span>
                    <h4 className="text-base font-extrabold text-[#0F172A] truncate">
                      {primaryContract.planName}
                    </h4>
                    <p className="text-xs text-[#475569] font-mono tabular-nums mt-0.5">
                      +{formatFCFA(primaryContract.dailyGain)} / jour · {formatFCFA(primaryContract.amount)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#1E40AF] to-[#3B82F6] rounded-full"
                      style={{ width: `${Math.max(4, primaryPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#475569] font-mono tabular-nums">
                    <span>
                      Durée : {primaryContract.daysCredited} / {primaryContract.durationDays} j ({primaryPct} %)
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#1E40AF]">
                      <Clock className="w-3 h-3" />
                      {formatCountdown(primaryContract.nextCreditAtMs, nowMs)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('investments')}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:brightness-105 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>Voir les détails</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[#1E40AF] block">
                    6 produits CEMAC disponibles
                  </span>
                  <h4 className="text-base font-bold text-[#0F172A]">
                    Aucun contrat actif pour le moment
                  </h4>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    Choisissez un premier placement dès 3 500 FCFA avec suivi quotidien transparent de vos rendements.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('investments')}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:brightness-105 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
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
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
                  Transactions récentes
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Derniers mouvements confirmés ou en attente sur votre compte
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1E40AF] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Voir tout</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {transactions.length === 0 ? (
              <div className="border border-dashed border-[#E2E8F0] rounded-xl p-6 text-center space-y-2">
                <p className="text-xs text-[#475569]">
                  Aucune opération enregistrée dans votre grand livre pour le moment.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('wallet', 'deposit')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
                >
                  Enregistrer un premier dépôt
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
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
                              ? 'bg-green-50 text-green-700'
                              : tx.type === 'withdrawal'
                              ? 'bg-violet-50 text-violet-700'
                              : tx.type === 'daily_gain'
                              ? 'bg-emerald-50 text-emerald-700'
                              : tx.type === 'referral_bonus'
                              ? 'bg-orange-50 text-orange-700'
                              : tx.type === 'staff_salary'
                              ? 'bg-[#EFF6FF] text-[#1E40AF]'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownToLine className="w-4 h-4" />
                          ) : (
                            <ArrowUpFromLine className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">
                            {tx.description}
                          </p>
                          <p className="text-[11px] text-[#64748B] font-mono truncate">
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
                            isCredit ? 'text-emerald-700' : 'text-[#1E293B]'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {hideBalance ? '••••' : formatFCFA(tx.amountNet)}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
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
          <div className="rounded-2xl bg-gradient-to-br from-[#F8FAFC] to-[#FFFFFF] border border-[#E2E8F0] p-5 lg:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#1E293B]" />
                <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
                  Notifications importantes
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#475569]">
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
                      ? 'bg-[#FFFFFF]/95 border-[#E2E8F0] hover:bg-[#FFFFFF]'
                      : 'bg-[#FFFFFF] border-[#BFDBFE] hover:border-sky-300/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A] truncate">{notif.title}</span>
                    {notif.amountLabel && (
                      <span className="text-[11px] font-mono font-bold text-[#1E40AF] shrink-0 tabular-nums">
                        {notif.amountLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#475569] mt-1 line-clamp-2">{notif.message}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Statistiques Financières */}
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-3">
            <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
              Statistiques financières
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Placements cumulés confirmés</span>
                <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                  {displayAmount(reconciled.confirmedInvestments)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Gains restants attendus (actifs)</span>
                <span className="font-mono tabular-nums font-bold text-[#1E40AF]">
                  {displayAmount(expectedRemainingReturn)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Rythme contractuel journalier</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  +{formatFCFA(dailyYieldRate)} / 24 h
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[#64748B]">Intégrité du grand livre</span>
                <span
                  className={`font-semibold ${
                    reconciled.isLedgerConsistent ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {reconciled.isLedgerConsistent ? 'Synchronisé (0 écart)' : 'Écart détecté'}
                </span>
              </div>
            </div>
          </div>

          {/* KoraCapital Trust Card */}
          <div className="rounded-2xl bg-[#1E40AF] border border-[#1E3A8A] p-5 lg:p-6 space-y-3 text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-white">KoraCapital</span>
              <span className="text-[11px] font-mono text-blue-100">
                Paiement sécurisé : {pawaPayState.isConfigured ? 'Disponible' : 'Sur validation'}
              </span>
            </div>
            <h3 className="text-base font-bold text-white leading-snug">
              Votre partenaire financier CEMAC transparent
            </h3>
            <p className="text-xs text-blue-100 leading-relaxed">
              {pawaPayState.isConfigured
                ? 'Chaque opération de dépôt est vérifiée de manière sécurisée avant crédit sur votre compte.'
                : 'Soldes calculés sur vos opérations confirmées. Les dépôts avec référence sont vérifiés avant crédit.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-[#1E40AF] font-bold text-xs hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Parler à l’Assistante IA</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Trust Strip (Real Functional Actions, Role-Gated) */}
      <footer className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('news')}
            className="flex items-center gap-2 text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
          >
            <Newspaper className="w-4 h-4 text-[#1E40AF]" />
            <span>Actualités IA</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="flex items-center gap-2 text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-[#1E40AF]" />
            <span>Assistante IA</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="flex items-center gap-2 text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#1E40AF]" />
            <span>Communauté</span>
          </button>
          {canAccessEmployeeTools && (
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="flex items-center gap-2 text-[#475569] hover:text-[#0F172A] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Relevés et transparence</span>
            </button>
          )}
        </div>
        <span className="text-xs font-semibold italic text-[#1E40AF]">
          KoraCapital — Ensemble vers la réussite
        </span>
      </footer>
    </div>
  );
};
