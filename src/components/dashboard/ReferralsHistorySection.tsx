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
  CEMAC_COUNTRIES,
  formatFCFA,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
} from '../../constants/koraData';
import { projectTransactionToJournalEntry } from '../../services/adapters/ledgerAdapter';
import {
  CemacCountryCode,
  DisplayDensity,
  FinancialTransaction,
  MobileOperatorId,
  ReferralCommission,
  ReferralMilestoneClaim,
  SupportCategory,
  SupportTicket,
  TransactionType,
  UserProfile,
} from '../../types/kora';

const TX_LABELS: Record<TransactionType, { label: string; tone: string }> = {
  deposit: { label: 'Dépôt validé', tone: 'text-green-400' },
  withdrawal: { label: 'Retrait enregistré', tone: 'text-violet-300' },
  daily_gain: { label: 'Gain réalisé (24 h)', tone: 'text-emerald-400' },
  investment: { label: 'Souscription pack', tone: 'text-[#E6B949]' },
  referral_bonus: { label: 'Prime parrainage', tone: 'text-orange-300' },
  staff_salary: { label: 'Salaire Ambassadeur', tone: 'text-sky-300' },
};

interface ReferralsTabProps {
  profile: UserProfile;
  referrals: ReferralCommission[];
  milestones: ReferralMilestoneClaim[];
  shareUrl: string;
  copiedKey: 'code' | 'link' | null;
  onCopy: (kind: 'code' | 'link', val: string) => Promise<void>;
  onOpenAmbassador: () => void;
}

