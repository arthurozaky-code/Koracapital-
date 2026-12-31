import React from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  MessageSquare,
  Monitor,
  Search,
  Send,
} from 'lucide-react';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  AMBASSADOR_UNLOCK_QUOTA,
  formatFCFA,
  getCountryByCode,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
} from '../../constants/koraData';
import { ELIGIBLE_COUNTRY_CODES, GLOBAL_COUNTRIES } from '../../constants/globalCountries';
import { projectTransactionToJournalEntry } from '../../services/adapters/ledgerAdapter';
import {
  CemacCountryCode,
  DisplayDensity,
  EmployeeContract,
  FinancialTransaction,
  MobileOperatorId,
  ReferralCommission,
  ReferralMilestoneClaim,
  SupportCategory,
  SupportTicket,
  TransactionType,
  UserProfile,
} from '../../types/kora';
import { maskEmail, maskPhoneNumber } from '../../utils/cemacSchedule';

const TX_LABELS: Record<TransactionType, { label: string; tone: string }> = {
  deposit: { label: 'Dépôt validé', tone: 'text-green-400' },
  withdrawal: { label: 'Retrait enregistré', tone: 'text-violet-700' },
  daily_gain: { label: 'Gain réalisé (24 h)', tone: 'text-emerald-700' },
  investment: { label: 'Souscription pack', tone: 'text-[#1E40AF]' },
  referral_bonus: { label: 'Prime parrainage', tone: 'text-orange-300' },
  staff_salary: { label: 'Salaire Ambassadeur', tone: 'text-[#1E40AF]' },
};

interface ReferralsTabProps {
  profile: UserProfile;
  referrals: ReferralCommission[];
  milestones: ReferralMilestoneClaim[];
  shareUrl: string;
  copiedKey: 'code' | 'link' | null;
  onCopy: (kind: 'code' | 'link', val: string) => Promise<void>;
  canAccessEmployeeTools?: boolean;
  onOpenAmbassador: () => void;
}

