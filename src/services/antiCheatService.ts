import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { SecurityEventType } from '../types/kora';

const actionTimestamps = new Map<string, number[]>();

/**
 * Silent client-side velocity throttle to stop rapid double-clicks and scripted abuse.
 */
export function checkActionVelocity(
  actionKey: string,
  maxPerWindow: number,
  windowMs: number
): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (actionTimestamps.get(actionKey) ?? []).filter((t) => t > cutoff);
  if (recent.length >= maxPerWindow) {
    actionTimestamps.set(actionKey, recent);
    return false;
  }
  recent.push(now);
  actionTimestamps.set(actionKey, recent);
  return true;
}

/**
 * Records an anomaly silently to Firestore (readable exclusively by verified Admin Larson).
 * Never surfaces internal security telemetry to regular end-users.
 */
export async function logSecurityEventSilently(params: {
  userId: string;
  userDisplayName?: string;
  eventType: SecurityEventType;
  severity: 'low' | 'medium' | 'high';
  summary: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'securityEvents'), {
      userId: params.userId.slice(0, 128),
      ...(params.userDisplayName
        ? { userDisplayName: params.userDisplayName.trim().slice(0, 80) }
        : {}),
      eventType: params.eventType,
      severity: params.severity,
      summary: params.summary.trim().slice(0, 300),
      resolved: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Silent by design: never disrupt the user's interface with internal audit logging errors.
  }
}
