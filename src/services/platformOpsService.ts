import {
  collection,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CemacCountryCode,
  EmployeeContract,
  EmployeeMissionLog,
  EmployeeMissionLogStatus,
  PlatformHoliday,
  UserProfile,
} from '../types/kora';
import { getEmployeeShiftStatus, getWatDateParts } from '../utils/cemacSchedule';
import { secureUuid } from '../utils/cryptoRandom';

const VISITOR_KEY = 'kora_first_visit_recorded_v1';
const VISITOR_ID_KEY = 'kora_anon_visitor_id_v1';

function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function getSafeVisitorId(): string {
  if (typeof window === 'undefined') return 'anon-ssr';
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,48}$/.test(existing)) return existing;
    const rand = secureUuid().replace(/-/g, '').slice(0, 20);
    const id = `vis_${rand}`;
    window.localStorage.setItem(VISITOR_ID_KEY, id);
    return id;
  } catch {
    return `vis_${Date.now().toString(36)}`;
  }
}

/**
 * Records a strictly anonymous first-visit alert for the Admin console.
 * Contains ZERO PII (no name, no email, no phone, no IP, no raw query strings).
 * Guarded by localStorage so each browser only triggers once.
 */
export async function recordFirstVisitAlertIfNew(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(VISITOR_KEY) === '1') return;

    const visitorId = getSafeVisitorId();
    const params = new URLSearchParams(window.location.search);
    const hasReferralCode = Boolean((params.get('ref') || '').trim());
    const entryPath = (window.location.pathname || '/').slice(0, 80);
    const language = (navigator.language || 'fr').slice(0, 16);
    let referrerHost = 'direct';
    if (document.referrer) {
      try {
        referrerHost = new URL(document.referrer).hostname.slice(0, 64) || 'direct';
      } catch {
        referrerHost = 'direct';
      }
    }

    const payload = {
      id: visitorId,
      visitorId,
      deviceType: detectDeviceType(),
      language,
      entryPath,
      referrerHost,
      hasReferralCode,
      read: false,
      createdAtMs: Date.now(),
    };

    // Mark recorded optimistically to avoid duplicate writes on fast reloads
    window.localStorage.setItem(VISITOR_KEY, '1');
    await setDoc(doc(db, 'visitorAlerts', visitorId), payload);
  } catch {
    // Non-blocking: never interrupt visitor experience if rules/offline reject the alert
  }
}

export async function markVisitorAlertRead(alertId: string, read = true): Promise<void> {
  try {
    await updateDoc(doc(db, 'visitorAlerts', alertId), { read });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `visitorAlerts/${alertId}`);
  }
}

export async function deleteVisitorAlert(alertId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'visitorAlerts', alertId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `visitorAlerts/${alertId}`);
  }
}

export async function addPlatformHoliday(input: {
  dateKey: string;
  name: string;
  countryCode: CemacCountryCode | 'ALL';
  recurring: boolean;
  adminEmail: string;
}): Promise<PlatformHoliday> {
  const cleanDate = input.dateKey.trim();
  const cleanName = input.name.trim().slice(0, 80);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Format de date invalide (attendu : AAAA-MM-JJ).');
  }
  if (cleanName.length < 2) {
    throw new Error('Le libellé du jour férié doit comporter au moins 2 caractères.');
  }

  const ref = doc(collection(db, 'platformHolidays'));
  const record: PlatformHoliday = {
    id: ref.id,
    dateKey: cleanDate,
    name: cleanName,
    countryCode: input.countryCode,
    recurring: Boolean(input.recurring),
    createdBy: input.adminEmail,
    createdAtMs: Date.now(),
  };

  try {
    await setDoc(ref, record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `platformHolidays/${ref.id}`);
    throw err;
  }
}

export async function removePlatformHoliday(holidayId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'platformHolidays', holidayId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `platformHolidays/${holidayId}`);
  }
}

export async function submitEmployeeMissionLog(input: {
  profile: UserProfile;
  contract: EmployeeContract;
  missionId: string;
  missionTitle: string;
  summary: string;
  evidenceUrl?: string;
  customHolidays: PlatformHoliday[];
}): Promise<EmployeeMissionLog> {
  if (input.contract.status !== 'active') {
    throw new Error('Un contrat employé actif est requis pour soumettre une mission.');
  }
  const shift = getEmployeeShiftStatus(Date.now(), input.profile.countryCode, input.customHolidays);
  if (!shift.canSubmitTasks) {
    throw new Error(
      `Soumission impossible hors horaire de service (${shift.label}). Horaires : lundi–vendredi 07h00–19h00 WAT, hors jours fériés.`
    );
  }
  const cleanSummary = input.summary.trim().slice(0, 800);
  if (cleanSummary.length < 15) {
    throw new Error('Décrivez votre mission réalisée en au moins 15 caractères.');
  }

  const cleanEvidence = (input.evidenceUrl || '').trim().slice(0, 300);
  if (cleanEvidence && !/^https:\/\//i.test(cleanEvidence)) {
    throw new Error('Le lien de preuve doit commencer par https://.');
  }

  const wat = getWatDateParts(Date.now());
  const now = Date.now();
  const ref = doc(collection(db, 'employeeMissionLogs'));
  const log: EmployeeMissionLog = {
    id: ref.id,
    userId: input.profile.uid,
    userName: input.profile.displayName,
    contractId: input.contract.id,
    positionId: input.contract.positionId,
    missionId: input.missionId,
    missionTitle: input.missionTitle.slice(0, 120),
    monthKey: wat.monthKey,
    workDateKey: wat.dateKey,
    summary: cleanSummary,
    ...(cleanEvidence ? { evidenceUrl: cleanEvidence } : {}),
    status: 'pending_review',
    createdAtMs: now,
    updatedAtMs: now,
  };

  try {
    await setDoc(ref, log);
    return log;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employeeMissionLogs/${ref.id}`);
    throw err;
  }
}

export async function reviewEmployeeMissionLog(input: {
  logId: string;
  decision: Exclude<EmployeeMissionLogStatus, 'pending_review'>;
  adminEmail: string;
  adminNote?: string;
}): Promise<void> {
  const now = Date.now();
  try {
    await updateDoc(doc(db, 'employeeMissionLogs', input.logId), {
      status: input.decision,
      adminNote: (input.adminNote || '').trim().slice(0, 300),
      reviewedBy: input.adminEmail,
      reviewedAtMs: now,
      updatedAtMs: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeMissionLogs/${input.logId}`);
  }
}