export const ReferralsSection: React.FC<ReferralsTabProps> = ({
  profile,
  referrals,
  milestones,
  shareUrl,
  copiedKey,
  onCopy,
  canAccessEmployeeTools = false,
  onOpenAmbassador,
}) => {
  const investedCount = Math.max(Number(profile.investedReferralsCount ?? 0), referrals.length);
  const claimedTiers = new Set(milestones.map((m) => m.tier));
  const nextTier =
    REFERRAL_QUOTA_TIERS.find((t) => investedCount < t.tier) ||
    REFERRAL_QUOTA_TIERS[REFERRAL_QUOTA_TIERS.length - 1];
  const progressPct = Math.min(100, Math.round((investedCount / nextTier.tier) * 100));

  const shareMessage = `Rejoins KoraCapital avec mon lien officiel (parrainage rattaché automatiquement) : ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Rejoindre KoraCapital',
          text: 'Rejoins KoraCapital avec mon lien officiel (parrainage rattaché automatiquement) :',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await onCopy('link', shareUrl);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-[#EA580C]/20 via-[#F8FAFC] to-[#F8FAFC] border border-orange-400/30 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5 space-y-2">
          <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
            Lien officiel de parrainage unique
          </h2>
          <p className="text-xs text-[#475569] leading-relaxed">
            Ce lien unique combine directement l’adresse officielle de KoraCapital et votre code parrain : l’inscription s’ouvre avec votre rattachement pré-rempli et verrouillé. Chaque filleul investi vous rapporte{' '}
            <strong className="text-[#1E40AF]">{formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)}</strong> + vos primes de paliers.
          </p>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Inviter via WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'link' ? 'Lien copié' : 'Partager le lien'}</span>
            </button>
          </div>

          <div className="border border-[#E2E8F0] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#FFFFFF]">
            <div className="min-w-0 flex-1">
              <span className="text-[11px] text-[#64748B] block">
                Lien officiel plateforme + parrain · Code {profile.referralCode}
              </span>
              <span className="text-xs font-mono text-[#1E40AF] break-all sm:truncate block mt-0.5">
                {shareUrl}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void onCopy('link', shareUrl)}
                className="px-3 py-2 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-[11px] font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'link' ? 'Lien copié' : 'Copier le lien'}</span>
              </button>
              <button
                type="button"
                onClick={() => void onCopy('code', profile.referralCode)}
                className="px-2.5 py-2 rounded-lg bg-[#F1F5F9] text-[11px] font-semibold text-[#1E293B] hover:bg-[#F1F5F9] cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title="Copier le code seul"
              >
                {copiedKey === 'code' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'code' ? 'Copié' : 'Code'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quota Progress Bar */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#0F172A]">
            Filleuls investis :{' '}
            <span className="font-mono text-[#1E40AF]">{investedCount}</span>
          </span>
          <span className="text-[#475569]">
            Prochain palier :{' '}
            <strong className="font-mono text-[#0F172A]">{nextTier.tier} filleuls</strong>{' '}
            (+{formatFCFA(nextTier.bonusAmount)})
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-[#E2E8F0] border border-[#CBD5E1] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#1E40AF] via-[#3B82F6] to-[#15803D] rounded-full transition-all duration-300"
            style={{ width: `${Math.max(2, progressPct)}%` }}
          />
        </div>
      </div>

      {/* 3 Quota Milestone Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {REFERRAL_QUOTA_TIERS.map((tier) => {
          const unlocked = claimedTiers.has(tier.tier) || investedCount >= tier.tier;
          return (
            <div
              key={tier.tier}
              className={`rounded-2xl border p-5 space-y-2 ${
                unlocked
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-[#F8FAFC] border-[#E2E8F0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F172A]">{tier.label}</span>
                <span className={`text-[11px] font-semibold ${unlocked ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {claimedTiers.has(tier.tier)
                    ? 'Versé'
                    : unlocked
                    ? 'À synchroniser'
                    : `${investedCount}/${tier.tier}`}
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums">
                +{formatFCFA(tier.bonusAmount)}
              </p>
              <p className="text-[11px] text-[#1E293B]/85 leading-relaxed">{tier.description}</p>
              {tier.unlocksAmbassador && (
                canAccessEmployeeTools ? (
                  <button
                    type="button"
                    onClick={onOpenAmbassador}
                    className="mt-1 text-[11px] font-bold text-[#1E40AF] hover:underline cursor-pointer block"
                  >
                    Ouvrir mon espace Responsable
                  </button>
                ) : (
                  <p className="mt-1 text-[11px] font-semibold text-[#1E40AF]">
                    {investedCount >= AMBASSADOR_UNLOCK_QUOTA
                      ? 'Quota atteint · Candidature employé en cours de validation'
                      : `Débloque le poste Employé (${formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} / mois)`}
                  </p>
                )
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
            Filleuls ayant investi ({referrals.length})
          </h3>
          <span className="text-[11px] text-[#64748B]">
            Les invités sans investissement actif ne sont pas affichés.
          </span>
        </div>
        {referrals.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">
            Aucun filleul investi pour le moment. Partagez votre lien WhatsApp pour déclencher vos primes de {formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)} par filleul investi et débloquer les paliers 5 / 10 / 100.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2.5 pr-4">Filleul investi</th>
                  <th className="py-2.5 px-4">Premier pack</th>
                  <th className="py-2.5 px-4 text-right">Prime parrain</th>
                  <th className="py-2.5 pl-4 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-xs">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pr-4 font-semibold text-[#0F172A]">{r.referredName}</td>
                    <td className="py-3 px-4 text-[#475569]">
                      {r.planName} ({formatFCFA(r.investmentAmount)})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      +{formatFCFA(r.bonusAmount)}
                    </td>
                    <td className="py-3 pl-4 text-right font-semibold">
                      <span className={r.claimed ? 'text-emerald-700' : 'text-amber-800'}>
                        {r.claimed ? 'Crédité (Retrait)' : 'À synchroniser'}
                      </span>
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

interface HistoryTabProps {
  filteredTransactions: FinancialTransaction[];
  txFilter: 'all' | TransactionType;
  onChangeTxFilter: (f: 'all' | TransactionType) => void;
  txSearch: string;
  onChangeTxSearch: (s: string) => void;
  ledgerViewMode: 'ledger' | 'double_entry';
  onChangeLedgerViewMode: (m: 'ledger' | 'double_entry') => void;
  onExportCsv: () => void;
}

export const HistorySection: React.FC<HistoryTabProps> = ({
  filteredTransactions,
  txFilter,
  onChangeTxFilter,
  txSearch,
  onChangeTxSearch,
  ledgerViewMode,
  onChangeLedgerViewMode,
  onExportCsv,
}) => {
  const doubleEntryEntries = filteredTransactions.slice(0, 25).map(projectTransactionToJournalEntry);

  return (
    <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
            Historique des opérations & Grand Livre
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Traçabilité FCFA et projection en comptabilité à double entrée (XAF)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl">
            <button
              type="button"
              onClick={() => onChangeLedgerViewMode('ledger')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                ledgerViewMode === 'ledger' ? 'bg-[#F1F5F9] text-[#0F172A]' : 'text-[#64748B]'
              }`}
            >
              Opérations
            </button>
            <button
              type="button"
              onClick={() => onChangeLedgerViewMode('double_entry')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                ledgerViewMode === 'double_entry'
                  ? 'bg-[#1E40AF] text-white'
                  : 'text-[#64748B]'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Double Entrée</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              maxLength={60}
              value={txSearch}
              onChange={(e) => onChangeTxSearch(e.target.value)}
              placeholder="Rechercher réf. ou libellé"
              className="pl-8 pr-3 py-1.5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>

          <select
            value={txFilter}
            onChange={(e) => onChangeTxFilter(e.target.value as 'all' | TransactionType)}
            aria-label="Filtrer par type d'opération"
            className="px-3 py-1.5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
          >
            <option value="all">Toutes les opérations</option>
            <option value="deposit">Dépôts</option>
            <option value="withdrawal">Retraits</option>
            <option value="daily_gain">Gains réalisés</option>
            <option value="investment">Souscriptions</option>
            <option value="referral_bonus">Parrainage</option>
            <option value="staff_salary">Salaire Ambassadeur</option>
          </select>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={filteredTransactions.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#1E40AF]" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      {filteredTransactions.length === 0 ? (
        <p className="text-xs text-[#64748B] py-8 text-center">
          Aucune transaction ne correspond à votre recherche.
        </p>
      ) : ledgerViewMode === 'ledger' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 pr-4">Référence</th>
                <th className="py-2.5 px-4">Opération</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-right">Brut</th>
                <th className="py-2.5 px-4 text-right">Frais</th>
                <th className="py-2.5 pl-4 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filteredTransactions.map((tx) => {
                const meta = TX_LABELS[tx.type];
                return (
                  <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pr-4 font-mono text-[#475569]">{tx.reference}</td>
                    <td className="py-3 px-4">
                      <p className={`font-semibold ${meta.tone}`}>{meta.label}</p>
                      <p className="text-[11px] text-[#64748B]">{tx.description}</p>
                    </td>
                    <td className="py-3 px-4 text-[#64748B] font-mono tabular-nums">
                      {new Date(tx.createdAtMs).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1E293B]">
                      {formatFCFA(tx.amountGross)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#64748B]">
                      {tx.feeAmount > 0 ? formatFCFA(tx.feeAmount) : '—'}
                    </td>
                    <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-[#0F172A]">
                      {formatFCFA(tx.amountNet)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {doubleEntryEntries.map((entry) => (
            <div
              key={entry.journalId}
              className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-[#FFFFFF]"
            >
              <div className="px-4 py-2.5 bg-[#FFFFFF] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[#1E40AF]">{entry.journalId}</span>
                  <span className="text-[#475569]">{entry.memo}</span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-emerald-700">
                  {entry.isBalanced ? 'Équilibré (Débit = Crédit)' : 'Déséquilibre'}
                </span>
              </div>
              <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                    <th className="py-2 px-4">Compte</th>
                    <th className="py-2 px-4">Classe</th>
                    <th className="py-2 px-4 text-right">Débit (XAF)</th>
                    <th className="py-2 px-4 text-right">Crédit (XAF)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {entry.lines.map((line, i) => (
                    <tr key={`${entry.journalId}_${i}`}>
                      <td className="py-2 px-4 font-medium text-[#1E293B]">
                        <span className="font-mono text-[11px] text-[#64748B] mr-2">
                          {line.accountCode}
                        </span>
                        {line.accountLabel}
                      </td>
                      <td className="py-2 px-4 font-mono text-[11px] text-[#64748B]">
                        {line.accountClass}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                        {line.debitXaf > 0 ? formatFCFA(line.debitXaf) : '—'}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {line.creditXaf > 0 ? formatFCFA(line.creditXaf) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface SettingsTabProps {
  profile: UserProfile;
  isActiveEmployee: boolean;
  myEmployeeContract: EmployeeContract | null;
  editName: string;
  onChangeEditName: (v: string) => void;
  editCountry: string;
  onChangeEditCountry: (c: string) => void;
  editOperator: MobileOperatorId;
  onChangeEditOperator: (o: MobileOperatorId) => void;
  editPhone: string;
  onChangeEditPhone: (v: string) => void;
  savingProfile: boolean;
  onSaveProfile: (e: React.FormEvent) => Promise<void>;
  density: DisplayDensity;
  onChangeDensity: (d: DisplayDensity) => void;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
}

export const SettingsSection: React.FC<SettingsTabProps> = ({
  profile,
  isActiveEmployee,
  myEmployeeContract,
  editName,
  onChangeEditName,
  editCountry,
  onChangeEditCountry,
  editOperator,
  onChangeEditOperator,
  editPhone,
  onChangeEditPhone,
  savingProfile,
  onSaveProfile,
  density,
  onChangeDensity,
  hideBalance,
  onToggleHideBalance,
}) => {
  const [revealContact, setRevealContact] = React.useState(false);
  const investedReferrals = Number(profile.investedReferralsCount ?? 0);
  const progressPct = Math.min(100, Math.round((investedReferrals / 100) * 100));

  return (
    <div className="space-y-6">
      {/* Official Career Status Card: Stagiaire → Employé plein temps */}
      <div
        className={`rounded-2xl border p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 ${
          isActiveEmployee
            ? 'bg-gradient-to-r from-[#EFF6FF] to-[#FFFFFF] border-[#BFDBFE]'
            : 'bg-[#FFFFFF] border-[#E2E8F0]'
        }`}
      >
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#64748B]">Statut officiel sur la plateforme</p>
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-2xl font-extrabold text-[#0F172A] tracking-tight font-display">
              {isActiveEmployee ? 'Employé plein temps' : 'Stagiaire'}
            </h2>
            {isActiveEmployee && myEmployeeContract && (
              <span className="text-xs font-mono text-[#1E40AF]">
                {myEmployeeContract.positionTitle} · {myEmployeeContract.contractNumber}
              </span>
            )}
          </div>
          <p className="text-xs text-[#475569] max-w-2xl leading-relaxed">
            {isActiveEmployee
              ? 'Vous êtes sous contrat actif. Horaires officiels : lun–ven, 07h00–19h00 WAT. Repos les jours fériés (parrainage toujours actif). Pointage quotidien et rapport de fin de journée avec preuves requis pour la paie mensuelle.'
              : 'À l’inscription, chaque utilisateur démarre avec le statut Stagiaire. Une fois les conditions remplies (100 filleuls investis et contrat validé par la direction), votre profil passe automatiquement à Employé plein temps.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-[#64748B]">Identifiant membre officiel :</span>
            <span className="font-mono font-bold text-[#1E40AF]">
              {profile.memberId || `KC-M-${profile.uid.slice(0, 6).toUpperCase()}`}
            </span>
            <button
              type="button"
              onClick={() => {
                const idVal = profile.memberId || `KC-M-${profile.uid.slice(0, 6).toUpperCase()}`;
                void navigator.clipboard?.writeText(idVal);
              }}
              className="text-[11px] font-semibold text-[#475569] hover:text-[#1E40AF] inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Copier</span>
            </button>
          </div>
        </div>

        <div className="w-full md:w-64 shrink-0 space-y-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">Progression employé</span>
            <span className="font-mono font-bold text-[#1E40AF] tabular-nums">
              {Math.min(100, investedReferrals)} / 100
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#1E40AF] to-[#3B82F6] rounded-full transition-all"
              style={{ width: `${isActiveEmployee ? 100 : progressPct}%` }}
            />
          </div>
          <div className="pt-1 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
            <span className="text-[#64748B]">Contact protégé</span>
            <button
              type="button"
              onClick={() => setRevealContact((p) => !p)}
              className="text-[#1E40AF] font-semibold hover:underline cursor-pointer"
            >
              {revealContact ? 'Masquer' : 'Afficher'}
            </button>
          </div>
          <p className="font-mono text-[11px] text-[#475569] truncate">
            {revealContact ? profile.email : maskEmail(profile.email)}
          </p>
          <p className="font-mono text-[11px] text-[#475569] truncate">
            {revealContact ? profile.phoneNumber : maskPhoneNumber(profile.phoneNumber)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
          Paramètres du compte & Mobile Money
        </h2>
        <form onSubmit={(e) => void onSaveProfile(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#475569] block" htmlFor="prof-name">
              Nom complet
            </label>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={editName}
              onChange={(e) => onChangeEditName(e.target.value)}
              className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#475569] block" htmlFor="prof-country">
                Pays de résidence
              </label>
              <select
                id="prof-country"
                value={editCountry}
                onChange={(e) => onChangeEditCountry(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
              >
                {editCountry && !ELIGIBLE_COUNTRY_CODES.has(editCountry.toUpperCase()) && (
                  <option value={editCountry}>
                    {getCountryByCode(editCountry).name} ({getCountryByCode(editCountry).dialCode}) — compte existant
                  </option>
                )}
                {[...GLOBAL_COUNTRIES]
                  .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#475569] block" htmlFor="prof-op">
                Opérateur favori
              </label>
              <select
                id="prof-op"
                value={editOperator}
                onChange={(e) => onChangeEditOperator(e.target.value as MobileOperatorId)}
                className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
              >
                {(Object.keys(MOBILE_OPERATORS) as MobileOperatorId[]).map((opId) => (
                  <option key={opId} value={opId}>
                    {MOBILE_OPERATORS[opId].name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#475569] block" htmlFor="prof-phone">
              Numéro Mobile Money
            </label>
            <input
              id="prof-phone"
              type="tel"
              required
              maxLength={24}
              value={editPhone}
              onChange={(e) => onChangeEditPhone(e.target.value)}
              className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {savingProfile ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </button>
        </form>
      </div>

      <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-5">
        <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
          Préférences d’affichage
        </h3>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#475569] block">Résolution de grille</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeDensity('standard')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                density === 'standard'
                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#0F172A]'
                  : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
              }`}
            >
              Standard (1440px)
            </button>
            <button
              type="button"
              onClick={() => onChangeDensity('uhd4k')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                density === 'uhd4k'
                  ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'
                  : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>4K UHD</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0F172A]">Discrétion du solde</p>
            <p className="text-[11px] text-[#64748B]">Masque les montants en FCFA sur l’aperçu</p>
          </div>
          <button
            type="button"
            onClick={onToggleHideBalance}
            className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            {hideBalance ? 'Afficher' : 'Masquer'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};

interface SupportTabProps {
  tickets: SupportTicket[];
  ticketCategory: SupportCategory;
  onChangeCategory: (c: SupportCategory) => void;
  ticketSubject: string;
  onChangeSubject: (s: string) => void;
  ticketMessage: string;
  onChangeMessage: (m: string) => void;
  ticketBusy: boolean;
  onSubmitTicket: (e: React.FormEvent) => Promise<void>;
}

export const SupportSection: React.FC<SupportTabProps> = ({
  tickets,
  ticketCategory,
  onChangeCategory,
  ticketSubject,
  onChangeSubject,
  ticketMessage,
  onChangeMessage,
  ticketBusy,
  onSubmitTicket,
}) => {
  return (
    <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-6">
      <div className="flex items-center gap-2.5">
        <MessageSquare className="w-5 h-5 text-[#1E40AF]" />
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
            Assistance client CEMAC
          </h2>
          <p className="text-xs text-[#64748B]">
            Soumettez une demande liée à vos opérations, rendements ou au suivi de votre compte.
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void onSubmitTicket(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#475569] block" htmlFor="sup-cat">
              Catégorie
            </label>
            <select
              id="sup-cat"
              value={ticketCategory}
              onChange={(e) => onChangeCategory(e.target.value as SupportCategory)}
              className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            >
              <option value="withdrawal">Retrait Mobile Money</option>
              <option value="deposit">Dépôt Mobile Money</option>
              <option value="daily_gain">Gains journaliers</option>
              <option value="referral">Parrainage 3 niveaux</option>
              <option value="account">Mon compte</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#475569] block" htmlFor="sup-sub">
              Objet
            </label>
            <input
              id="sup-sub"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={ticketSubject}
              onChange={(e) => onChangeSubject(e.target.value)}
              placeholder="Ex. Suivi d’opération ou question sur contrat"
              className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#475569] block" htmlFor="sup-msg">
            Message détaillé
          </label>
          <textarea
            id="sup-msg"
            rows={4}
            required
            minLength={10}
            maxLength={1500}
            value={ticketMessage}
            onChange={(e) => onChangeMessage(e.target.value)}
            placeholder="Précisez la référence de transaction ou votre question..."
            className="w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
          />
        </div>

        <button
          type="submit"
          disabled={ticketBusy}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{ticketBusy ? 'Envoi...' : 'Envoyer le ticket'}</span>
        </button>
      </form>

      {tickets.length > 0 && (
        <div className="pt-5 border-t border-[#E2E8F0] space-y-3">
          <p className="text-xs font-semibold text-[#475569]">
            Vos tickets récents ({tickets.length})
          </p>
          {tickets.map((t) => (
            <div
              key={t.id}
              className="border border-[#E2E8F0] bg-[#FFFFFF] rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F172A]">{t.subject}</span>
                <span className="text-[11px] font-semibold text-emerald-700">
                  {t.status === 'answered' ? 'Répondu' : 'Ouvert'}
                </span>
              </div>
              <p className="text-xs text-[#475569]">{t.message}</p>
              {t.replyText && (
                <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg p-3 text-xs text-[#1E293B]">
                  <strong className="text-[#1E40AF]">Cellule Support :</strong> {t.replyText}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
