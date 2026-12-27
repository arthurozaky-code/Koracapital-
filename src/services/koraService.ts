import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AMBASSADOR_UNLOCK_QUOTA,
  generateReference,
  generateReferralCode,
  getCountryByCode,
  getDepositBalance,
  getWithdrawBalance,
  INVESTMENT_PLANS,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
  WITHDRAWAL_FEE_RATE,
} from '../constants/koraData';
import {
  CemacCountryCode,
  InvestmentContract,
  InvestmentPlan,
  MobileOperatorId,
  PlanId,
  SupportCategory,
  UserProfile,
} from '../types/kora';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SINGLE_TX_FCFA = 10_000_000;
const PHONE_REGEX = /^[+0-9 ]{6,24}$/;
const VALID_COUNTRIES: CemacCountryCode[] = ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'];
const VALID_OPERATORS: MobileOperatorId[] = ['orange', 'mtn', 'airtel', 'moov'];

function sanitizeSingleLine(value: string, maxLen: number): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function validateSafeAmount(rawAmount: number, minAmount: number, label: string): number {
  const cleanAmount = Math.round(Number(rawAmount));
  if (!Number.isSafeInteger(cleanAmount) || cleanAmount < minAmount || cleanAmount > MAX_SINGLE_TX_FCFA) {
    throw new Error(
      `${label} invalide : le montant doit être compris entre ${minAmount.toLocaleString('fr-FR')} et ${MAX_SINGLE_TX_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }
  return cleanAmount;
}

function validatePhone(rawPhone: string): string {
  const cleanPhone = sanitizeSingleLine(rawPhone, 24);
  if (!PHONE_REGEX.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 8) {
    throw new Error('Numéro Mobile Money CEMAC invalide (8 chiffres minimum requis).');
  }
  return cleanPhone;
}

function validateOperator(operator: MobileOperatorId): MobileOperatorId {
  if (!VALID_OPERATORS.includes(operator)) {
    throw new Error('Opérateur Mobile Money non reconnu.');
  }
  return operator;
}

export interface OnboardingPayload {
  uid: string;
  email: string;
  displayName: string;
  countryCode: CemacCountryCode;
  phoneNumber: string;
  preferredOperator: MobileOperatorId;
  referralCodeInput?: string;
}

export async function createInvestorProfile(payload: OnboardingPayload): Promise<UserProfile> {
  const cleanName = sanitizeSingleLine(payload.displayName, 80);
  if (cleanName.length < 2) {
    throw new Error('Le nom complet doit contenir au moins 2 caractères.');
  }
  if (!VALID_COUNTRIES.includes(payload.countryCode)) {
    throw new Error('Pays CEMAC non pris en charge.');
  }
  const cleanOperator = validateOperator(payload.preferredOperator);
  const cleanPhone = validatePhone(payload.phoneNumber);
  const ownCode = generateReferralCode(payload.uid);

  let referredByUid: string | undefined;
  let referredByCode: string | undefined;
  let parentSponsorUid: string | undefined;
  let grandParentSponsorUid: string | undefined;

  const trimmedRef = payload.referralCodeInput?.trim().toUpperCase();
  if (trimmedRef && /^[A-Z0-9_-]{6,24}$/.test(trimmedRef)) {
    try {
      const refSnap = await getDoc(doc(db, 'referralDirectory', trimmedRef));
      if (refSnap.exists()) {
        const refData = refSnap.data();
        if (refData.ownerUid && refData.ownerUid !== payload.uid) {
          referredByUid = String(refData.ownerUid);
          referredByCode = trimmedRef;
          if (refData.parentSponsorUid && refData.parentSponsorUid !== payload.uid) {
            parentSponsorUid = String(refData.parentSponsorUid);
          }
          if (refData.grandParentSponsorUid && refData.grandParentSponsorUid !== payload.uid) {
            grandParentSponsorUid = String(refData.grandParentSponsorUid);
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `referralDirectory/${trimmedRef}`);
    }
  }

  const batch = writeBatch(db);
  const userDocRef = doc(db, 'users', payload.uid);
  const directoryDocRef = doc(db, 'referralDirectory', ownCode);

  const profileData: Record<string, unknown> = {
    uid: payload.uid,
    displayName: cleanName,
    email: sanitizeSingleLine(payload.email, 160),
    countryCode: payload.countryCode,
    phoneNumber: cleanPhone,
    preferredOperator: cleanOperator,
    referralCode: ownCode,
    balance: 0,
    depositBalance: 0,
    withdrawBalance: 0,
    totalInvested: 0,
    totalEarned: 0,
    totalReferralEarned: 0,
    totalStaffEarned: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    investedReferralsCount: 0,
    isAmbassador: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (referredByUid && referredByCode) {
    profileData.referredByUid = referredByUid;
    profileData.referredByCode = referredByCode;
  }
  if (parentSponsorUid) {
    profileData.parentSponsorUid = parentSponsorUid;
  }
  if (grandParentSponsorUid) {
    profileData.grandParentSponsorUid = grandParentSponsorUid;
  }

  const directoryData: Record<string, unknown> = {
    referralCode: ownCode,
    ownerUid: payload.uid,
    ownerName: cleanName,
    createdAt: serverTimestamp(),
  };

  if (referredByUid) {
    directoryData.parentSponsorUid = referredByUid;
  }
  if (parentSponsorUid) {
    directoryData.grandParentSponsorUid = parentSponsorUid;
  }

  batch.set(userDocRef, profileData);
  batch.set(directoryDocRef, directoryData);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${payload.uid}`);
  }

  return {
    ...(profileData as unknown as UserProfile),
    referredByUid,
    referredByCode,
    parentSponsorUid,
    grandParentSponsorUid,
  };
}

