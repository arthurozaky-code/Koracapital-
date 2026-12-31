import * as webpushNs from 'web-push';
import type { PushSubscription as WebPushSubscription } from 'web-push';

const webpush =
  (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;

const DEFAULT_ADMIN_NOTIFY_EMAIL = 'zakylarson6@gmail.com';
const DEFAULT_RESEND_FROM = 'KoraCapital <onboarding@resend.dev>';
const MAX_PUSH_SUBSCRIPTIONS = 20;

export interface StoredAdminPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  createdAtMs: number;
}

export interface SignupAlertStatus {
  resendConfigured: boolean;
  adminEmailConfigured: boolean;
  adminEmailMasked: string;
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  activePushSubscriptions: number;
  storageMode: 'memory_starter_tier';
}

export interface NewSignupAlertInput {
  uid: string;
  displayName: string;
  memberId?: string;
  countryCode: string;
  countryName?: string;
  email?: string;
}

export interface SignupAlertDispatchResult {
  emailSent: boolean;
  emailSkippedReason?: string;
  pushSentCount: number;
  pushFailedCount: number;
  pushSkippedReason?: string;
}

const pushSubscriptions = new Map<string, StoredAdminPushSubscription>();
let vapidConfiguredForKeys: string | null = null;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

function sanitizeLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function getAdminNotifyEmail(): string {
  const envEmail = sanitizeLine(process.env.ADMIN_NOTIFY_EMAIL, 160);
  if (envEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(envEmail)) {
    return envEmail;
  }
  return DEFAULT_ADMIN_NOTIFY_EMAIL;
}

function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = sanitizeLine(process.env.VAPID_PUBLIC_KEY, 256);
  const privateKey = sanitizeLine(process.env.VAPID_PRIVATE_KEY, 256);
  if (!publicKey || !privateKey) {
    return null;
  }
  const rawSubject = sanitizeLine(process.env.VAPID_SUBJECT, 200);
  const subject =
    rawSubject && (rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://'))
      ? rawSubject
      : `mailto:${getAdminNotifyEmail()}`;
  return { publicKey, privateKey, subject };
}

function ensureWebPushConfigured(): boolean {
  const cfg = getVapidConfig();
  if (!cfg) return false;
  const fingerprint = `${cfg.subject}|${cfg.publicKey}`;
  if (vapidConfiguredForKeys !== fingerprint) {
    webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidConfiguredForKeys = fingerprint;
  }
  return true;
}

export function getSignupAlertStatus(): SignupAlertStatus {
  const resendKey = sanitizeLine(process.env.RESEND_API_KEY, 256);
  const adminEmail = getAdminNotifyEmail();
  const vapid = getVapidConfig();
  return {
    resendConfigured: resendKey.length >= 10,
    adminEmailConfigured: Boolean(adminEmail),
    adminEmailMasked: maskEmailAddress(adminEmail),
    vapidConfigured: Boolean(vapid),
    vapidPublicKey: vapid ? vapid.publicKey : null,
    activePushSubscriptions: pushSubscriptions.size,
    storageMode: 'memory_starter_tier',
  };
}

export function validatePushSubscriptionPayload(
  raw: unknown
): { ok: true; subscription: StoredAdminPushSubscription } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Abonnement push invalide.' };
  }
  const obj = raw as Record<string, unknown>;
  const endpoint = sanitizeLine(obj.endpoint, 1024);
  if (!endpoint || !endpoint.startsWith('https://')) {
    return { ok: false, error: 'Endpoint push HTTPS requis.' };
  }
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Endpoint push HTTPS requis.' };
    }
  } catch {
    return { ok: false, error: 'URL d’endpoint push malformée.' };
  }

  const keysRaw = obj.keys;
  if (!keysRaw || typeof keysRaw !== 'object') {
    return { ok: false, error: 'Clés de chiffrement push manquantes.' };
  }
  const keysObj = keysRaw as Record<string, unknown>;
  const p256dh = sanitizeLine(keysObj.p256dh, 256);
  const auth = sanitizeLine(keysObj.auth, 128);
  if (p256dh.length < 16 || auth.length < 8) {
    return { ok: false, error: 'Clés push invalides.' };
  }

  const userAgent = sanitizeLine(obj.userAgent, 240);

  return {
    ok: true,
    subscription: {
      endpoint,
      keys: { p256dh, auth },
      userAgent: userAgent || undefined,
      createdAtMs: Date.now(),
    },
  };
}