export const ReferralsSection: React.FC<ReferralsTabProps> = ({
  profile,
  referrals,
  milestones,
  shareUrl,
  copiedKey,
  onCopy,
  onOpenAmbassador,
}) => {
  const investedCount = Math.max(Number(profile.investedReferralsCount ?? 0), referrals.length);
  const claimedTiers = new Set(milestones.map((m) => m.tier));
  const nextTier =
    REFERRAL_QUOTA_TIERS.find((t) => investedCount < t.tier) ||
    REFERRAL_QUOTA_TIERS[REFERRAL_QUOTA_TIERS.length - 1];
  const progressPct = Math.min(100, Math.round((investedCount / nextTier.tier) * 100));

  const shareMessage = `Rejoins-moi sur KoraCapital (lien rattaché automatiquement, aucune saisie de code requise) : ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Rejoindre KoraCapital',
          text: 'Mon lien de parrainage est rattaché automatiquement à ton inscription :',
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
      <div className="rounded-2xl bg-gradient-to-br from-[#EA580C]/20 via-[#0B152A] to-[#0B152A] border border-orange-400/30 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-2">
          <h2 className="text-lg font-bold text-white tracking-tight">
            Parrainage automatique &amp; Quotas Ambassadeur
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Plus besoin de copier-coller un code : votre lien est rattaché automatiquement lors de l’inscription. Les invités qui n’ont pas encore investi restent invisibles ; dès leur premier investissement, ils apparaissent ici et rapportent{' '}
            <strong className="text-[#E6B949]">{formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)}</strong> + vos primes de paliers.
          </p>
        </div>

        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-green-500 text-white text-xs font-bold transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Inviter via WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-orange-500 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'link' ? 'Lien copié' : 'Partager le lien'}</span>
            </button>
          </div>

          <div className="border border-white/15 rounded-xl p-3 flex items-center justify-between gap-2 bg-[#070E1F]">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-400 block">
                Lien personnel (rattachement automatique · code {profile.referralCode})
              </span>
              <span className="text-xs font-mono text-slate-300 truncate block">{shareUrl}</span>
            </div>
            <button
              type="button"
              onClick={() => void onCopy('code', profile.referralCode)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer shrink-0 flex items-center gap-1"
            >
              {copiedKey === 'code' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'code' ? 'Copié' : 'Code'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quota Progress Bar */}
      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-white">
            Filleuls investis :{' '}
            <span className="font-mono text-[#E6B949]">{investedCount}</span>
          </span>
          <span className="text-slate-300">
            Prochain palier :{' '}
            <strong className="font-mono text-white">{nextTier.tier} filleuls</strong>{' '}
            (+{formatFCFA(nextTier.bonusAmount)})
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-black/50 border border-white/10 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#EA580C] via-[#E6B949] to-emerald-400 rounded-full transition-all duration-300"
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
                  ? 'bg-gradient-to-br from-[#065F46] to-[#043D2D] border-emerald-400/35'
                  : 'bg-gradient-to-br from-[#1C1410] to-[#0B152A] border-orange-400/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{tier.label}</span>
                <span className={`text-[11px] font-semibold ${unlocked ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {claimedTiers.has(tier.tier)
                    ? 'Versé'
                    : unlocked
                    ? 'À synchroniser'
                    : `${investedCount}/${tier.tier}`}
                </span>
              </div>
              <p className="text-2xl font-extrabold text-white font-mono tabular-nums">
                +{formatFCFA(tier.bonusAmount)}
              </p>
              <p className="text-[11px] text-slate-200/85 leading-relaxed">{tier.description}</p>
              {tier.unlocksAmbassador && (
                <button
                  type="button"
                  onClick={onOpenAmbassador}
                  className="mt-1 text-[11px] font-bold text-[#E6B949] hover:underline cursor-pointer block"
                >
                  {investedCount >= AMBASSADOR_UNLOCK_QUOTA
                    ? 'Ouvrir mon espace Responsable'
                    : `Salaire : ${formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} / mois`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-white tracking-tight">
            Filleuls ayant investi ({referrals.length})
          </h3>
          <span className="text-[11px] text-slate-400">
            Les invités sans investissement actif ne sont pas affichés.
          </span>
        </div>
        {referrals.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            Aucun filleul investi pour le moment. Partagez votre lien WhatsApp pour déclencher vos primes de {formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)} par filleul investi et débloquer les paliers 5 / 10 / 100.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-400">
                  <th className="py-2.5 pr-4">Filleul investi</th>
                  <th className="py-2.5 px-4">Premier pack</th>
                  <th className="py-2.5 px-4 text-right">Prime parrain</th>
                  <th className="py-2.5 pl-4 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.03]">
                    <td className="py-3 pr-4 font-semibold text-white">{r.referredName}</td>
                    <td className="py-3 px-4 text-slate-300">
                      {r.planName} ({formatFCFA(r.investmentAmount)})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">
                      +{formatFCFA(r.bonusAmount)}
                    </td>
                    <td className="py-3 pl-4 text-right font-semibold">
                      <span className={r.claimed ? 'text-emerald-400' : 'text-amber-300'}>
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
    <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Historique des opérations & Grand Livre
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Traçabilité FCFA et projection en comptabilité à double entrée (XAF)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#070E1F] border border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => onChangeLedgerViewMode('ledger')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                ledgerViewMode === 'ledger' ? 'bg-[#172B52] text-white' : 'text-slate-400'
              }`}
            >
              Opérations
            </button>
            <button
              type="button"
              onClick={() => onChangeLedgerViewMode('double_entry')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                ledgerViewMode === 'double_entry'
                  ? 'bg-[#E6B949] text-[#081124]'
                  : 'text-slate-400'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Double Entrée</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              maxLength={60}
              value={txSearch}
              onChange={(e) => onChangeTxSearch(e.target.value)}
              placeholder="Rechercher réf. ou libellé"
              className="pl-8 pr-3 py-1.5 bg-[#070E1F] border border-white/15 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#E6B949]"
            />
          </div>

          <select
            value={txFilter}
            onChange={(e) => onChangeTxFilter(e.target.value as 'all' | TransactionType)}
            aria-label="Filtrer par type d'opération"
            className="px-3 py-1.5 bg-[#070E1F] border border-white/15 rounded-xl text-xs text-white focus:outline-none focus:border-[#E6B949]"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#E6B949]" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      {filteredTransactions.length === 0 ? (
        <p className="text-xs text-slate-400 py-8 text-center">
          Aucune transaction ne correspond à votre recherche.
        </p>
      ) : ledgerViewMode === 'ledger' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-400">
                <th className="py-2.5 pr-4">Référence</th>
                <th className="py-2.5 px-4">Opération</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4 text-right">Brut</th>
                <th className="py-2.5 px-4 text-right">Frais</th>
                <th className="py-2.5 pl-4 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-xs">
              {filteredTransactions.map((tx) => {
                const meta = TX_LABELS[tx.type];
                return (
                  <tr key={tx.id} className="hover:bg-white/[0.03]">
                    <td className="py-3 pr-4 font-mono text-slate-300">{tx.reference}</td>
                    <td className="py-3 px-4">
                      <p className={`font-semibold ${meta.tone}`}>{meta.label}</p>
                      <p className="text-[11px] text-slate-400">{tx.description}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono tabular-nums">
                      {new Date(tx.createdAtMs).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                      {formatFCFA(tx.amountGross)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                      {tx.feeAmount > 0 ? formatFCFA(tx.feeAmount) : '—'}
                    </td>
                    <td className="py-3 pl-4 text-right font-mono tabular-nums font-bold text-white">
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
              className="border border-white/10 rounded-xl overflow-hidden bg-[#070E1F]"
            >
              <div className="px-4 py-2.5 bg-[#0D1A34] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[#E6B949]">{entry.journalId}</span>
                  <span className="text-slate-300">{entry.memo}</span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-emerald-400">
                  {entry.isBalanced ? 'Équilibré (Débit = Crédit)' : 'Déséquilibre'}
                </span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] text-slate-400">
                    <th className="py-2 px-4">Compte</th>
                    <th className="py-2 px-4">Classe</th>
                    <th className="py-2 px-4 text-right">Débit (XAF)</th>
                    <th className="py-2 px-4 text-right">Crédit (XAF)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {entry.lines.map((line, i) => (
                    <tr key={`${entry.journalId}_${i}`}>
                      <td className="py-2 px-4 font-medium text-slate-200">
                        <span className="font-mono text-[11px] text-slate-400 mr-2">
                          {line.accountCode}
                        </span>
                        {line.accountLabel}
                      </td>
                      <td className="py-2 px-4 font-mono text-[11px] text-slate-400">
                        {line.accountClass}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-white">
                        {line.debitXaf > 0 ? formatFCFA(line.debitXaf) : '—'}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-emerald-400">
                        {line.creditXaf > 0 ? formatFCFA(line.creditXaf) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface SettingsTabProps {
  editName: string;
  onChangeEditName: (v: string) => void;
  editCountry: CemacCountryCode;
  onChangeEditCountry: (c: CemacCountryCode) => void;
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
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-white tracking-tight">
          Paramètres du compte & Mobile Money
        </h2>
        <form onSubmit={(e) => void onSaveProfile(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block" htmlFor="prof-name">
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
              className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E6B949]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300 block" htmlFor="prof-country">
                Pays CEMAC
              </label>
              <select
                id="prof-country"
                value={editCountry}
                onChange={(e) => onChangeEditCountry(e.target.value as CemacCountryCode)}
                className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E6B949]"
              >
                {CEMAC_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.dialCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300 block" htmlFor="prof-op">
                Opérateur favori
              </label>
              <select
                id="prof-op"
                value={editOperator}
                onChange={(e) => onChangeEditOperator(e.target.value as MobileOperatorId)}
                className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E6B949]"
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
            <label className="text-xs font-medium text-slate-300 block" htmlFor="prof-phone">
              Numéro Mobile Money
            </label>
            <input
              id="prof-phone"
              type="tel"
              required
              maxLength={24}
              value={editPhone}
              onChange={(e) => onChangeEditPhone(e.target.value)}
              className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#E6B949]"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {savingProfile ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </button>
        </form>
      </div>

      <div className="lg:col-span-5 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-5">
        <h3 className="text-base font-bold text-white tracking-tight">
          Préférences d’affichage
        </h3>

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-300 block">Résolution de grille</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeDensity('standard')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                density === 'standard'
                  ? 'border-[#38BDF8] bg-[#0F62FE]/20 text-white'
                  : 'border-white/10 bg-[#070E1F] text-slate-400'
              }`}
            >
              Standard (1440px)
            </button>
            <button
              type="button"
              onClick={() => onChangeDensity('uhd4k')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                density === 'uhd4k'
                  ? 'border-[#E6B949] bg-[#E6B949]/15 text-[#E6B949]'
                  : 'border-white/10 bg-[#070E1F] text-slate-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>4K UHD</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-white">Discrétion du solde</p>
            <p className="text-[11px] text-slate-400">Masque les montants en FCFA sur l’aperçu</p>
          </div>
          <button
            type="button"
            onClick={onToggleHideBalance}
            className="px-3.5 py-2 rounded-xl border border-white/15 bg-[#070E1F] text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            {hideBalance ? 'Afficher' : 'Masquer'}
          </button>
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
    <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-6">
      <div className="flex items-center gap-2.5">
        <MessageSquare className="w-5 h-5 text-[#E6B949]" />
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Assistance client CEMAC
          </h2>
          <p className="text-xs text-slate-400">
            Soumettez une demande liée à vos opérations, rendements ou au suivi de votre compte.
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void onSubmitTicket(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block" htmlFor="sup-cat">
              Catégorie
            </label>
            <select
              id="sup-cat"
              value={ticketCategory}
              onChange={(e) => onChangeCategory(e.target.value as SupportCategory)}
              className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#E6B949]"
            >
              <option value="withdrawal">Retrait Mobile Money</option>
              <option value="deposit">Dépôt Mobile Money</option>
              <option value="daily_gain">Gains journaliers</option>
              <option value="referral">Parrainage 3 niveaux</option>
              <option value="account">Mon compte</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block" htmlFor="sup-sub">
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
              className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#E6B949]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300 block" htmlFor="sup-msg">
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
            className="w-full bg-[#070E1F] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#E6B949]"
          />
        </div>

        <button
          type="submit"
          disabled={ticketBusy}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{ticketBusy ? 'Envoi...' : 'Envoyer le ticket'}</span>
        </button>
      </form>

      {tickets.length > 0 && (
        <div className="pt-5 border-t border-white/10 space-y-3">
          <p className="text-xs font-semibold text-slate-300">
            Vos tickets récents ({tickets.length})
          </p>
          {tickets.map((t) => (
            <div
              key={t.id}
              className="border border-white/10 bg-[#070E1F] rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{t.subject}</span>
                <span className="text-[11px] font-semibold text-emerald-400">
                  {t.status === 'answered' ? 'Répondu' : 'Ouvert'}
                </span>
              </div>
              <p className="text-xs text-slate-300">{t.message}</p>
              {t.replyText && (
                <div className="bg-[#0D1A34] border border-white/10 rounded-lg p-3 text-xs text-slate-200">
                  <strong className="text-[#E6B949]">Cellule Support :</strong> {t.replyText}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
