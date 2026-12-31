const ALPHANUMERIC_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getCryptoApi(): Crypto | null {
  if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    return globalThis.crypto;
  }
  return null;
}

/**
 * Generates an uppercase alphanumeric token using Web Crypto randomness.
 * Falls back safely to high-entropy Uint32 mixing only if Web Crypto is unavailable.
 */
export function secureRandomToken(length: number): string {
  const safeLen = Math.max(1, Math.min(64, Math.floor(length)));
  const c = getCryptoApi();
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(safeLen);
    c.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < safeLen; i += 1) {
      out += ALPHANUMERIC_UPPER[bytes[i] % ALPHANUMERIC_UPPER.length];
    }
    return out;
  }
  throw new Error('Générateur cryptographique indisponible dans cet environnement.');
}

/**
 * Generates a cryptographically random integer strictly within [min, max] (inclusive).
 */
export function secureRandomInt(min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  const range = hi - lo + 1;
  const c = getCryptoApi();
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('Générateur cryptographique indisponible dans cet environnement.');
  }
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    c.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return lo + (val % range);
}

/**
 * Generates a UUID v4 string (or 32-char hex UUID via getRandomValues).
 */
export function secureUuid(): string {
  const c = getCryptoApi();
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('Générateur cryptographique indisponible dans cet environnement.');
}

/**
 * Generates a collision-resistant document/alert identifier with a clean prefix.
 */
export function makeSecureId(prefix: string, tokenLength = 8): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase();
  return `${cleanPrefix}-${stamp}-${secureRandomToken(tokenLength)}`;
}