export function saveAdminPushSubscription(
  raw: unknown
): { ok: true; totalSubscriptions: number } | { ok: false; error: string } {
  const validated = validatePushSubscriptionPayload(raw);
  if (!validated.ok) return validated;

  const { subscription } = validated;
  if (!pushSubscriptions.has(subscription.endpoint) && pushSubscriptions.size >= MAX_PUSH_SUBSCRIPTIONS) {
    const oldestKey = pushSubscriptions.keys().next().value;
    if (oldestKey) {
      pushSubscriptions.delete(oldestKey);
    }
  }
  pushSubscriptions.set(subscription.endpoint, subscription);
  return { ok: true, totalSubscriptions: pushSubscriptions.size };
}

export function removeAdminPushSubscription(endpointRaw: unknown): { removed: boolean; totalSubscriptions: number } {
  const endpoint = sanitizeLine(endpointRaw, 1024);
  if (!endpoint) {
    return { removed: false, totalSubscriptions: pushSubscriptions.size };
  }
  const removed = pushSubscriptions.delete(endpoint);
  return { removed, totalSubscriptions: pushSubscriptions.size };
}

async function sendWebPushToAll(payload: {
  title: string;
  body: string;
  url: string;
  tag: string;
}): Promise<{ sentCount: number; failedCount: number; skippedReason?: string }> {
  if (!ensureWebPushConfigured()) {
    return { sentCount: 0, failedCount: 0, skippedReason: 'vapid_not_configured' };
  }
  if (pushSubscriptions.size === 0) {
    return { sentCount: 0, failedCount: 0, skippedReason: 'no_push_subscriptions' };
  }

  const jsonPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
    timestamp: Date.now(),
  });

  let sentCount = 0;
  let failedCount = 0;

  for (const [endpoint, sub] of Array.from(pushSubscriptions.entries())) {
    const wpSub: WebPushSubscription = {
      endpoint: sub.endpoint,
      keys: sub.keys,
    };
    try {
      await webpush.sendNotification(wpSub, jsonPayload, {
        TTL: 60 * 60 * 6,
        urgency: 'high',
      });
      sentCount += 1;
    } catch (err: unknown) {
      failedCount += 1;
      const statusCode =
        err && typeof err === 'object' && 'statusCode' in err
          ? Number((err as { statusCode?: unknown }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        pushSubscriptions.delete(endpoint);
      }
    }
  }

  return { sentCount, failedCount };
}

export async function sendTestAdminPush(): Promise<{
  sentCount: number;
  failedCount: number;
  skippedReason?: string;
}> {
  return sendWebPushToAll({
    title: 'KoraCapital — Test d’alerte',
    body: 'Les notifications push administrateur fonctionnent en arrière-plan sur cet appareil.',
    url: '/',
    tag: 'kora-admin-test',
  });
}

