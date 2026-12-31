import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  DocumentSnapshot,
  limit,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileCheck2,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { formatFCFA } from '../../constants/koraData';
import { db } from '../../firebase';
import {
  auditEmployeeDailyReportWithAi,
  auditEmployeeInviteCodeWithAi,
  clearDisciplinaryRecord,
  countEmployeeStrikesThisMonth,
  fetchUsersPage,
  issueEmployeeInviteCode,
  recordEmployeeDisciplinaryAction,
  reviewEmployeeDailyReport,
  setEmployeeInviteCodeActive,
} from '../../services/employeeOpsService';
import {
  DisciplinaryActionType,
  EmployeeAttendanceRecord,
  EmployeeContract,
  EmployeeDailyReport,
  EmployeeDailyReportStatus,
  EmployeeDisciplinaryRecord,
  EmployeeInviteCodePrivate,
  UserProfile,
} from '../../types/kora';
import { getWatDateParts } from '../../utils/cemacSchedule';

interface AdminEmployeeReportsSectionProps {
  adminUid: string;
  adminEmail: string;
  contracts: EmployeeContract[];
  onNotify: (type: 'success' | 'error', text: string) => void;
}

type SubTab = 'reports' | 'discipline' | 'codes' | 'directory';

export const AdminEmployeeReportsSection: React.FC<AdminEmployeeReportsSectionProps> = ({
  adminUid,
  adminEmail,
  contracts,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('reports');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<{ title: string; url: string } | null>(null);

  // Reports & Attendance
  const [reports, setReports] = useState<EmployeeDailyReport[]>([]);
  const [attendance, setAttendance] = useState<EmployeeAttendanceRecord[]>([]);
  const [reportFilterStatus, setReportFilterStatus] = useState<'all' | EmployeeDailyReportStatus>('all');
  const [reportFilterDate, setReportFilterDate] = useState('');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  // Discipline
  const [disciplinaryRecords, setDisciplinaryRecords] = useState<EmployeeDisciplinaryRecord[]>([]);
  const [discUserId, setDiscUserId] = useState('');
  const [discReason, setDiscReason] = useState('');
  const [discAction, setDiscAction] = useState<DisciplinaryActionType | ''>('');
  const [submittingDisc, setSubmittingDisc] = useState(false);

  // Private Employee Team Codes
  const [privateCodes, setPrivateCodes] = useState<EmployeeInviteCodePrivate[]>([]);
  const [issuingDirCode, setIssuingDirCode] = useState(false);

  // Paginated Global Directory (10,000+ scaling)
  const [dirUsers, setDirUsers] = useState<UserProfile[]>([]);
  const [dirCursor, setDirCursor] = useState<DocumentSnapshot | null>(null);
  const [dirHasMore, setDirHasMore] = useState(false);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirSearch, setDirSearch] = useState('');

  const wat = getWatDateParts(Date.now());

  useEffect(() => {
    const unsubRep = onSnapshot(
      query(collection(db, 'employeeDailyReports'), limit(120)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeDailyReport);
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReports(list);
      },
      () => {}
    );
    const unsubAtt = onSnapshot(
      query(collection(db, 'employeeAttendance'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeAttendanceRecord);
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAttendance(list);
      },
      () => {}
    );
    const unsubDisc = onSnapshot(
      query(collection(db, 'employeeDisciplinaryRecords'), limit(120)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeDisciplinaryRecord);
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setDisciplinaryRecords(list);
      },
      () => {}
    );
    const unsubCodes = onSnapshot(
      query(collection(db, 'employeeInviteCodesPrivate'), limit(120)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeInviteCodePrivate);
        list.sort((a, b) => b.issuedAtMs - a.issuedAtMs);
        setPrivateCodes(list);
      },
      () => {}
    );
    return () => {
      unsubRep();
      unsubAtt();
      unsubDisc();
      unsubCodes();
    };
  }, []);

  const loadDirectoryPage = useCallback(
    async (cursor: DocumentSnapshot | null, reset = false) => {
      if (dirLoading) return;
      setDirLoading(true);
      try {
        const res = await fetchUsersPage({ pageSize: 40, cursor });
        setDirUsers((prev) => (reset ? res.users : [...prev, ...res.users]));
        setDirCursor(res.lastDoc);
        setDirHasMore(res.hasMore);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Chargement annuaire impossible.');
      } finally {
        setDirLoading(false);
      }
    },
    [dirLoading, onNotify]
  );

  useEffect(() => {
    if (subTab === 'directory' && dirUsers.length === 0) {
      void loadDirectoryPage(null, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (reportFilterStatus !== 'all' && r.status !== reportFilterStatus) return false;
      if (reportFilterDate && r.workDateKey !== reportFilterDate) return false;
      return true;
    });
  }, [reports, reportFilterStatus, reportFilterDate]);

  const filteredDirUsers = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    if (!q) return dirUsers;
    return dirUsers.filter(
      (u) =>
        (u.memberId || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q) ||
        (u.countryCode || '').toLowerCase().includes(q)
    );
  }, [dirUsers, dirSearch]);

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'active'),
    [contracts]
  );

  const handleAuditReport = async (rep: EmployeeDailyReport) => {
    setBusyId(`ai_${rep.id}`);
    try {
      const strikes = await countEmployeeStrikesThisMonth(rep.userId, rep.monthKey);
      const audit = await auditEmployeeDailyReportWithAi({ report: rep, strikesThisMonth: strikes });
      onNotify(
        'success',
        `Audit IA terminé — Confiance ${Math.round(audit.confidence * 100)}% (${audit.verdict}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Audit IA indisponible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewReport = async (
    rep: EmployeeDailyReport,
    decision: Exclude<EmployeeDailyReportStatus, 'pending_review'>
  ) => {
    setBusyId(`rev_${rep.id}`);
    try {
      const note = adminNotes[rep.id] || '';
      await reviewEmployeeDailyReport({
        reportId: rep.id,
        decision,
        adminEmail,
        adminNote: note,
      });
      if (decision === 'infraction') {
        const rec = await recordEmployeeDisciplinaryAction({
          userId: rep.userId,
          userName: rep.userName,
          contractNumber: rep.memberId,
          reason: note || `Rapport du ${rep.workDateKey} jugé non conforme / infraction.`,
          sourceType: 'invalid_proof',
          sourceId: rep.id,
          aiFlagged: rep.aiAudit?.verdict === 'infraction',
          aiRecommendation: rep.aiAudit?.recommendedSanction,
          adminEmail,
        });
        onNotify(
          'success',
          `Infraction enregistrée (#${rec.strikeNumber} ce mois — sanction : ${rec.actionType}).`
        );
      } else {
        onNotify('success', `Rapport marqué comme ${decision === 'approved' ? 'validé' : 'rejeté'}.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Décision impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualDisciplinary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discUserId || !discReason.trim() || submittingDisc) return;
    const contract = contracts.find((c) => c.userId === discUserId);
    if (!contract) return;
    setSubmittingDisc(true);
    try {
      const rec = await recordEmployeeDisciplinaryAction({
        userId: contract.userId,
        userName: contract.userName,
        contractNumber: contract.contractNumber,
        reason: discReason,
        sourceType: 'rule_violation',
        requestedAction: discAction ? (discAction as DisciplinaryActionType) : undefined,
        adminEmail,
      });
      setDiscReason('');
      setDiscAction('');
      onNotify(
        'success',
        `Sanction appliquée (${rec.actionType}, manquement #${rec.strikeNumber} ce mois).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSubmittingDisc(false);
    }
  };

  const handleClearSanction = async (recordId: string) => {
    setBusyId(`clr_${recordId}`);
    try {
      await clearDisciplinaryRecord(recordId);
      onNotify('success', 'Sanction levée avec succès.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueDirectionCode = async () => {
    if (issuingDirCode || !adminUid) return;
    setIssuingDirCode(true);
    try {
      const issued = await issueEmployeeInviteCode({
        employeeUid: adminUid,
        employeeName: 'Direction KoraCapital',
        employeeMemberId: 'KC-M-DIR001',
        contractNumber: 'KC-DIR-001',
        positionId: 'director',
        positionTitle: 'Direction Générale KoraCapital',
        countryCode: 'CM',
        isDirectionCode: true,
      });
      onNotify('success', `Code Direction officiel émis : ${issued.codeValue}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Émission impossible.');
    } finally {
      setIssuingDirCode(false);
    }
  };

  const handleToggleCode = async (c: EmployeeInviteCodePrivate) => {
    setBusyId(`code_${c.codeHash}`);
    try {
      await setEmployeeInviteCodeActive({
        codeHash: c.codeHash,
        ownerUid: c.employeeUid,
        active: !c.active,
      });
      onNotify('success', c.active ? 'Code révoqué.' : 'Code réactivé.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAuditCode = async (c: EmployeeInviteCodePrivate) => {
    setBusyId(`audcode_${c.codeHash}`);
    try {
      const audit = await auditEmployeeInviteCodeWithAi(c);
      onNotify(
        'success',
        `Audit code terminé — signature ${audit.signatureValid ? 'valide' : 'INVALIDE'}, risque ${audit.riskLevel}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Audit code impossible.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tab nav */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F172A] font-display flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-[#1E40AF]" />
            <span>Rapports Employés, Codes Secrets & Annuaire Mondial</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Contrôle des présences, preuves de fin de journée avec audit IA, coffre des codes employés et scalabilité 10 000+ membres.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'reports', label: `Rapports & Présences (${reports.length})`, icon: <FileCheck2 className="w-3.5 h-3.5" /> },
              { id: 'discipline', label: `Discipline & Sanctions (${disciplinaryRecords.filter((d) => d.active).length})`, icon: <ShieldAlert className="w-3.5 h-3.5" /> },
              { id: 'codes', label: `Codes employés (Admin + IA) (${privateCodes.length})`, icon: <KeyRound className="w-3.5 h-3.5" /> },
              { id: 'directory', label: 'Annuaire mondial (10 000+)', icon: <Globe className="w-3.5 h-3.5" /> },
            ] as Array<{ id: SubTab; label: string; icon: React.ReactNode }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                subTab === t.id
                  ? 'bg-[#1E40AF] text-white border-[#BFDBFE]'
                  : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#CBD5E1]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sub-tab 1: Daily Reports & Attendance */}
      {subTab === 'reports' && (
        <div className="space-y-5">
          {/* Today's attendance quick strip */}
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-700" />
              <span>Présences enregistrées aujourd’hui ({wat.dateKey})</span>
            </h3>
            {attendance.filter((a) => a.workDateKey === wat.dateKey).length === 0 ? (
              <p className="text-xs text-[#64748B]">Aucun pointage enregistré aujourd’hui pour le moment.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {attendance
                  .filter((a) => a.workDateKey === wat.dateKey)
                  .map((a) => (
                    <div
                      key={a.id}
                      className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs flex items-center gap-2"
                    >
                      <span className="font-semibold text-[#0F172A]">{a.userName}</span>
                      <span className="font-mono text-[10px] text-[#64748B]">{a.checkInTimeLabel}</span>
                      <span
                        className={`text-[10px] font-bold ${
                          a.status === 'late' ? 'text-amber-800' : 'text-emerald-700'
                        }`}
                      >
                        {a.status === 'late' ? 'Retard' : 'Présent'}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={reportFilterStatus}
              onChange={(e) => setReportFilterStatus(e.target.value as 'all' | EmployeeDailyReportStatus)}
              className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            >
              <option value="all">Tous les statuts</option>
              <option value="pending_review">En attente</option>
              <option value="approved">Validés</option>
              <option value="rejected">Rejetés</option>
              <option value="infraction">Infractions</option>
            </select>
            <input
              type="date"
              value={reportFilterDate}
              onChange={(e) => setReportFilterDate(e.target.value)}
              className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
            />
            {reportFilterDate && (
              <button
                type="button"
                onClick={() => setReportFilterDate('')}
                className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                Réinitialiser date
              </button>
            )}
          </div>

          {/* Reports list */}
          {filteredReports.length === 0 ? (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-8 text-center text-xs text-[#64748B]">
              Aucun rapport employé correspondant aux filtres.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F172A]">{rep.userName}</span>
                        <span className="font-mono text-[10px] text-[#1E40AF]">{rep.memberId}</span>
                        <span className="text-[11px] text-[#64748B]">· {rep.positionTitle}</span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        Date : <strong className="text-[#1E293B]">{rep.workDateKey}</strong> · Présence pointée :{' '}
                        <strong className={rep.checkedIn ? 'text-emerald-700' : 'text-rose-700'}>
                          {rep.checkedIn ? 'Oui' : 'Non'}
                        </strong>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                        rep.status === 'approved'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : rep.status === 'infraction'
                          ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          : rep.status === 'rejected'
                          ? 'bg-amber-500/10 text-amber-800 border-amber-500/30'
                          : 'bg-sky-500/10 text-[#1E40AF] border-sky-500/30'
                      }`}
                    >
                      {rep.status}
                    </span>
                  </div>

                  <p className="text-xs text-[#1E293B] leading-relaxed bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
                    {rep.summary}
                  </p>

                  {/* Proofs */}
                  <div className="flex flex-wrap items-start gap-4 text-xs">
                    {rep.screenshotDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImg({
                            title: `Preuve · ${rep.userName} (${rep.workDateKey})`,
                            url: rep.screenshotDataUrl!,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#1E293B] hover:border-[#BFDBFE] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#1E40AF]" />
                        <span>Voir la capture</span>
                      </button>
                    )}
                    {rep.proofLinks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {rep.proofLinks.map((lnk, idx) => (
                          <a
                            key={lnk}
                            href={lnk}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[11px] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Lien #{idx + 1}</span>
                          </a>
                        ))}
                      </div>
                    )}
                    {rep.prospectRefs.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {rep.prospectRefs.map((ref) => (
                          <span
                            key={ref}
                            className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[10px] text-[#475569]"
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* AI Audit summary */}
                  {rep.aiAudit && (
                    <div className="rounded-xl bg-[#F8FAFC] border border-[#BFDBFE] p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#1E40AF] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Audit IA : confiance {Math.round(rep.aiAudit.confidence * 100)}% ({rep.aiAudit.verdict})</span>
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          Recommandation : <strong className="text-[#0F172A]">{rep.aiAudit.recommendedSanction}</strong>
                        </span>
                      </div>
                      <p className="text-[#475569]">{rep.aiAudit.summary}</p>
                    </div>
                  )}

                  {/* Admin Controls */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={adminNotes[rep.id] ?? rep.adminNote ?? ''}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                      }
                      placeholder="Note de la Direction (motif si rejet/infraction)..."
                      className="flex-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === `ai_${rep.id}`}
                        onClick={() => void handleAuditReport(rep)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#BFDBFE] text-[#1E40AF] text-xs font-bold hover:bg-[#EFF6FF] cursor-pointer disabled:opacity-50"
                      >
                        {busyId === `ai_${rep.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        <span>Audit IA</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `rev_${rep.id}`}
                        onClick={() => void handleReviewReport(rep, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Valider</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `rev_${rep.id}`}
                        onClick={() => void handleReviewReport(rep, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Rejeter</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `rev_${rep.id}`}
                        onClick={() => void handleReviewReport(rep, 'infraction')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Infraction</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Progressive Disciplinary System */}
      {subTab === 'discipline' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleManualDisciplinary(e)}
            className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-700" />
              <span>Enregistrer une mesure disciplinaire progressive</span>
            </h3>
            <p className="text-xs text-[#64748B]">
              Escalade automatique si non forcée : avertissement (1–2) → retenue de salaire dès le 3e manquement du mois → suspension possible.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                required
                value={discUserId}
                onChange={(e) => setDiscUserId(e.target.value)}
                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
              >
                <option value="">Sélectionner un employé...</option>
                {activeContracts.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.userName} ({c.contractNumber})
                  </option>
                ))}
              </select>
              <select
                value={discAction}
                onChange={(e) => setDiscAction(e.target.value as DisciplinaryActionType | '')}
                className="bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#1E40AF]"
              >
                <option value="">Escalade automatique (recommandé)</option>
                <option value="warning">Avertissement</option>
                <option value="salary_hold">Retenue sur salaire</option>
                <option value="suspension">Suspension immédiate du contrat</option>
              </select>
              <input
                type="text"
                required
                maxLength={350}
                value={discReason}
                onChange={(e) => setDiscReason(e.target.value)}
                placeholder="Motif précis du manquement..."
                className="bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#1E40AF]"
              />
            </div>
            <button
              type="submit"
              disabled={submittingDisc}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold hover:bg-rose-400 cursor-pointer disabled:opacity-50"
            >
              {submittingDisc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              <span>Appliquer la décision</span>
            </button>
          </form>

          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">Journal des sanctions</h3>
            {disciplinaryRecords.length === 0 ? (
              <p className="text-xs text-[#64748B]">Aucune sanction enregistrée.</p>
            ) : (
              <div className="divide-y divide-[#E2E8F0] text-xs">
                {disciplinaryRecords.map((rec) => (
                  <div key={rec.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white">
                        {rec.userName} · <span className="font-mono text-[#1E40AF]">{rec.contractNumber}</span> · #{rec.strikeNumber} ({rec.monthKey})
                      </p>
                      <p className="text-[#475569] mt-0.5">{rec.reason}</p>
                      <p className="text-[11px] text-[#64748B]">
                        Source : {rec.sourceType} · Par {rec.decidedBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                          !rec.active || rec.actionType === 'cleared'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : rec.actionType === 'suspension'
                            ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                            : rec.actionType === 'salary_hold'
                            ? 'bg-rose-500/10 text-rose-700 border-rose-500/30'
                            : 'bg-amber-500/10 text-amber-800 border-amber-500/30'
                        }`}
                      >
                        {rec.actionType}
                      </span>
                      {rec.active && (
                        <button
                          type="button"
                          disabled={busyId === `clr_${rec.id}`}
                          onClick={() => void handleClearSanction(rec.id)}
                          className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] text-[11px] text-[#475569] hover:border-emerald-400 hover:text-emerald-700 cursor-pointer"
                        >
                          Lever
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Private Employee Team Codes Vault (Admin + AI only) */}
      {subTab === 'codes' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1E40AF]" />
                <span>Coffre privé des codes d’équipe (Admin + IA uniquement)</span>
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Les codes KCE/KCD sont opaques pour le public. Seule cette vue décode l’identité de l’émetteur et vérifie la signature HMAC.
              </p>
            </div>
            <button
              type="button"
              disabled={issuingDirCode}
              onClick={() => void handleIssueDirectionCode()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {issuingDirCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Émettre code Direction (KCD)</span>
            </button>
          </div>

          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 overflow-x-auto">
            {privateCodes.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center py-6">
                Aucun code émis pour l’instant. Émettez un code Direction officiel (KCD) pour démarrer les inscriptions mondiales.
              </p>
            ) : (
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[#64748B] text-[11px]">
                    <th className="py-2 pr-3 font-semibold">Code réel</th>
                    <th className="py-2 px-3 font-semibold">Type</th>
                    <th className="py-2 px-3 font-semibold">Employé / Émetteur</th>
                    <th className="py-2 px-3 font-semibold">Contrat & Pays</th>
                    <th className="py-2 px-3 font-semibold">Audit IA</th>
                    <th className="py-2 pl-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {privateCodes.map((c) => (
                    <tr key={c.codeHash}>
                      <td className="py-3 pr-3 font-mono font-bold text-[#1E40AF]">{c.codeValue}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            c.kind === 'direction'
                              ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                              : 'bg-sky-500/10 text-[#1E40AF] border-sky-500/30'
                          }`}
                        >
                          {c.kind === 'direction' ? 'Direction' : 'Employé'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-[#0F172A] font-semibold">{c.employeeName}</p>
                        <p className="text-[10px] font-mono text-[#64748B]">{c.employeeMemberId}</p>
                      </td>
                      <td className="py-3 px-3 text-[#475569]">
                        <span className="font-mono">{c.contractNumber}</span> · {c.countryCode}
                      </td>
                      <td className="py-3 px-3 text-[11px]">
                        {c.lastAiAudit ? (
                          <span
                            className={
                              c.lastAiAudit.signatureValid && c.lastAiAudit.riskLevel === 'low'
                                ? 'text-emerald-700'
                                : 'text-rose-700 font-semibold'
                            }
                          >
                            {c.lastAiAudit.signatureValid ? 'HMAC OK' : 'HMAC !'} · {c.lastAiAudit.riskLevel}
                          </span>
                        ) : (
                          <span className="text-slate-500">Non audité</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === `audcode_${c.codeHash}`}
                            onClick={() => void handleAuditCode(c)}
                            className="px-2.5 py-1 rounded-lg border border-[#BFDBFE] text-[#1E40AF] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Audit IA
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `code_${c.codeHash}`}
                            onClick={() => void handleToggleCode(c)}
                            className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                              c.active
                                ? 'border-rose-500/40 text-rose-400 hover:bg-rose-500/10'
                                : 'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10'
                            }`}
                          >
                            {c.active ? 'Révoquer' : 'Réactiver'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 4: Paginated Global Member Directory (10,000+ scalable) */}
      {subTab === 'directory' && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Filtrer par ID (KC-M-...), nom, email, pays..."
                className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl pl-9 pr-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
              />
            </div>
            <span className="font-mono text-xs text-[#64748B]">
              {filteredDirUsers.length} / {dirUsers.length} chargés (pagination serveur)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B] text-[11px]">
                  <th className="py-2 pr-3 font-semibold">ID Membre</th>
                  <th className="py-2 px-3 font-semibold">Nom & Email</th>
                  <th className="py-2 px-3 font-semibold">Pays</th>
                  <th className="py-2 px-3 font-semibold">Code équipe</th>
                  <th className="py-2 px-3 font-semibold text-right">Investi</th>
                  <th className="py-2 pl-3 font-semibold text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredDirUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#1E40AF]">
                      {u.memberId || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="text-[#0F172A] font-medium">{u.displayName}</p>
                      <p className="text-[10px] text-[#64748B]">{u.email}</p>
                    </td>
                    <td className="py-2.5 px-3 text-[#475569] font-mono">{u.countryCode}</td>
                    <td className="py-2.5 px-3 font-mono text-[10px] text-[#64748B]">
                      {u.employeeCodeMasked || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatFCFA(u.totalInvested)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <span className="px-2 py-0.5 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] text-[#1E293B]">
                        {u.isEmployee ? 'Employé' : 'Stagiaire'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {dirHasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={dirLoading}
                onClick={() => void loadDirectoryPage(dirCursor, false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1E293B] hover:border-[#BFDBFE] hover:text-[#1E40AF] cursor-pointer disabled:opacity-50"
              >
                {dirLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                <span>Charger 40 membres suivants</span>
              </button>
            </div>
          )}
        </div>
      )}

      {previewImg && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/55 flex items-center justify-center p-4">
          <div className="max-w-3xl w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
              <p className="text-sm font-bold text-[#0F172A]">{previewImg.title}</p>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#F8FAFC] max-h-[75dvh] overflow-auto flex items-center justify-center">
              <img
                src={previewImg.url}
                alt={previewImg.title}
                className="max-w-full max-h-[68dvh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
