import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { tryUploadProofToStorage } from './proofStorageService';
import {
  CemacCountryCode,
  CommunityProofKind,
  CommunityReportReason,
  FinancialTransaction,
  InvestmentContract,
  MobileOperatorId,
  ProofAiAudit,
  PublicVerifiedProof,
  UserProfile,
} from '../types/kora';
import { maskDisplayNameForCommunity, maskPhoneNumber } from '../utils/authRoles';
import { checkActionVelocity, logSecurityEventSilently } from './antiCheatService';
import { makeSecureId } from '../utils/cryptoRandom';
import { apiUrl } from '../utils/apiUrl';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_CHARS = 440_000;

export interface PreparedProofImage {
  dataUrl: string;
  sha256: string;
  sizeBytes: number;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function prepareCommunityProofImage(file: File): Promise<PreparedProofImage> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Format non accepté. Utilisez une image JPG, PNG ou WebP.');
  }
  if (file.size > MAX_ORIGINAL_FILE_BYTES) {
    throw new Error('Fichier trop volumineux (10 Mo maximum avant optimisation).');
  }

  const originalBuffer = await file.arrayBuffer();
  const sha256 = await computeSha256Hex(originalBuffer);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
      el.src = objectUrl;
    });

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Traitement image indisponible dans ce navigateur.');
    }

    // Re-encoding strips EXIF/GPS metadata for stronger user privacy
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = '';
    for (const quality of [0.8, 0.65, 0.5, 0.38]) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      if (candidate.length <= MAX_DATA_URL_CHARS) {
        dataUrl = candidate;
        break;
      }
    }

    if (!dataUrl || dataUrl.length > MAX_DATA_URL_CHARS) {
      throw new Error('La capture reste trop lourde après compression. Essayez une image plus compacte.');
    }

    return {
      dataUrl,
      sha256,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Calls the server-side Gemini multimodal proxy to pre-analyze a screenshot.
 * Returns null honestly if unavailable — never fabricates a verdict.
 */
export async function requestAiProofPreAudit(params: {
  imageDataUrl: string;
  expectedAmount: number;
  expectedReference: string;
  proofKind: CommunityProofKind;
  planName?: string;
}): Promise<{ audit?: ProofAiAudit; warning?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { warning: 'Session non authentifiée pour la pré-analyse IA.' };
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch(apiUrl('/api/assistant/audit-proof'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });

    const json = (await res.json()) as { audit?: ProofAiAudit; error?: string };
    if (!res.ok || !json.audit) {
      return { warning: json.error || 'Pré-analyse IA indisponible — revue manuelle requise.' };
    }
    return { audit: json.audit };
  } catch {
    return { warning: 'Pré-analyse IA indisponible — revue manuelle requise.' };
  }
}

