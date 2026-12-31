import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  AMBASSADOR_UNLOCK_QUOTA,
  generateReference,
  getDepositBalance,
  getWithdrawBalance,
  INVESTMENT_PLANS,
  MIN_WITHDRAWAL_FCFA,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
  WITHDRAWAL_FEE_RATE,
} from '../src/constants/koraData';
import type { CemacCountryCode, MobileOperatorId, PlatformHoliday } from '../src/types/kora';
import { getWithdrawalWindowStatus } from '../src/utils/cemacSchedule';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SINGLE_TX_FCFA = 10_000_000;
const PHONE_REGEX = /^[+0-9 ]{6,24}$/;
const VALID_OPERATORS: MobileOperatorId[] = ['orange', 'mtn', 'airtel', 'moov'];

export class FinancialActionError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'FinancialActionError';
    this.status = status;
    this.code = code;
  }
}

export function isFirestoreIamUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown };
  const code = rec.code;
  if (
    code === 7 ||
    code === 16 ||
    code === 14 ||
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    code === 'unauthenticated' ||
    code === 'UNAUTHENTICATED' ||
    code === 'unavailable' ||
    code === 'UNAVAILABLE'
  ) {
    return true;
  }
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('Missing or insufficient permissions')
  );
}

function sanitizeSingleLine(value: string, maxLen: number): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function validateSafeAmount(rawAmount: unknown, minAmount: number, label: string): number {
  const cleanAmount = Math.round(Number(rawAmount));
  if (!Number.isSafeInteger(cleanAmount) || cleanAmount < minAmount || cleanAmount > MAX_SINGLE_TX_FCFA) {
    throw new FinancialActionError(
      400,
      'invalid_amount',
      `${label} invalide : le montant doit être compris entre ${minAmount.toLocaleString('fr-FR')} et ${MAX_SINGLE_TX_FCFA.toLocaleString('fr-FR')} FCFA.`
    );
  }
  return cleanAmount;
}

function validateOperator(rawOperator: unknown): MobileOperatorId {
  const op = String(rawOperator || '').trim().toLowerCase() as MobileOperatorId;
  if (!VALID_OPERATORS.includes(op)) {
    throw new FinancialActionError(400, 'invalid_operator', 'Opérateur Mobile Money non reconnu.');
  }
  return op;
}

function validatePhone(rawPhone: unknown): string {
  const cleanPhone = sanitizeSingleLine(String(rawPhone || ''), 24);
  if (!PHONE_REGEX.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 8) {
    throw new FinancialActionError(
      400,
      'invalid_phone',
      'Numéro Mobile Money invalide (8 chiffres minimum requis).'
    );
  }
  return cleanPhone;
}

function toMillisSafe(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    const secs =
      typeof maybeTs.seconds === 'number'
        ? maybeTs.seconds
        : typeof maybeTs._seconds === 'number'
          ? maybeTs._seconds
          : NaN;
    if (Number.isFinite(secs)) return secs * 1000;
  }
  return 0;
}

function assertDb(db: Firestore | null): Firestore {
  if (!db) {
    throw new FinancialActionError(
      503,
      'admin_firestore_unavailable',
      'Base de données serveur indisponible pour cette opération.'
    );
  }
  return db;
}

export function getPublicProductCatalog() {
  return INVESTMENT_PLANS.map((p) => ({
    id: p.id,
    name: p.name,
    sector: p.sector,
    amount: p.amount,
    dailyGain: p.dailyGain,
    durationDays: p.durationDays,
    totalReturn: p.totalReturn,
    dailyRatePercent: p.dailyRatePercent,
    tagline: p.tagline,
    riskLabel: p.riskLabel,
    audience: p.audience,
    imageUrl: p.imageUrl,
  }));
}

interface ResolvedServerProduct {
  id: string;
  name: string;
  sector: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
  totalReturn: number;
  dailyRatePercent: number;
  tagline: string;
  riskLabel: string;
  audience: string;
  imageUrl: string;
  active: boolean;
}

const SERVER_PRODUCT_ID_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;

