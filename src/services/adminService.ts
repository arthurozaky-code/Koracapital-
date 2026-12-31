import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  generateReference,
  getDepositBalance,
  getWithdrawBalance,
  MIN_DEPOSIT_FCFA,
  MOBILE_OPERATORS,
  WELCOME_BONUS_FCFA,
} from '../constants/koraData';
import { CommunityProof, CommunityProofStatus, DepositRequest, ProofAiAudit } from '../types/kora';
import { requestAiProofPreAudit } from './communityService';

/**
 * Approves a pending deposit request atomically and credits the user's Deposit Wallet ONLY.
 * On a user's very first verified deposit (>= 3 500 FCFA), automatically credits a one-time
 * locked 500 FCFA welcome bonus into depositBalance (non-withdrawable directly).
 */
export async function approveDepositRequest(params: {
  request: DepositRequest;
  adminEmail: string;
  adminNote: string;
  grantWelcomeBonus?: boolean;
}): Promise<{ bonusApplied: number }> {
  const { request, adminEmail, adminNote, grantWelcomeBonus = true } = params;
  const reqRef = doc(db, 'depositRequests', request.id);
  const userRef = doc(db, 'users', request.userId);
  const txRef = doc(collection(db, 'transactions'));
  const cleanNote = adminNote.trim().slice(0, 300);
  const opLabel = MOBILE_OPERATORS[request.operator]?.name || request.operator;
  let bonusApplied = 0;

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, userSnap] = await Promise.all([tx.get(reqRef), tx.get(userRef)]);
      if (!reqSnap.exists()) {
        throw new Error('Demande de dépôt introuvable.');
      }
      if (reqSnap.data().status !== 'pending') {
        throw new Error('Cette demande a déjà été traitée.');
      }
      if (!userSnap.exists()) {
        throw new Error('Profil utilisateur introuvable.');
      }

      const userData = userSnap.data();
      const currentDepositBal = getDepositBalance({
        depositBalance: typeof userData.depositBalance === 'number' ? userData.depositBalance : 0,
      });
      const currentTotalDeposited = typeof userData.totalDeposited === 'number' ? userData.totalDeposited : 0;
      const alreadyClaimed = userData.welcomeBonusClaimed === true;
      const eligibleForBonus =
        grantWelcomeBonus &&
        !alreadyClaimed &&
        currentTotalDeposited === 0 &&
        request.amount >= MIN_DEPOSIT_FCFA;

      bonusApplied = eligibleForBonus ? WELCOME_BONUS_FCFA : 0;

      const userUpdate: Record<string, unknown> = {
        depositBalance: currentDepositBal + request.amount + bonusApplied,
        totalDeposited: increment(request.amount),
        updatedAt: serverTimestamp(),
      };
      if (bonusApplied > 0) {
        userUpdate.welcomeBonusClaimed = true;
      }

      tx.update(userRef, userUpdate);

      tx.update(reqRef, {
        status: 'approved',
        adminNote: (
          bonusApplied > 0
            ? `${cleanNote ? `${cleanNote} · ` : ''}Bonus bienvenue +${bonusApplied} FCFA appliqué`
            : cleanNote
        ).slice(0, 300),
        reviewedBy: adminEmail.trim().slice(0, 160),
        updatedAt: serverTimestamp(),
        reviewedAt: serverTimestamp(),
      });

      const txDesc =
        bonusApplied > 0
          ? `Dépôt validé ${opLabel} (réf. ${request.paymentReference}) + bonus bienvenue ${bonusApplied} FCFA verrouillé`
          : `Dépôt validé ${opLabel} (réf. ${request.paymentReference}) · Portefeuille Dépôt`;

      tx.set(txRef, {
        userId: request.userId,
        type: 'deposit',
        amountGross: request.amount + bonusApplied,
        feeAmount: 0,
        amountNet: request.amount + bonusApplied,
        operator: opLabel.slice(0, 32),
        phoneNumber: request.phoneNumber,
        reference: generateReference('DEP'),
        status: 'completed',
        description: txDesc.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
    return { bonusApplied };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('déjà été traitée') || err.message.includes('introuvable'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `depositRequests/${request.id}`);
    return { bonusApplied: 0 };
  }
}

