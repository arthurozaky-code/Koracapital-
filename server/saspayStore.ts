import type { Firestore } from 'firebase-admin/firestore';

export interface StoredWebhookEvent {
  eventId: string;
  event: string;
  receivedAt: string;
  receivedAtMs: number;
  timestamp: string;
  referenceId?: string;
  status?: string;
  currency?: string;
  amount?: string;
  charged?: string;
  netAmount?: string;
}

export interface VerifiedPaymentStatus {
  status: string;
  amount: string | null;
  charged: string | null;
  netAmount: string | null;
  currency: string | null;
  feeChargeMode: string | null;
  updatedAt: number;
  lastEventHash?: string;
}

export type SasPayResourceType = 'payment' | 'checkout_session';

export interface SasPayStoreStatus {
  persistenceMode: 'firestore' | 'memory_fallback';
  databaseConfigured: boolean;
  lastFallbackReason?: string;
}

const WEBHOOK_EVENTS_COLLECTION = 'saspayWebhookEvents';
const PAYMENT_STATUSES_COLLECTION = 'saspayPaymentStatuses';
const RESOURCE_OWNERS_COLLECTION = 'saspayResourceOwners';
const MAX_MEMORY_ENTRIES = 2000;
const MEMORY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RECENT_EVENTS_CACHE = 100;

function isAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  if (record.code === 6 || record.code === 'already-exists' || record.code === 'ALREADY_EXISTS') {
    return true;
  }
  const msg = typeof record.message === 'string' ? record.message : '';
  return msg.includes('ALREADY_EXISTS') || msg.includes('Document already exists');
}

