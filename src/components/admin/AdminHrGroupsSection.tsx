import React, { useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Sparkles,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_EMPLOYEE_POSITIONS,
  formatFCFA,
  getCurrentMonthKey,
  OFFICIAL_EMPLOYEE_BRANCH_ID,
  PHASE1_MAX_EMPLOYEES,
} from '../../constants/koraData';
import { payAmbassadorMonthlySalary } from '../../services/adminService';
import {
  activateOrNominateEmployee,
  authorizePositionTargets,
  markAdminAlertRead,
  requestAiPositionTargets,
  reviewEmployeeGroup,
  updateEmployeeContractAdmin,
  upsertOfficialEmployeeBranch,
} from '../../services/employeeService';
import {
  AdminAlert,
  EmployeeContract,
  EmployeePositionAiProposal,
  EmployeePositionConfig,
  EmployeePositionId,
  StaffGroup,
  StaffPayrollRecord,
  UserProfile,
} from '../../types/kora';

interface AdminHrGroupsSectionProps {
  mode: 'hr_employees' | 'group_alerts';
  adminUid: string;
  adminEmail: string;
  users: UserProfile[];
  positions: EmployeePositionConfig[];
  contracts: EmployeeContract[];
  staffGroups: StaffGroup[];
  staffPayroll: StaffPayrollRecord[];
  alerts: AdminAlert[];
  totalPlatformCapital: number;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AdminHrGroupsSection: React.FC<AdminHrGroupsSectionProps> = ({
  mode,
  adminUid,
  adminEmail,
  users,
  positions,
  contracts,
  staffGroups,
  staffPayroll,
  alerts,
  totalPlatformCapital,
  onNotify,
}) => {
  // AI target drafts keyed by position id
  const [aiDrafts, setAiDrafts] = useState<
    Record<
      string,
      {
        capital: string;
        profit: string;
        investors: string;
        proposal?: EmployeePositionAiProposal;
      }
    >
  >({});
  const [busyPosId, setBusyPosId] = useState<string | null>(null);
  const [savingPosId, setSavingPosId] = useState<string | null>(null);

  // Nomination form
  const [nominateUid, setNominateUid] = useState('');
  const [nominatePosId, setNominatePosId] = useState<EmployeePositionId>('advisor');
  const [nominating, setNominating] = useState(false);

  // Inline contract progress edits
  const [progressDrafts, setProgressDrafts] = useState<
    Record<string, { cap: string; profit: string; note: string }>
  >({});
  const [busyContractUid, setBusyContractUid] = useState<string | null>(null);
  const [payingUid, setPayingUid] = useState<string | null>(null);

  // Official branch state
  const existingBranch = useMemo(
    () =>
      staffGroups.find(
        (g) => g.id === OFFICIAL_EMPLOYEE_BRANCH_ID || g.groupType === 'official_employee_branch'
      ) || null,
    [staffGroups]
  );
  const [branchName, setBranchName] = useState(
    existingBranch?.name || 'Branche Officielle Employés KoraCapital'
  );
  const [branchPlatform, setBranchPlatform] = useState<'whatsapp' | 'telegram' | 'other'>(
    existingBranch?.platform || 'whatsapp'
  );
  const [branchUrl, setBranchUrl] = useState(existingBranch?.inviteUrl || '');
  const [branchMembers, setBranchMembers] = useState(String(existingBranch?.memberCountEstimate || 0));
  const [savingBranch, setSavingBranch] = useState(false);

  // Group approval drafts
  const [groupNumbers, setGroupNumbers] = useState<Record<string, string>>({});
  const [groupNotes, setGroupNotes] = useState<Record<string, string>>({});
  const [reviewingGroupId, setReviewingGroupId] = useState<string | null>(null);
  const [readingAlertId, setReadingAlertId] = useState<string | null>(null);

  const orderedPositions = positions.length > 0 ? positions : DEFAULT_EMPLOYEE_POSITIONS;
  const activeContracts = contracts.filter((c) => c.status === 'active');
  const activeCount = activeContracts.length;
  const totalMonthlyPayroll = activeContracts.reduce((sum, c) => sum + c.monthlySalaryFcfa, 0);
  const currentMonthKey = getCurrentMonthKey();

  const clientGroups = useMemo(
    () =>
      staffGroups.filter((g) => g.groupType !== 'official_employee_branch' && g.id !== OFFICIAL_EMPLOYEE_BRANCH_ID),
    [staffGroups]
  );
  const unreadAlerts = alerts.filter((a) => !a.read);

  const getDraftForPos = (pos: EmployeePositionConfig) =>
    aiDrafts[pos.id] || {
      capital: String(pos.capitalTargetFcfa),
      profit: String(pos.profitTargetFcfa),
      investors: String(pos.minActiveInvestors),
      proposal: pos.aiProposal,
    };

  const handleSuggestAiTargets = async (pos: EmployeePositionConfig) => {
    setBusyPosId(pos.id);
    try {
      const proposal = await requestAiPositionTargets({
        position: pos,
        activePlatformCapitalFcfa: totalPlatformCapital,
        activeInvestorsCount: users.length,
      });
      setAiDrafts((prev) => ({
        ...prev,
        [pos.id]: {
          capital: String(proposal.capitalTargetFcfa),
          profit: String(proposal.profitTargetFcfa),
          investors: String(proposal.minActiveInvestors),
          proposal,
        },
      }));
      onNotify(
        'success',
        `Objectifs IA proposés pour ${pos.title}. Vérifiez puis cliquez sur Autoriser pour les publier.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur de proposition IA.');
    } finally {
      setBusyPosId(null);
    }
  };

  const handleAuthorizeTargets = async (pos: EmployeePositionConfig) => {
    const draft = getDraftForPos(pos);
    setSavingPosId(pos.id);
    try {
      await authorizePositionTargets({
        position: pos,
        capitalTargetFcfa: Number(draft.capital) || pos.capitalTargetFcfa,
        profitTargetFcfa: Number(draft.profit) || pos.profitTargetFcfa,
        minActiveInvestors: Number(draft.investors) || pos.minActiveInvestors,
        aiProposal: draft.proposal,
        adminEmail,
      });
      onNotify('success', `Objectifs officiels autorisés et publiés pour ${pos.title}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible d’autoriser les objectifs.');
    } finally {
      setSavingPosId(null);
    }
  };

  const handleNominate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = users.find((u) => u.uid === nominateUid);
    if (!targetUser) {
      onNotify('error', 'Sélectionnez un utilisateur valide.');
      return;
    }
    const pos = orderedPositions.find((p) => p.id === nominatePosId) || orderedPositions[0];
    const existingContract = contracts.find((c) => c.userId === targetUser.uid);
    setNominating(true);
    try {
      const matricule = await activateOrNominateEmployee({
        targetUser,
        position: pos,
        existingContract,
        adminEmail,
      });
      setNominateUid('');
      onNotify('success', `${targetUser.displayName} activé comme ${pos.title} (${matricule}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Activation impossible.');
    } finally {
      setNominating(false);
    }
  };

  const handleActivatePending = async (contract: EmployeeContract) => {
    const targetUser = users.find((u) => u.uid === contract.userId);
    if (!targetUser) {
      onNotify('error', 'Profil utilisateur introuvable.');
      return;
    }
    const pos = orderedPositions.find((p) => p.id === contract.positionId) || orderedPositions[0];
    setBusyContractUid(contract.userId);
    try {
      const matricule = await activateOrNominateEmployee({
        targetUser,
        position: pos,
        existingContract: contract,
        adminEmail,
      });
      onNotify('success', `Contrat activé (${matricule}) pour ${contract.userName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Échec d’activation.');
    } finally {
      setBusyContractUid(null);
    }
  };

  const handleSaveContractProgress = async (contract: EmployeeContract, status = contract.status) => {
    const draft = progressDrafts[contract.userId] || {
      cap: String(contract.currentCapitalFcfa),
      profit: String(contract.currentProfitFcfa),
      note: contract.adminNote || '',
    };
    setBusyContractUid(contract.userId);
    try {
      await updateEmployeeContractAdmin({
        contract,
        status,
        currentCapitalFcfa: Number(draft.cap) || 0,
        currentProfitFcfa: Number(draft.profit) || 0,
        adminNote: draft.note,
      });
      onNotify('success', `Contrat ${contract.contractNumber} mis à jour.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur de mise à jour du contrat.');
    } finally {
      setBusyContractUid(null);
    }
  };

  const handlePayEmployee = async (contract: EmployeeContract) => {
    setPayingUid(contract.userId);
    try {
      await payAmbassadorMonthlySalary({
        staffUid: contract.userId,
        staffName: contract.userName,
        monthKey: currentMonthKey,
        amount: contract.monthlySalaryFcfa,
        positionId: contract.positionId,
        positionTitle: contract.positionTitle,
        adminEmail,
      });
      onNotify(
        'success',
        `Salaire ${formatFCFA(contract.monthlySalaryFcfa)} versé à ${contract.userName} (${currentMonthKey}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible de verser ce salaire.');
    } finally {
      setPayingUid(null);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranch(true);
    try {
      await upsertOfficialEmployeeBranch({
        adminUid,
        adminEmail,
        name: branchName,
        platform: branchPlatform,
        inviteUrl: branchUrl,
        memberCountEstimate: Number(branchMembers) || 0,
      });
      onNotify('success', 'Branche officielle des employés publiée et réservée aux collaborateurs actifs.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Impossible d’enregistrer la branche.');
    } finally {
      setSavingBranch(false);
    }
  };

  const handleReviewGroup = async (group: StaffGroup, decision: 'approved' | 'rejected') => {
    const defaultNum = `KC-GRP-${String(
      clientGroups.filter((g) => g.approvalStatus === 'approved').length + 1
    ).padStart(3, '0')}`;
    const num = (groupNumbers[group.id] ?? group.assignedGroupNumber ?? defaultNum).trim();
    const note = groupNotes[group.id] ?? '';
    setReviewingGroupId(group.id);
    try {
      await reviewEmployeeGroup({
        groupId: group.id,
        decision,
        assignedGroupNumber: decision === 'approved' ? num : undefined,
        adminNote: note,
        adminEmail,
      });
      // Auto-mark matching alert read
      const matching = alerts.filter((a) => !a.read && a.targetId === group.id);
      await Promise.all(matching.map((a) => markAdminAlertRead({ alertId: a.id, adminEmail })));
      onNotify(
        'success',
        decision === 'approved'
          ? `Groupe "${group.name}" validé (${num}).`
          : `Groupe "${group.name}" refusé.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur de validation du groupe.');
    } finally {
      setReviewingGroupId(null);
    }
  };

  const handleMarkAlertRead = async (alertId: string) => {
    setReadingAlertId(alertId);
    try {
      await markAdminAlertRead({ alertId, adminEmail });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur alerte.');
    } finally {
      setReadingAlertId(null);
    }
  };

  if (mode === 'group_alerts') {
    return (
      <div className="space-y-6">
        {/* Real-Time Admin Alerts Feed */}
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-[#E6B949]" />
              <h2 className="text-base font-bold text-white font-display">
                Alertes temps réel ({unreadAlerts.length} non lue{unreadAlerts.length > 1 ? 's' : ''})
              </h2>
            </div>
          </div>

          {alerts.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Aucune alerte employé ou groupe enregistrée pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {alerts.slice(0, 20).map((alert) => (
                <div
                  key={alert.id}
                  className={`py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                    alert.read ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-white">
                      {alert.title} ·{' '}
                      <span className="text-[#E6B949]">{alert.userName}</span>
                    </p>
                    <p className="text-slate-300">{alert.message}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {new Date(alert.createdAtMs).toLocaleString('fr-FR')} · Cible : {alert.targetId}
                    </p>
                  </div>
                  {!alert.read && (
                    <button
                      type="button"
                      disabled={readingAlertId === alert.id}
                      onClick={() => void handleMarkAlertRead(alert.id)}
                      className="px-3 py-1.5 rounded-lg border border-white/15 text-[11px] font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      Marquer traité
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Official Main Branch (Slot 1/4 exclusively for employees) */}
        <div className="rounded-2xl bg-[#0B152A] border border-[#E6B949]/35 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#E6B949]" />
            <div>
              <h3 className="text-base font-bold text-white font-display">
                Branche principale officielle (réservée uniquement aux employés)
              </h3>
              <p className="text-xs text-slate-400">
                Emplacement 1/4 verrouillé. Visible exclusivement par les employés sous contrat actif.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveBranch(e)} className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Nom de la branche"
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
            />
            <select
              value={branchPlatform}
              onChange={(e) => setBranchPlatform(e.target.value as 'whatsapp' | 'telegram' | 'other')}
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E6B949]"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="telegram">Telegram</option>
              <option value="other">Autre canal</option>
            </select>
            <input
              type="url"
              required
              value={branchUrl}
              onChange={(e) => setBranchUrl(e.target.value)}
              placeholder="https://chat.whatsapp.com/..."
              className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={branchMembers}
                onChange={(e) => setBranchMembers(e.target.value)}
                aria-label="Nombre de membres"
                className="w-20 bg-[#060D1E] border border-white/15 rounded-xl px-2 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#E6B949]"
              />
              <button
                type="submit"
                disabled={savingBranch}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold cursor-pointer disabled:opacity-60 px-3"
              >
                {savingBranch ? '...' : 'Publier'}
              </button>
            </div>
          </form>
        </div>

        {/* Client Groups Validation Queue */}
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#E6B949]" />
            <h3 className="text-base font-bold text-white font-display">
              Groupes clients soumis par les employés ({clientGroups.length})
            </h3>
          </div>

          {clientGroups.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Aucun groupe client soumis pour validation.
            </p>
          ) : (
            <div className="space-y-3">
              {clientGroups.map((g, idx) => {
                const status = g.approvalStatus || 'approved';
                const numDefault = g.assignedGroupNumber || `KC-GRP-${String(idx + 1).padStart(3, '0')}`;
                return (
                  <div
                    key={g.id}
                    className="rounded-xl bg-[#060D1E] border border-white/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold text-white">
                        {g.name}{' '}
                        <span className="font-normal text-slate-400">
                          · {g.ownerName} · {g.platform.toUpperCase()}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 truncate">{g.inviteUrl}</p>
                      <p
                        className={`text-[11px] font-semibold ${
                          status === 'approved'
                            ? 'text-emerald-400'
                            : status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {status === 'approved'
                          ? `Validé · Numéro officiel : ${g.assignedGroupNumber || numDefault}`
                          : status === 'rejected'
                            ? 'Refusé'
                            : 'En attente de validation admin'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={groupNumbers[g.id] ?? numDefault}
                        onChange={(e) =>
                          setGroupNumbers((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        placeholder="KC-GRP-001"
                        className="w-28 bg-[#0B152A] border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white focus:outline-none focus:border-[#E6B949]"
                      />
                      <input
                        type="text"
                        value={groupNotes[g.id] ?? ''}
                        onChange={(e) =>
                          setGroupNotes((prev) => ({ ...prev, [g.id]: e.target.value }))
                        }
                        placeholder="Note admin"
                        className="w-36 bg-[#0B152A] border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-[#E6B949]"
                      />
                      <button
                        type="button"
                        disabled={reviewingGroupId === g.id}
                        onClick={() => void handleReviewGroup(g, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/90 text-white font-semibold hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Valider</span>
                      </button>
                      <button
                        type="button"
                        disabled={reviewingGroupId === g.id}
                        onClick={() => void handleReviewGroup(g, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/80 text-white font-semibold hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Refuser</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- HR & Positions Mode (50 Phase 1 Cap + AI Targets) ---
  return (
    <div className="space-y-6">
      {/* Phase 1 KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0B152A] border border-[#E6B949]/35 p-5">
          <p className="text-xs text-slate-400">Places occupées Phase 1</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#E6B949] mt-1">
            {activeCount} / {PHASE1_MAX_EMPLOYEES}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {PHASE1_MAX_EMPLOYEES - activeCount} place(s) disponible(s)
          </p>
        </div>
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-5">
          <p className="text-xs text-slate-400">Masse salariale mensuelle engagée</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-white mt-1">
            {formatFCFA(totalMonthlyPayroll)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Versée uniquement après validation</p>
        </div>
        <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-5">
          <p className="text-xs text-slate-400">Alertes groupes en attente</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-300 mt-1">
            {clientGroups.filter((g) => (g.approvalStatus || 'approved') === 'pending_admin_approval').length}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Max 3 groupes clients / employé</p>
        </div>
      </div>

      {/* 4 Progressive Positions + AI Target Authorization */}
      <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-white font-display">
            4 postes progressifs Phase 1 — Objectifs IA &amp; Autorisation Admin
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Utilisez l’IA pour proposer des objectifs mensuels de capital et bénéfices, ajustez-les librement puis cliquez sur Autoriser pour les publier.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {orderedPositions.map((pos) => {
            const draft = getDraftForPos(pos);
            const seatUsed = activeContracts.filter((c) => c.positionId === pos.id).length;
            return (
              <div key={pos.id} className="rounded-xl bg-[#060D1E] border border-white/10 p-5 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">{pos.title}</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {formatFCFA(pos.monthlySalaryFcfa)} / mois · {seatUsed}/{pos.maxSeats} places
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyPosId === pos.id}
                    onClick={() => void handleSuggestAiTargets(pos)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6B949]/15 border border-[#E6B949]/40 text-[#E6B949] font-semibold hover:bg-[#E6B949]/25 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{busyPosId === pos.id ? 'Analyse...' : 'Proposer via IA'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 block">Obj. Capital (FCFA)</label>
                    <input
                      type="number"
                      value={draft.capital}
                      onChange={(e) =>
                        setAiDrafts((prev) => ({
                          ...prev,
                          [pos.id]: { ...draft, capital: e.target.value },
                        }))
                      }
                      className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-2 py-1.5 font-mono text-[11px] text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 block">Obj. Bénéfice (FCFA)</label>
                    <input
                      type="number"
                      value={draft.profit}
                      onChange={(e) =>
                        setAiDrafts((prev) => ({
                          ...prev,
                          [pos.id]: { ...draft, profit: e.target.value },
                        }))
                      }
                      className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-2 py-1.5 font-mono text-[11px] text-emerald-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 block">Invest. actifs</label>
                    <input
                      type="number"
                      value={draft.investors}
                      onChange={(e) =>
                        setAiDrafts((prev) => ({
                          ...prev,
                          [pos.id]: { ...draft, investors: e.target.value },
                        }))
                      }
                      className="w-full bg-[#0B152A] border border-white/15 rounded-lg px-2 py-1.5 font-mono text-[11px] text-white"
                    />
                  </div>
                </div>

                {draft.proposal?.rationale && (
                  <p className="text-[11px] text-slate-300 leading-relaxed border-t border-white/10 pt-2">
                    <strong className="text-[#E6B949]">IA :</strong> {draft.proposal.rationale}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-500">
                    {pos.authorizedBy ? `Autorisé par ${pos.authorizedBy}` : 'Valeurs par défaut'}
                  </span>
                  <button
                    type="button"
                    disabled={savingPosId === pos.id}
                    onClick={() => void handleAuthorizeTargets(pos)}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {savingPosId === pos.id ? 'Publication...' : 'Autoriser et publier'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Nomination Form */}
      <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-5 h-5 text-[#E6B949]" />
          <h3 className="text-base font-bold text-white font-display">
            Nommer ou promouvoir un employé Phase 1
          </h3>
        </div>

        <form onSubmit={(e) => void handleNominate(e)} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select
            required
            value={nominateUid}
            onChange={(e) => setNominateUid(e.target.value)}
            className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="">Sélectionner un utilisateur...</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({u.email}) — {u.investedReferralsCount || 0} filleuls
              </option>
            ))}
          </select>

          <select
            value={nominatePosId}
            onChange={(e) => setNominatePosId(e.target.value as EmployeePositionId)}
            className="bg-[#060D1E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
          >
            {orderedPositions.map((pos) => (
              <option key={pos.id} value={pos.id}>
                {pos.title} — {formatFCFA(pos.monthlySalaryFcfa)}/mois
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={nominating || activeCount >= PHASE1_MAX_EMPLOYEES}
            className="rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-extrabold py-2 px-4 cursor-pointer disabled:opacity-50"
          >
            {nominating ? 'Activation...' : 'Activer le contrat Phase 1'}
          </button>
        </form>
      </div>

      {/* Contracts & Payroll Table */}
      <div className="rounded-2xl bg-[#0B152A] border border-white/10 p-6 space-y-4">
        <h3 className="text-base font-bold text-white font-display">
          Contrats employés &amp; Candidatures ({contracts.length})
        </h3>
        {contracts.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            Aucun contrat employé créé pour le moment.
          </p>
        ) : (
          <div className="space-y-3">
            {contracts.map((c) => {
              const draft = progressDrafts[c.userId] || {
                cap: String(c.currentCapitalFcfa),
                profit: String(c.currentProfitFcfa),
                note: c.adminNote || '',
              };
              const paidThisMonth = staffPayroll.some(
                (p) => p.staffUid === c.userId && p.monthKey === currentMonthKey
              );
              return (
                <div
                  key={c.userId}
                  className="rounded-xl bg-[#060D1E] border border-white/10 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="font-bold text-white">
                      {c.userName}{' '}
                      <span className="font-mono text-[#E6B949]">· {c.contractNumber}</span>
                    </p>
                    <p className="text-slate-300">
                      {c.positionTitle} · {formatFCFA(c.monthlySalaryFcfa)} / mois ·{' '}
                      {c.termsAccepted ? 'Signé' : 'Signature attendue'}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        c.status === 'active'
                          ? 'text-emerald-400'
                          : c.status === 'pending_approval'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      Statut : {c.status}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="number"
                      value={draft.cap}
                      onChange={(e) =>
                        setProgressDrafts((prev) => ({
                          ...prev,
                          [c.userId]: { ...draft, cap: e.target.value },
                        }))
                      }
                      aria-label="Capital réalisé"
                      placeholder="Capital réalisé"
                      className="w-28 bg-[#0B152A] border border-white/15 rounded-lg px-2 py-1.5 font-mono text-[11px] text-white"
                    />
                    <input
                      type="number"
                      value={draft.profit}
                      onChange={(e) =>
                        setProgressDrafts((prev) => ({
                          ...prev,
                          [c.userId]: { ...draft, profit: e.target.value },
                        }))
                      }
                      aria-label="Bénéfice réalisé"
                      placeholder="Bénéfice réalisé"
                      className="w-28 bg-[#0B152A] border border-white/15 rounded-lg px-2 py-1.5 font-mono text-[11px] text-emerald-300"
                    />

                    {c.status === 'pending_approval' ? (
                      <button
                        type="button"
                        disabled={busyContractUid === c.userId}
                        onClick={() => void handleActivatePending(c)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        Activer
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyContractUid === c.userId}
                          onClick={() => void handleSaveContractProgress(c, 'active')}
                          className="px-3 py-1.5 rounded-lg border border-white/20 text-white font-semibold hover:bg-white/10 cursor-pointer"
                        >
                          Enregistrer
                        </button>
                        <button
                          type="button"
                          disabled={payingUid === c.userId || paidThisMonth}
                          onClick={() => void handlePayEmployee(c)}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {paidThisMonth ? `Payé ${currentMonthKey}` : `Payer ${formatFCFA(c.monthlySalaryFcfa)}`}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
