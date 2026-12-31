export function normalizeAndroidCertificateFingerprint(raw: string): string | null {
  const compact = raw.trim().replace(/:/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(compact)) {
    return null;
  }
  return compact.replace(/(.{2})(?=.)/g, '$1:');
}