export async function submitCommunityProof(params: {
  profile: UserProfile;
  withdrawalTx?: FinancialTransaction;
  investmentContract?: InvestmentContract;
  proofKind: CommunityProofKind;
  preparedImage: PreparedProofImage;
  caption: string;
  testimonialQuote?: string;
  runAiPreAudit?: boolean;
}): Promise<{ proofId: string; aiWarning?: string }> {
  const {
    profile,
    withdrawalTx,
    investmentContract,
    proofKind,
    preparedImage,
    caption,
    testimonialQuote,
    runAiPreAudit = true,
  } = params;

  if (!checkActionVelocity(`proof_${profile.uid}`, 4, 60_000)) {
    await logSecurityEventSilently({
      userId: profile.uid,
      userDisplayName: profile.displayName,
      eventType: 'velocity_alert',
      severity: 'medium',
      summary: `Tentative d'envoi répété de captures communautaires (>4/min).`,
    });
    throw new Error('Trop de soumissions rapprochées. Veuillez patienter une minute.');
  }

  let reference = '';
  let amountNet = 0;
  let transactionId = '';
  let operator: MobileOperatorId = profile.preferredOperator;
  let phone = profile.phoneNumber;
  let contractId: string | undefined;
  let planName: string | undefined;

  if (proofKind === 'withdrawal') {
    if (!withdrawalTx || withdrawalTx.type !== 'withdrawal' || withdrawalTx.userId !== profile.uid) {
      throw new Error('Sélectionnez une transaction de retrait valide.');
    }
    reference = withdrawalTx.reference;
    amountNet = withdrawalTx.amountNet;
    transactionId = withdrawalTx.id;
    phone = withdrawalTx.phoneNumber || profile.phoneNumber;
    const opRaw = (withdrawalTx.operator || profile.preferredOperator).toLowerCase();
    operator =
      opRaw === 'mtn' || opRaw === 'airtel' || opRaw === 'moov' ? opRaw : 'orange';
  } else {
    if (!investmentContract || investmentContract.userId !== profile.uid) {
      throw new Error('Sélectionnez un contrat d’investissement valide.');
    }
    contractId = investmentContract.id;
    planName = investmentContract.planName.slice(0, 60);
    transactionId = investmentContract.id.replace(/[^a-zA-Z0-9_-]/g, '');
    reference = `INV-${investmentContract.planId.toUpperCase()}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    amountNet = investmentContract.amount;
  }

  // Anti-duplicate / anti-theft check via SHA-256 fingerprint lock
  const hashRef = doc(db, 'communityProofHashes', preparedImage.sha256);
  const existingHash = await getDoc(hashRef);
  if (existingHash.exists()) {
    await logSecurityEventSilently({
      userId: profile.uid,
      userDisplayName: profile.displayName,
      eventType: 'duplicate_proof',
      severity: 'high',
      summary: `Capture dupliquée ou déjà publiée détectée (${proofKind}, réf. ${reference}).`,
    });
    throw new Error(
      'Cette image a déjà été soumise sur KoraCapital. Veuillez importer une capture originale.'
    );
  }

  let aiAudit: ProofAiAudit | undefined;
  let aiWarning: string | undefined;

  if (runAiPreAudit && proofKind === 'investment') {
    const res = await requestAiProofPreAudit({
      imageDataUrl: preparedImage.dataUrl,
      expectedAmount: amountNet,
      expectedReference: reference,
      proofKind,
      planName,
    });
    aiAudit = res.audit;
    aiWarning = res.warning;
  }

  const proofId = makeSecureId('PRF', 6);

  const cleanCaption = caption.trim().slice(0, 240);
  const cleanQuote = (testimonialQuote || '').replace(/\s+/g, ' ').trim().slice(0, 220);

  const uploadedAsset = await tryUploadProofToStorage({
    uid: profile.uid,
    sha256: preparedImage.sha256,
    dataUrl: preparedImage.dataUrl,
  });

  const proofPayload: Record<string, unknown> = {
    userId: profile.uid,
    displayNameShort: maskDisplayNameForCommunity(profile.displayName),
    countryCode: profile.countryCode,
    operator,
    maskedPhone: maskPhoneNumber(phone),
    proofKind,
    transactionId,
    reference,
    amountNet,
    imageDataUrl: uploadedAsset ? uploadedAsset.url : preparedImage.dataUrl,
    imageSha256: preparedImage.sha256,
    status: 'pending_review',
    reportCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (contractId) proofPayload.contractId = contractId;
  if (planName) proofPayload.planName = planName;
  if (cleanCaption) proofPayload.caption = cleanCaption;
  if (cleanQuote) proofPayload.testimonialQuote = cleanQuote;
  if (aiAudit) proofPayload.aiAudit = aiAudit;

  const batch = writeBatch(db);
  batch.set(doc(db, 'communityProofs', proofId), proofPayload);
  batch.set(hashRef, {
    proofId,
    userId: profile.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { proofId, aiWarning };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityProofs/${proofId}`);
  }
}

