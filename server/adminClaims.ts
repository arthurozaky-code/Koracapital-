import type { Auth } from 'firebase-admin/auth';

export const BOOTSTRAP_FOUNDER_EMAIL = 'zakylarson6@gmail.com';

export function hasAdminPrivilege(user?: {
  email?: string;
  emailVerified?: boolean;
  isAdminClaim?: boolean;
}): boolean {
  if (!user) return false;
  if (user.isAdminClaim === true) return true;
  const email = (user.email || '').toLowerCase();
  return Boolean(user.emailVerified && email === BOOTSTRAP_FOUNDER_EMAIL);
}

export function isAuthIamUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    code === 'auth/insufficient-permission' ||
    code === '7' ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('INSUFFICIENT_PERMISSION') ||
    msg.includes('Could not load the default credentials')
  );
}

export async function grantAdminCustomClaim(
  adminAuth: Pick<Auth, 'getUser' | 'setCustomUserClaims'>,
  targetUid: string,
  grant: boolean
): Promise<{ uid: string; admin: boolean }> {
  const userRecord = await adminAuth.getUser(targetUid);
  const existingClaims = (userRecord.customClaims || {}) as Record<string, unknown>;
  const nextClaims = { ...existingClaims };
  if (grant) {
    nextClaims.admin = true;
  } else {
    delete nextClaims.admin;
  }
  await adminAuth.setCustomUserClaims(targetUid, nextClaims);
  return { uid: targetUid, admin: grant };
}