function isSafeDocId(id: string): boolean {
  return /^[a-zA-Z0-9_\-:.]{4,160}$/.test(id);
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

function formatErrorHint(err: unknown): string {
  if (!err || typeof err !== 'object') return 'unknown_error';
  const record = err as { code?: unknown; message?: unknown };
  const code = record.code !== undefined ? String(record.code) : '';
  const msg = typeof record.message === 'string' ? record.message.slice(0, 180) : '';
  return code ? `${code}: ${msg}` : msg || 'unknown_error';
}

export class SasPayPersistenceStore {
  private readonly db: Firestore | null;
  private readonly processedWebhookIds = new Map<string, number>();
  private readonly recentWebhookEvents: StoredWebhookEvent[] = [];
  private readonly resourceOwners = new Map<string, string>();
  private readonly verifiedPaymentStatuses = new Map<string, VerifiedPaymentStatus>();
  private firestoreHealthy: boolean;
  private fallbackWarned = false;
  private lastFallbackReason: string | undefined;

  constructor(db: Firestore | null) {
    this.db = db;
    this.firestoreHealthy = Boolean(db);
  }

  private pruneMemoryCaches(): void {
    const cutoff = Date.now() - MEMORY_TTL_MS;
    if (this.processedWebhookIds.size > MAX_MEMORY_ENTRIES) {
      for (const [k, ts] of this.processedWebhookIds.entries()) {
        if (ts < cutoff) this.processedWebhookIds.delete(k);
      }
    }
    if (this.verifiedPaymentStatuses.size > MAX_MEMORY_ENTRIES) {
      for (const [k, v] of this.verifiedPaymentStatuses.entries()) {
        if (v.updatedAt < cutoff) this.verifiedPaymentStatuses.delete(k);
      }
    }
    if (this.resourceOwners.size > MAX_MEMORY_ENTRIES) {
      let toDrop = this.resourceOwners.size - Math.floor(MAX_MEMORY_ENTRIES * 0.8);
      for (const key of this.resourceOwners.keys()) {
        if (toDrop <= 0) break;
        this.resourceOwners.delete(key);
        toDrop -= 1;
      }
    }
  }

  private markFallback(context: string, err: unknown): void {
    this.firestoreHealthy = false;
    this.lastFallbackReason = `${context} (${formatErrorHint(err)})`;
    if (!this.fallbackWarned) {
      this.fallbackWarned = true;
      console.warn(
        `[SasPayStore] Firestore persistence unavailable during "${context}". ` +
          `Verify roles/datastore.user IAM permission on the runtime service account. ` +
          `Falling back to bounded in-memory cache. Reason: ${formatErrorHint(err)}`
      );
    }
  }

  private pushRecentCache(event: StoredWebhookEvent): void {
    this.recentWebhookEvents.unshift(event);
    if (this.recentWebhookEvents.length > MAX_RECENT_EVENTS_CACHE) {
      this.recentWebhookEvents.length = MAX_RECENT_EVENTS_CACHE;
    }
  }

  getStatus(): SasPayStoreStatus {
    return {
      persistenceMode: this.db && this.firestoreHealthy ? 'firestore' : 'memory_fallback',
      databaseConfigured: Boolean(this.db),
      lastFallbackReason: this.firestoreHealthy ? undefined : this.lastFallbackReason,
    };
  }

  /**
   * Atomically claim and store a verified webhook event by SHA-256 hash.
   * Returns { duplicate: true } if this exact event was already processed
   * (persisted across server restarts and horizontal replicas when Firestore IAM is active).
   */
  async recordWebhookEvent(
    eventHash: string,
    record: StoredWebhookEvent
  ): Promise<{ duplicate: boolean; persisted: boolean }> {
    this.pruneMemoryCaches();

    if (this.processedWebhookIds.has(eventHash)) {
      return { duplicate: true, persisted: false };
    }

    if (this.db && isSafeDocId(eventHash)) {
      try {
        await this.db
          .collection(WEBHOOK_EVENTS_COLLECTION)
          .doc(eventHash)
          .create(stripUndefined({ ...record, eventHash }));
        this.firestoreHealthy = true;
        this.lastFallbackReason = undefined;
        this.processedWebhookIds.set(eventHash, record.receivedAtMs);
        this.pushRecentCache(record);
        return { duplicate: false, persisted: true };
      } catch (err) {
        if (isAlreadyExistsError(err)) {
          this.firestoreHealthy = true;
          this.processedWebhookIds.set(eventHash, record.receivedAtMs);
          return { duplicate: true, persisted: true };
        }
        this.markFallback('recordWebhookEvent', err);
      }
    }

    this.processedWebhookIds.set(eventHash, record.receivedAtMs);
    this.pushRecentCache(record);
    return { duplicate: false, persisted: false };
  }

  async setVerifiedPaymentStatus(
    referenceId: string,
    status: VerifiedPaymentStatus
  ): Promise<boolean> {
    this.pruneMemoryCaches();
    const existingMem = this.verifiedPaymentStatuses.get(referenceId);
    if (existingMem && existingMem.updatedAt > status.updatedAt) {
      return false;
    }
    this.verifiedPaymentStatuses.set(referenceId, status);

    if (this.db && isSafeDocId(referenceId)) {
      try {
        await this.db
          .collection(PAYMENT_STATUSES_COLLECTION)
          .doc(referenceId)
          .set(stripUndefined({ ...status, referenceId }), { merge: true });
        this.firestoreHealthy = true;
        this.lastFallbackReason = undefined;
        return true;
      } catch (err) {
        this.markFallback('setVerifiedPaymentStatus', err);
      }
    }
    return false;
  }

  async getVerifiedPaymentStatus(referenceId: string): Promise<VerifiedPaymentStatus | null> {
    const cached = this.verifiedPaymentStatuses.get(referenceId);
    if (cached) return cached;

    if (this.db && isSafeDocId(referenceId)) {
      try {
        const snap = await this.db
          .collection(PAYMENT_STATUSES_COLLECTION)
          .doc(referenceId)
          .get();
        this.firestoreHealthy = true;
        if (!snap.exists) return null;
        const data = snap.data() as Record<string, unknown> | undefined;
        if (!data || typeof data.status !== 'string') return null;
        const normalized: VerifiedPaymentStatus = {
          status: data.status,
          amount: typeof data.amount === 'string' ? data.amount : null,
          charged: typeof data.charged === 'string' ? data.charged : null,
          netAmount: typeof data.netAmount === 'string' ? data.netAmount : null,
          currency: typeof data.currency === 'string' ? data.currency : null,
          feeChargeMode:
            data.feeChargeMode === 'ADD_ON' || data.feeChargeMode === 'DEDUCTED'
              ? data.feeChargeMode
              : null,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
          lastEventHash: typeof data.lastEventHash === 'string' ? data.lastEventHash : undefined,
        };
        this.pruneMemoryCaches();
        this.verifiedPaymentStatuses.set(referenceId, normalized);
        return normalized;
      } catch (err) {
        this.markFallback('getVerifiedPaymentStatus', err);
      }
    }
    return null;
  }

  /**
   * Bind a payment or checkout session ID to its authenticated creator UID.
   * Uses create-only semantics so another user can never overwrite existing ownership.
   */
  async bindResourceOwner(
    resourceId: string,
    ownerUid: string,
    resourceType: SasPayResourceType
  ): Promise<boolean> {
    if (!resourceId || !ownerUid) return false;
    this.pruneMemoryCaches();

    const cachedOwner = this.resourceOwners.get(resourceId);
    if (cachedOwner) {
      return cachedOwner === ownerUid;
    }

    if (this.db && isSafeDocId(resourceId)) {
      try {
        const now = Date.now();
        await this.db
          .collection(RESOURCE_OWNERS_COLLECTION)
          .doc(resourceId)
          .create({
            resourceId,
            ownerUid,
            resourceType,
            createdAtMs: now,
            updatedAtMs: now,
          });
        this.firestoreHealthy = true;
        this.lastFallbackReason = undefined;
        this.resourceOwners.set(resourceId, ownerUid);
        return true;
      } catch (err) {
        if (isAlreadyExistsError(err)) {
          this.firestoreHealthy = true;
          const existing = await this.getResourceOwner(resourceId);
          return existing === ownerUid;
        }
        this.markFallback('bindResourceOwner', err);
      }
    }

    this.resourceOwners.set(resourceId, ownerUid);
    return true;
  }

  async getResourceOwner(resourceId: string): Promise<string | null> {
    if (!resourceId) return null;
    const cached = this.resourceOwners.get(resourceId);
    if (cached) return cached;

    if (this.db && isSafeDocId(resourceId)) {
      try {
        const snap = await this.db
          .collection(RESOURCE_OWNERS_COLLECTION)
          .doc(resourceId)
          .get();
        this.firestoreHealthy = true;
        if (!snap.exists) return null;
        const ownerUid = snap.data()?.ownerUid;
        if (typeof ownerUid === 'string' && ownerUid) {
          this.pruneMemoryCaches();
          this.resourceOwners.set(resourceId, ownerUid);
          return ownerUid;
        }
        return null;
      } catch (err) {
        this.markFallback('getResourceOwner', err);
      }
    }
    return null;
  }

  async listRecentWebhookEvents(limitCount = 30): Promise<StoredWebhookEvent[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limitCount)));
    if (this.db) {
      try {
        const snap = await this.db
          .collection(WEBHOOK_EVENTS_COLLECTION)
          .orderBy('receivedAtMs', 'desc')
          .limit(safeLimit)
          .get();
        this.firestoreHealthy = true;
        return snap.docs.map((d) => {
          const data = d.data() as Partial<StoredWebhookEvent>;
          return {
            eventId: typeof data.eventId === 'string' ? data.eventId : d.id.slice(0, 24),
            event: typeof data.event === 'string' ? data.event : 'unknown',
            receivedAt: typeof data.receivedAt === 'string' ? data.receivedAt : '',
            receivedAtMs: typeof data.receivedAtMs === 'number' ? data.receivedAtMs : 0,
            timestamp: typeof data.timestamp === 'string' ? data.timestamp : '',
            referenceId: typeof data.referenceId === 'string' ? data.referenceId : undefined,
            status: typeof data.status === 'string' ? data.status : undefined,
            currency: typeof data.currency === 'string' ? data.currency : undefined,
            amount: typeof data.amount === 'string' ? data.amount : undefined,
            charged: typeof data.charged === 'string' ? data.charged : undefined,
            netAmount: typeof data.netAmount === 'string' ? data.netAmount : undefined,
          };
        });
      } catch (err) {
        this.markFallback('listRecentWebhookEvents', err);
      }
    }
    return this.recentWebhookEvents.slice(0, safeLimit);
  }
}
