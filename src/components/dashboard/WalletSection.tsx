import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  ImagePlus,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  formatFCFA,
  getCountryByCode,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
  MOBILE_OPERATORS,
  WELCOME_BONUS_FCFA,
  WITHDRAWAL_FEE_RATE,
} from '../../constants/koraData';
import { useProductCatalog } from '../../hooks/useProductCatalog';
import { prepareCommunityProofImage } from '../../services/communityService';
import { ReconciledWalletMetrics } from '../../services/ledgerReconciliation';
import {
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPaySettings,
} from '../../types/enterprise';
import {
  DepositRequest,
  FinancialTransaction,
  InvestmentContract,
  MobileOperatorId,
  PlanId,
  PlatformHoliday,
  UserProfile,
} from '../../types/kora';
import { getWithdrawalWindowStatus } from '../../utils/cemacSchedule';
import { AssetAllocationDonut, CashflowComparisonChart } from '../Charts4K';
import { SasPayDepositPanel } from './SasPayDepositPanel';

interface WalletSectionProps {
  modeView: 'wallet' | 'portfolio';
  profile: UserProfile;
  reconciled: ReconciledWalletMetrics;
  contracts: InvestmentContract[];
  transactions: FinancialTransaction[];
  depositRequests: DepositRequest[];
  pawaPayState: SasPayConfigState;
  saspaySettings: SasPaySettings;
  saspayPayments: SasPayPaymentRecord[];
  walletMode: 'deposit' | 'withdraw';
  onChangeWalletMode: (mode: 'deposit' | 'withdraw') => void;
  walletAmount: string;
  onChangeWalletAmount: (val: string) => void;
  walletOperator: MobileOperatorId;
  onChangeWalletOperator: (op: MobileOperatorId) => void;
  walletPhone: string;
  onChangeWalletPhone: (val: string) => void;
  depositReference: string;
  onChangeDepositReference: (val: string) => void;
  targetPlanId: PlanId | '';
  onChangeTargetPlanId: (val: PlanId | '') => void;
  depositProofUrl: string;
  onChangeDepositProofUrl: (val: string) => void;
  walletBusy: boolean;
  customHolidays?: PlatformHoliday[];
  nowMs?: number;
  onSubmitWallet: (e: React.FormEvent) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const WalletSection: React.FC<WalletSectionProps> = ({
  modeView,
  profile,
  reconciled,
  contracts,
  transactions,
  depositRequests,
  pawaPayState,
  saspaySettings,
  saspayPayments,
  walletMode,
  onChangeWalletMode,
  walletAmount,
  onChangeWalletAmount,
  walletOperator,
  onChangeWalletOperator,
  walletPhone,
  onChangeWalletPhone,
  depositReference,
  onChangeDepositReference,
  targetPlanId,
  onChangeTargetPlanId,
  depositProofUrl,
  onChangeDepositProofUrl,
  walletBusy,
  customHolidays = [],
  nowMs = Date.now(),
  onSubmitWallet,
  onNotify,
}) => {
  const { activeProducts } = useProductCatalog();
  const countryInfo = getCountryByCode(profile.countryCode);
  const withdrawalWindow = getWithdrawalWindowStatus(nowMs, profile.countryCode, customHolidays);
  const [depositChannel, setDepositChannel] = useState<'saspay' | 'manual'>(
    pawaPayState.isConfigured ? 'saspay' : saspaySettings.manualDepositFallback ? 'manual' : 'saspay'
  );
  const parsedAmount = Math.max(0, Math.round(Number(walletAmount) || 0));
  const withdrawFeePreview = Math.round(parsedAmount * WITHDRAWAL_FEE_RATE);
  const withdrawNetPreview = Math.max(0, parsedAmount - withdrawFeePreview);
  const activeCapital = contracts
    .filter((c) => c.status === 'active')
    .reduce((s, c) => s + c.amount, 0);

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareCommunityProofImage(file);
      onChangeDepositProofUrl(prepared.dataUrl);
      onNotify('success', 'Justificatif optimisé et prêt à être joint.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur lors du chargement de l’image.');
    }
  };

  if (modeView === 'portfolio') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#1E40AF] border border-[#1E3A8A] p-5 space-y-1.5">
            <span className="text-xs font-semibold text-blue-100 flex items-center justify-between">
              Portefeuille Dépôt <Wallet className="w-4 h-4 text-blue-100" />
            </span>
            <p className="text-2xl font-extrabold text-white font-mono tabular-nums">
              {formatFCFA(reconciled.confirmedDepositBalance)}
            </p>
            <p className="text-[11px] text-blue-100">Réservé aux souscriptions</p>
          </div>

          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-1.5">
            <span className="text-xs font-semibold text-emerald-800 flex items-center justify-between">
              Portefeuille Retrait <TrendingUp className="w-4 h-4 text-emerald-700" />
            </span>
            <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
              {formatFCFA(reconciled.confirmedWithdrawBalance)}
            </p>
            <p className="text-[11px] text-emerald-800">Gains, primes &amp; salaire (non réinvestissable)</p>
          </div>

          <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-5 space-y-1.5">
            <span className="text-xs font-semibold text-[#1E40AF]">Capital investi actif</span>
            <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
              {formatFCFA(activeCapital)}
            </p>
            <p className="text-[11px] text-[#1E3A8A]">Contrats 90–100 jours</p>
          </div>

          <div className="rounded-2xl bg-violet-50 border border-violet-200 p-5 space-y-1.5">
            <span className="text-xs font-semibold text-violet-800">Retraits nets effectués</span>
            <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
              {formatFCFA(reconciled.confirmedWithdrawalsNet)}
            </p>
            <p className="text-[11px] text-violet-800">
              Frais : {formatFCFA(reconciled.confirmedWithdrawalFees)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6">
            <AssetAllocationDonut contracts={contracts} />
          </div>
          <div className="lg:col-span-6">
            <CashflowComparisonChart transactions={transactions} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
                {walletMode === 'deposit'
                  ? 'Demande de dépôt (Portefeuille Dépôt)'
                  : 'Demande de retrait (Portefeuille Retrait)'}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {walletMode === 'deposit'
                  ? 'Validation manuelle par Larson avant crédit de votre Portefeuille Dépôt.'
                  : `Retrait exclusivement depuis le Portefeuille Retrait · Min ${formatFCFA(MIN_WITHDRAWAL_FCFA)} · Frais 15 %.`}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  onChangeWalletMode('deposit');
                  onChangeWalletAmount('3500');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                  walletMode === 'deposit'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Dépôt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeWalletMode('withdraw');
                  onChangeWalletAmount('2000');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                  walletMode === 'withdraw'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Retrait</span>
              </button>
            </div>
          </div>

          {walletMode === 'deposit' && (
            <>
              {profile.welcomeBonusClaimed !== true && Number(profile.totalDeposited || 0) === 0 && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-700 leading-relaxed">
                  Offre 1er dépôt : <strong className="font-mono text-[#0F172A]">+{formatFCFA(WELCOME_BONUS_FCFA)}</strong> ajoutés automatiquement à votre Portefeuille Dépôt dès validation d’un premier dépôt de {formatFCFA(MIN_DEPOSIT_FCFA)} ou plus (bonus verrouillé pour investir).
                </div>
              )}
            <div className="flex flex-wrap items-center gap-2 p-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setDepositChannel('saspay')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  depositChannel === 'saspay'
                    ? 'bg-[#1E40AF] text-white'
                    : 'text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                Paiement en ligne sécurisé
              </button>
              {saspaySettings.manualDepositFallback && (
                <button
                  type="button"
                  onClick={() => setDepositChannel('manual')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    depositChannel === 'manual'
                      ? 'bg-[#1E293B] text-white border border-[#1E293B]'
                      : 'text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  Dépôt avec référence
                </button>
              )}
            </div>
            </>
          )}

          {walletMode === 'deposit' && depositChannel === 'saspay' ? (
            <SasPayDepositPanel
              profile={profile}
              saspayConfig={pawaPayState}
              saspaySettings={saspaySettings}
              payments={saspayPayments}
              onSwitchToManual={
                saspaySettings.manualDepositFallback
                  ? () => setDepositChannel('manual')
                  : undefined
              }
              onNotify={onNotify}
            />
          ) : (
          <form onSubmit={(e) => void onSubmitWallet(e)} className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#475569] block">
                Opérateur Mobile Money
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(Object.keys(MOBILE_OPERATORS) as MobileOperatorId[]).map((opId) => {
                  const op = MOBILE_OPERATORS[opId];
                  const selected = walletOperator === op.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => onChangeWalletOperator(op.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#1E40AF] bg-[#EFF6FF] text-[#0F172A] ring-1 ring-[#1E40AF]/20'
                          : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <span className="text-xs font-bold block">{op.shortName}</span>
                      <span
                        className={`text-[10px] block mt-0.5 ${
                          selected ? 'text-[#1E40AF]' : 'text-[#64748B]'
                        }`}
                      >
                        {op.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#475569] block" htmlFor="w-phone">
                  Numéro Mobile Money ({countryInfo.name})
                </label>
                <input
                  id="w-phone"
                  type="tel"
                  required
                  maxLength={24}
                  value={walletPhone}
                  onChange={(e) => onChangeWalletPhone(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#475569] block" htmlFor="w-amount">
                  Montant en FCFA (min {walletMode === 'deposit' ? '3 500' : '2 000'})
                </label>
                <input
                  id="w-amount"
                  type="number"
                  required
                  min={walletMode === 'deposit' ? MIN_DEPOSIT_FCFA : MIN_WITHDRAWAL_FCFA}
                  max={10000000}
                  step={100}
                  value={walletAmount}
                  onChange={(e) => onChangeWalletAmount(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(walletMode === 'deposit'
                ? [3500, 7500, 15000, 25000, 35000, 50000]
                : [2000, 5000, 10000, 25000, 50000]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeWalletAmount(String(preset))}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#BFDBFE] text-xs font-mono font-semibold text-[#1E293B] cursor-pointer"
                >
                  {formatFCFA(preset)}
                </button>
              ))}
            </div>

            {walletMode === 'deposit' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="dep-ref" className="text-xs font-semibold text-[#475569] block">
                      Référence de transfert Mobile Money *
                    </label>
                    <input
                      id="dep-ref"
                      type="text"
                      required
                      minLength={4}
                      maxLength={64}
                      value={depositReference}
                      onChange={(e) => onChangeDepositReference(e.target.value)}
                      placeholder="Ex. MP241226.1845.A12345"
                      className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs font-mono text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="dep-plan" className="text-xs font-semibold text-[#475569] block">
                      Palier visé (optionnel)
                    </label>
                    <select
                      id="dep-plan"
                      value={targetPlanId}
                      onChange={(e) => {
                        const next = e.target.value as PlanId | '';
                        onChangeTargetPlanId(next);
                        if (next) {
                          const found = activeProducts.find((p) => p.id === next);
                          if (found) onChangeWalletAmount(String(found.amount));
                        }
                      }}
                      className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                    >
                      <option value="">Libre (crédit Portefeuille Dépôt)</option>
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatFCFA(p.amount)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dep-proof" className="text-xs font-semibold text-[#475569] block">
                    Capture du justificatif de paiement (optionnel, recommandé)
                  </label>
                  <label
                    htmlFor="dep-proof"
                    className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#FFFFFF] hover:border-[#BFDBFE] p-3.5 text-xs text-[#475569] cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-[#1E40AF]" />
                    <span>
                      {depositProofUrl
                        ? 'Justificatif joint · Cliquez pour remplacer'
                        : 'Importer une capture JPG, PNG ou WebP'}
                    </span>
                    <input
                      id="dep-proof"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleProofUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="bg-[#FFFFFF] border border-amber-200 rounded-xl p-4 text-xs text-amber-800 leading-relaxed">
                  <strong>Validation par l’administration requise avant crédit du Portefeuille Dépôt.</strong>{' '}
                  Aucun solde n’est crédité automatiquement tant que votre référence de paiement n’a pas été vérifiée.
                </div>
              </div>
            ) : (
              <div className="bg-[#FFFFFF] border border-violet-400/25 rounded-xl p-4 space-y-2 text-xs">
                <div className="flex justify-between text-[#475569]">
                  <span>Disponible (Portefeuille Retrait)</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    {formatFCFA(reconciled.confirmedWithdrawBalance)}
                  </span>
                </div>
                <div className="flex justify-between text-[#475569]">
                  <span>Montant brut demandé</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatFCFA(parsedAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>Retenue plateforme (15 %)</span>
                  <span className="font-mono tabular-nums font-semibold">
                    -{formatFCFA(withdrawFeePreview)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E2E8F0] flex justify-between text-sm font-bold text-[#0F172A]">
                  <span>Montant net calculé (85 %)</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatFCFA(withdrawNetPreview)}
                  </span>
                </div>
                <div
                  className={`mt-2 rounded-xl border p-3 text-xs leading-relaxed ${
                    withdrawalWindow.mode === 'closed_holiday'
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : withdrawalWindow.mode === 'open'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>{withdrawalWindow.badgeLabel}</span>
                    <span className="font-mono tabular-nums text-[11px]">
                      {withdrawalWindow.watTimeLabel}
                    </span>
                  </div>
                  <p className="mt-1 opacity-90">{withdrawalWindow.shortReason}</p>
                  {withdrawalWindow.mode !== 'open' && (
                    <p className="mt-1 font-mono tabular-nums text-[11px]">
                      Réouverture estimée dans : {withdrawalWindow.countdownLabel}
                    </p>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={walletBusy || (walletMode === 'withdraw' && !withdrawalWindow.canSubmitRequest)}
              className={`w-full py-3 rounded-xl font-bold text-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                walletMode === 'deposit'
                  ? 'bg-gradient-to-r from-emerald-600 to-emerald-700 text-white hover:brightness-110'
                  : 'bg-gradient-to-r from-[#7C3AED] to-[#5B21B6] text-[#0F172A] hover:brightness-110'
              }`}
            >
              {walletBusy
                ? 'Envoi en cours...'
                : walletMode === 'deposit'
                  ? `Soumettre la demande de dépôt (${formatFCFA(parsedAmount)})`
                  : !withdrawalWindow.canSubmitRequest
                    ? 'Retraits fermés · Jour férié'
                    : withdrawalWindow.mode === 'open'
                      ? `Demander le retrait de ${formatFCFA(withdrawNetPreview)} net (1h–2h)`
                      : `Mettre en file pour lundi 08h (${formatFCFA(withdrawNetPreview)} net)`}
            </button>
          </form>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
              État des deux portefeuilles
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Portefeuille Dépôt</span>
                <span className="font-bold font-mono tabular-nums text-[#1E40AF]">
                  {formatFCFA(reconciled.confirmedDepositBalance)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Portefeuille Retrait</span>
                <span className="font-bold font-mono tabular-nums text-emerald-700">
                  {formatFCFA(reconciled.confirmedWithdrawBalance)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Total dépôts approuvés</span>
                <span className="font-semibold font-mono tabular-nums text-green-400">
                  {formatFCFA(reconciled.confirmedDeposits)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#E2E8F0]">
                <span className="text-[#64748B]">Total retiré (net)</span>
                <span className="font-semibold font-mono tabular-nums text-violet-700">
                  {formatFCFA(reconciled.confirmedWithdrawalsNet)}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#64748B]">Retrait minimum</span>
                <span className="font-bold font-mono tabular-nums text-[#1E40AF]">
                  {formatFCFA(MIN_WITHDRAWAL_FCFA)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#F8FAFC] to-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-[#1E40AF] text-xs font-bold">
              <ShieldCheck className="w-4 h-4" />
              <span>Paiement sécurisé</span>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Chaque dépôt est vérifié avant crédit du Portefeuille Dépôt.
            </p>
          </div>
        </div>
      </div>

      {/* User's Deposit Requests History */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
          Mes demandes de dépôt ({depositRequests.length})
        </h3>
        {depositRequests.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4 text-center">
            Aucune demande de dépôt soumise pour le moment.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 px-4">Réf. paiement</th>
                  <th className="py-2.5 px-4">Opérateur</th>
                  <th className="py-2.5 px-4 text-right">Montant</th>
                  <th className="py-2.5 px-4">Note admin</th>
                  <th className="py-2.5 pl-4 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {depositRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pr-4 font-mono text-[#475569] whitespace-nowrap">
                      {new Date(req.createdAtMs).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#0F172A]">{req.paymentReference}</td>
                    <td className="py-3 px-4 text-[#475569]">
                      {MOBILE_OPERATORS[req.operator]?.shortName || req.operator}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A]">
                      {formatFCFA(req.amount)}
                    </td>
                    <td className="py-3 px-4 text-[#64748B] max-w-[200px] truncate">
                      {req.adminNote || '—'}
                    </td>
                    <td className="py-3 pl-4 text-right font-semibold whitespace-nowrap">
                      {req.status === 'approved' && (
                        <span className="text-emerald-700">Approuvé</span>
                      )}
                      {req.status === 'rejected' && (
                        <span className="text-rose-700">Refusé</span>
                      )}
                      {req.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 text-amber-800">
                          <Clock className="w-3.5 h-3.5" />
                          En attente
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
