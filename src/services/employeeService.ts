import {
  collection,
  doc,
  getCountFromServer,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ALLOWED_EMPLOYEE_SALARIES_FCFA,
  DEFAULT_EMPLOYEE_POSITIONS,
  getEmployeePositionMeta,
  MAX_EMPLOYEE_CLIENT_GROUPS,
  OFFICIAL_EMPLOYEE_BRANCH_ID,
  PHASE1_MAX_EMPLOYEES,
} from '../constants/koraData';
import {
  EmployeeContract,
  EmployeeContractStatus,
  EmployeePositionAiProposal,
  EmployeePositionConfig,
  EmployeePositionId,
  StaffGroup,
  UserProfile,
} from '../types/kora';
import { issueEmployeeInviteCode } from './employeeOpsService';
import { makeSecureId } from '../utils/cryptoRandom';
import { apiUrl } from '../utils/apiUrl';

function cleanText(raw: string, maxLen: number): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function makeAlertId(prefix: string): string {
  return makeSecureId(prefix, 6);
}

/**
 * Candidate eligible via 100 invested referrals submits signed employment contract application
 * and immediately alerts Admin Larson.
 */
export async function submitEmployeeApplication(params: {
  profile: UserProfile;
  positionId: EmployeePositionId;
  positions: EmployeePositionConfig[];
  fullTimeCommitment: boolean;
  termsAccepted: boolean;
}): Promise<void> {
  const { profile, positionId, positions, fullTimeCommitment, termsAccepted } = params;
  if (!termsAccepted || !fullTimeCommitment) {
    throw new Error('Vous devez accepter le contrat à temps plein et les conditions employé.');
  }

  const pos = getEmployeePositionMeta(positionId, positions);
  const contractRef = doc(db, 'employeeContracts', profile.uid);
  const alertId = makeAlertId('ALR-APP');
  const alertRef = doc(db, 'adminAlerts', alertId);

  const batch = writeBatch(db);
  batch.set(contractRef, {
    userId: profile.uid,
    userName: cleanText(profile.displayName, 80),
    userEmail: cleanText(profile.email, 160),
    positionId: pos.id,
    positionTitle: cleanText(pos.title, 80),
    monthlySalaryFcfa: pos.monthlySalaryFcfa,
    contractNumber: 'PENDING',
    origin: 'quota_100',
    status: 'pending_approval',
    fullTimeCommitment: true,
    termsAccepted: true,
    termsAcceptedAt: serverTimestamp(),
    capitalTargetFcfa: pos.capitalTargetFcfa,
    profitTargetFcfa: pos.profitTargetFcfa,
    minActiveInvestors: pos.minActiveInvestors,
    currentCapitalFcfa: 0,
    currentProfitFcfa: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(alertRef, {
    alertType: 'employee_application',
    severity: 'warning',
    userId: profile.uid,
    userName: cleanText(profile.displayName, 80),
    targetId: profile.uid,
    title: 'Nouvelle candidature employé Phase 1',
    message: `${cleanText(profile.displayName, 60)} a signé le contrat pour le poste ${pos.title} (${pos.monthlySalaryFcfa.toLocaleString('fr-FR')} FCFA/mois).`.slice(0, 400),
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `employeeContracts/${profile.uid}`);
  }
}

/**
 * Allows an employee nominated by Larson to formally sign/accept contract terms.
 */
export async function signEmployeeContractTerms(params: {
  profile: UserProfile;
  contract: EmployeeContract;
  fullTimeCommitment: boolean;
}): Promise<void> {
  const { profile, contract, fullTimeCommitment } = params;
  if (!fullTimeCommitment) {
    throw new Error('Veuillez confirmer votre engagement à temps plein.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'employeeContracts', profile.uid), {
    termsAccepted: true,
    fullTimeCommitment: true,
    termsAcceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const alertId = makeAlertId('ALR-SIG');
  batch.set(doc(db, 'adminAlerts', alertId), {
    alertType: 'employee_contract_signed',
    severity: 'info',
    userId: profile.uid,
    userName: cleanText(profile.displayName, 80),
    targetId: profile.uid,
    title: 'Contrat employé signé numériquement',
    message: `${cleanText(profile.displayName, 60)} (${contract.contractNumber}) a accepté et signé les conditions du poste ${contract.positionTitle}.`.slice(0, 400),
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeContracts/${profile.uid}`);
  }
}

/**
 * Creates a client group (max 3 per employee — slot 1/4 is reserved for Official Employee Branch)
 * in `pending_admin_approval` and IMMEDIATELY alerts Admin Larson for group number access.
 */
export async function createEmployeeClientGroup(params: {
  profile: UserProfile;
  existingGroups: StaffGroup[];
  name: string;
  platform: 'whatsapp' | 'telegram' | 'other';
  inviteUrl: string;
  memberCountEstimate: number;
}): Promise<string> {
  const { profile, existingGroups, name, platform, inviteUrl, memberCountEstimate } = params;
  const cleanName = cleanText(name, 80);
  const cleanUrl = inviteUrl.trim().slice(0, 300);
  const cleanMembers = Math.max(0, Math.min(1_000_000, Math.round(memberCountEstimate || 0)));

  if (cleanName.length < 3) {
    throw new Error('Le nom du groupe doit contenir au moins 3 caractères.');
  }
  if (!/^https:\/\/.+/i.test(cleanUrl)) {
    throw new Error('Le lien d’invitation doit commencer par https://');
  }

  const ownClientGroups = existingGroups.filter(
    (g) => g.ownerUid === profile.uid && g.groupType !== 'official_employee_branch'
  );
  if (ownClientGroups.length >= MAX_EMPLOYEE_CLIENT_GROUPS) {
    throw new Error(
      `Plafond atteint : vous avez déjà ${MAX_EMPLOYEE_CLIENT_GROUPS} groupes clients (4 au total avec la branche officielle des employés).`
    );
  }

  const groupId = makeSecureId('GRP', 6);
  const alertId = makeAlertId('ALR-GRP');

  const batch = writeBatch(db);
  batch.set(doc(db, 'staffGroups', groupId), {
    ownerUid: profile.uid,
    ownerName: cleanText(profile.displayName, 80),
    name: cleanName,
    platform,
    inviteUrl: cleanUrl,
    memberCountEstimate: cleanMembers,
    groupType: 'client_group',
    approvalStatus: 'pending_admin_approval',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'adminAlerts', alertId), {
    alertType: 'group_created',
    severity: 'urgent',
    userId: profile.uid,
    userName: cleanText(profile.displayName, 80),
    targetId: groupId,
    title: 'Nouveau groupe employé à valider',
    message: `${cleanText(profile.displayName, 60)} a soumis le groupe "${cleanName}" (${platform}, ${ownClientGroups.length + 1}/${MAX_EMPLOYEE_CLIENT_GROUPS} client). Validation requise pour attribuer son numéro officiel.`.slice(0, 400),
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return groupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staffGroups/${groupId}`);
  }
}

/**
 * Admin Larson creates or updates the Official Main Branch reserved exclusively for KoraCapital employees.
 */
export async function upsertOfficialEmployeeBranch(params: {
  adminUid: string;
  adminEmail: string;
  name: string;
  platform: 'whatsapp' | 'telegram' | 'other';
  inviteUrl: string;
  memberCountEstimate: number;
}): Promise<void> {
  const cleanName = cleanText(params.name, 80);
  const cleanUrl = params.inviteUrl.trim().slice(0, 300);
  if (cleanName.length < 3 || !/^https:\/\/.+/i.test(cleanUrl)) {
    throw new Error('Nom (3 car. min) et lien https:// valides requis pour la branche officielle.');
  }

  try {
    await setDoc(
      doc(db, 'staffGroups', OFFICIAL_EMPLOYEE_BRANCH_ID),
      {
        ownerUid: params.adminUid,
        ownerName: 'Direction KoraCapital',
        name: cleanName,
        platform: params.platform,
        inviteUrl: cleanUrl,
        memberCountEstimate: Math.max(0, Math.min(1_000_000, Math.round(params.memberCountEstimate || 0))),
        groupType: 'official_employee_branch',
        approvalStatus: 'approved',
        assignedGroupNumber: 'BRANCHE-OFFICIELLE',
        reviewedBy: cleanText(params.adminEmail, 160),
        reviewedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffGroups/${OFFICIAL_EMPLOYEE_BRANCH_ID}`);
  }
}

export async function reviewEmployeeGroup(params: {
  groupId: string;
  decision: 'approved' | 'rejected';
  assignedGroupNumber?: string;
  adminNote: string;
  adminEmail: string;
}): Promise<void> {
  const cleanNote = cleanText(params.adminNote, 300);
  const cleanNum = params.assignedGroupNumber
    ? cleanText(params.assignedGroupNumber.toUpperCase(), 32)
    : undefined;

  try {
    const payload: Record<string, unknown> = {
      approvalStatus: params.decision,
      adminNote: cleanNote,
      reviewedBy: cleanText(params.adminEmail, 160),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.decision === 'approved' && cleanNum) {
      payload.assignedGroupNumber = cleanNum;
    }
    await updateDoc(doc(db, 'staffGroups', params.groupId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffGroups/${params.groupId}`);
  }
}

export async function markAdminAlertRead(params: {
  alertId: string;
  adminEmail: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'adminAlerts', params.alertId), {
      read: true,
      resolvedBy: cleanText(params.adminEmail, 160),
      resolvedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminAlerts/${params.alertId}`);
  }
}

/**
 * Calls server-side Gemini AI endpoint (Admin Larson only) to suggest monthly capital/profit targets.
 */
export async function requestAiPositionTargets(params: {
  position: EmployeePositionConfig;
  activePlatformCapitalFcfa: number;
  activeInvestorsCount: number;
}): Promise<EmployeePositionAiProposal> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentification administrateur requise.');
  }
  const token = await currentUser.getIdToken();

  const res = await fetch(apiUrl('/api/assistant/suggest-position-targets'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      positionId: params.position.id,
      title: params.position.title,
      monthlySalaryFcfa: params.position.monthlySalaryFcfa,
      maxSeats: params.position.maxSeats,
      activePlatformCapitalFcfa: params.activePlatformCapitalFcfa,
      activeInvestorsCount: params.activeInvestorsCount,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    proposal?: EmployeePositionAiProposal;
    error?: string;
  };

  if (!res.ok || !data.proposal) {
    throw new Error(data.error || 'Impossible de générer la proposition d’objectifs IA.');
  }
  return data.proposal;
}

/**
 * Admin Larson authorizes and publishes monthly targets for a Phase 1 employee position.
 */
export async function authorizePositionTargets(params: {
  position: EmployeePositionConfig;
  capitalTargetFcfa: number;
  profitTargetFcfa: number;
  minActiveInvestors: number;
  aiProposal?: EmployeePositionAiProposal;
  adminEmail: string;
}): Promise<void> {
  const base =
    DEFAULT_EMPLOYEE_POSITIONS.find((p) => p.id === params.position.id) || params.position;
  const cleanCapital = Math.max(0, Math.min(500_000_000, Math.round(params.capitalTargetFcfa)));
  const cleanProfit = Math.max(0, Math.min(100_000_000, Math.round(params.profitTargetFcfa)));
  const cleanInvestors = Math.max(1, Math.min(100_000, Math.round(params.minActiveInvestors)));

  const payload: Record<string, unknown> = {
    id: base.id,
    title: cleanText(params.position.title || base.title, 80),
    description: cleanText(params.position.description || base.description, 300),
    rank: base.rank,
    monthlySalaryFcfa: base.monthlySalaryFcfa,
    maxSeats: base.maxSeats,
    employmentMode: 'full_time',
    capitalTargetFcfa: cleanCapital,
    profitTargetFcfa: cleanProfit,
    minActiveInvestors: cleanInvestors,
    authorizedBy: cleanText(params.adminEmail, 160),
    authorizedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.aiProposal) {
    payload.aiProposal = {
      capitalTargetFcfa: Math.max(0, Math.min(500_000_000, Math.round(params.aiProposal.capitalTargetFcfa))),
      profitTargetFcfa: Math.max(0, Math.min(100_000_000, Math.round(params.aiProposal.profitTargetFcfa))),
      minActiveInvestors: Math.max(1, Math.min(100_000, Math.round(params.aiProposal.minActiveInvestors))),
      rationale: cleanText(params.aiProposal.rationale, 480),
      suggestedAt: params.aiProposal.suggestedAt.slice(0, 40),
    };
  }

  try {
    await setDoc(doc(db, 'employeePositions', base.id), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `employeePositions/${base.id}`);
  }
}

/**
 * Admin Larson activates a pending contract or directly nominates a user to a Phase 1 employee role,
 * strictly enforcing the 50 active employee ceiling and assigning KC-EMP-001..050.
 */
export async function activateOrNominateEmployee(params: {
  targetUser: UserProfile;
  position: EmployeePositionConfig;
  existingContract?: EmployeeContract;
  adminEmail: string;
  adminNote?: string;
}): Promise<string> {
  const { targetUser, position, existingContract, adminEmail, adminNote } = params;
  if (!ALLOWED_EMPLOYEE_SALARIES_FCFA.includes(position.monthlySalaryFcfa as (typeof ALLOWED_EMPLOYEE_SALARIES_FCFA)[number])) {
    throw new Error('Rémunération mensuelle non autorisée dans la grille Phase 1.');
  }

  const activeSnap = await getCountFromServer(
    query(collection(db, 'employeeContracts'), where('status', '==', 'active'))
  );
  const activeCount = activeSnap.data().count;
  const alreadyActive = existingContract?.status === 'active';

  if (!alreadyActive && activeCount >= PHASE1_MAX_EMPLOYEES) {
    throw new Error(`Plafond Phase 1 atteint : ${PHASE1_MAX_EMPLOYEES} employés actifs maximum.`);
  }

  const assignedNumber =
    existingContract?.contractNumber && existingContract.contractNumber !== 'PENDING'
      ? existingContract.contractNumber
      : `KC-EMP-${String(Math.min(PHASE1_MAX_EMPLOYEES, activeCount + 1)).padStart(3, '0')}`;

  const contractRef = doc(db, 'employeeContracts', targetUser.uid);
  const userRef = doc(db, 'users', targetUser.uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(contractRef);
      const baseData = {
        userId: targetUser.uid,
        userName: cleanText(targetUser.displayName, 80),
        userEmail: cleanText(targetUser.email, 160),
        positionId: position.id,
        positionTitle: cleanText(position.title, 80),
        monthlySalaryFcfa: position.monthlySalaryFcfa,
        contractNumber: assignedNumber,
        origin: snap.exists() ? snap.data().origin : 'admin_nomination',
        status: 'active',
        fullTimeCommitment: true,
        termsAccepted: snap.exists() ? Boolean(snap.data().termsAccepted) : false,
        capitalTargetFcfa: position.capitalTargetFcfa,
        profitTargetFcfa: position.profitTargetFcfa,
        minActiveInvestors: position.minActiveInvestors,
        currentCapitalFcfa: snap.exists() ? Number(snap.data().currentCapitalFcfa || 0) : 0,
        currentProfitFcfa: snap.exists() ? Number(snap.data().currentProfitFcfa || 0) : 0,
        approvedBy: cleanText(adminEmail, 160),
        approvedAt: serverTimestamp(),
        adminNote: cleanText(adminNote || 'Contrat Phase 1 validé par la direction.', 300),
        updatedAt: serverTimestamp(),
      };

      if (snap.exists()) {
        tx.update(contractRef, baseData);
      } else {
        tx.set(contractRef, {
          ...baseData,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(userRef, {
        isEmployee: true,
        employeePositionId: position.id,
        isAmbassador: true,
        updatedAt: serverTimestamp(),
      });
    });

    // Automatically issue a confidential opaque Employee Team Code if not yet issued
    if (!alreadyActive) {
      try {
        await issueEmployeeInviteCode({
          employeeUid: targetUser.uid,
          employeeName: targetUser.displayName,
          employeeMemberId: targetUser.memberId || assignedNumber,
          contractNumber: assignedNumber,
          positionId: position.id,
          positionTitle: position.title,
          countryCode: targetUser.countryCode || 'CM',
          isDirectionCode: false,
        });
      } catch {
        // Non-blocking: Admin can also generate or regenerate the code inside Employee Reports & Codes
      }
    }

    return assignedNumber;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `employeeContracts/${targetUser.uid}`);
  }
}

export async function updateEmployeeContractAdmin(params: {
  contract: EmployeeContract;
  status: EmployeeContractStatus;
  currentCapitalFcfa: number;
  currentProfitFcfa: number;
  adminNote: string;
}): Promise<void> {
  const { contract, status, currentCapitalFcfa, currentProfitFcfa, adminNote } = params;
  const isNowActive = status === 'active';

  const batch = writeBatch(db);
  batch.update(doc(db, 'employeeContracts', contract.userId), {
    status,
    currentCapitalFcfa: Math.max(0, Math.min(500_000_000, Math.round(currentCapitalFcfa))),
    currentProfitFcfa: Math.max(0, Math.min(100_000_000, Math.round(currentProfitFcfa))),
    adminNote: cleanText(adminNote, 300),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', contract.userId), {
    isEmployee: isNowActive,
    employeePositionId: contract.positionId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeContracts/${contract.userId}`);
  }
}