function parseFirestoreProductOverride(
  id: string,
  data: Record<string, unknown>
): ResolvedServerProduct | null {
  if (!SERVER_PRODUCT_ID_RE.test(id)) return null;
  const builtin = INVESTMENT_PLANS.find((p) => p.id === id);
  const amount = Math.round(Number(data.amount ?? builtin?.amount ?? 0));
  const dailyGain = Math.round(Number(data.dailyGain ?? builtin?.dailyGain ?? 0));
  const durationDays = Math.round(Number(data.durationDays ?? builtin?.durationDays ?? 0));
  const totalReturn = dailyGain * durationDays;
  if (
    !Number.isSafeInteger(amount) || amount < 1000 || amount > 10_000_000 ||
    !Number.isSafeInteger(dailyGain) || dailyGain < 10 || dailyGain > 1_000_000 ||
    !Number.isSafeInteger(durationDays) || durationDays < 30 || durationDays > 365 ||
    totalReturn <= amount || totalReturn > amount * 4
  ) {
    return null;
  }
  const active = data.active !== undefined ? Boolean(data.active) : true;
  return {
    id,
    name: String(data.name || builtin?.name || id).slice(0, 48),
    sector: String(data.sector || builtin?.sector || 'Diversifié').slice(0, 80),
    amount,
    dailyGain,
    durationDays,
    totalReturn,
    dailyRatePercent:
      typeof data.dailyRatePercent === 'number' && Number.isFinite(data.dailyRatePercent)
        ? data.dailyRatePercent
        : Math.round((dailyGain / amount) * 10000) / 100,
    tagline: String(data.tagline || builtin?.tagline || '').slice(0, 140),
    riskLabel: String(data.riskLabel || builtin?.riskLabel || 'Modéré').slice(0, 40),
    audience: String(data.audience || builtin?.audience || 'Investisseurs').slice(0, 60),
    imageUrl: String(data.imageUrl || builtin?.imageUrl || INVESTMENT_PLANS[0].imageUrl).slice(0, 260),
    active,
  };
}

export async function getLivePublicProductCatalog(dbInput: Firestore | null) {
  const base = getPublicProductCatalog();
  if (!dbInput) return base;
  try {
    const snap = await dbInput.collection('investmentProducts').limit(50).get();
    const byId = new Map<string, ResolvedServerProduct>(
      base.map((p) => [p.id, { ...p, active: true }])
    );
    for (const d of snap.docs) {
      const parsed = parseFirestoreProductOverride(d.id, (d.data() || {}) as Record<string, unknown>);
      if (!parsed) continue;
      byId.set(parsed.id, parsed);
    }
    return Array.from(byId.values())
      .filter((p) => p.active)
      .sort((a, b) => a.amount - b.amount)
      .map(({ active: _active, ...rest }) => rest);
  } catch {
    return base;
  }
}

async function resolveServerProduct(
  db: Firestore,
  planId: string
): Promise<ResolvedServerProduct | null> {
  if (!SERVER_PRODUCT_ID_RE.test(planId)) return null;
  const builtin = INVESTMENT_PLANS.find((p) => p.id === planId);
  try {
    const overrideSnap = await db.collection('investmentProducts').doc(planId).get();
    if (overrideSnap.exists) {
      return parseFirestoreProductOverride(
        planId,
        (overrideSnap.data() || {}) as Record<string, unknown>
      );
    }
  } catch {
    // Fall back to official builtin definition if override doc cannot be read
  }
  if (!builtin) return null;
  return { ...builtin, active: true };
}