export async function updateInvestorSettings(
  uid: string,
  updates: {
    displayName: string;
    countryCode: CemacCountryCode;
    phoneNumber: string;
    preferredOperator: MobileOperatorId;
  }
): Promise<void> {
  const cleanName = sanitizeSingleLine(updates.displayName, 80);
  if (cleanName.length < 2) {
    throw new Error('Le nom complet doit contenir au moins 2 caractères.');
  }
  if (!VALID_COUNTRIES.includes(updates.countryCode)) {
    throw new Error('Pays CEMAC invalide.');
  }
  const cleanOp = validateOperator(updates.preferredOperator);
  const cleanPhone = validatePhone(updates.phoneNumber);

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      countryCode: updates.countryCode,
      phoneNumber: cleanPhone,
      preferredOperator: cleanOp,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

/**
 * Manual deposit request — funds are NEVER auto-credited.
 * Only Admin Larson (zakylarson6@gmail.com) can approve and credit the Deposit Wallet.
 */
export async function submitDepositRequest(params: {
  profile: UserProfile;
  amount: number;
  operator: MobileOperatorId;
  phoneNumber: string;
  paymentReference: string;
  targetPlanId?: PlanId;
  proofImageDataUrl?: string;
}): Promise<string> {
  const cleanAmount = validateSafeAmount(params.amount, MIN_DEPOSIT_FCFA, 'Dépôt');
  const cleanOp = validateOperator(params.operator);
  const cleanPhone = validatePhone(params.phoneNumber);
  const cleanRef = sanitizeSingleLine(params.paymentReference, 64);
  if (cleanRef.length < 4) {
    throw new Error('Renseignez la référence de transfert Mobile Money (4 caractères minimum).');
  }

  const requestId = `DEPR-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`.replace(/[^a-zA-Z0-9_-]/g, '');

  const payload: Record<string, unknown> = {
    userId: params.profile.uid,
    userName: sanitizeSingleLine(params.profile.displayName, 80),
    countryCode: params.profile.countryCode,
    operator: cleanOp,
    phoneNumber: cleanPhone,
    amount: cleanAmount,
    paymentReference: cleanRef,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.targetPlanId && INVESTMENT_PLANS.some((p) => p.id === params.targetPlanId)) {
    payload.targetPlanId = params.targetPlanId;
  }
  if (
    params.proofImageDataUrl &&
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(params.proofImageDataUrl) &&
    params.proofImageDataUrl.length <= 450_000
  ) {
    payload.proofImageDataUrl = params.proofImageDataUrl;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'depositRequests', requestId), payload);

  try {
    await batch.commit();
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `depositRequests/${requestId}`);
  }
}

