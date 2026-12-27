// Strictly enforced identity check mirroring firestore.rules & server middleware.
// Never add fallback or test emails here.
export const LARSON_ADMIN_EMAIL = 'zakylarson6@gmail.com';

export function isLarsonAdmin(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  if (!email || emailVerified !== true) return false;
  return email.trim().toLowerCase() === LARSON_ADMIN_EMAIL;
}

export function maskDisplayNameForCommunity(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Membre Kora';
  if (parts.length === 1) {
    const first = parts[0].slice(0, 12);
    return `${first.charAt(0).toUpperCase()}${first.slice(1)}`;
  }
  const initial = parts[0].charAt(0).toUpperCase();
  const last = parts[parts.length - 1].slice(0, 20);
  return `${initial}. ${last}`;
}

export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim();
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const prefix = clean.startsWith('+') ? clean.slice(0, 4) : '';
  const tail = digits.slice(-2);
  return `${prefix ? `${prefix} ` : ''}•••• •• ${tail}`;
}
