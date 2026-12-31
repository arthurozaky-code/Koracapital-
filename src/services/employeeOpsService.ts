import {
  collection,
  doc,
  DocumentSnapshot,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DisciplinaryActionType,
  EmployeeAttendanceRecord,
  EmployeeCodeAiAudit,
  EmployeeCodeKind,
  EmployeeContract,
  EmployeeDailyReport,
  EmployeeDailyReportAiAudit,
  EmployeeDailyReportStatus,
  EmployeeDisciplinaryRecord,
  EmployeeInviteCodePrivate,
  EmployeePositionId,
  EmployeeTeamMember,
  PlatformHoliday,
  UserProfile,
} from '../types/kora';
import { getEmployeeShiftStatus, getWatDateParts } from '../utils/cemacSchedule';
import { apiUrl } from '../utils/apiUrl';

export const EMPLOYEE_CODE_PATTERN = /^(KCE|KCD)-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Compresses an uploaded screenshot client-side (JPEG <= ~220 KB) for fast mobile uploads & 10,000+ scaling. */
export function compressEvidenceImage(file: File, maxWidth = 1080, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Sélectionnez un fichier image valide (JPG, PNG ou WebP).'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Image trop lourde (maximum 12 Mo avant compression).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Fichier image corrompu ou non supporté.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Compression d’image indisponible sur cet appareil.'));
          return;
        }
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 340_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.52);
        }
        if (dataUrl.length > 420_000) {
          reject(new Error('Capture encore trop volumineuse après compression. Recadrez l’image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function makeShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Membre';
  if (parts.length === 1) return parts[0].slice(0, 18);
  return `${parts[0].slice(0, 16)} ${parts[1][0].toUpperCase()}.`;
}

/**
 * Opaque client verification against `employeeInviteCodeChecks/{codeHash}`.
 * NEVER reveals employee identity, contract, email, or metadata to the applicant.
 */
export async function verifyEmployeeInviteCode(rawCode: string): Promise<{
  valid: boolean;
  codeHash?: string;
  codeMasked?: string;
  kind?: EmployeeCodeKind;
  error?: string;
}> {
  const normalized = rawCode.trim().toUpperCase();
  if (!EMPLOYEE_CODE_PATTERN.test(normalized)) {
    return {
      valid: false,
      error: 'Format invalide. Saisissez un code du type KCE-XXXX-XXXX ou KCD-XXXX-XXXX.',
    };
  }

  let codeHash = '';
  let codeMasked = '';
  let kind: EmployeeCodeKind = normalized.startsWith('KCD-') ? 'direction' : 'employee';

  try {
    const res = await fetch(apiUrl('/api/employee-code/hash'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: normalized }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      validFormat?: boolean;
      codeHash?: string;
      codeMasked?: string;
      kind?: EmployeeCodeKind;
      error?: string;
    };
    if (!res.ok || !data.codeHash) {
      return {
        valid: false,
        error: data.error || 'Code d’équipe non reconnu.',
      };
    }
    codeHash = data.codeHash;
    codeMasked = data.codeMasked || `${normalized.slice(0, 5)}**-**${normalized.slice(-2)}`;
    kind = data.kind === 'direction' ? 'direction' : 'employee';
  } catch {
    return {
      valid: false,
      error: 'Vérification temporairement indisponible. Vérifiez votre connexion.',
    };
  }

  try {
    const checkSnap = await getDoc(doc(db, 'employeeInviteCodeChecks', codeHash));
    if (!checkSnap.exists() || checkSnap.data()?.active !== true) {
      return {
        valid: false,
        error: 'Code d’équipe invalide ou désactivé. Demandez un code actif à un employé KoraCapital ou à la Direction.',
      };
    }
    const storedKind = checkSnap.data()?.kind === 'direction' ? 'direction' : kind;
    return { valid: true, codeHash, codeMasked, kind: storedKind };
  } catch {
    return {
      valid: false,
      error: 'Impossible de vérifier le code d’équipe pour le moment.',
    };
  }
}

/**
 * Generates and stores a confidential Employee Team Code.
 * Private metadata is written exclusively to `employeeInviteCodesPrivate` (Admin-only read).
 * Public lookup `employeeInviteCodeChecks` exposes only `{ active, kind }`.
 */
export async function issueEmployeeInviteCode(params: {
  employeeUid: string;
  employeeName: string;
  employeeMemberId: string;
  contractNumber: string;
  positionId: EmployeePositionId;
  positionTitle: string;
  countryCode: string;
  isDirectionCode?: boolean;
}): Promise<EmployeeInviteCodePrivate> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentification requise.');
  const token = await user.getIdToken();

  const res = await fetch(apiUrl('/api/employee-code/issue'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      employeeUid: params.employeeUid,
      contractNumber: params.contractNumber,
      positionId: params.positionId,
      countryCode: params.countryCode,
      isDirectionCode: Boolean(params.isDirectionCode),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    code?: string;
    codeHash?: string;
    codeMasked?: string;
    kind?: EmployeeCodeKind;
    issuedAt?: number;
    hmacSignature?: string;
    error?: string;
  };
  if (!res.ok || !data.code || !data.codeHash || !data.hmacSignature) {
    throw new Error(data.error || 'Émission du code d’équipe impossible.');
  }

  const now = data.issuedAt || Date.now();
  const kind: EmployeeCodeKind = data.kind === 'direction' ? 'direction' : 'employee';
  const privateDoc: EmployeeInviteCodePrivate = {
    codeHash: data.codeHash,
    codeValue: data.code,
    codeMasked: data.codeMasked || `${data.code.slice(0, 5)}**-**${data.code.slice(-2)}`,
    kind,
    employeeUid: params.employeeUid,
    employeeName: params.employeeName.slice(0, 80),
    employeeMemberId: (params.employeeMemberId || 'KC-M-CORE').slice(0, 24),
    contractNumber: params.contractNumber.slice(0, 32),
    positionId: params.positionId,
    positionTitle: params.positionTitle.slice(0, 80),
    countryCode: (params.countryCode || 'CM').toUpperCase().slice(0, 4),
    hmacSignature: data.hmacSignature,
    active: true,
    usesCount: 0,
    confirmedInvestorsCount: 0,
    issuedAtMs: now,
    updatedAtMs: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'employeeInviteCodesPrivate', data.codeHash), privateDoc);
  batch.set(doc(db, 'employeeInviteCodeChecks', data.codeHash), {
    active: true,
    kind,
    updatedAtMs: now,
  });
  batch.set(doc(db, 'employeeInviteCodeRouting', data.codeHash), {
    ownerUid: params.employeeUid,
    active: true,
    kind,
    updatedAtMs: now,
  });
  batch.set(
    doc(db, 'employeeOwnTeamCode', params.employeeUid),
    {
      ownerUid: params.employeeUid,
      codeHash: data.codeHash,
      codeValue: data.code,
      codeMasked: privateDoc.codeMasked,
      kind,
      active: true,
      issuedAtMs: now,
      updatedAtMs: now,
    },
    { merge: true }
  );

  try {
    await batch.commit();
    return privateDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `employeeInviteCodesPrivate/${data.codeHash}`);
    throw err;
  }
}

