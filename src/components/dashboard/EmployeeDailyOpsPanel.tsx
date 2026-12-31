import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  DocumentSnapshot,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { buildTeamInviteUrl, formatFCFA } from '../../constants/koraData';
import { db } from '../../firebase';
import {
  compressEvidenceImage,
  fetchEmployeeTeamMembersPage,
  submitEmployeeCheckIn,
  submitEmployeeDailyReport,
} from '../../services/employeeOpsService';
import {
  EmployeeAttendanceRecord,
  EmployeeContract,
  EmployeeDailyReport,
  EmployeeDisciplinaryRecord,
  EmployeeTeamMember,
  PlatformHoliday,
  UserProfile,
} from '../../types/kora';
import { getEmployeeShiftStatus, getWatDateParts } from '../../utils/cemacSchedule';

interface EmployeeDailyOpsPanelProps {
  profile: UserProfile;
  contract: EmployeeContract;
  customHolidays: PlatformHoliday[];
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface OwnTeamCodeDoc {
  codeValue: string;
  codeMasked: string;
  kind: 'employee' | 'direction';
  active: boolean;
  issuedAtMs: number;
}

export const EmployeeDailyOpsPanel: React.FC<EmployeeDailyOpsPanelProps> = ({
  profile,
  contract,
  customHolidays,
  onNotify,
}) => {
  const wat = getWatDateParts(Date.now());
  const shift = getEmployeeShiftStatus(Date.now(), profile.countryCode, customHolidays);
  const todayAttId = `${profile.uid}_${wat.dateKey}`;

  // Personal team code state
  const [ownCode, setOwnCode] = useState<OwnTeamCodeDoc | null>(null);
  const [revealCode, setRevealCode] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  // Attendance state
  const [todayAttendance, setTodayAttendance] = useState<EmployeeAttendanceRecord | null>(null);
  const [checkInNote, setCheckInNote] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  // Daily report composer state
  const [reports, setReports] = useState<EmployeeDailyReport[]>([]);
  const [summary, setSummary] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>('');
  const [compressingImg, setCompressingImg] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [proofLinks, setProofLinks] = useState<string[]>([]);
  const [prospectInput, setProspectInput] = useState('');
  const [prospectRefs, setProspectRefs] = useState<string[]>([]);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Team members pagination state
  const [teamMembers, setTeamMembers] = useState<EmployeeTeamMember[]>([]);
  const [teamCursor, setTeamCursor] = useState<DocumentSnapshot | null>(null);
  const [teamHasMore, setTeamHasMore] = useState(false);
  const [loadingTeam, setLoadingTeam] = useState(false);

  // Disciplinary records state
  const [disciplinaryRecords, setDisciplinaryRecords] = useState<EmployeeDisciplinaryRecord[]>([]);

  // Subscribe to own opaque team code
  useEffect(() => {
    if (!profile.uid) return;
    const unsub = onSnapshot(
      doc(db, 'employeeOwnTeamCode', profile.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setOwnCode({
            codeValue: String(d.codeValue || ''),
            codeMasked: String(d.codeMasked || ''),
            kind: d.kind === 'direction' ? 'direction' : 'employee',
            active: Boolean(d.active),
            issuedAtMs: Number(d.issuedAtMs || 0),
          });
        } else {
          setOwnCode(null);
        }
      },
      () => setOwnCode(null)
    );
    return unsub;
  }, [profile.uid]);

  // Subscribe to today's attendance
  useEffect(() => {
    if (!profile.uid) return;
    const unsub = onSnapshot(
      doc(db, 'employeeAttendance', todayAttId),
      (snap) => {
        setTodayAttendance(snap.exists() ? (snap.data() as EmployeeAttendanceRecord) : null);
      },
      () => setTodayAttendance(null)
    );
    return unsub;
  }, [profile.uid, todayAttId]);