async function sendResendEmail(input: NewSignupAlertInput): Promise<{ sent: boolean; skippedReason?: string }> {
  const apiKey = sanitizeLine(process.env.RESEND_API_KEY, 256);
  if (!apiKey || apiKey.length < 10) {
    return { sent: false, skippedReason: 'resend_not_configured' };
  }

  const toEmail = getAdminNotifyEmail();
  const fromEmail = sanitizeLine(process.env.RESEND_FROM_EMAIL, 200) || DEFAULT_RESEND_FROM;

  const safeName = escapeHtml(sanitizeLine(input.displayName, 80) || 'Nouveau membre');
  const safeMemberId = escapeHtml(sanitizeLine(input.memberId, 32) || 'En cours');
  const safeCountry = escapeHtml(
    sanitizeLine(input.countryName, 64) || sanitizeLine(input.countryCode, 8) || 'Non précisé'
  );
  const safeEmail = escapeHtml(sanitizeLine(input.email, 160) || 'Non communiqué');
  const safeUid = escapeHtml(sanitizeLine(input.uid, 128));
  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Douala',
  }).format(new Date());

  const appUrl = sanitizeLine(process.env.APP_URL, 256);
  const dashboardLink =
    appUrl && appUrl.startsWith('https://') ? escapeHtml(appUrl) : '';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#061021; padding:24px; color:#FFFFFF;">
      <div style="max-width:560px; margin:0 auto; background:#0D1B34; border:1px solid rgba(200,162,74,0.35); border-radius:12px; overflow:hidden;">
        <div style="padding:20px 24px; border-bottom:1px solid rgba(255,255,255,0.08);">
          <p style="margin:0; font-size:11px; letter-spacing:0.16em; text-transform:uppercase; color:#C8A24A; font-weight:700;">KoraCapital · Alerte inscription</p>
          <h1 style="margin:8px 0 0; font-size:20px; font-weight:600; color:#FFFFFF;">Nouveau membre inscrit</h1>
        </div>
        <div style="padding:24px; font-size:14px; line-height:1.6; color:#E2E8F0;">
          <table style="width:100%; border-collapse:collapse;">
            <tr>
              <td style="padding:8px 0; color:#94A3B8; width:140px;">Nom</td>
              <td style="padding:8px 0; color:#FFFFFF; font-weight:600;">${safeName}</td>
            </tr>
            <tr>
              <td style="padding:8px 0; color:#94A3B8;">Matricule</td>
              <td style="padding:8px 0; color:#C8A24A; font-family:monospace;">${safeMemberId}</td>
            </tr>
            <tr>
              <td style="padding:8px 0; color:#94A3B8;">Pays</td>
              <td style="padding:8px 0; color:#FFFFFF;">${safeCountry}</td>
            </tr>
            <tr>
              <td style="padding:8px 0; color:#94A3B8;">Email</td>
              <td style="padding:8px 0; color:#FFFFFF;">${safeEmail}</td>
            </tr>
            <tr>
              <td style="padding:8px 0; color:#94A3B8;">Horodatage (WAT)</td>
              <td style="padding:8px 0; color:#FFFFFF;">${escapeHtml(dateLabel)}</td>
            </tr>
            <tr>
              <td style="padding:8px 0; color:#94A3B8;">Identifiant</td>
              <td style="padding:8px 0; color:#94A3B8; font-family:monospace; font-size:12px;">${safeUid}</td>
            </tr>
          </table>
          ${
            dashboardLink
              ? `<div style="margin-top:24px;">
                  <a href="${dashboardLink}" style="display:inline-block; background:#C8A24A; color:#061021; text-decoration:none; font-weight:700; font-size:13px; padding:11px 20px; border-radius:8px;">Ouvrir le tableau de bord</a>
                </div>`
              : ''
          }
        </div>
      </div>
    </div>
  `.trim();

  const text = [
    `Nouvelle inscription sur KoraCapital`,
    `Nom : ${sanitizeLine(input.displayName, 80) || 'Nouveau membre'}`,
    `Matricule : ${sanitizeLine(input.memberId, 32) || 'En cours'}`,
    `Pays : ${sanitizeLine(input.countryName, 64) || sanitizeLine(input.countryCode, 8) || 'Non précisé'}`,
    `Email : ${sanitizeLine(input.email, 160) || 'Non communiqué'}`,
    `Date (WAT) : ${dateLabel}`,
  ].join('\n');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: `Nouveau membre KoraCapital — ${sanitizeLine(input.displayName, 48) || 'Inscription'}`,
        html,
        text,
      }),
    });
    if (!response.ok) {
      return { sent: false, skippedReason: `resend_http_${response.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, skippedReason: 'resend_network_error' };
  }
}

export async function notifyAdminNewSignup(
  input: NewSignupAlertInput
): Promise<SignupAlertDispatchResult> {
  const safeName = sanitizeLine(input.displayName, 48) || 'Nouveau membre';
  const safeCountry =
    sanitizeLine(input.countryName, 40) || sanitizeLine(input.countryCode, 8) || '';
  const memberPart = sanitizeLine(input.memberId, 32);

  const [emailResult, pushResult] = await Promise.all([
    sendResendEmail(input),
    sendWebPushToAll({
      title: 'Nouvelle inscription KoraCapital',
      body: [safeName, safeCountry, memberPart].filter(Boolean).join(' · '),
      url: '/',
      tag: `kora-signup-${sanitizeLine(input.uid, 40)}`,
    }),
  ]);

  return {
    emailSent: emailResult.sent,
    emailSkippedReason: emailResult.skippedReason,
    pushSentCount: pushResult.sentCount,
    pushFailedCount: pushResult.failedCount,
    pushSkippedReason: pushResult.skippedReason,
  };
}

export function resetSignupAlertsStoreForTests(): void {
  pushSubscriptions.clear();
  vapidConfiguredForKeys = null;
}