export async function setEmployeeInviteCodeActive(params: {
  codeHash: string;
  ownerUid: string;
  active: boolean;
}): Promise<void> {
  const now = Date.now();
  const batch = writeBatch(db);
  batch.update(doc(db, 'employeeInviteCodesPrivate', params.codeHash), {
    active: params.active,
    updatedAtMs: now,
  });
  batch.update(doc(db, 'employeeInviteCodeChecks', params.codeHash), {
    active: params.active,
    updatedAtMs: now,
  });
  batch.update(doc(db, 'employeeInviteCodeRouting', params.codeHash), {
    active: params.active,
    updatedAtMs: now,
  });
  batch.set(
    doc(db, 'employeeOwnTeamCode', params.ownerUid),
    { active: params.active, updatedAtMs: now },
    { merge: true }
  );
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeInviteCodesPrivate/${params.codeHash}`);
  }
}

export async function auditEmployeeInviteCodeWithAi(
  code: EmployeeInviteCodePrivate
): Promise<EmployeeCodeAiAudit> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentification administrateur requise.');
  const token = await user.getIdToken();

  const res = await fetch(apiUrl('/api/admin/employee-code/audit'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      codeHash: code.codeHash,
      employeeUid: code.employeeUid,
      employeeName: code.employeeName,
      contractNumber: code.contractNumber,
      positionId: code.positionId,
      countryCode: code.countryCode,
      issuedAt: code.issuedAtMs,
      isDirectionCode: code.kind === 'direction',
      hmacSignature: code.hmacSignature,
      usesCount: code.usesCount,
      confirmedInvestorsCount: code.confirmedInvestorsCount,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    signatureValid?: boolean;
    riskLevel?: 'low' | 'medium' | 'high';
    flags?: string[];
    summary?: string;
    checkedAt?: string;
    error?: string;
  };
  if (!res.ok || !data.summary) {
    throw new Error(data.error || 'Audit IA du code impossible.');
  }

  const audit: EmployeeCodeAiAudit = {
    signatureValid: Boolean(data.signatureValid),
    riskLevel:
      data.riskLevel === 'high' || data.riskLevel === 'medium' ? data.riskLevel : 'low',
    flags: Array.isArray(data.flags) ? data.flags : [],
    summary: data.summary,
    checkedAt: data.checkedAt || new Date().toISOString(),
  };

  await updateDoc(doc(db, 'employeeInviteCodesPrivate', code.codeHash), {
    lastAiAudit: audit,
    updatedAtMs: Date.now(),
  });
  return audit;
}

/**
 * Called automatically when a user completes an investment:
 * if they registered via an Employee Team Code, they NOW appear inside that employee's Team Members list.
 */
export async function registerTeamMemberOnFirstInvestment(params: {
  profile: UserProfile;
  planName: string;
  investedAmount: number;
}): Promise<void> {
  try {
    const memberRef = doc(db, 'employeeTeamMembers', params.profile.uid);
    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) return;

    const attrSnap = await getDoc(doc(db, 'employeeCodeAttributions', params.profile.uid));
    if (!attrSnap.exists()) return;
    const attr = attrSnap.data();
    const ownerUid = String(attr.teamOwnerUid || '');
    const codeHash = String(attr.codeHash || '');
    if (!ownerUid || !codeHash || ownerUid === params.profile.uid) return;

    const now = Date.now();
    const teamDoc: EmployeeTeamMember = {
      memberUid: params.profile.uid,
      memberId: String(attr.memberId || params.profile.memberId || 'KC-M-MEM'),
      ownerUid,
      codeHash,
      displayNameShort: makeShortName(params.profile.displayName),
      countryCode: String(params.profile.countryCode || 'CM'),
      firstPlanName: params.planName.slice(0, 40),
      investedAmount: Math.round(params.investedAmount),
      status: 'active',
      activatedAtMs: now,
    };

    await setDoc(memberRef, teamDoc);
  } catch {
    // Non-blocking: never fail an investment transaction if team projection encounters a network hiccup
  }
}

/** Daily attendance check-in for full-time employees (07h00-19h00 WAT, excluding holidays). */
export async function submitEmployeeCheckIn(params: {
  profile: UserProfile;
  contract: EmployeeContract;
  customHolidays: PlatformHoliday[];
  note?: string;
}): Promise<EmployeeAttendanceRecord> {
  if (params.contract.status !== 'active') {
    throw new Error('Un contrat employé actif est requis pour pointer votre présence.');
  }
  const now = Date.now();
  const shift = getEmployeeShiftStatus(now, params.profile.countryCode, params.customHolidays);
  if (!shift.canSubmitTasks) {
    throw new Error(
      `Pointage impossible hors horaire de travail (${shift.label}). Horaires : lun–ven 07h00–19h00 WAT, hors jours fériés.`
    );
  }

  const wat = getWatDateParts(now);
  const attId = `${params.profile.uid}_${wat.dateKey}`;
  const isLate = wat.hour > 8 || (wat.hour === 8 && wat.minute > 30);
  const record: EmployeeAttendanceRecord = {
    id: attId,
    userId: params.profile.uid,
    userName: params.profile.displayName.slice(0, 80),
    memberId: params.profile.memberId || params.contract.contractNumber,
    contractId: params.contract.id,
    positionId: params.contract.positionId,
    workDateKey: wat.dateKey,
    monthKey: wat.monthKey,
    checkInTimeLabel: `${String(wat.hour).padStart(2, '0')}h${String(wat.minute).padStart(2, '0')} WAT`,
    status: isLate ? 'late' : 'present',
    ...(params.note?.trim() ? { note: params.note.trim().slice(0, 200) } : {}),
    createdAtMs: now,
  };

  try {
    await setDoc(doc(db, 'employeeAttendance', attId), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employeeAttendance/${attId}`);
    throw err;
  }
}