export async function rejectDepositRequest(params: {
  requestId: string;
  adminEmail: string;
  adminNote: string;
}): Promise<void> {
  const { requestId, adminEmail, adminNote } = params;
  try {
    await updateDoc(doc(db, 'depositRequests', requestId), {
      status: 'rejected',
      adminNote: adminNote.trim().slice(0, 300) || 'Justificatif ou référence non confirmé.',
      reviewedBy: adminEmail.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
      reviewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `depositRequests/${requestId}`);
  }
}

/**
 * Pays the monthly Ambassador salary (30 000 FCFA) atomically into the Withdrawal Wallet.
 * Deterministic doc ID (`uid_YYYY-MM`) prevents paying the same month twice.
 */
export async function payAmbassadorMonthlySalary(params: {
  staffUid: string;
  staffName: string;
  monthKey: string;
  amount?: number;
  positionId?: string;
  positionTitle?: string;
  proofId?: string;
  adminEmail: string;
}): Promise<void> {
  const { staffUid, staffName, monthKey, proofId, adminEmail, positionId, positionTitle } = params;
  const salaryAmount =
    params.amount && [30000, 60000, 100000, 150000].includes(params.amount)
      ? params.amount
      : AMBASSADOR_MONTHLY_SALARY_FCFA;
  const payrollId = `${staffUid}_${monthKey}`;
  const payrollRef = doc(db, 'staffPayroll', payrollId);
  const userRef = doc(db, 'users', staffUid);
  const txRef = doc(collection(db, 'transactions'));

  try {
    await runTransaction(db, async (tx) => {
      const [paySnap, userSnap] = await Promise.all([tx.get(payrollRef), tx.get(userRef)]);
      if (paySnap.exists()) {
        throw new Error(`Le salaire de ${monthKey} a déjà été versé à ce responsable.`);
      }
      if (!userSnap.exists()) {
        throw new Error('Compte responsable introuvable.');
      }

      const data = userSnap.data();
      const currentWithdrawBal = getWithdrawBalance({
        withdrawBalance: typeof data.withdrawBalance === 'number' ? data.withdrawBalance : undefined,
        balance: Number(data.balance ?? 0),
      });
      const nextWithdrawBal = currentWithdrawBal + salaryAmount;

      tx.set(payrollRef, {
        staffUid,
        staffName: staffName.slice(0, 80),
        monthKey,
        amount: salaryAmount,
        ...(positionId ? { positionId } : {}),
        ...(positionTitle ? { positionTitle: positionTitle.slice(0, 80) } : {}),
        ...(proofId ? { proofId: proofId.slice(0, 128) } : {}),
        status: 'paid',
        paidBy: adminEmail.trim().slice(0, 160),
        createdAt: serverTimestamp(),
      });

      tx.update(userRef, {
        withdrawBalance: nextWithdrawBal,
        balance: nextWithdrawBal,
        totalStaffEarned: increment(salaryAmount),
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId: staffUid,
        type: 'staff_salary',
        amountGross: salaryAmount,
        feeAmount: 0,
        amountNet: salaryAmount,
        reference: generateReference(`SAL${monthKey.replace('-', '')}`),
        status: 'completed',
        description: `Salaire ${positionTitle ? positionTitle : 'Responsable'} (${monthKey}) · Portefeuille Retrait`.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('déjà été versé') || err.message.includes('introuvable'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `staffPayroll/${payrollId}`);
  }
}

export async function runAiAuditOnProof(proof: CommunityProof): Promise<ProofAiAudit> {
  const res = await requestAiProofPreAudit({
    imageDataUrl: proof.imageDataUrl,
    expectedAmount: proof.amountNet,
    expectedReference: proof.reference,
    proofKind: proof.proofKind || 'withdrawal',
    planName: proof.planName,
  });

  if (!res.audit) {
    throw new Error(res.warning || 'Impossible d’exécuter la pré-analyse IA.');
  }

  try {
    await updateDoc(doc(db, 'communityProofs', proof.id), {
      aiAudit: res.audit,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityProofs/${proof.id}`);
  }

  return res.audit;
}

export async function moderateCommunityProof(params: {
  proofId: string;
  status: CommunityProofStatus;
  moderationNote: string;
  adminEmail: string;
  proof?: CommunityProof;
}): Promise<void> {
  const { proofId, status, moderationNote, proof } = params;
  const cleanNote = moderationNote.trim().slice(0, 300);

  try {
    await updateDoc(doc(db, 'communityProofs', proofId), {
      status,
      moderationNote: cleanNote,
      moderatedBy: 'Modérateur vérifié',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityProofs/${proofId}`);
  }

  // Keep anonymized publicVerifiedProofs strictly synchronized with admin approval decisions
  const publicRef = doc(db, 'publicVerifiedProofs', proofId);
  try {
    if (status === 'approved' && proof) {
      const existingPub = await getDoc(publicRef);
      const quoteRaw = (proof.testimonialQuote || proof.caption || '').replace(/\s+/g, ' ').trim().slice(0, 220);
      const payload: Record<string, unknown> = {
        displayNameShort: proof.displayNameShort.slice(0, 40),
        countryCode: proof.countryCode,
        operator: proof.operator,
        maskedPhone: proof.maskedPhone.slice(0, 24),
        proofKind: proof.proofKind === 'investment' ? 'investment' : 'withdrawal',
        amountNet: proof.amountNet,
        createdAt: existingPub.exists() ? existingPub.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (proof.planName && proof.planName.trim()) {
        payload.planName = proof.planName.trim().slice(0, 60);
      }
      if (quoteRaw) {
        payload.testimonialQuote = quoteRaw;
      }
      await setDoc(publicRef, payload);
    } else if (status !== 'approved') {
      const existingPub = await getDoc(publicRef);
      if (existingPub.exists()) {
        await deleteDoc(publicRef);
      }
    }
  } catch {
    // Non-fatal mirror error: moderation decision on communityProofs already succeeded.
  }
}

export async function updateReportStatus(
  reportId: string,
  status: 'open' | 'reviewed' | 'dismissed'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'communityReports', reportId), {
      status,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityReports/${reportId}`);
  }
}

export async function resolveSecurityEvent(params: {
  eventId: string;
  resolved: boolean;
  resolutionNote: string;
  adminEmail: string;
}): Promise<void> {
  const { eventId, resolved, resolutionNote, adminEmail } = params;
  try {
    await updateDoc(doc(db, 'securityEvents', eventId), {
      resolved,
      resolutionNote: resolutionNote.trim().slice(0, 300),
      resolvedBy: adminEmail.trim().slice(0, 160),
      resolvedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `securityEvents/${eventId}`);
  }
}

export async function replySupportTicketAsAdmin(params: {
  ticketId: string;
  replyText: string;
  status: 'answered' | 'closed';
}): Promise<void> {
  const cleanReply = params.replyText.trim().slice(0, 1500);
  if (cleanReply.length < 3) {
    throw new Error('La réponse doit contenir au moins 3 caractères.');
  }
  try {
    await updateDoc(doc(db, 'supportTickets', params.ticketId), {
      replyText: cleanReply,
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supportTickets/${params.ticketId}`);
  }
}