export async function executeSubscribeToPlan(
  dbInput: Firestore | null,
  params: { uid: string; planId: string; displayName?: string },
  nowMs: number = Date.now()
): Promise<{
  reference: string;
  investmentId: string;
  planName: string;
  amount: number;
  dailyGain: number;
  durationDays: number;
}> {
  const db = assertDb(dbInput);
  const planId = String(params.planId || '').trim().toLowerCase();
  const plan = await resolveServerProduct(db, planId);
  if (!plan || !plan.active) {
    throw new FinancialActionError(
      404,
      'plan_not_found',
      'Produit d’investissement indisponible ou retiré du catalogue officiel.'
    );
  }

  const invId = `${params.uid}_${plan.id}`;
  const userRef = db.collection('users').doc(params.uid);
  const invRef = db.collection('investments').doc(invId);
  const txRef = db.collection('transactions').doc();
  const refCode = generateReference('PACK');
  const nowTs = Timestamp.fromMillis(nowMs);
  const nextCreditTs = Timestamp.fromMillis(nowMs + DAY_MS);

  await db.runTransaction(async (tx) => {
    const [userSnap, existingInvSnap] = await Promise.all([tx.get(userRef), tx.get(invRef)]);

    if (!userSnap.exists) {
      throw new FinancialActionError(404, 'profile_not_found', 'Profil investisseur introuvable.');
    }
    if (existingInvSnap.exists) {
      throw new FinancialActionError(
        409,
        'already_subscribed',
        `Vous avez déjà souscrit à la formule ${plan.name} (limite : 1 souscription par palier).`
      );
    }

    const userData = (userSnap.data() || {}) as Record<string, unknown>;
    const currentDepositBal = getDepositBalance({
      depositBalance: typeof userData.depositBalance === 'number' ? userData.depositBalance : 0,
    });

    if (!Number.isFinite(currentDepositBal) || currentDepositBal < plan.amount) {
      throw new FinancialActionError(
        400,
        'insufficient_deposit',
        `Portefeuille Dépôt insuffisant (${currentDepositBal.toLocaleString('fr-FR')} FCFA). Les gains du Portefeuille Retrait ne peuvent pas être réinvestis : soumettez un nouveau dépôt vérifié d'au moins ${plan.amount.toLocaleString('fr-FR')} FCFA.`
      );
    }

    const nextDepositBal = currentDepositBal - plan.amount;
    const currentWithdrawBal = getWithdrawBalance({
      withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
      balance: Number(userData.balance ?? 0),
    });

    const directSponsorUid = userData.referredByUid ? String(userData.referredByUid) : '';
    let shouldCreateReferral = false;
    let referralRef: FirebaseFirestore.DocumentReference | null = null;
    if (directSponsorUid && directSponsorUid !== params.uid) {
      referralRef = db.collection('referrals').doc(`${directSponsorUid}_${params.uid}`);
      const existingRefSnap = await tx.get(referralRef);
      shouldCreateReferral = !existingRefSnap.exists;
    }

    tx.update(userRef, {
      depositBalance: nextDepositBal,
      withdrawBalance: currentWithdrawBal,
      balance: currentWithdrawBal,
      totalInvested: Number(userData.totalInvested ?? 0) + plan.amount,
      hasActiveInvestment: true,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(invRef, {
      userId: params.uid,
      planId: plan.id,
      planName: plan.name.slice(0, 40),
      sector: plan.sector.slice(0, 80),
      amount: plan.amount,
      dailyGain: plan.dailyGain,
      durationDays: plan.durationDays,
      daysCredited: 0,
      totalReturnExpected: plan.totalReturn,
      status: 'active',
      startedAt: nowTs,
      lastCreditedAt: nowTs,
      nextCreditAt: nextCreditTs,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(txRef, {
      userId: params.uid,
      type: 'investment',
      amountGross: plan.amount,
      feeAmount: 0,
      amountNet: plan.amount,
      reference: refCode,
      status: 'completed',
      description: `Souscription ${plan.name} (${plan.durationDays} j) · Portefeuille Dépôt`.slice(0, 200),
      createdAt: FieldValue.serverTimestamp(),
    });

    if (shouldCreateReferral && referralRef) {
      tx.set(referralRef, {
        sponsorUid: directSponsorUid,
        referredUid: params.uid,
        referredName: sanitizeSingleLine(
          String(userData.displayName ?? params.displayName ?? 'Filleul'),
          80
        ),
        level: 1,
        ratePercent: 0,
        investmentAmount: plan.amount,
        bonusAmount: REFERRAL_PER_INVESTOR_BONUS_FCFA,
        planName: plan.name.slice(0, 40),
        claimed: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  return {
    reference: refCode,
    investmentId: invId,
    planName: plan.name,
    amount: plan.amount,
    dailyGain: plan.dailyGain,
    durationDays: plan.durationDays,
  };
}

export async function executeWithdrawalRequest(
  dbInput: Firestore | null,
  params: {
    uid: string;
    amount: unknown;
    operator: unknown;
    phoneNumber: unknown;
  },
  nowMs: number = Date.now()
): Promise<{
  reference: string;
  feeAmount: number;
  amountNet: number;
  payoutWindow: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day';
  scheduledLabel: string;
}> {
  const db = assertDb(dbInput);
  const cleanAmount = validateSafeAmount(params.amount, MIN_WITHDRAWAL_FCFA, 'Retrait');
  const cleanOp = validateOperator(params.operator);
  const cleanPhone = validatePhone(params.phoneNumber);

  // Authoritative holiday list loaded server-side
  const validHolidayCodes = new Set(['ALL', 'CM', 'GA', 'CG', 'TD', 'CF', 'GQ']);
  const holidaySnap = await db.collection('platformHolidays').limit(50).get();
  const customHolidays: PlatformHoliday[] = holidaySnap.docs.map((d) => {
    const data = (d.data() || {}) as Record<string, unknown>;
    const rawCode = String(data.countryCode || 'ALL').toUpperCase();
    const countryCode = (
      validHolidayCodes.has(rawCode) ? rawCode : 'ALL'
    ) as CemacCountryCode | 'ALL';
    return {
      id: d.id,
      dateKey: String(data.dateKey || ''),
      name: String(data.name || ''),
      countryCode,
      recurring: Boolean(data.recurring),
      createdBy: String(data.createdBy || ''),
      createdAtMs: Number(data.createdAtMs || 0),
    };
  });

  const feeAmount = Math.round(cleanAmount * WITHDRAWAL_FEE_RATE);
  const amountNet = cleanAmount - feeAmount;
  const refCode = generateReference('RET');
  const opLabel = MOBILE_OPERATORS[cleanOp].name;
  const userRef = db.collection('users').doc(params.uid);
  const txRef = db.collection('transactions').doc();

  let payoutWindow: 'immediate_1_2h' | 'queued_monday_08h' | 'queued_next_business_day' =
    'immediate_1_2h';
  let scheduledLabel = 'Traitement estimé : 1h à 2h';

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new FinancialActionError(404, 'profile_not_found', 'Profil investisseur introuvable.');
    }
    const userData = (userSnap.data() || {}) as Record<string, unknown>;
    const countryCode = String(userData.countryCode || 'CM');

    const windowStatus = getWithdrawalWindowStatus(nowMs, countryCode, customHolidays);
    if (!windowStatus.canSubmitRequest) {
      throw new FinancialActionError(400, 'closed_holiday', windowStatus.shortReason);
    }

    payoutWindow =
      windowStatus.mode === 'open'
        ? 'immediate_1_2h'
        : windowStatus.mode === 'queued_weekend'
          ? 'queued_monday_08h'
          : 'queued_next_business_day';
    scheduledLabel =
      windowStatus.mode === 'open'
        ? 'Traitement estimé : 1h à 2h'
        : `En file d’attente pour ${windowStatus.nextOpeningLabel}`;

    const currentWithdrawBal = getWithdrawBalance({
      withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
      balance: Number(userData.balance ?? 0),
    });
    if (!Number.isFinite(currentWithdrawBal) || currentWithdrawBal < cleanAmount) {
      throw new FinancialActionError(
        400,
        'insufficient_withdraw_balance',
        'Solde du Portefeuille Retrait insuffisant pour cette opération.'
      );
    }

    const nextWithdrawBal = currentWithdrawBal - cleanAmount;
    tx.update(userRef, {
      withdrawBalance: nextWithdrawBal,
      balance: nextWithdrawBal,
      totalWithdrawn: Number(userData.totalWithdrawn ?? 0) + amountNet,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(txRef, {
      userId: params.uid,
      type: 'withdrawal',
      amountGross: cleanAmount,
      feeAmount,
      amountNet,
      operator: opLabel.slice(0, 32),
      phoneNumber: cleanPhone,
      reference: refCode,
      status: windowStatus.mode === 'open' ? 'completed' : 'pending',
      payoutWindow,
      scheduledForMs: windowStatus.nextOpeningUtcMs,
      scheduledLabel,
      description: `Retrait ${opLabel} · ${scheduledLabel} (frais 15% déduits)`.slice(0, 200),
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { reference: refCode, feeAmount, amountNet, payoutWindow, scheduledLabel };
}

export async function executeSyncDailyGains(
  dbInput: Firestore | null,
  params: { uid: string },
  nowMs: number = Date.now()
): Promise<{
  creditedGains: number;
  creditedDays: number;
  claimedBonuses: number;
  unlockedMilestones: number[];
}> {
  const db = assertDb(dbInput);
  const userRef = db.collection('users').doc(params.uid);

  let creditedGains = 0;
  let creditedDays = 0;
  let claimedBonuses = 0;
  let effectiveInvestedRefs = 0;
  const unlockedMilestones: number[] = [];

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new FinancialActionError(404, 'profile_not_found', 'Profil investisseur introuvable.');
    }

    const invQuery = db
      .collection('investments')
      .where('userId', '==', params.uid)
      .where('status', '==', 'active')
      .limit(50);
    const refQuery = db
      .collection('referrals')
      .where('sponsorUid', '==', params.uid)
      .where('claimed', '==', false)
      .limit(50);

    const [invSnap, refSnap] = await Promise.all([tx.get(invQuery), tx.get(refQuery)]);

    const userData = (userSnap.data() || {}) as Record<string, unknown>;
    const currentWithdrawBal = getWithdrawBalance({
      withdrawBalance: typeof userData.withdrawBalance === 'number' ? userData.withdrawBalance : undefined,
      balance: Number(userData.balance ?? 0),
    });
    const currentInvestedRefs = Number(userData.investedReferralsCount ?? 0);
    let newlyInvestedCount = 0;
    let hasMutations = false;

    for (const d of invSnap.docs) {
      const data = (d.data() || {}) as Record<string, unknown>;
      const durationDays = Number(data.durationDays ?? 0);
      const daysCredited = Number(data.daysCredited ?? 0);
      const dailyGain = Number(data.dailyGain ?? 0);
      const remainingDays = durationDays - daysCredited;
      if (remainingDays <= 0 || dailyGain <= 0) continue;

      const startedAtMs = toMillisSafe(data.startedAt);
      const lastCreditedAtMs = toMillisSafe(data.lastCreditedAt) || startedAtMs;
      if (lastCreditedAtMs <= 0) continue;

      const elapsedMs = nowMs - lastCreditedAtMs;
      if (elapsedMs < DAY_MS) continue;

      const elapsedCycles = Math.floor(elapsedMs / DAY_MS);
      const daysToCredit = Math.min(elapsedCycles, remainingDays);
      if (daysToCredit < 1) continue;

      hasMutations = true;
      const gainAmount = daysToCredit * dailyGain;
      const newDaysCredited = daysCredited + daysToCredit;
      const isCompleted = newDaysCredited >= durationDays;
      const newLastCreditedMs = Math.min(nowMs, lastCreditedAtMs + daysToCredit * DAY_MS);
      const newNextCreditMs = newLastCreditedMs + DAY_MS;

      creditedGains += gainAmount;
      creditedDays += daysToCredit;

      tx.update(d.ref, {
        daysCredited: newDaysCredited,
        status: isCompleted ? 'completed' : 'active',
        lastCreditedAt: Timestamp.fromMillis(newLastCreditedMs),
        nextCreditAt: Timestamp.fromMillis(newNextCreditMs),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.collection('transactions').doc(), {
        userId: params.uid,
        type: 'daily_gain',
        amountGross: gainAmount,
        feeAmount: 0,
        amountNet: gainAmount,
        reference: generateReference('GAIN'),
        status: 'completed',
        description: `Gain journalier ${String(data.planName || 'Pack')} (+${daysToCredit} j) · Portefeuille Retrait`.slice(0, 200),
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    for (const d of refSnap.docs) {
      const data = (d.data() || {}) as Record<string, unknown>;
      const bonusAmount = Number(data.bonusAmount ?? 0);
      if (bonusAmount !== REFERRAL_PER_INVESTOR_BONUS_FCFA) continue;

      hasMutations = true;
      claimedBonuses += bonusAmount;
      newlyInvestedCount += 1;

      tx.update(d.ref, {
        claimed: true,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.collection('transactions').doc(), {
        userId: params.uid,
        type: 'referral_bonus',
        amountGross: bonusAmount,
        feeAmount: 0,
        amountNet: bonusAmount,
        reference: generateReference('PAR'),
        status: 'completed',
        description: `Prime filleul investi (50 FCFA) · ${sanitizeSingleLine(String(data.referredName || 'Filleul'), 40)}`.slice(0, 200),
        relatedLevel: 1,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    effectiveInvestedRefs = currentInvestedRefs + newlyInvestedCount;

    if (hasMutations) {
      const nextWithdrawBal = currentWithdrawBal + creditedGains + claimedBonuses;
      const updates: Record<string, unknown> = {
        withdrawBalance: nextWithdrawBal,
        balance: nextWithdrawBal,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (creditedGains > 0) {
        updates.totalEarned = Number(userData.totalEarned ?? 0) + creditedGains;
      }
      if (claimedBonuses > 0) {
        updates.totalReferralEarned = Number(userData.totalReferralEarned ?? 0) + claimedBonuses;
      }
      if (newlyInvestedCount > 0) {
        updates.investedReferralsCount = effectiveInvestedRefs;
        if (effectiveInvestedRefs >= AMBASSADOR_UNLOCK_QUOTA) {
          updates.isAmbassador = true;
        }
      }
      tx.update(userRef, updates);
    }
  });

  // Atomic one-time milestone rewards (5 / 10 / 100 invested referrals)
  for (const tierMeta of REFERRAL_QUOTA_TIERS) {
    if (effectiveInvestedRefs < tierMeta.tier) continue;
    const milestoneId = `${params.uid}_tier_${tierMeta.tier}`;
    const mRef = db.collection('referralMilestones').doc(milestoneId);

    const unlocked = await db.runTransaction(async (tx) => {
      const [freshUserSnap, freshMSnap] = await Promise.all([tx.get(userRef), tx.get(mRef)]);
      if (!freshUserSnap.exists || freshMSnap.exists) return false;
      const freshData = (freshUserSnap.data() || {}) as Record<string, unknown>;
      const freshRefs = Number(freshData.investedReferralsCount ?? 0);
      if (freshRefs < tierMeta.tier) return false;

      const freshWithdrawBal = getWithdrawBalance({
        withdrawBalance: typeof freshData.withdrawBalance === 'number' ? freshData.withdrawBalance : undefined,
        balance: Number(freshData.balance ?? 0),
      });
      const nextW = freshWithdrawBal + tierMeta.bonusAmount;

      tx.set(mRef, {
        userId: params.uid,
        tier: tierMeta.tier,
        bonusAmount: tierMeta.bonusAmount,
        unlocksAmbassador: tierMeta.unlocksAmbassador,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        withdrawBalance: nextW,
        balance: nextW,
        totalReferralEarned: Number(freshData.totalReferralEarned ?? 0) + tierMeta.bonusAmount,
        ...(tierMeta.unlocksAmbassador ? { isAmbassador: true } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.collection('transactions').doc(), {
        userId: params.uid,
        type: 'referral_bonus',
        amountGross: tierMeta.bonusAmount,
        feeAmount: 0,
        amountNet: tierMeta.bonusAmount,
        reference: generateReference(`PAL${tierMeta.tier}`),
        status: 'completed',
        description: `Prime quota Niveau ${tierMeta.level} (${tierMeta.tier} filleuls investis)`.slice(0, 200),
        relatedLevel: tierMeta.level,
        createdAt: FieldValue.serverTimestamp(),
      });

      return true;
    });

    if (unlocked) {
      claimedBonuses += tierMeta.bonusAmount;
      unlockedMilestones.push(tierMeta.tier);
    }
  }

  return { creditedGains, creditedDays, claimedBonuses, unlockedMilestones };
}