/** Submits end-of-day employee report with all 3 proof types into Employee Reports. */
export async function submitEmployeeDailyReport(params: {
  profile: UserProfile;
  contract: EmployeeContract;
  checkedIn: boolean;
  summary: string;
  screenshotDataUrl?: string;
  proofLinks: string[];
  prospectRefs: string[];
  customHolidays: PlatformHoliday[];
}): Promise<EmployeeDailyReport> {
  if (params.contract.status !== 'active') {
    throw new Error('Un contrat employé actif est requis pour envoyer votre rapport.');
  }
  const now = Date.now();
  const shift = getEmployeeShiftStatus(now, params.profile.countryCode, params.customHolidays);
  if (shift.mode === 'holiday_rest') {
    throw new Error('Jour férié officiel : repos légal des employés (aucun rapport requis aujourd’hui).');
  }

  const cleanSummary = params.summary.trim().slice(0, 1200);
  if (cleanSummary.length < 20) {
    throw new Error('Rédigez un compte-rendu sérieux d’au moins 20 caractères.');
  }

  const cleanLinks = params.proofLinks
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5);
  for (const link of cleanLinks) {
    if (!/^https:\/\/[^\s]+$/i.test(link) || link.length > 300) {
      throw new Error(`Lien de preuve invalide : "${link.slice(0, 40)}". Utilisez uniquement https://.`);
    }
  }

  const cleanProspects = params.prospectRefs
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 15);

  const hasScreenshot = Boolean(params.screenshotDataUrl);
  if (
    hasScreenshot &&
    !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(params.screenshotDataUrl!)
  ) {
    throw new Error('Capture d’écran invalide.');
  }
  if (!hasScreenshot && cleanLinks.length === 0 && cleanProspects.length === 0) {
    throw new Error(
      'Ajoutez au moins une preuve : capture d’écran, lien HTTPS ou identifiant membre / prospect.'
    );
  }

  const wat = getWatDateParts(now);
  const reportId = `${params.profile.uid}_${wat.dateKey}`;
  const report: EmployeeDailyReport = {
    id: reportId,
    userId: params.profile.uid,
    userName: params.profile.displayName.slice(0, 80),
    memberId: params.profile.memberId || params.contract.contractNumber,
    contractId: params.contract.id,
    positionId: params.contract.positionId,
    positionTitle: params.contract.positionTitle.slice(0, 80),
    workDateKey: wat.dateKey,
    monthKey: wat.monthKey,
    checkedIn: params.checkedIn,
    summary: cleanSummary,
    ...(hasScreenshot ? { screenshotDataUrl: params.screenshotDataUrl } : {}),
    proofLinks: cleanLinks,
    prospectRefs: cleanProspects,
    status: 'pending_review',
    createdAtMs: now,
    updatedAtMs: now,
  };

  try {
    await setDoc(doc(db, 'employeeDailyReports', reportId), report);
    return report;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employeeDailyReports/${reportId}`);
    throw err;
  }
}

export async function auditEmployeeDailyReportWithAi(params: {
  report: EmployeeDailyReport;
  strikesThisMonth: number;
}): Promise<EmployeeDailyReportAiAudit> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentification administrateur requise.');
  const token = await user.getIdToken();

  const res = await fetch(apiUrl('/api/admin/employee-report/audit'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      summary: params.report.summary,
      positionTitle: params.report.positionTitle,
      workDateKey: params.report.workDateKey,
      proofLinks: params.report.proofLinks,
      prospectRefs: params.report.prospectRefs,
      checkedIn: params.report.checkedIn,
      strikesThisMonth: params.strikesThisMonth,
      screenshotDataUrl: params.report.screenshotDataUrl || '',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    audit?: EmployeeDailyReportAiAudit;
    error?: string;
  };
  if (!res.ok || !data.audit) {
    throw new Error(data.error || 'Analyse IA du rapport indisponible.');
  }

  await updateDoc(doc(db, 'employeeDailyReports', params.report.id), {
    aiAudit: data.audit,
    updatedAtMs: Date.now(),
  });
  return data.audit;
}

export async function reviewEmployeeDailyReport(params: {
  reportId: string;
  decision: Exclude<EmployeeDailyReportStatus, 'pending_review'>;
  adminEmail: string;
  adminNote?: string;
}): Promise<void> {
  const now = Date.now();
  try {
    await updateDoc(doc(db, 'employeeDailyReports', params.reportId), {
      status: params.decision,
      adminNote: (params.adminNote || '').trim().slice(0, 300),
      reviewedBy: params.adminEmail.slice(0, 120),
      reviewedAtMs: now,
      updatedAtMs: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeDailyReports/${params.reportId}`);
  }
}

