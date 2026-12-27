import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSignature,
  ImagePlus,
  Lock,
  Plus,
  Trash2,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AMBASSADOR_UNLOCK_QUOTA,
  EMPLOYEE_CONTRACT_TERMS,
  formatFCFA,
  getCurrentMonthKey,
  MAX_EMPLOYEE_CLIENT_GROUPS,
  MAX_EMPLOYEE_TOTAL_GROUPS,
  OFFICIAL_EMPLOYEE_BRANCH_ID,
  PHASE1_MAX_EMPLOYEES,
} from '../../constants/koraData';
import {
  createEmployeeClientGroup,
  signEmployeeContractTerms,
  submitEmployeeApplication,
} from '../../services/employeeService';
import { deleteStaffGroup } from '../../services/koraService';
import {
  CommunityProof,
  EmployeeContract,
  EmployeePositionConfig,
  EmployeePositionId,
  InvestmentContract,
  StaffGroup,
  StaffPayrollRecord,
  UserProfile,
} from '../../types/kora';

interface EmployeeWorkspaceSectionProps {
  mode: 'workspace' | 'branch' | 'contract';
  profile: UserProfile;
  contracts: InvestmentContract[];
  positions: EmployeePositionConfig[];
  myEmployeeContract: EmployeeContract | null;
  activeEmployeeCount: number;
  allStaffGroups: StaffGroup[];
  staffPayroll: StaffPayrollRecord[];
  myInvestmentProofs: CommunityProof[];
  isAdmin?: boolean;
  onGoToInvestments: () => void;
  onGoToCommunitySubmitInvestment: () => void;
  onGoToReferrals: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const EmployeeWorkspaceSection: React.FC<EmployeeWorkspaceSectionProps> = ({
  mode,
  profile,
  contracts,
  positions,
  myEmployeeContract,
  activeEmployeeCount,
  allStaffGroups,
  staffPayroll,
  myInvestmentProofs,
  isAdmin = false,
  onGoToInvestments,
  onGoToCommunitySubmitInvestment,
  onGoToReferrals,
  onNotify,
}) => {
  const [groupName, setGroupName] = useState('');
  const [platform, setPlatform] = useState<'whatsapp' | 'telegram' | 'other'>('whatsapp');
  const [inviteUrl, setInviteUrl] = useState('');
  const [memberEstimate, setMemberEstimate] = useState('25');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);