export async function reportCommunityProof(params: {
  proofId: string;
  reporterUid: string;
  reporterName: string;
  reason: CommunityReportReason;
  details: string;
}): Promise<void> {
  const { proofId, reporterUid, reporterName, reason, details } = params;

  if (!checkActionVelocity(`report_${reporterUid}`, 6, 60_000)) {
    throw new Error('Trop de signalements envoyés. Patientez quelques instants.');
  }

  const reportId = `${proofId}_${reporterUid}`;
  const reportRef = doc(db, 'communityReports', reportId);
  const existing = await getDoc(reportRef);
  if (existing.exists()) {
    throw new Error('Vous avez déjà signalé cette publication.');
  }

  const cleanDetails = details.trim().slice(0, 400);

  const batch = writeBatch(db);
  batch.set(reportRef, {
    proofId,
    reporterUid,
    reason,
    ...(cleanDetails ? { details: cleanDetails } : {}),
    status: 'open',
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'communityProofs', proofId), {
    reportCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityReports/${reportId}`);
  }

  await logSecurityEventSilently({
    userId: reporterUid,
    userDisplayName: reporterName,
    eventType: 'community_report',
    severity: 'medium',
    summary: `Signalement communautaire (${reason}) sur la preuve ${proofId}.`,
  });
}

// =========================================================================
// COMMUNITY TEXT DISCUSSIONS (direct publish after automated safety check)
// =========================================================================
const URL_PATTERN = /(https?:\/\/|www\.|t\.me\/|wa\.me\/|bit\.ly\/|\b[a-z0-9-]+\.(com|net|org|io|me|fr|cm|ga|cg|td|cf|gq|xyz|top|ru)\b)/i;
const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_PATTERN = /(?:\+?\d[\d\s\-().]{7,}\d)/;
const HTML_TAG_PATTERN = /[<>]/;
const UNSAFE_TERMS_PATTERN = /\b(doublez votre argent|garanti a 100%|investissement miracle|crypto gratuit|envoyez vos fonds|mot de passe|code otp|pin secret|arnaque|scam|putain|merde|connard|salope|encul[eé])\b/i;

export function validateCommunityPostContent(raw: string): {
  valid: boolean;
  cleaned: string;
  reason?: string;
} {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 5) {
    return {
      valid: false,
      cleaned,
      reason: 'Votre message doit contenir au moins 5 caractères.',
    };
  }
  if (cleaned.length > 800) {
    return {
      valid: false,
      cleaned,
      reason: 'Votre message ne peut pas dépasser 800 caractères.',
    };
  }
  if (HTML_TAG_PATTERN.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      reason: 'Les balises ou caractères spéciaux (< >) ne sont pas autorisés.',
    };
  }
  if (URL_PATTERN.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      reason: 'Les liens externes sont bloqués automatiquement pour protéger les membres contre le phishing.',
    };
  }
  if (EMAIL_PATTERN.test(cleaned) || PHONE_PATTERN.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      reason: 'Pour votre confidentialité, ne publiez ni adresse e-mail ni numéro de téléphone.',
    };
  }
  if (UNSAFE_TERMS_PATTERN.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      reason: 'Votre message contient des termes bloqués par notre filtre de sécurité automatique.',
    };
  }
  return { valid: true, cleaned };
}

export async function createCommunityPost(params: {
  profile: UserProfile;
  category: 'discussion' | 'experience' | 'question' | 'conseil';
  content: string;
}): Promise<string> {
  const { profile, category, content } = params;
  const check = validateCommunityPostContent(content);
  if (!check.valid) {
    throw new Error(check.reason || 'Message refusé par le contrôle de sécurité.');
  }

  if (!checkActionVelocity(`post_${profile.uid}`, 6, 60_000)) {
    throw new Error('Vous publiez trop vite. Patientez quelques instants avant de renvoyer un message.');
  }

  const postId = makeSecureId('MSG', 6);

  const batch = writeBatch(db);
  batch.set(doc(db, 'communityPosts', postId), {
    authorUid: profile.uid,
    authorDisplayName: maskDisplayNameForCommunity(profile.displayName),
    countryCode: profile.countryCode,
    category,
    content: check.cleaned,
    status: 'published',
    reportCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityPosts/${postId}`);
  }
}

export async function reportCommunityPost(params: {
  postId: string;
  reporterUid: string;
  reporterName: string;
}): Promise<void> {
  const { postId, reporterUid, reporterName } = params;
  if (!checkActionVelocity(`report_post_${reporterUid}`, 6, 60_000)) {
    throw new Error('Trop de signalements envoyés. Patientez quelques instants.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'communityPosts', postId), {
    reportCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${postId}`);
  }
  await logSecurityEventSilently({
    userId: reporterUid,
    userDisplayName: reporterName,
    eventType: 'community_report',
    severity: 'low',
    summary: `Signalement d'un message communautaire (${postId}).`,
  });
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'communityPosts', postId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communityPosts/${postId}`);
  }
}

/**
 * Fetches anonymized approved proofs & testimonials readable by unauthenticated guests.
 * Strictly zero PII or raw screenshots are stored in `publicVerifiedProofs`.
 */
export async function fetchPublicVerifiedProofs(maxCount = 24): Promise<PublicVerifiedProof[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(maxCount)), 60);
  const q = query(
    collection(db, 'publicVerifiedProofs'),
    orderBy('updatedAt', 'desc'),
    limit(safeLimit)
  );
  const snap = await getDocs(q);
  const results: PublicVerifiedProof[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data();
    const createdAtMs =
      d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
    const updatedAtMs =
      d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : createdAtMs;
    const proofKind: CommunityProofKind =
      d.proofKind === 'investment' ? 'investment' : 'withdrawal';
    const amountNet = Number(d.amountNet || 0);
    if (!Number.isFinite(amountNet) || amountNet < 1700) return;

    results.push({
      id: docSnap.id,
      displayNameShort: String(d.displayNameShort || 'Membre'),
      countryCode: String(d.countryCode || 'CM') as CemacCountryCode,
      operator: (d.operator === 'mtn' || d.operator === 'airtel' || d.operator === 'moov'
        ? d.operator
        : 'orange') as MobileOperatorId,
      maskedPhone: String(d.maskedPhone || '****'),
      proofKind,
      amountNet,
      planName: typeof d.planName === 'string' && d.planName.trim() ? d.planName.trim() : undefined,
      testimonialQuote:
        typeof d.testimonialQuote === 'string' && d.testimonialQuote.trim()
          ? d.testimonialQuote.trim()
          : undefined,
      createdAtMs,
      updatedAtMs,
    });
  });
  return results;
}