export async function countEmployeeStrikesThisMonth(
  userId: string,
  monthKey: string
): Promise<number> {
  const snap = await getCountFromServer(
    query(
      collection(db, 'employeeDisciplinaryRecords'),
      where('userId', '==', userId),
      where('monthKey', '==', monthKey),
      where('active', '==', true)
    )
  );
  return snap.data().count;
}

/**
 * Records progressive disciplinary action (warning → salary_hold at 3 strikes → suspension).
 * Final decision always belongs to Admin.
 */
export async function recordEmployeeDisciplinaryAction(params: {
  userId: string;
  userName: string;
  contractNumber: string;
  reason: string;
  sourceType: EmployeeDisciplinaryRecord['sourceType'];
  sourceId?: string;
  requestedAction?: DisciplinaryActionType;
  aiFlagged?: boolean;
  aiRecommendation?: string;
  adminEmail: string;
}): Promise<EmployeeDisciplinaryRecord> {
  const now = Date.now();
  const wat = getWatDateParts(now);
  const existingStrikes = await countEmployeeStrikesThisMonth(params.userId, wat.monthKey);
  const nextStrike = existingStrikes + 1;

  // Automatic progressive escalation if Admin leaves action unspecified
  const resolvedAction: DisciplinaryActionType =
    params.requestedAction ||
    (nextStrike >= 3 ? 'salary_hold' : 'warning');

  const ref = doc(collection(db, 'employeeDisciplinaryRecords'));
  const record: EmployeeDisciplinaryRecord = {
    id: ref.id,
    userId: params.userId,
    userName: params.userName.slice(0, 80),
    contractNumber: params.contractNumber.slice(0, 32),
    monthKey: wat.monthKey,
    workDateKey: wat.dateKey,
    reason: params.reason.trim().slice(0, 400),
    sourceType: params.sourceType,
    ...(params.sourceId ? { sourceId: params.sourceId.slice(0, 128) } : {}),
    actionType: resolvedAction,
    strikeNumber: nextStrike,
    aiFlagged: Boolean(params.aiFlagged),
    ...(params.aiRecommendation ? { aiRecommendation: params.aiRecommendation.slice(0, 240) } : {}),
    decidedBy: params.adminEmail.slice(0, 120),
    active: resolvedAction !== 'cleared',
    createdAtMs: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(ref, record);
    if (resolvedAction === 'suspension') {
      batch.update(doc(db, 'employeeContracts', params.userId), {
        status: 'suspended',
        adminNote: `Suspendu suite à sanction disciplinaire : ${record.reason.slice(0, 220)}`,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', params.userId), {
        isEmployee: false,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employeeDisciplinaryRecords/${ref.id}`);
    throw err;
  }
}

export async function clearDisciplinaryRecord(recordId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'employeeDisciplinaryRecords', recordId), {
      active: false,
      actionType: 'cleared',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeDisciplinaryRecords/${recordId}`);
  }
}

/** Paginated global users loader engineered for 10,000+ accounts (cursor-based, bounded reads). */
export async function fetchUsersPage(params: {
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
}): Promise<{ users: UserProfile[]; lastDoc: DocumentSnapshot | null; hasMore: boolean }> {
  const size = Math.min(100, Math.max(10, params.pageSize || 40));
  const constraints = [
    orderBy('uid'),
    ...(params.cursor ? [startAfter(params.cursor)] : []),
    limit(size),
  ];
  const snap = await getDocs(query(collection(db, 'users'), ...constraints));
  return {
    users: snap.docs.map((d) => d.data() as UserProfile),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === size,
  };
}

/** Paginated employee team members loader (ONLY confirmed investors who entered the employee's code). */
export async function fetchEmployeeTeamMembersPage(params: {
  ownerUid: string;
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
}): Promise<{ members: EmployeeTeamMember[]; lastDoc: DocumentSnapshot | null; hasMore: boolean }> {
  const size = Math.min(50, Math.max(10, params.pageSize || 25));
  const constraints = [
    where('ownerUid', '==', params.ownerUid),
    orderBy('activatedAtMs', 'desc'),
    ...(params.cursor ? [startAfter(params.cursor)] : []),
    limit(size),
  ];
  const snap = await getDocs(query(collection(db, 'employeeTeamMembers'), ...constraints));
  return {
    members: snap.docs.map((d) => d.data() as EmployeeTeamMember),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === size,
  };
}