/**
 * Withdraws strictly from the Withdrawal Wallet (`withdrawBalance`).
 */
export async function withdrawFunds(
  uid: string,
  amount: number,
  operator: MobileOperatorId,
  phoneNumber: string
): Promise<{ reference: string; feeAmount: number; amountNet: number }> {
  const cleanAmount = validateSafeAmount(amount, MIN_WITHDRAWAL_FCFA, 'Retrait');
  const cleanOp = validateOperator(operator);
  const cleanPhone = validatePhone(phoneNumber);

  const feeAmount = Math.round(cleanAmount * WITHDRAWAL_FEE_RATE);
  const amountNet = cleanAmount - feeAmount;
  const refCode = generateReference('RET');
  const opLabel = MOBILE_OPERATORS[cleanOp].name;
  const txRef = doc(collection(db, 'transactions'));
  const userRef = doc(db, 'users', uid);

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Profil investisseur introuvable.');
      }
      const userData = userSnap.data();
      const currentWithdrawBal = getWithdrawBalance({
        withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
        balance: Number(userData.balance ?? 0),
      });
      if (!Number.isFinite(currentWithdrawBal) || currentWithdrawBal < cleanAmount) {
        throw new Error('Solde du Portefeuille Retrait insuffisant pour cette opération.');
      }

      const nextWithdrawBal = currentWithdrawBal - cleanAmount;
      tx.update(userRef, {
        withdrawBalance: nextWithdrawBal,
        balance: nextWithdrawBal,
        totalWithdrawn: increment(amountNet),
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId: uid,
        type: 'withdrawal',
        amountGross: cleanAmount,
        feeAmount,
        amountNet,
        operator: opLabel.slice(0, 32),
        phoneNumber: cleanPhone,
        reference: refCode,
        status: 'completed',
        description: `Retrait ${opLabel} depuis Portefeuille Retrait (frais 15% déduits)`.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('insuffisant') || error.message.includes('introuvable'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  return { reference: refCode, feeAmount, amountNet };
}

/**
 * Long-term subscription rules:
 * - Strictly 1 subscription per plan tier (deterministic doc ID: `${uid}_${planId}`)
 * - Funded EXCLUSIVELY from the Deposit Wallet (`depositBalance`). Gains in Withdrawal Wallet CANNOT reinvest.
 * - First investment triggers a single 50 FCFA referral bonus record for direct sponsor.
 */
export async function subscribeToPlan(
  profile: UserProfile,
  planInput: InvestmentPlan
): Promise<string> {
  const plan = INVESTMENT_PLANS.find((p) => p.id === planInput.id);
  if (!plan) {
    throw new Error('Produit d’investissement introuvable dans le catalogue officiel.');
  }

  const invId = `${profile.uid}_${plan.id}`;
  const userRef = doc(db, 'users', profile.uid);
  const invRef = doc(db, 'investments', invId);
  const txRef = doc(collection(db, 'transactions'));
  const refCode = generateReference('PACK');
  const nextCredit = Timestamp.fromMillis(Date.now() + DAY_MS);

  try {
    await runTransaction(db, async (tx) => {
      const [userSnap, existingInvSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(invRef),
      ]);

      if (!userSnap.exists()) {
        throw new Error('Profil investisseur introuvable.');
      }
      if (existingInvSnap.exists()) {
        throw new Error(
          `Vous avez déjà souscrit à la formule ${plan.name} (limite : 1 souscription par palier).`
        );
      }

      const userData = userSnap.data();
      const currentDepositBal = getDepositBalance({
        depositBalance: typeof userData.depositBalance === 'number' ? userData.depositBalance : 0,
      });

      if (!Number.isFinite(currentDepositBal) || currentDepositBal < plan.amount) {
        throw new Error(
          `Portefeuille Dépôt insuffisant (${currentDepositBal.toLocaleString('fr-FR')} FCFA). Les gains du Portefeuille Retrait ne peuvent pas être réinvestis : soumettez un nouveau dépôt vérifié d'au moins ${plan.amount.toLocaleString('fr-FR')} FCFA.`
        );
      }

      const nextDepositBal = currentDepositBal - plan.amount;
      const currentWithdrawBal = getWithdrawBalance({
        withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
        balance: Number(userData.balance ?? 0),
      });

      tx.update(userRef, {
        depositBalance: nextDepositBal,
        withdrawBalance: currentWithdrawBal,
        balance: currentWithdrawBal,
        totalInvested: increment(plan.amount),
        updatedAt: serverTimestamp(),
      });

      tx.set(invRef, {
        userId: profile.uid,
        planId: plan.id,
        planName: plan.name.slice(0, 40),
        sector: plan.sector.slice(0, 80),
        amount: plan.amount,
        dailyGain: plan.dailyGain,
        durationDays: plan.durationDays,
        daysCredited: 0,
        totalReturnExpected: plan.totalReturn,
        status: 'active',
        startedAt: serverTimestamp(),
        lastCreditedAt: serverTimestamp(),
        nextCreditAt: nextCredit,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        userId: profile.uid,
        type: 'investment',
        amountGross: plan.amount,
        feeAmount: 0,
        amountNet: plan.amount,
        reference: refCode,
        status: 'completed',
        description: `Souscription ${plan.name} (${plan.durationDays} j) · Portefeuille Dépôt`.slice(0, 200),
        createdAt: serverTimestamp(),
      });

      // Only create referral record when the referred user activates their FIRST investment
      const directSponsorUid = userData.referredByUid ? String(userData.referredByUid) : '';
      if (directSponsorUid && directSponsorUid !== profile.uid) {
        const referralDocId = `${directSponsorUid}_${profile.uid}`;
        const referralRef = doc(db, 'referrals', referralDocId);
        const existingRefSnap = await tx.get(referralRef);
        if (!existingRefSnap.exists()) {
          tx.set(referralRef, {
            sponsorUid: directSponsorUid,
            referredUid: profile.uid,
            referredName: String(userData.displayName ?? profile.displayName).slice(0, 80),
            level: 1,
            ratePercent: 0,
            investmentAmount: plan.amount,
            bonusAmount: REFERRAL_PER_INVESTOR_BONUS_FCFA,
            planName: plan.name.slice(0, 40),
            claimed: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('insuffisant') ||
        error.message.includes('déjà souscrit') ||
        error.message.includes('introuvable'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `investments/${invId}`);
  }

  return refCode;
}

/**
 * Syncs elapsed daily gains, unclaimed 50 FCFA referral rewards,
 * and eligible one-time quota milestone bonuses (5/10/100) into the WITHDRAWAL WALLET ONLY.
 */
export async function syncDailyGainsAndReferralBonuses(uid: string): Promise<{
  creditedGains: number;
  creditedDays: number;
  claimedBonuses: number;
  unlockedMilestones: number[];
}> {
  let creditedGains = 0;
  let creditedDays = 0;
  let claimedBonuses = 0;
  let newlyInvestedCount = 0;
  const unlockedMilestones: number[] = [];

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    return { creditedGains: 0, creditedDays: 0, claimedBonuses: 0, unlockedMilestones: [] };
  }
  const userData = userSnap.data();
  const currentWithdrawBal = getWithdrawBalance({
    withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
    balance: Number(userData.balance ?? 0),
  });
  const currentInvestedRefs = Number(userData.investedReferralsCount ?? 0);

  let activeContracts: InvestmentContract[] = [];
  try {
    const invQuery = query(
      collection(db, 'investments'),
      where('userId', '==', uid),
      where('status', '==', 'active'),
      limit(50)
    );
    const invSnap = await getDocs(invQuery);
    activeContracts = invSnap.docs.map((d) => {
      const data = d.data();
      const startedAtMs = data.startedAt instanceof Timestamp ? data.startedAt.toMillis() : Date.now();
      const lastCreditedAtMs =
        data.lastCreditedAt instanceof Timestamp ? data.lastCreditedAt.toMillis() : startedAtMs;
      const nextCreditAtMs =
        data.nextCreditAt instanceof Timestamp ? data.nextCreditAt.toMillis() : lastCreditedAtMs + DAY_MS;

      return {
        id: d.id,
        userId: String(data.userId),
        planId: data.planId,
        planName: String(data.planName),
        sector: String(data.sector),
        amount: Number(data.amount),
        dailyGain: Number(data.dailyGain),
        durationDays: Number(data.durationDays),
        daysCredited: Number(data.daysCredited),
        totalReturnExpected: Number(data.totalReturnExpected),
        status: data.status,
        startedAtMs,
        lastCreditedAtMs,
        nextCreditAtMs,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'investments');
  }

  let unclaimedBonuses: Array<{
    id: string;
    bonusAmount: number;
    referredName: string;
    planName: string;
  }> = [];

  try {
    const bonusQuery = query(
      collection(db, 'referrals'),
      where('sponsorUid', '==', uid),
      where('claimed', '==', false),
      limit(50)
    );
    const bonusSnap = await getDocs(bonusQuery);
    unclaimedBonuses = bonusSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        bonusAmount: Number(data.bonusAmount ?? 0),
        referredName: String(data.referredName ?? 'Filleul'),
        planName: String(data.planName ?? 'Pack'),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'referrals');
  }

  const now = Date.now();
  const batch = writeBatch(db);
  let hasMutations = false;

  for (const contract of activeContracts) {
    const remainingDays = contract.durationDays - contract.daysCredited;
    if (remainingDays <= 0) continue;

    const elapsedMs = now - contract.lastCreditedAtMs;
    if (elapsedMs < DAY_MS) continue;

    const elapsedCycles = Math.floor(elapsedMs / DAY_MS);
    const daysToCredit = Math.min(elapsedCycles, remainingDays);

    if (daysToCredit >= 1) {
      hasMutations = true;
      const gainAmount = daysToCredit * contract.dailyGain;
      const newDaysCredited = contract.daysCredited + daysToCredit;
      const isCompleted = newDaysCredited >= contract.durationDays;
      const newLastCreditedMs = Math.min(now, contract.lastCreditedAtMs + daysToCredit * DAY_MS);
      const newNextCreditMs = newLastCreditedMs + DAY_MS;

      creditedGains += gainAmount;
      creditedDays += daysToCredit;

      batch.update(doc(db, 'investments', contract.id), {
        daysCredited: newDaysCredited,
        status: isCompleted ? 'completed' : 'active',
        lastCreditedAt: Timestamp.fromMillis(newLastCreditedMs),
        nextCreditAt: Timestamp.fromMillis(newNextCreditMs),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(collection(db, 'transactions')), {
        userId: uid,
        type: 'daily_gain',
        amountGross: gainAmount,
        feeAmount: 0,
        amountNet: gainAmount,
        reference: generateReference('GAIN'),
        status: 'completed',
        description: `Gain journalier ${contract.planName} (+${daysToCredit} j) · Portefeuille Retrait`.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    }
  }

  for (const bonus of unclaimedBonuses) {
    if (bonus.bonusAmount !== REFERRAL_PER_INVESTOR_BONUS_FCFA) continue;
    hasMutations = true;
    claimedBonuses += bonus.bonusAmount;
    newlyInvestedCount += 1;

    batch.update(doc(db, 'referrals', bonus.id), {
      claimed: true,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(collection(db, 'transactions')), {
      userId: uid,
      type: 'referral_bonus',
      amountGross: bonus.bonusAmount,
      feeAmount: 0,
      amountNet: bonus.bonusAmount,
      reference: generateReference('PAR'),
      status: 'completed',
      description: `Prime filleul investi (50 FCFA) · ${sanitizeSingleLine(bonus.referredName, 40)}`.slice(0, 200),
      relatedLevel: 1,
      createdAt: serverTimestamp(),
    });
  }

  if (hasMutations) {
    const nextWithdrawBal = currentWithdrawBal + creditedGains + claimedBonuses;
    const nextInvestedRefs = currentInvestedRefs + newlyInvestedCount;
    const userUpdates: Record<string, unknown> = {
      withdrawBalance: nextWithdrawBal,
      balance: nextWithdrawBal,
      updatedAt: serverTimestamp(),
    };
    if (creditedGains > 0) {
      userUpdates.totalEarned = increment(creditedGains);
    }
    if (claimedBonuses > 0) {
      userUpdates.totalReferralEarned = increment(claimedBonuses);
    }
    if (newlyInvestedCount > 0) {
      userUpdates.investedReferralsCount = nextInvestedRefs;
      if (nextInvestedRefs >= AMBASSADOR_UNLOCK_QUOTA) {
        userUpdates.isAmbassador = true;
      }
    }
    batch.update(userRef, userUpdates);

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  // Second atomic step: claim any newly reached one-time quota milestones (5 / 10 / 100)
  const effectiveInvestedRefs = currentInvestedRefs + newlyInvestedCount;
  for (const tierMeta of REFERRAL_QUOTA_TIERS) {
    if (effectiveInvestedRefs < tierMeta.tier) continue;
    const milestoneId = `${uid}_tier_${tierMeta.tier}`;
    const mRef = doc(db, 'referralMilestones', milestoneId);
    const mSnap = await getDoc(mRef);
    if (mSnap.exists()) continue;

    try {
      await runTransaction(db, async (tx) => {
        const [freshUserSnap, freshMSnap] = await Promise.all([tx.get(userRef), tx.get(mRef)]);
        if (!freshUserSnap.exists() || freshMSnap.exists()) return;
        const freshData = freshUserSnap.data();
        const freshRefs = Number(freshData.investedReferralsCount ?? 0);
        if (freshRefs < tierMeta.tier) return;

        const freshWithdrawBal = getWithdrawBalance({
          withdrawBalance: typeof freshData.withdrawBalance === 'number' ? freshData.withdrawBalance : undefined,
          balance: Number(freshData.balance ?? 0),
        });
        const nextW = freshWithdrawBal + tierMeta.bonusAmount;

        tx.set(mRef, {
          userId: uid,
          tier: tierMeta.tier,
          bonusAmount: tierMeta.bonusAmount,
          unlocksAmbassador: tierMeta.unlocksAmbassador,
          createdAt: serverTimestamp(),
        });

        tx.update(userRef, {
          withdrawBalance: nextW,
          balance: nextW,
          totalReferralEarned: increment(tierMeta.bonusAmount),
          ...(tierMeta.unlocksAmbassador ? { isAmbassador: true } : {}),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(collection(db, 'transactions')), {
          userId: uid,
          type: 'referral_bonus',
          amountGross: tierMeta.bonusAmount,
          feeAmount: 0,
          amountNet: tierMeta.bonusAmount,
          reference: generateReference(`PAL${tierMeta.tier}`),
          status: 'completed',
          description: `Prime quota Niveau ${tierMeta.level} (${tierMeta.tier} filleuls investis)`.slice(0, 200),
          relatedLevel: tierMeta.level,
          createdAt: serverTimestamp(),
        });
      });

      claimedBonuses += tierMeta.bonusAmount;
      unlockedMilestones.push(tierMeta.tier);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `referralMilestones/${milestoneId}`);
    }
  }

  return { creditedGains, creditedDays, claimedBonuses, unlockedMilestones };
}

export async function createStaffGroup(params: {
  profile: UserProfile;
  name: string;
  platform: 'whatsapp' | 'telegram' | 'other';
  inviteUrl: string;
  memberCountEstimate: number;
}): Promise<string> {
  const cleanName = sanitizeSingleLine(params.name, 80);
  const cleanUrl = params.inviteUrl.trim().slice(0, 300);
  const cleanMembers = Math.max(0, Math.min(1_000_000, Math.round(params.memberCountEstimate || 0)));

  if (cleanName.length < 3) {
    throw new Error('Le nom du groupe doit contenir au moins 3 caractères.');
  }
  if (!/^https:\/\/.+/i.test(cleanUrl)) {
    throw new Error('Le lien d’invitation doit commencer par https://');
  }

  const groupId = `GRP-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`.replace(/[^a-zA-Z0-9_-]/g, '');

  const batch = writeBatch(db);
  batch.set(doc(db, 'staffGroups', groupId), {
    ownerUid: params.profile.uid,
    ownerName: sanitizeSingleLine(params.profile.displayName, 80),
    name: cleanName,
    platform: params.platform,
    inviteUrl: cleanUrl,
    memberCountEstimate: cleanMembers,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return groupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `staffGroups/${groupId}`);
  }
}

export async function deleteStaffGroup(groupId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffGroups', groupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffGroups/${groupId}`);
  }
}

function buildAutoReply(category: SupportCategory, countryCode: CemacCountryCode): string {
  const country = getCountryByCode(countryCode);
  switch (category) {
    case 'withdrawal':
      return `Votre demande concernant un retrait (${country.name}) a bien été enregistrée. Les retraits s'effectuent depuis le Portefeuille Retrait dès 2 000 FCFA brut (retenue fixe 15 %).`;
    case 'deposit':
      return `Votre signalement de dépôt pour ${country.name} est pris en charge. Chaque dépôt (min 3 500 FCFA) est vérifié manuellement par l'administrateur avant crédit du Portefeuille Dépôt.`;
    case 'daily_gain':
      return `Les rendements quotidiens long terme (90 à 180 jours) sont crédités dans le Portefeuille Retrait par tranche de 24 h vérifiée par le serveur.`;
    case 'referral':
      return `Les filleuls apparaissent dès leur premier investissement : 50 FCFA par filleul investi + primes de paliers (5 → 1 000 FCFA, 10 → 5 000 FCFA, 100 → 12 000 FCFA + poste Ambassadeur).`;
    default:
      return `Merci pour votre message. Notre cellule support CEMAC (${country.capital}) a enregistré votre ticket et reste disponible pour votre suivi.`;
  }
}

export async function createSupportTicket(params: {
  uid: string;
  userName: string;
  countryCode: CemacCountryCode;
  subject: string;
  category: SupportCategory;
  message: string;
}): Promise<void> {
  const cleanSubject = sanitizeSingleLine(params.subject, 120);
  const cleanMessage = params.message.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1500);
  if (cleanSubject.length < 3 || cleanMessage.length < 10) {
    throw new Error('Objet (3 car. min) et message détaillé (10 car. min) requis.');
  }

  const ticketRef = doc(collection(db, 'supportTickets'));
  const replyText = buildAutoReply(params.category, params.countryCode);

  try {
    await runTransaction(db, async (tx) => {
      tx.set(ticketRef, {
        userId: params.uid,
        userName: sanitizeSingleLine(params.userName, 80),
        countryCode: params.countryCode,
        subject: cleanSubject,
        category: params.category,
        message: cleanMessage,
        status: 'answered',
        replyText: replyText.slice(0, 1500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `supportTickets/${ticketRef.id}`);
  }
}
