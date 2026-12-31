import { useEffect, useRef } from 'react';
import { auth } from '../firebase';
import { apiUrl } from '../utils/apiUrl';

export const ADMIN_PUSH_OPT_IN_KEY = 'kora_admin_push_opt_in';

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Silently re-registers the admin's existing browser Push subscription with the server
 * whenever Notification.permission is already 'granted'.
 * Never calls Notification.requestPermission() — permission is asked only once per device.
 */
export function useAdminPushAutoSync(enabled: boolean): void {
  const syncedRef = useRef(false);

  useEffect(() => {
    if (!enabled || syncedRef.current) return;
    const supported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    if (!supported || Notification.permission !== 'granted') return;

    let optedOut = false;
    try {
      optedOut = window.localStorage.getItem(ADMIN_PUSH_OPT_IN_KEY) === '0';
    } catch {
      // Ignore storage errors
    }
    if (optedOut) return;

    syncedRef.current = true;
    let cancelled = false;

    const run = async () => {
      try {
        const user = auth.currentUser;
        if (!user || cancelled) return;
        const token = await user.getIdToken();
        const statusRes = await fetch(apiUrl('/api/admin/alerts/status'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!statusRes.ok || cancelled) return;
        const status = (await statusRes.json()) as {
          vapidConfigured?: boolean;
          vapidPublicKey?: string | null;
        };
        if (!status.vapidConfigured || !status.vapidPublicKey || cancelled) return;

        const reg = await navigator.serviceWorker.ready;
        if (cancelled) return;
        const existing = await reg.pushManager.getSubscription();
        const subscription =
          existing ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(status.vapidPublicKey),
          }));

        if (cancelled) return;
        const subJson = subscription.toJSON();
        const saveRes = await fetch(apiUrl('/api/admin/push/subscribe'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            endpoint: subJson.endpoint,
            keys: subJson.keys,
            userAgent: navigator.userAgent,
          }),
        });
        if (saveRes.ok) {
          try {
            window.localStorage.setItem(ADMIN_PUSH_OPT_IN_KEY, '1');
          } catch {
            // Ignore storage errors
          }
        }
      } catch {
        // Silent best-effort resync; never interrupts admin workflow.
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [enabled]);
}