  // Subscribe to recent employee daily reports
  useEffect(() => {
    if (!profile.uid) return;
    const q = query(
      collection(db, 'employeeDailyReports'),
      where('userId', '==', profile.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeDailyReport);
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReports(list);
      },
      () => {
        // Non-blocking
      }
    );
    return unsub;
  }, [profile.uid]);

  // Subscribe to disciplinary records
  useEffect(() => {
    if (!profile.uid) return;
    const q = query(
      collection(db, 'employeeDisciplinaryRecords'),
      where('userId', '==', profile.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeDisciplinaryRecord);
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setDisciplinaryRecords(list);
      },
      () => {
        // Non-blocking
      }
    );
    return unsub;
  }, [profile.uid]);

  // Paginated team members loader
  const loadTeamPage = useCallback(
    async (cursor: DocumentSnapshot | null, reset = false) => {
      if (!profile.uid || loadingTeam) return;
      setLoadingTeam(true);
      try {
        const res = await fetchEmployeeTeamMembersPage({
          ownerUid: profile.uid,
          pageSize: 25,
          cursor,
        });
        setTeamMembers((prev) => (reset ? res.members : [...prev, ...res.members]));
        setTeamCursor(res.lastDoc);
        setTeamHasMore(res.hasMore);
      } catch {
        // Non-blocking when index is warming up or empty
      } finally {
        setLoadingTeam(false);
      }
    },
    [profile.uid, loadingTeam]
  );

  useEffect(() => {
    void loadTeamPage(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid]);

  const activeStrikesThisMonth = disciplinaryRecords.filter(
    (r) => r.monthKey === wat.monthKey && r.active
  ).length;
  const hasSubmittedTodayReport = reports.some((r) => r.workDateKey === wat.dateKey);

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      onNotify(
        'success',
        type === 'code' ? 'Code d’équipe copié.' : 'Lien complet de parrainage + équipe copié.'
      );
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      onNotify('error', 'Copie impossible sur cet appareil.');
    }
  };

  const handleCheckIn = async () => {
    if (checkingIn) return;
    setCheckingIn(true);
    try {
      await submitEmployeeCheckIn({
        profile,
        contract,
        customHolidays,
        note: checkInNote,
      });
      setCheckInNote('');
      onNotify('success', 'Présence journalière enregistrée avec succès.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Pointage impossible.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingImg(true);
    try {
      const compressed = await compressEvidenceImage(file);
      setScreenshotDataUrl(compressed);
      onNotify('success', 'Capture d’écran compressée et prête.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Image invalide.');
    } finally {
      setCompressingImg(false);
    }
  };

  const handleAddLink = () => {
    const cleaned = linkInput.trim();
    if (!cleaned) return;
    if (!/^https:\/\/[^\s]+$/i.test(cleaned)) {
      onNotify('error', 'Le lien doit obligatoirement commencer par https://');
      return;
    }
    if (proofLinks.length >= 5) {
      onNotify('error', 'Maximum 5 liens HTTPS par rapport.');
      return;
    }
    if (proofLinks.includes(cleaned)) return;
    setProofLinks((prev) => [...prev, cleaned]);
    setLinkInput('');
  };

  const handleAddProspect = () => {
    const cleaned = prospectInput.trim().toUpperCase();
    if (!cleaned) return;
    if (prospectRefs.length >= 15) {
      onNotify('error', 'Maximum 15 références prospects par rapport.');
      return;
    }
    if (prospectRefs.includes(cleaned)) return;
    setProspectRefs((prev) => [...prev, cleaned]);
    setProspectInput('');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingReport) return;
    setSubmittingReport(true);
    try {
      await submitEmployeeDailyReport({
        profile,
        contract,
        checkedIn: Boolean(todayAttendance),
        summary,
        screenshotDataUrl: screenshotDataUrl || undefined,
        proofLinks,
        prospectRefs,
        customHolidays,
      });
      setSummary('');
      setScreenshotDataUrl('');
      setProofLinks([]);
      setProspectRefs([]);
      onNotify(
        'success',
        'Rapport de fin de journée transmis à l’espace Rapports des employés.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Envoi du rapport impossible.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const fullInviteUrl = ownCode?.codeValue
    ? buildTeamInviteUrl(profile.referralCode, ownCode.codeValue)
    : '';

  return (
    <div className="space-y-5">
      {/* Row 1: Secret Team Code + Daily Attendance + Disciplinary Counter */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Secret Employee Team Code Card */}
        <div className="lg:col-span-1 rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E40AF]">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Code d’équipe obligatoire</span>
              </span>
              {ownCode && (
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    ownCode.active
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                  }`}
                >
                  {ownCode.active ? 'Actif' : 'Révoqué'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#64748B] leading-relaxed">
              À transmettre avec votre lien de parrainage. Les métadonnées internes de ce code sont lisibles uniquement par la Direction et l’audit IA.
            </p>
            {ownCode?.codeValue ? (
              <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2.5 flex items-center justify-between gap-2">
                <code className="font-mono text-sm font-extrabold text-[#0F172A] tracking-wider">
                  {revealCode ? ownCode.codeValue : ownCode.codeMasked || 'KCE-****-****'}
                </code>
                <button
                  type="button"
                  onClick={() => setRevealCode((v) => !v)}
                  className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  aria-label={revealCode ? 'Masquer le code' : 'Afficher le code'}
                >
                  {revealCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] border border-amber-200 px-3 py-2.5 text-[11px] text-amber-800">
                Code en cours d’émission par la Direction. Contactez l’administrateur si nécessaire.
              </div>
            )}
          </div>

          {ownCode?.codeValue && ownCode.active && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(ownCode.codeValue, 'code')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#BFDBFE] text-[#1E40AF] text-[11px] font-bold hover:bg-[#EFF6FF] cursor-pointer"
              >
                {copiedType === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copier code</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy(fullInviteUrl, 'link')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1E40AF] text-white text-[11px] font-extrabold cursor-pointer"
              >
                {copiedType === 'link' ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>Lien complet</span>
              </button>
            </div>
          )}
        </div>

        {/* Daily Attendance Check-in Card */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>Présence du jour</span>
              </span>
              <span className="font-mono text-[10px] text-[#64748B]">{wat.dateKey} · WAT</span>
            </div>

            {todayAttendance ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {todayAttendance.status === 'late' ? 'Pointé (retard)' : 'Présent et confirmé'}
                  </span>
                </div>
                <p className="text-[11px] text-[#475569] font-mono">
                  Enregistré à {todayAttendance.checkInTimeLabel}
                </p>
              </div>
            ) : shift.canSubmitTasks ? (
              <div className="space-y-2">
                <p className="text-[11px] text-[#64748B]">
                  Plage de service : <strong className="text-[#1E293B]">07h00–19h00 WAT</strong>. Retard comptabilisé après 08h30 WAT.
                </p>
                <input
                  type="text"
                  maxLength={160}
                  value={checkInNote}
                  onChange={(e) => setCheckInNote(e.target.value)}
                  placeholder="Note de démarrage (optionnel)"
                  className="w-full bg-[#FFFFFF] border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#1E40AF]"
                />
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900">
                <p className="font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{shift.label}</span>
                </p>
                <p className="mt-1 text-[#475569]">
                  Pointage ouvert du lundi au vendredi (07h00–19h00 WAT), hors jours fériés.
                </p>
              </div>
            )}
          </div>

          {!todayAttendance && (
            <button
              type="button"
              disabled={!shift.canSubmitTasks || checkingIn}
              onClick={() => void handleCheckIn()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-[#0F172A] text-xs font-extrabold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
            >
              {checkingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
              <span>{checkingIn ? 'Pointage...' : 'Pointer ma présence'}</span>
            </button>
          )}
        </div>

        {/* Monthly Disciplinary Counter Card */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1E40AF]" />
                <span>Conformité & discipline</span>
              </span>
              <span className="font-mono text-[10px] text-[#64748B]">{wat.monthKey}</span>
            </div>
            <div className="flex items-end justify-between gap-2 pt-1">
              <div>
                <p className="text-[11px] text-[#64748B]">Avertissements actifs ce mois</p>
                <p
                  className={`text-2xl font-mono font-extrabold tabular-nums ${
                    activeStrikesThisMonth >= 3
                      ? 'text-rose-700'
                      : activeStrikesThisMonth > 0
                      ? 'text-amber-800'
                      : 'text-emerald-700'
                  }`}
                >
                  {activeStrikesThisMonth} / 3
                </p>
              </div>
              <span className="text-[10px] text-[#64748B] text-right max-w-[140px]">
                {activeStrikesThisMonth >= 3
                  ? 'Retenue de salaire déclenchable'
                  : 'Seuil retenue : 3 manquements'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden">
              <div
                className={`h-full transition-all ${
                  activeStrikesThisMonth >= 3
                    ? 'bg-rose-500'
                    : activeStrikesThisMonth > 0
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, (activeStrikesThisMonth / 3) * 100)}%` }}
              />
            </div>
          </div>

          <div className="text-[11px] text-[#64748B] flex items-center justify-between gap-2 pt-1 border-t border-[#E2E8F0]">
            <span>Rapport du jour</span>
            <span className={hasSubmittedTodayReport ? 'text-emerald-700 font-bold' : 'text-amber-800 font-semibold'}>
              {hasSubmittedTodayReport ? 'Transmis' : 'À envoyer'}
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: End-of-Day Report Composer (3 Proof Formats) */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] font-display flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1E40AF]" />
              <span>Rapport de fin de journée avec preuves</span>
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Transmis directement à la Direction (Rapports des employés) avec audit IA de cohérence.
            </p>
          </div>
          {!todayAttendance && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Présence non pointée aujourd’hui</span>
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="emp-report-summary" className="text-xs font-semibold text-[#1E293B] block">
              Compte-rendu détaillé de la journée
            </label>
            <textarea
              id="emp-report-summary"
              rows={3}
              maxLength={1200}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Décrivez vos actions, prospections, réunions d’équipe et résultats du jour (minimum 20 caractères)..."
              className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Proof 1: Compressed Screenshot */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold text-[#1E293B] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#1E40AF]" />
                <span>1. Capture d’écran (compressée)</span>
              </p>
              {screenshotDataUrl ? (
                <div className="relative rounded-lg overflow-hidden border border-[#E2E8F0]">
                  <img
                    src={screenshotDataUrl}
                    alt="Preuve jointe"
                    className="w-full h-28 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setScreenshotDataUrl('')}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-[#0F172A]/50 text-white hover:bg-rose-500 cursor-pointer"
                    aria-label="Retirer la capture"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center h-28 rounded-lg border border-dashed border-[#CBD5E1] hover:border-[#BFDBFE] cursor-pointer text-center px-3">
                  {compressingImg ? (
                    <Loader2 className="w-5 h-5 text-[#1E40AF] animate-spin" />
                  ) : (
                    <Camera className="w-5 h-5 text-[#64748B]" />
                  )}
                  <span className="text-[11px] text-[#475569] mt-1.5">
                    {compressingImg ? 'Compression...' : 'Ajouter une image'}
                  </span>
                  <span className="text-[10px] text-slate-500">JPG, PNG ou WebP</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handleImageUpload(e)}
                  />
                </label>
              )}
            </div>

            {/* Proof 2: HTTPS Links */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold text-[#1E293B] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#1E40AF]" />
                <span>2. Liens HTTPS ({proofLinks.length}/5)</span>
              </p>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddLink();
                    }
                  }}
                  placeholder="https://chat.whatsapp.com/..."
                  className="flex-1 min-w-0 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 text-[11px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] cursor-pointer"
                  aria-label="Ajouter le lien"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {proofLinks.map((lnk) => (
                  <div
                    key={lnk}
                    className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#F8FAFC] text-[10px] text-[#475569]"
                  >
                    <span className="truncate">{lnk}</span>
                    <button
                      type="button"
                      onClick={() => setProofLinks((prev) => prev.filter((x) => x !== lnk))}
                      className="text-[#64748B] hover:text-rose-700 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Proof 3: Member IDs / Prospect Refs */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold text-[#1E293B] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#1E40AF]" />
                <span>3. ID membres / prospects ({prospectRefs.length}/15)</span>
              </p>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={prospectInput}
                  onChange={(e) => setProspectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddProspect();
                    }
                  }}
                  placeholder="KC-M-XXXXXX"
                  className="flex-1 min-w-0 bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 text-[11px] text-[#0F172A] font-mono placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                />
                <button
                  type="button"
                  onClick={handleAddProspect}
                  className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] cursor-pointer"
                  aria-label="Ajouter la référence"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {prospectRefs.map((ref) => (
                  <span
                    key={ref}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] font-mono text-[#1E293B]"
                  >
                    <span>{ref}</span>
                    <button
                      type="button"
                      onClick={() => setProspectRefs((prev) => prev.filter((x) => x !== ref))}
                      className="text-[#64748B] hover:text-rose-700 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[#64748B]">
              Au moins une preuve (image, lien HTTPS ou référence prospect) est requise.
            </p>
            <button
              type="submit"
              disabled={submittingReport || shift.mode === 'holiday_rest'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold disabled:opacity-40 cursor-pointer"
            >
              {submittingReport ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{submittingReport ? 'Envoi...' : 'Envoyer le rapport du jour'}</span>
            </button>
          </div>
        </form>

        {/* Recent Submitted Reports History */}
        {reports.length > 0 && (
          <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
            <p className="text-xs font-bold text-[#475569]">Historique récent de mes rapports</p>
            <div className="divide-y divide-[#E2E8F0]">
              {reports.slice(0, 6).map((rep) => {
                const badgeCls =
                  rep.status === 'approved'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : rep.status === 'infraction'
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                    : rep.status === 'rejected'
                    ? 'bg-amber-500/10 text-amber-800 border-amber-500/30'
                    : 'bg-sky-500/10 text-[#1E40AF] border-sky-500/30';
                const statusLabel =
                  rep.status === 'approved'
                    ? 'Validé'
                    : rep.status === 'infraction'
                    ? 'Infraction'
                    : rep.status === 'rejected'
                    ? 'Rejeté'
                    : 'En revue';
                return (
                  <div key={rep.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="text-[#0F172A] font-semibold truncate">
                        {rep.workDateKey} · {rep.summary.slice(0, 90)}
                        {rep.summary.length > 90 ? '…' : ''}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Preuves : {rep.screenshotDataUrl ? 'Capture ✓ · ' : ''}
                        {rep.proofLinks.length} lien(s) · {rep.prospectRefs.length} prospect(s)
                        {rep.adminNote ? ` · Note : ${rep.adminNote}` : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${badgeCls}`}>
                      {statusLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Confirmed Team Members (Paginated for 10,000+ scaling) */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] font-display flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1E40AF]" />
              <span>Membres de mon équipe (investisseurs confirmés)</span>
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Un membre inscrit avec votre code d’équipe apparaît automatiquement ici dès qu’il effectue son premier investissement.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#1E40AF]">
            {teamMembers.length} affiché{teamMembers.length > 1 ? 's' : ''}
          </span>
        </div>

        {teamMembers.length === 0 && !loadingTeam ? (
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-5 text-center text-xs text-[#64748B]">
            Aucun investisseur confirmé dans votre équipe pour l’instant. Partagez votre lien complet et votre code d’équipe.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B] text-[11px]">
                  <th className="py-2 pr-3 font-semibold">Identifiant</th>
                  <th className="py-2 px-3 font-semibold">Membre</th>
                  <th className="py-2 px-3 font-semibold">Pays</th>
                  <th className="py-2 px-3 font-semibold">1er plan</th>
                  <th className="py-2 px-3 font-semibold text-right">Montant</th>
                  <th className="py-2 pl-3 font-semibold text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {teamMembers.map((m) => (
                  <tr key={m.memberUid}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#1E40AF]">{m.memberId}</td>
                    <td className="py-2.5 px-3 text-[#0F172A] font-medium">{m.displayNameShort}</td>
                    <td className="py-2.5 px-3 text-[#475569] font-mono">{m.countryCode}</td>
                    <td className="py-2.5 px-3 text-[#475569]">{m.firstPlanName}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-bold">
                      {formatFCFA(m.investedAmount)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                        Investi
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {teamHasMore && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              disabled={loadingTeam}
              onClick={() => void loadTeamPage(teamCursor, false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1E293B] hover:border-[#BFDBFE] hover:text-[#1E40AF] cursor-pointer disabled:opacity-50"
            >
              {loadingTeam ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>Charger plus de membres</span>
            </button>
          </div>
        )}
      </div>

      {/* Disciplinary History (if any) */}
      {disciplinaryRecords.length > 0 && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-rose-200 p-5 space-y-3">
          <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700" />
            <span>Historique disciplinaire</span>
          </h4>
          <div className="divide-y divide-[#E2E8F0] text-xs">
            {disciplinaryRecords.map((rec) => (
              <div key={rec.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-[#0F172A] font-semibold">
                    {rec.workDateKey} · {rec.reason}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Manquement #{rec.strikeNumber} · Décidé par {rec.decidedBy}
                  </p>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                    !rec.active || rec.actionType === 'cleared'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : rec.actionType === 'suspension'
                      ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                      : rec.actionType === 'salary_hold'
                      ? 'bg-rose-500/10 text-rose-700 border-rose-500/30'
                      : 'bg-amber-500/10 text-amber-800 border-amber-500/30'
                  }`}
                >
                  {rec.actionType === 'cleared' || !rec.active
                    ? 'Levé'
                    : rec.actionType === 'suspension'
                    ? 'Suspension'
                    : rec.actionType === 'salary_hold'
                    ? 'Retenue salaire'
                    : 'Avertissement'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
