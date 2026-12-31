import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Briefcase,
  Building2,
  CalendarOff,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSignature,
  ImagePlus,
  Lock,
  Plus,
  Send,
  Trash2,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AMBASSADOR_UNLOCK_QUOTA,
  EMPLOYEE_CONTRACT_TERMS,
  EMPLOYEE_MISSIONS_BY_POSITION,
  formatFCFA,
  getCurrentMonthKey,
  MAX_EMPLOYEE_CLIENT_GROUPS,
  MAX_EMPLOYEE_TOTAL_GROUPS,
  OFFICIAL_EMPLOYEE_BRANCH_ID,
  PHASE1_MAX_EMPLOYEES,
} from '../../constants/koraData';
import { db } from '../../firebase';
import {
  createEmployeeClientGroup,
  signEmployeeContractTerms,
  submitEmployeeApplication,
} from '../../services/employeeService';
import { deleteStaffGroup } from '../../services/koraService';
import { submitEmployeeMissionLog } from '../../services/platformOpsService';
import {
  CommunityProof,
  EmployeeContract,
  EmployeeMissionLog,
  EmployeePositionConfig,
  EmployeePositionId,
  InvestmentContract,
  PlatformHoliday,
  StaffGroup,
  StaffPayrollRecord,
  UserProfile,
} from '../../types/kora';
import { getEmployeeShiftStatus, getWatDateParts } from '../../utils/cemacSchedule';
import { EmployeeDailyOpsPanel } from './EmployeeDailyOpsPanel';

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
  customHolidays?: PlatformHoliday[];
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
  customHolidays = [],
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

  const [missionLogs, setMissionLogs] = useState<EmployeeMissionLog[]>([]);
  const [selectedMissionId, setSelectedMissionId] = useState('');
  const [missionSummary, setMissionSummary] = useState('');
  const [missionEvidenceUrl, setMissionEvidenceUrl] = useState('');
  const [submittingMission, setSubmittingMission] = useState(false);

  // Strict separation: Admin does NOT automatically become an active employee inside client space.
  const isActiveEmployee = myEmployeeContract?.status === 'active';
  const investedCount = Number(profile.investedReferralsCount ?? 0);
  const isEligibleToApply =
    investedCount >= AMBASSADOR_UNLOCK_QUOTA || Boolean(profile.isAmbassador);
  const shiftStatus = getEmployeeShiftStatus(Date.now(), profile.countryCode, customHolidays);
  const watMonthKey = getWatDateParts(Date.now()).monthKey;

  const positionMissions = useMemo(() => {
    const posId = myEmployeeContract?.positionId || 'advisor';
    return EMPLOYEE_MISSIONS_BY_POSITION[posId] || EMPLOYEE_MISSIONS_BY_POSITION.advisor;
  }, [myEmployeeContract?.positionId]);

  useEffect(() => {
    if (!selectedMissionId && positionMissions.length > 0) {
      setSelectedMissionId(positionMissions[0].id);
    }
  }, [positionMissions, selectedMissionId]);

  useEffect(() => {
    if (!profile.uid) return;
    const q = query(
      collection(db, 'employeeMissionLogs'),
      where('userId', '==', profile.uid),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: EmployeeMissionLog[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId || ''),
            userName: String(data.userName || ''),
            contractId: String(data.contractId || ''),
            positionId: (data.positionId || 'advisor') as EmployeePositionId,
            missionId: String(data.missionId || ''),
            missionTitle: String(data.missionTitle || ''),
            monthKey: String(data.monthKey || ''),
            workDateKey: String(data.workDateKey || ''),
            summary: String(data.summary || ''),
            evidenceUrl: data.evidenceUrl ? String(data.evidenceUrl) : undefined,
            status: (data.status || 'pending_review') as EmployeeMissionLog['status'],
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
            createdAtMs: Number(data.createdAtMs || Date.now()),
            updatedAtMs: Number(data.updatedAtMs || Date.now()),
            reviewedAtMs: data.reviewedAtMs ? Number(data.reviewedAtMs) : undefined,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMissionLogs(list);
      },
      () => {
        // Non-blocking fallback
      }
    );
    return unsub;
  }, [profile.uid]);

  const approvedThisMonthCount = missionLogs.filter(
    (m) => m.monthKey === watMonthKey && m.status === 'approved'
  ).length;

  const handleSubmitMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myEmployeeContract || submittingMission) return;
    const chosen = positionMissions.find((m) => m.id === selectedMissionId) || positionMissions[0];
    if (!chosen) return;
    setSubmittingMission(true);
    try {
      await submitEmployeeMissionLog({
        profile,
        contract: myEmployeeContract,
        missionId: chosen.id,
        missionTitle: chosen.title,
        summary: missionSummary,
        evidenceUrl: missionEvidenceUrl,
        customHolidays,
      });
      setMissionSummary('');
      setMissionEvidenceUrl('');
      onNotify('success', 'Mission soumise avec succès. Validation de la direction en attente.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Soumission impossible.');
    } finally {
      setSubmittingMission(false);
    }
  };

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
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-8 text-center space-y-3">
          <Lock className="w-8 h-8 text-[#1E40AF] mx-auto" />
          <h2 className="text-lg font-bold text-[#0F172A] font-display">Branche réservée aux employés actifs</h2>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            La branche principale KoraCapital (emplacement 1/4) est strictement réservée aux 50 employés disposant d’un contrat validé par la direction.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-6 lg:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#1E40AF]">
                Emplacement 1 / {MAX_EMPLOYEE_TOTAL_GROUPS} · Accès strictement interne
              </p>
              <h2 className="text-xl font-extrabold text-[#0F172A] font-display">
                Branche Principale des Employés KoraCapital
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] max-w-2xl leading-relaxed">
                Canal officiel de coordination réservé uniquement aux employés de la Phase 1 ({activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES} actifs) et à la direction. Ne partagez jamais ce lien avec les clients.
              </p>
            </div>
            <Building2 className="w-9 h-9 text-[#1E40AF] shrink-0" />
          </div>

          {officialBranch ? (
            <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-base font-bold text-[#0F172A]">{officialBranch.name}</p>
                <p className="text-xs text-[#64748B] font-mono">
                  {officialBranch.platform.toUpperCase()} · {officialBranch.assignedGroupNumber || 'BRANCHE-OFFICIELLE'} · {officialBranch.memberCountEstimate} membres
                </p>
              </div>
              <a
                href={officialBranch.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold hover:brightness-105"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Rejoindre la branche interne</span>
              </a>
            </div>
          ) : (
            <div className="pt-4 border-t border-[#E2E8F0] text-xs text-amber-800">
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
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
            <div className="space-y-1">
              <p className="text-xs text-[#1E40AF] font-medium">
                Phase 1 · Plafond légal interne {PHASE1_MAX_EMPLOYEES} employés
              </p>
              <h2 className="text-xl font-extrabold text-[#0F172A] font-display">
                Contrat d’Emploi &amp; Conditions Collaborateur
              </h2>
              <p className="text-xs text-[#64748B]">
                Places actuellement occupées : <strong className="font-mono text-[#0F172A] tabular-nums">{activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES}</strong>
              </p>
            </div>
            {myEmployeeContract && (
              <div className="text-right font-mono text-xs">
                <p className="text-[#64748B]">Matricule</p>
                <p className="text-base font-bold text-[#1E40AF]">{myEmployeeContract.contractNumber}</p>
              </div>
            )}
          </div>

          {/* 4 Progressive Positions Reference */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2.5 pr-3 font-medium">Poste (temps plein)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Salaire / mois</th>
                  <th className="py-2.5 px-3 font-medium text-right">Places max</th>
                  <th className="py-2.5 px-3 font-medium text-right">Obj. capital</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Obj. bénéfice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#1E293B]">
                {positions.map((pos) => (
                  <tr key={pos.id} className={myEmployeeContract?.positionId === pos.id ? 'bg-[#EFF6FF]' : ''}>
                    <td className="py-3 pr-3 font-semibold text-[#0F172A]">{pos.title}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1E40AF]">
                      {formatFCFA(pos.monthlySalaryFcfa)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{pos.maxSeats}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatFCFA(pos.capitalTargetFcfa)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatFCFA(pos.profitTargetFcfa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Terms List */}
          <div className="space-y-2.5 pt-2">
            <h3 className="text-sm font-bold text-[#0F172A]">Conditions générales d’emploi à temps plein</h3>
            <ul className="space-y-2 text-xs text-[#475569] leading-relaxed">
              {EMPLOYEE_CONTRACT_TERMS.map((term, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-[#1E40AF] shrink-0">0{i + 1}.</span>
                  <span>{term}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* State-driven Contract Actions */}
          {myEmployeeContract ? (
            <div className="pt-5 border-t border-[#E2E8F0] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[#64748B] block">Poste assigné</span>
                  <span className="font-bold text-[#0F172A]">{myEmployeeContract.positionTitle}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Statut du contrat</span>
                  <span
                    className={`font-bold ${
                      myEmployeeContract.status === 'active'
                        ? 'text-emerald-700'
                        : myEmployeeContract.status === 'pending_approval'
                          ? 'text-amber-800'
                          : 'text-rose-700'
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
                  <span className="text-[#64748B] block">Signature numérique</span>
                  <span className="font-bold text-[#0F172A]">
                    {myEmployeeContract.termsAccepted ? 'Acceptée et horodatée' : 'À signer'}
                  </span>
                </div>
              </div>

              {!myEmployeeContract.termsAccepted && (
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#BFDBFE] space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-[#1E293B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptedFullTime}
                      onChange={(e) => setAcceptedFullTime(e.target.checked)}
                      className="mt-0.5 accent-[#1E40AF]"
                    />
                    <span>
                      Je confirme mon engagement à temps plein et j’accepte les 6 conditions officielles de mon contrat KoraCapital.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={!acceptedFullTime || submittingContract}
                    onClick={() => void handleSignExistingContract()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    <FileSignature className="w-4 h-4" />
                    <span>{submittingContract ? 'Signature...' : 'Signer mon contrat numériquement'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : isEligibleToApply ? (
            <form onSubmit={(e) => void handleSubmitApplication(e)} className="pt-5 border-t border-[#E2E8F0] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="emp-pos" className="text-xs font-semibold text-[#1E293B] block">
                    Poste souhaité (Phase 1)
                  </label>
                  <select
                    id="emp-pos"
                    value={selectedPositionId}
                    onChange={(e) => setSelectedPositionId(e.target.value as EmployeePositionId)}
                    className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                  >
                    {positions.map((pos) => (
                      <option key={pos.id} value={pos.id}>
                        {pos.title} — {formatFCFA(pos.monthlySalaryFcfa)} / mois
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedFullTime}
                  onChange={(e) => setAcceptedFullTime(e.target.checked)}
                  className="mt-0.5 accent-[#1E40AF]"
                />
                <span>Je m’engage à travailler à temps plein selon les objectifs capital et bénéfices autorisés par la direction.</span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 accent-[#1E40AF]"
                />
                <span>J’accepte les 6 conditions officielles (investissement personnel actif, 4 groupes max, anti-fraude).</span>
              </label>
              <button
                type="submit"
                disabled={!acceptedTerms || !acceptedFullTime || submittingContract}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
              >
                <FileSignature className="w-4 h-4" />
                <span>{submittingContract ? 'Transmission...' : 'Signer et soumettre ma candidature'}</span>
              </button>
            </form>
          ) : (
            <div className="pt-5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-[#475569]">
                Progression actuelle : <strong className="font-mono text-[#1E40AF]">{investedCount} / {AMBASSADOR_UNLOCK_QUOTA}</strong> filleuls investis. Vous pouvez aussi être nommé directement par Larson.
              </p>
              <button
                type="button"
                onClick={onGoToReferrals}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#BFDBFE] text-[#1E40AF] text-xs font-bold hover:bg-[#EFF6FF] cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Voir mon parrainage</span>
              </button>
            </div>
          )}
        </div>

        {/* Payroll History */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0F172A] font-display">Historique de mes salaires</h3>
          {staffPayroll.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              Aucun versement mensuel enregistré pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] text-xs">
              {staffPayroll.map((pay) => (
                <div key={pay.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      {pay.monthKey} · {pay.positionTitle || 'Employé KoraCapital'}
                    </p>
                    <p className="text-[11px] text-[#64748B]">Versé dans le Portefeuille Retrait</p>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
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
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-6 lg:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1E40AF] shrink-0">
            <Briefcase className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#1E40AF] font-medium">
              Poste temps plein · Phase 1 ({activeEmployeeCount} / {PHASE1_MAX_EMPLOYEES} employés)
            </p>
            <h2 className="text-xl lg:text-2xl font-extrabold text-[#0F172A] font-display tracking-tight">
              {myEmployeeContract?.positionTitle || 'Espace Collaborateur KoraCapital'}
            </h2>
            <p className="text-xs text-[#475569]">
              Matricule : <strong className="font-mono text-[#0F172A]">{myEmployeeContract?.contractNumber || 'ADMIN'}</strong>
              <span aria-hidden="true"> · </span>
              Salaire mensuel :{' '}
              <strong className="font-mono tabular-nums text-[#1E40AF]">
                {formatFCFA(myEmployeeContract?.monthlySalaryFcfa || 30000)}
              </strong>
              <span aria-hidden="true"> · </span>
              {paidThisMonth ? (
                <span className="text-emerald-700 font-semibold">Paie {currentMonthKey} versée</span>
              ) : (
                <span className="text-amber-800">Paie {currentMonthKey} en attente</span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToInvestments}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer shrink-0 whitespace-nowrap"
        >
          <TrendingUp className="w-4 h-4 text-[#1E40AF]" />
          <span>Continuer à investir</span>
        </button>
      </div>

      {isActiveEmployee && myEmployeeContract && (
        <EmployeeDailyOpsPanel
          profile={profile}
          contract={myEmployeeContract}
          customHolidays={customHolidays}
          onNotify={onNotify}
        />
      )}

      {/* Full-Time Objectives KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2">
          <p className="text-xs text-[#64748B]">Objectif Capital mensuel</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-[#0F172A]">
            {formatFCFA(myEmployeeContract?.currentCapitalFcfa || 0)}
          </p>
          <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
            <div className="h-full bg-[#1E40AF] rounded-full" style={{ width: `${capitalPct}%` }} />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
            Cible : {formatFCFA(myEmployeeContract?.capitalTargetFcfa || 0)} ({capitalPct} %)
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2">
          <p className="text-xs text-[#64748B]">Objectif Bénéfice mensuel</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-700">
            {formatFCFA(myEmployeeContract?.currentProfitFcfa || 0)}
          </p>
          <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
            <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${profitPct}%` }} />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
            Cible : {formatFCFA(myEmployeeContract?.profitTargetFcfa || 0)} ({profitPct} %)
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2">
          <p className="text-xs text-[#64748B]">Quota Groupes utilisés</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-[#0F172A]">
            {usedTotalSlots} / {MAX_EMPLOYEE_TOTAL_GROUPS}
          </p>
          <p className="text-[11px] text-[#64748B]">
            1 branche officielle + {myClientGroups.length}/{MAX_EMPLOYEE_CLIENT_GROUPS} groupes clients
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-2">
          <p className="text-xs text-[#64748B]">Conformité employé</p>
          <p className={`text-sm font-bold ${hasActiveInvestment && approvedProofs > 0 ? 'text-emerald-700' : 'text-amber-800'}`}>
            {hasActiveInvestment ? 'Placement actif' : 'Placement requis'} · {approvedProofs} preuve(s)
          </p>
          <button
            type="button"
            onClick={onGoToCommunitySubmitInvestment}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E40AF] hover:underline cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Publier preuve d’investissement</span>
          </button>
        </div>
      </div>

      {/* Strict WAT Working Hours & Holiday Rest Banner */}
      <div
        className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          shiftStatus.mode === 'on_duty'
            ? 'bg-emerald-50 border-emerald-200'
            : shiftStatus.mode === 'holiday_rest'
              ? 'bg-[#EFF6FF] border-[#BFDBFE]'
              : 'bg-amber-50 border-amber-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {shiftStatus.mode === 'holiday_rest' ? (
            <CalendarOff className="w-5 h-5 text-[#1E40AF] shrink-0 mt-0.5" />
          ) : (
            <Clock className="w-5 h-5 text-[#1E40AF] shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 text-xs">
            <p className="text-sm font-bold text-[#0F172A]">
              {shiftStatus.label} · <span className="font-mono text-[#1E40AF]">{shiftStatus.watTimeLabel}</span>
            </p>
            <p className="text-[#1E293B] leading-relaxed">{shiftStatus.detail}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToReferrals}
          className="px-4 py-2 rounded-xl bg-[#F1F5F9] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Partager mon lien de parrainage
        </button>
      </div>

      {/* Category-Based Missions Required for Month-End Payroll */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] font-display">
              Missions de poste ({myEmployeeContract?.positionTitle || 'Employé plein temps'})
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Horaires stricts : lundi à vendredi, 07h00–19h00 WAT. Le salaire mensuel est versé en fin de mois uniquement si vos missions sont accomplies et validées.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#1E40AF]">
            {approvedThisMonthCount} / {positionMissions.length} validée(s) ({watMonthKey})
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {positionMissions.map((m) => {
            const done = missionLogs.some(
              (l) => l.missionId === m.id && l.monthKey === watMonthKey && l.status === 'approved'
            );
            const pending = missionLogs.some(
              (l) => l.missionId === m.id && l.monthKey === watMonthKey && l.status === 'pending_review'
            );
            return (
              <div
                key={m.id}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-[#0F172A]">{m.title}</span>
                  <span
                    className={`shrink-0 font-semibold ${
                      done ? 'text-emerald-700' : pending ? 'text-amber-800' : 'text-[#64748B]'
                    }`}
                  >
                    {done ? 'Validée' : pending ? 'En revue' : 'À faire'}
                  </span>
                </div>
                <p className="text-[#64748B] leading-relaxed">{m.description}</p>
                <p className="text-[11px] font-mono text-[#1E40AF]">{m.targetMetricLabel}</p>
              </div>
            );
          })}
        </div>

        <form onSubmit={(e) => void handleSubmitMission(e)} className="pt-4 border-t border-[#E2E8F0] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              value={selectedMissionId}
              onChange={(e) => setSelectedMissionId(e.target.value)}
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            >
              {positionMissions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <input
              type="url"
              value={missionEvidenceUrl}
              onChange={(e) => setMissionEvidenceUrl(e.target.value)}
              placeholder="Lien de preuve HTTPS (optionnel)"
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>
          <textarea
            required
            minLength={15}
            maxLength={800}
            rows={2}
            value={missionSummary}
            onChange={(e) => setMissionSummary(e.target.value)}
            placeholder="Décrivez précisément le travail accompli (minimum 15 caractères)..."
            className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
          />
          <button
            type="submit"
            disabled={submittingMission || !shiftStatus.canSubmitTasks}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {submittingMission
                ? 'Envoi...'
                : shiftStatus.canSubmitTasks
                  ? 'Soumettre la mission réalisée'
                  : 'Indisponible hors 07h–19h WAT / jour férié'}
            </span>
          </button>
        </form>
      </div>

      {/* Client Groups Management (Max 3 + instant Admin alert) */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] font-display">
              Mes groupes clients ({myClientGroups.length} / {MAX_EMPLOYEE_CLIENT_GROUPS})
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Chaque création déclenche une alerte immédiate auprès de Larson pour valider le groupe et débloquer son numéro officiel.
            </p>
          </div>
          <span className="text-xs font-mono text-[#1E40AF]">
            {remainingClientSlots} emplacement(s) disponible(s)
          </span>
        </div>

        {remainingClientSlots > 0 ? (
          <form
            onSubmit={(e) => void handleCreateClientGroup(e)}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#E2E8F0]"
          >
            <input
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Nom du groupe client"
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as 'whatsapp' | 'telegram' | 'other')}
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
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
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                max={1000000}
                value={memberEstimate}
                onChange={(e) => setMemberEstimate(e.target.value)}
                aria-label="Membres estimés"
                className="w-20 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-2 py-2 text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
              />
              <button
                type="submit"
                disabled={creatingGroup}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap px-3"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingGroup ? 'Envoi...' : 'Soumettre'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="text-xs text-amber-800 pt-3 border-t border-[#E2E8F0]">
            Limite maximale atteinte : 3 groupes clients + 1 branche principale employés = 4 groupes au total.
          </div>
        )}

        {myClientGroups.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4 text-center">
            Aucun groupe client soumis pour le moment.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2.5 pr-3 font-medium">Groupe</th>
                  <th className="py-2.5 px-3 font-medium">Numéro officiel</th>
                  <th className="py-2.5 px-3 font-medium">Statut validation</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#1E293B]">
                {myClientGroups.map((g) => {
                  const status = g.approvalStatus || 'approved';
                  return (
                    <tr key={g.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#0F172A]">{g.name}</p>
                        <p className="text-[11px] text-[#64748B] font-mono">
                          {g.platform.toUpperCase()} · {g.memberCountEstimate} membres
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#1E40AF]">
                        {g.assignedGroupNumber || 'En attente'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            status === 'approved'
                              ? 'text-emerald-700'
                              : status === 'rejected'
                                ? 'text-rose-700'
                                : 'text-amber-800'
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
                            className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#1E40AF] hover:bg-[#F8FAFC]"
                            aria-label="Ouvrir le lien du groupe"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={deletingGroupId === g.id}
                            onClick={() => void handleDeleteGroup(g.id)}
                            className="p-1.5 rounded-lg border border-[#E2E8F0] text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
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
