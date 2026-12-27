import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  ImagePlus,
  Lock,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  AMBASSADOR_UNLOCK_QUOTA,
  formatFCFA,
  getCurrentMonthKey,
} from '../../constants/koraData';
import { createStaffGroup, deleteStaffGroup } from '../../services/koraService';
import {
  CommunityProof,
  InvestmentContract,
  StaffGroup,
  StaffPayrollRecord,
  UserProfile,
} from '../../types/kora';

interface AmbassadorSectionProps {
  profile: UserProfile;
  contracts: InvestmentContract[];
  staffGroups: StaffGroup[];
  staffPayroll: StaffPayrollRecord[];
  myInvestmentProofs: CommunityProof[];
  isAdmin?: boolean;
  onGoToCommunitySubmitInvestment: () => void;
  onGoToInvestments: () => void;
  onGoToReferrals: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AmbassadorSection: React.FC<AmbassadorSectionProps> = ({
  profile,
  contracts,
  staffGroups,
  staffPayroll,
  myInvestmentProofs,
  isAdmin = false,
  onGoToCommunitySubmitInvestment,
  onGoToInvestments,
  onGoToReferrals,
  onNotify,
}) => {
  const [groupName, setGroupName] = useState('');
  const [platform, setPlatform] = useState<'whatsapp' | 'telegram' | 'other'>('whatsapp');
  const [inviteUrl, setInviteUrl] = useState('');
  const [memberEstimate, setMemberEstimate] = useState('25');
  const [savingGroup, setSavingGroup] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const investedCount = Number(profile.investedReferralsCount ?? 0);
  const isUnlocked = Boolean(profile.isAmbassador || investedCount >= AMBASSADOR_UNLOCK_QUOTA || isAdmin);
  const progressPct = Math.min(100, Math.round((investedCount / AMBASSADOR_UNLOCK_QUOTA) * 100));

  const hasActiveInvestment = contracts.some((c) => c.status === 'active');
  const approvedProofCount = myInvestmentProofs.filter((p) => p.status === 'approved').length;
  const pendingProofCount = myInvestmentProofs.filter((p) => p.status === 'pending_review').length;
  const currentMonthKey = getCurrentMonthKey();
  const paidThisMonth = staffPayroll.some(
    (p) => p.monthKey === currentMonthKey && p.status === 'paid'
  );

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingGroup) return;
    setSavingGroup(true);
    try {
      await createStaffGroup({
        profile,
        name: groupName,
        platform,
        inviteUrl,
        memberCountEstimate: Number(memberEstimate) || 0,
      });
      setGroupName('');
      setInviteUrl('');
      setMemberEstimate('25');
      onNotify('success', 'Groupe communautaire enregistré dans votre espace Responsable.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur lors de la création du groupe.');
    } finally {
      setSavingGroup(false);
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    setDeletingId(groupId);
    try {
      await deleteStaffGroup(groupId);
      onNotify('success', 'Groupe supprimé.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible de supprimer ce groupe.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!isUnlocked) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-gradient-to-br from-[#2B200B] via-[#131726] to-[#0B152A] border border-[#E6B949]/35 p-6 lg:p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#E6B949]/15 border border-[#E6B949]/35 flex items-center justify-center text-[#E6B949] shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#E6B949]">
                Espace Responsable / Ambassadeur KoraCapital
              </p>
              <h2 className="text-xl font-extrabold text-white tracking-tight">
                Débloquez un poste rémunéré à {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} / mois
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Atteignez {AMBASSADOR_UNLOCK_QUOTA} filleuls ayant effectué un investissement confirmé pour obtenir la prime de 12 000 FCFA, créer vos groupes WhatsApp/Telegram officiels et percevoir une rémunération mensuelle suivie par l’administration et la pré-analyse IA.
              </p>
            </div>
          </div>

          <div className="space-y-2 max-w-xl">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-300">Progression vers le statut Responsable</span>
              <span className="font-mono tabular-nums text-[#E6B949]">
                {investedCount} / {AMBASSADOR_UNLOCK_QUOTA} filleuls investis ({progressPct} %)
              </span>
            </div>
            <div className="h-3 rounded-full bg-black/50 border border-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(2, progressPct)}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4 space-y-1">
              <span className="text-xs font-bold text-white">1. Atteindre 100 filleuls</span>
              <p className="text-[11px] text-slate-400">
                Seuls les filleuls ayant activé au moins un placement sont comptabilisés.
              </p>
            </div>
            <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4 space-y-1">
              <span className="text-xs font-bold text-white">2. Investissement personnel actif</span>
              <p className="text-[11px] text-slate-400">
                Tout membre du staff doit détenir un contrat actif sur KoraCapital.
              </p>
            </div>
            <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4 space-y-1">
              <span className="text-xs font-bold text-white">3. Preuve d’investissement vérifiée</span>
              <p className="text-[11px] text-slate-400">
                Publiez votre capture dans la Communauté (pré-analyse IA + validation finale par Larson).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToReferrals}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold hover:brightness-105 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Inviter mes partenaires via WhatsApp</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Status Card */}
      <div className="rounded-2xl bg-gradient-to-br from-[#2B200B] via-[#17161B] to-[#0B152A] border border-[#E6B949]/40 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#E6B949]/20 border border-[#E6B949]/40 flex items-center justify-center text-[#E6B949] shrink-0">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#E6B949]">
              Statut Responsable / Ambassadeur actif
            </p>
            <h2 className="text-xl font-extrabold text-white tracking-tight">
              Espace Staff &amp; Groupes Officiels
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Rémunération mensuelle :{' '}
              <strong className="font-mono text-[#E6B949]">
                {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)}
              </strong>{' '}
              versée dans le Portefeuille Retrait après validation de votre preuve d’investissement.
            </p>
          </div>
        </div>
        <div className="text-right">
          <span className="text-[11px] text-slate-400 block">Mois en cours ({currentMonthKey})</span>
          <span
            className={`text-sm font-bold ${
              paidThisMonth ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {paidThisMonth ? 'Salaire versé' : 'En attente de validation admin'}
          </span>
        </div>
      </div>

      {/* Compliance Checklist for Monthly Salary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Quota filleuls</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-lg font-extrabold font-mono text-white tabular-nums">
            {investedCount} / {AMBASSADOR_UNLOCK_QUOTA}
          </p>
          <p className="text-[11px] text-slate-400">Filleuls ayant investi</p>
        </div>

        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Contrat personnel actif</span>
            {hasActiveInvestment ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <Clock className="w-4 h-4 text-amber-300" />
            )}
          </div>
          <p className={`text-sm font-bold ${hasActiveInvestment ? 'text-emerald-400' : 'text-amber-300'}`}>
            {hasActiveInvestment ? 'Conforme (contrat en cours)' : 'Contrat actif requis'}
          </p>
          {!hasActiveInvestment && (
            <button
              type="button"
              onClick={onGoToInvestments}
              className="text-[11px] font-semibold text-[#E6B949] hover:underline cursor-pointer"
            >
              Souscrire à un palier
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Preuve d’investissement</span>
            {approvedProofCount > 0 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <Clock className="w-4 h-4 text-amber-300" />
            )}
          </div>
          <p className="text-xs text-slate-300">
            {approvedProofCount} approuvée(s) · {pendingProofCount} en revue
          </p>
          <button
            type="button"
            onClick={onGoToCommunitySubmitInvestment}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#E6B949] hover:underline cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Publier une preuve d’investissement</span>
          </button>
        </div>
      </div>

      {/* Groups Management + Payroll History */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-white">
              Mes groupes communautaires ({staffGroups.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Enregistrez vos liens officiels WhatsApp, Telegram ou autres pour encadrer votre équipe.
            </p>
          </div>

          <form onSubmit={(e) => void handleCreateGroup(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#070E1F] border border-white/10">
            <div className="space-y-1">
              <label htmlFor="grp-name" className="text-[11px] font-medium text-slate-300 block">
                Nom du groupe
              </label>
              <input
                id="grp-name"
                type="text"
                required
                minLength={3}
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Ex. KoraCapital Douala VIP"
                className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="grp-platform" className="text-[11px] font-medium text-slate-300 block">
                Plateforme
              </label>
              <select
                id="grp-platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'whatsapp' | 'telegram' | 'other')}
                className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="telegram">Telegram</option>
                <option value="other">Autre canal</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="grp-url" className="text-[11px] font-medium text-slate-300 block">
                Lien d’invitation (https://)
              </label>
              <input
                id="grp-url"
                type="url"
                required
                maxLength={300}
                value={inviteUrl}
                onChange={(e) => setInviteUrl(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="grp-count" className="text-[11px] font-medium text-slate-300 block">
                Membres estimés
              </label>
              <input
                id="grp-count"
                type="number"
                min={0}
                max={1000000}
                value={memberEstimate}
                onChange={(e) => setMemberEstimate(e.target.value)}
                className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingGroup}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingGroup ? 'Ajout...' : 'Ajouter le groupe'}</span>
              </button>
            </div>
          </form>

          {staffGroups.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Aucun groupe enregistré pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {staffGroups.map((g) => (
                <div key={g.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      {g.name}{' '}
                      <span className="text-[11px] font-normal text-slate-400 uppercase">
                        · {g.platform}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400 truncate font-mono mt-0.5">
                      {g.memberCountEstimate} membres · {g.inviteUrl}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={g.inviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-lg border border-white/15 text-[#E6B949] hover:bg-white/5"
                      aria-label="Ouvrir le groupe"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === g.id}
                      onClick={() => void handleDeleteGroup(g.id)}
                      className="p-2 rounded-lg border border-white/15 text-rose-300 hover:bg-rose-500/15 cursor-pointer disabled:opacity-50"
                      aria-label="Supprimer le groupe"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="xl:col-span-5 bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white">
            Historique de paie Ambassadeur
          </h3>
          {staffPayroll.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Aucun versement mensuel enregistré pour le moment. Après vérification de votre preuve d’investissement, Larson valide le versement de {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)}.
            </p>
          ) : (
            <div className="divide-y divide-white/10 text-xs">
              {staffPayroll.map((pay) => (
                <div key={pay.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">Mois {pay.monthKey}</p>
                    <p className="text-[11px] text-slate-400">
                      Versé dans le Portefeuille Retrait
                    </p>
                  </div>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    +{formatFCFA(pay.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