  const [selectedPositionId, setSelectedPositionId] = useState<EmployeePositionId>('advisor');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedFullTime, setAcceptedFullTime] = useState(false);
  const [submittingContract, setSubmittingContract] = useState(false);

  const isActiveEmployee = myEmployeeContract?.status === 'active' || isAdmin;
  const investedCount = Number(profile.investedReferralsCount ?? 0);
  const isEligibleToApply =
    investedCount >= AMBASSADOR_UNLOCK_QUOTA || Boolean(profile.isAmbassador) || isAdmin;

  const officialBranch = useMemo(
    () =>
      allStaffGroups.find(
        (g) => g.id === OFFICIAL_EMPLOYEE_BRANCH_ID || g.groupType === 'official_employee_branch'
      ) || null,
    [allStaffGroups]
  );

  const myClientGroups = useMemo(
    () =>
      allStaffGroups.filter(
        (g) => g.ownerUid === profile.uid && g.groupType !== 'official_employee_branch'
      ),
    [allStaffGroups, profile.uid]
  );

  const remainingClientSlots = Math.max(0, MAX_EMPLOYEE_CLIENT_GROUPS - myClientGroups.length);
  const usedTotalSlots = Math.min(MAX_EMPLOYEE_TOTAL_GROUPS, 1 + myClientGroups.length);
  const hasActiveInvestment = contracts.some((c) => c.status === 'active');
  const approvedProofs = myInvestmentProofs.filter((p) => p.status === 'approved').length;
  const currentMonthKey = getCurrentMonthKey();
  const paidThisMonth = staffPayroll.some(
    (p) => p.monthKey === currentMonthKey && p.status === 'paid'
  );

  const capitalPct = myEmployeeContract?.capitalTargetFcfa
    ? Math.min(100, Math.round((myEmployeeContract.currentCapitalFcfa / myEmployeeContract.capitalTargetFcfa) * 100))
    : 0;
  const profitPct = myEmployeeContract?.profitTargetFcfa
    ? Math.min(100, Math.round((myEmployeeContract.currentProfitFcfa / myEmployeeContract.profitTargetFcfa) * 100))
    : 0;

  const handleCreateClientGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingGroup) return;
    setCreatingGroup(true);
    try {
      await createEmployeeClientGroup({
        profile,
        existingGroups: allStaffGroups,
        name: groupName,
        platform,
        inviteUrl,
        memberCountEstimate: Number(memberEstimate) || 0,
      });
      setGroupName('');
      setInviteUrl('');
      setMemberEstimate('25');
      onNotify(
        'success',
        'Groupe soumis ! Une alerte immédiate a été envoyée à Larson pour valider et attribuer le numéro officiel.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur lors de la soumission du groupe.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleDeleteGroup = async (id: string) => {
    setDeletingGroupId(id);
    try {
      await deleteStaffGroup(id);
      onNotify('success', 'Groupe client supprimé.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setDeletingGroupId(null);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingContract) return;
    setSubmittingContract(true);
    try {
      await submitEmployeeApplication({
        profile,
        positionId: selectedPositionId,
        positions,
        fullTimeCommitment: acceptedFullTime,
        termsAccepted: acceptedTerms,
      });
      onNotify(
        'success',
        'Candidature et contrat signés transmis ! Larson a été notifié pour validation Phase 1.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible d’envoyer le contrat.');
    } finally {
      setSubmittingContract(false);
    }
  };

  const handleSignExistingContract = async () => {
    if (!myEmployeeContract || submittingContract) return;
    setSubmittingContract(true);
    try {
      await signEmployeeContractTerms({
        profile,
        contract: myEmployeeContract,
        fullTimeCommitment: acceptedFullTime,
      });
      onNotify('success', 'Contrat signé numériquement. La direction a été notifiée.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible de signer le contrat.');
    } finally {
      setSubmittingContract(false);
    }
  };

  // --- Mode 2: Official Employee Branch (Slot 1/4, strictly employees + admin) ---
  if (mode === 'branch') {
    if (!isActiveEmployee) {
      return (
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-8 text-center space-y-3">
          <Lock className="w-8 h-8 text-[#E6B949] mx-auto" />
          <h2 className="text-lg font-bold text-white font-display">Branche réservée aux employés actifs</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            La branche principale KoraCapital (emplacement 1/4) est strictement réservée aux 50 employés disposant d’un contrat validé par la direction.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#091224] border border-[#E6B949]/35 p-6 lg:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#E6B949]">
                Emplacement 1 / {MAX_EMPLOYEE_TOTAL_GROUPS} · Accès strictement interne
              </p>
              <h2 className="text-xl font-extrabold text-white font-display">
                Branche Principale des Employés KoraCapital
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Canal officiel de coordination réservé uniquement aux employés de la Phase 1 ({activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES} actifs) et à la direction. Ne partagez jamais ce lien avec les clients.
              </p>
            </div>
            <Building2 className="w-9 h-9 text-[#E6B949] shrink-0" />
          </div>

          {officialBranch ? (
            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-base font-bold text-white">{officialBranch.name}</p>
                <p className="text-xs text-slate-400 font-mono">
                  {officialBranch.platform.toUpperCase()} · {officialBranch.assignedGroupNumber || 'BRANCHE-OFFICIELLE'} · {officialBranch.memberCountEstimate} membres
                </p>
              </div>
              <a
                href={officialBranch.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold hover:brightness-105"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Rejoindre la branche interne</span>
              </a>
            </div>
          ) : (
            <div className="pt-4 border-t border-white/10 text-xs text-amber-300">
              L’administrateur Larson n’a pas encore publié le lien officiel de la branche interne des employés.
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Mode 3: Contract, Terms & Payroll ---
  if (mode === 'contract') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#091224] border border-white/10 p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1">
              <p className="text-xs text-[#E6B949] font-medium">
                Phase 1 · Plafond légal interne {PHASE1_MAX_EMPLOYEES} employés
              </p>
              <h2 className="text-xl font-extrabold text-white font-display">
                Contrat d’Emploi &amp; Conditions Collaborateur
              </h2>
              <p className="text-xs text-slate-400">
                Places actuellement occupées : <strong className="font-mono text-white tabular-nums">{activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES}</strong>
              </p>
            </div>
            {myEmployeeContract && (
              <div className="text-right font-mono text-xs">
                <p className="text-slate-400">Matricule</p>
                <p className="text-base font-bold text-[#E6B949]">{myEmployeeContract.contractNumber}</p>
              </div>
            )}
          </div>

          {/* 4 Progressive Positions Reference */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Poste (temps plein)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Salaire / mois</th>
                  <th className="py-2.5 px-3 font-medium text-right">Places max</th>
                  <th className="py-2.5 px-3 font-medium text-right">Obj. capital</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Obj. bénéfice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-200">
                {positions.map((pos) => (
                  <tr key={pos.id} className={myEmployeeContract?.positionId === pos.id ? 'bg-[#E6B949]/10' : ''}>
                    <td className="py-3 pr-3 font-semibold text-white">{pos.title}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#E6B949]">
                      {formatFCFA(pos.monthlySalaryFcfa)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{pos.maxSeats}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatFCFA(pos.capitalTargetFcfa)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-emerald-400">
                      {formatFCFA(pos.profitTargetFcfa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Terms List */}
          <div className="space-y-2.5 pt-2">
            <h3 className="text-sm font-bold text-white">Conditions générales d’emploi à temps plein</h3>
            <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
              {EMPLOYEE_CONTRACT_TERMS.map((term, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-[#E6B949] shrink-0">0{i + 1}.</span>
                  <span>{term}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* State-driven Contract Actions */}
          {myEmployeeContract ? (
            <div className="pt-5 border-t border-white/10 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Poste assigné</span>
                  <span className="font-bold text-white">{myEmployeeContract.positionTitle}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Statut du contrat</span>
                  <span
                    className={`font-bold ${
                      myEmployeeContract.status === 'active'
                        ? 'text-emerald-400'
                        : myEmployeeContract.status === 'pending_approval'
                          ? 'text-amber-300'
                          : 'text-rose-400'
                    }`}
                  >
                    {myEmployeeContract.status === 'active'
                      ? 'Actif (validé par Larson)'
                      : myEmployeeContract.status === 'pending_approval'
                        ? 'En attente de validation Larson'
                        : myEmployeeContract.status === 'suspended'
                          ? 'Suspendu'
                          : 'Clôturé'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Signature numérique</span>
                  <span className="font-bold text-white">
                    {myEmployeeContract.termsAccepted ? 'Acceptée et horodatée' : 'À signer'}
                  </span>
                </div>
              </div>

              {!myEmployeeContract.termsAccepted && (
                <div className="p-4 rounded-xl bg-[#060D1E] border border-[#E6B949]/35 space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptedFullTime}
                      onChange={(e) => setAcceptedFullTime(e.target.checked)}
                      className="mt-0.5 accent-[#E6B949]"
                    />
                    <span>
                      Je confirme mon engagement à temps plein et j’accepte les 6 conditions officielles de mon contrat KoraCapital.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={!acceptedFullTime || submittingContract}
                    onClick={() => void handleSignExistingContract()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    <FileSignature className="w-4 h-4" />
                    <span>{submittingContract ? 'Signature...' : 'Signer mon contrat numériquement'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : isEligibleToApply ? (
            <form onSubmit={(e) => void handleSubmitApplication(e)} className="pt-5 border-t border-white/10 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="emp-pos" className="text-xs font-semibold text-slate-200 block">
                    Poste souhaité (Phase 1)
                  </label>
                  <select
                    id="emp-pos"
                    value={selectedPositionId}
                    onChange={(e) => setSelectedPositionId(e.target.value as EmployeePositionId)}
                    className="w-full bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#E6B949]"
                  >
                    {positions.map((pos) => (
                      <option key={pos.id} value={pos.id}>
                        {pos.title} — {formatFCFA(pos.monthlySalaryFcfa)} / mois
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedFullTime}
                  onChange={(e) => setAcceptedFullTime(e.target.checked)}
                  className="mt-0.5 accent-[#E6B949]"
                />
                <span>Je m’engage à travailler à temps plein selon les objectifs capital et bénéfices autorisés par la direction.</span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 accent-[#E6B949]"
                />
                <span>J’accepte les 6 conditions officielles (investissement personnel actif, 4 groupes max, anti-fraude).</span>
              </label>
              <button
                type="submit"
                disabled={!acceptedTerms || !acceptedFullTime || submittingContract}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold disabled:opacity-50 cursor-pointer"
              >
                <FileSignature className="w-4 h-4" />
                <span>{submittingContract ? 'Transmission...' : 'Signer et soumettre ma candidature'}</span>
              </button>
            </form>
          ) : (
            <div className="pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-300">
                Progression actuelle : <strong className="font-mono text-[#E6B949]">{investedCount} / {AMBASSADOR_UNLOCK_QUOTA}</strong> filleuls investis. Vous pouvez aussi être nommé directement par Larson.
              </p>
              <button
                type="button"
                onClick={onGoToReferrals}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E6B949]/40 text-[#E6B949] text-xs font-bold hover:bg-[#E6B949]/10 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Voir mon parrainage</span>
              </button>
            </div>
          )}
        </div>

        {/* Payroll History */}
        <div className="rounded-2xl bg-[#091224] border border-white/10 p-6 space-y-4">
          <h3 className="text-base font-bold text-white font-display">Historique de mes salaires</h3>
          {staffPayroll.length === 0 ? (
            <p className="text-xs text-slate-400">
              Aucun versement mensuel enregistré pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/10 text-xs">
              {staffPayroll.map((pay) => (
                <div key={pay.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">
                      {pay.monthKey} · {pay.positionTitle || 'Employé KoraCapital'}
                    </p>
                    <p className="text-[11px] text-slate-400">Versé dans le Portefeuille Retrait</p>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-emerald-400">
                    +{formatFCFA(pay.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- Mode 1: Dedicated Employee Workspace Dashboard ---
  return (
    <div className="space-y-6">
      {/* Executive Employee Header Banner */}
      <div className="rounded-2xl bg-[#091224] border border-[#E6B949]/40 p-6 lg:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#E6B949]/15 border border-[#E6B949]/40 flex items-center justify-center text-[#E6B949] shrink-0">
            <Briefcase className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#E6B949] font-medium">
              Poste temps plein · Phase 1 ({activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES} employés)
            </p>
            <h2 className="text-xl lg:text-2xl font-extrabold text-white font-display tracking-tight">
              {myEmployeeContract?.positionTitle || 'Espace Collaborateur KoraCapital'}
            </h2>
            <p className="text-xs text-slate-300">
              Matricule : <strong className="font-mono text-white">{myEmployeeContract?.contractNumber || 'ADMIN'}</strong>
              <span aria-hidden="true"> · </span>
              Salaire mensuel :{' '}
              <strong className="font-mono tabular-nums text-[#E6B949]">
                {formatFCFA(myEmployeeContract?.monthlySalaryFcfa || 30000)}
              </strong>
              <span aria-hidden="true"> · </span>
              {paidThisMonth ? (
                <span className="text-emerald-400 font-semibold">Paie {currentMonthKey} versée</span>
              ) : (
                <span className="text-amber-300">Paie {currentMonthKey} en attente</span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToInvestments}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <TrendingUp className="w-4 h-4 text-[#E6B949]" />
          <span>Continuer à investir</span>
        </button>
      </div>

      {/* Full-Time Objectives KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#091224] border border-white/10 p-5 space-y-2">
          <p className="text-xs text-slate-400">Objectif Capital mensuel</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-white">
            {formatFCFA(myEmployeeContract?.currentCapitalFcfa || 0)}
          </p>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-[#E6B949] rounded-full" style={{ width: `${capitalPct}%` }} />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-400">
            Cible : {formatFCFA(myEmployeeContract?.capitalTargetFcfa || 0)} ({capitalPct} %)
          </p>
        </div>

        <div className="rounded-2xl bg-[#091224] border border-white/10 p-5 space-y-2">
          <p className="text-xs text-slate-400">Objectif Bénéfice mensuel</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-400">
            {formatFCFA(myEmployeeContract?.currentProfitFcfa || 0)}
          </p>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${profitPct}%` }} />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-400">
            Cible : {formatFCFA(myEmployeeContract?.profitTargetFcfa || 0)} ({profitPct} %)
          </p>
        </div>

        <div className="rounded-2xl bg-[#091224] border border-white/10 p-5 space-y-2">
          <p className="text-xs text-slate-400">Quota Groupes utilisés</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-white">
            {usedTotalSlots} / {MAX_EMPLOYEE_TOTAL_GROUPS}
          </p>
          <p className="text-[11px] text-slate-400">
            1 branche officielle + {myClientGroups.length}/{MAX_EMPLOYEE_CLIENT_GROUPS} groupes clients
          </p>
        </div>

        <div className="rounded-2xl bg-[#091224] border border-white/10 p-5 space-y-2">
          <p className="text-xs text-slate-400">Conformité employé</p>
          <p className={`text-sm font-bold ${hasActiveInvestment && approvedProofs > 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
            {hasActiveInvestment ? 'Placement actif' : 'Placement requis'} · {approvedProofs} preuve(s)
          </p>
          <button
            type="button"
            onClick={onGoToCommunitySubmitInvestment}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E6B949] hover:underline cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Publier preuve d’investissement</span>
          </button>
        </div>
      </div>

      {/* Client Groups Management (Max 3 + instant Admin alert) */}
      <div className="rounded-2xl bg-[#091224] border border-white/10 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white font-display">
              Mes groupes clients ({myClientGroups.length} / {MAX_EMPLOYEE_CLIENT_GROUPS})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Chaque création déclenche une alerte immédiate auprès de Larson pour valider le groupe et débloquer son numéro officiel.
            </p>
          </div>
          <span className="text-xs font-mono text-[#E6B949]">
            {remainingClientSlots} emplacement(s) disponible(s)
          </span>
        </div>

        {remainingClientSlots > 0 ? (
          <form
            onSubmit={(e) => void handleCreateClientGroup(e)}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10"
          >
            <input
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Nom du groupe client"
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as 'whatsapp' | 'telegram' | 'other')}
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="telegram">Telegram</option>
              <option value="other">Autre canal</option>
            </select>
            <input
              type="url"
              required
              maxLength={300}
              value={inviteUrl}
              onChange={(e) => setInviteUrl(e.target.value)}
              placeholder="https://chat.whatsapp.com/..."
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                max={1000000}
                value={memberEstimate}
                onChange={(e) => setMemberEstimate(e.target.value)}
                aria-label="Membres estimés"
                className="w-20 bg-[#060D1E] border border-white/15 rounded-xl px-2 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
              />
              <button
                type="submit"
                disabled={creatingGroup}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap px-3"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingGroup ? 'Envoi...' : 'Soumettre'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="text-xs text-amber-300 pt-3 border-t border-white/10">
            Limite maximale atteinte : 3 groupes clients + 1 branche principale employés = 4 groupes au total.
          </div>
        )}

        {myClientGroups.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            Aucun groupe client soumis pour le moment.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Groupe</th>
                  <th className="py-2.5 px-3 font-medium">Numéro officiel</th>
                  <th className="py-2.5 px-3 font-medium">Statut validation</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-200">
                {myClientGroups.map((g) => {
                  const status = g.approvalStatus || 'approved';
                  return (
                    <tr key={g.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-white">{g.name}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {g.platform.toUpperCase()} · {g.memberCountEstimate} membres
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#E6B949]">
                        {g.assignedGroupNumber || 'En attente'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            status === 'approved'
                              ? 'text-emerald-400'
                              : status === 'rejected'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {status === 'approved' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {status === 'approved'
                              ? 'Validé par Larson'
                              : status === 'rejected'
                                ? 'Refusé'
                                : 'Alerte envoyée · En revue'}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={g.inviteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-white/15 text-[#E6B949] hover:bg-white/5"
                            aria-label="Ouvrir le lien du groupe"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={deletingGroupId === g.id}
                            onClick={() => void handleDeleteGroup(g.id)}
                            className="p-1.5 rounded-lg border border-white/15 text-rose-300 hover:bg-rose-500/15 cursor-pointer disabled:opacity-50"
                            aria-label="Supprimer le groupe"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
