import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Mail, RefreshCw, Send } from 'lucide-react';
import { auth } from '../../firebase';
import { ADMIN_PUSH_OPT_IN_KEY, urlBase64ToUint8Array } from '../../hooks/useAdminPushAutoSync';
import { apiUrl } from '../../utils/apiUrl';

interface AlertStatusResponse {
  resendConfigured: boolean;
  adminEmailConfigured: boolean;
  adminEmailMasked: string;
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  activePushSubscriptions: number;
  storageMode: 'memory_starter_tier';
}

export const AdminSignupAlertsCard: React.FC = () => {
  const [status, setStatus] = useState<AlertStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [localSubscribed, setLocalSubscribed] = useState(false);

  const pushSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const getTokenHeader = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('Session administrateur expirée.');
    const token = await user.getIdToken();
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getTokenHeader();
      const res = await fetch(apiUrl('/api/admin/alerts/status'), { headers });
      if (!res.ok) {
        throw new Error('Impossible de charger le statut des alertes.');
      }
      const json = (await res.json()) as AlertStatusResponse;
      setStatus(json);

      if (pushSupported) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setLocalSubscribed(Boolean(sub));
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Statut des alertes temporairement indisponible.' });
    } finally {
      setLoading(false);
    }
  }, [getTokenHeader, pushSupported]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleEnablePush = async () => {
    if (!pushSupported) {
      setFeedback({ kind: 'err', text: 'Ce navigateur ne prend pas en charge les notifications push.' });
      return;
    }
    if (!status?.vapidConfigured || !status.vapidPublicKey) {
      setFeedback({
        kind: 'err',
        text: 'Ajoutez VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY dans les variables serveur pour activer le push.',
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        setFeedback({ kind: 'err', text: 'Autorisation de notifications refusée dans le navigateur.' });
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const subscription =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.vapidPublicKey),
        }));

      const subJson = subscription.toJSON();
      const headers = await getTokenHeader();
      const res = await fetch(apiUrl('/api/admin/push/subscribe'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
          userAgent: navigator.userAgent,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Inscription push refusée par le serveur.');
      }

      try {
        window.localStorage.setItem(ADMIN_PUSH_OPT_IN_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      setLocalSubscribed(true);
      setFeedback({
        kind: 'ok',
        text: 'Autorisation enregistrée une seule fois pour cet appareil. La synchronisation se fera désormais automatiquement.',
      });
      await loadStatus();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Activation push impossible.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) {
        await sub.unsubscribe();
      }
      if (endpoint) {
        const headers = await getTokenHeader();
        await fetch(apiUrl('/api/admin/push/subscribe'), {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ endpoint }),
        });
      }
      try {
        window.localStorage.setItem(ADMIN_PUSH_OPT_IN_KEY, '0');
      } catch {
        // Ignore storage errors
      }
      setLocalSubscribed(false);
      setFeedback({ kind: 'ok', text: 'Notifications push désactivées pour cet appareil.' });
      await loadStatus();
    } catch {
      setFeedback({ kind: 'err', text: 'Désactivation push impossible pour le moment.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTestPush = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await getTokenHeader();
      const res = await fetch(apiUrl('/api/admin/push/test'), {
        method: 'POST',
        headers,
      });
      const data = (await res.json()) as {
        sentCount?: number;
        skippedReason?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Envoi du test impossible.');
      }
      if (data.sentCount && data.sentCount > 0) {
        setFeedback({ kind: 'ok', text: `Alerte test envoyée (${data.sentCount} appareil).` });
      } else if (data.skippedReason === 'vapid_not_configured') {
        setFeedback({ kind: 'err', text: 'Clés VAPID serveur non configurées.' });
      } else {
        setFeedback({ kind: 'err', text: 'Aucun appareil abonné actif sur cette instance.' });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors du test push.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Alertes d'inscription en arrière-plan"
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.12em] text-[#1E40AF] uppercase">
            Alertes automatiques
          </p>
          <h3 className="mt-1 text-base font-semibold text-slate-900">
            Nouvelles inscriptions · Email &amp; Push PWA
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading || busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-[#1E40AF] hover:text-[#1E40AF] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Email via Resend</p>
                <p className="text-xs text-slate-600">
                  Destinataire : <span className="font-mono">{status?.adminEmailMasked || '—'}</span>
                </p>
              </div>
            </div>
            <span
              className={`text-xs font-semibold ${
                status?.resendConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {status?.resendConfigured ? 'Actif' : 'Clé requise'}
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">
            {status?.resendConfigured
              ? 'Chaque inscription déclenche un e-mail récapitulatif immédiat, même téléphone éteint.'
              : 'Configurez RESEND_API_KEY côté serveur pour recevoir les e-mails automatiques.'}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 shrink-0 text-[#1E40AF]" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Push navigateur PWA</p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {localSubscribed
                    ? 'Autorisation unique enregistrée'
                    : `${status?.activePushSubscriptions ?? 0} appareil(s) enregistré(s)`}
                </p>
              </div>
            </div>
            <span
              className={`text-xs font-semibold ${
                localSubscribed
                  ? 'text-emerald-700'
                  : status?.vapidConfigured
                    ? 'text-[#1E40AF]'
                    : 'text-amber-700'
              }`}
            >
              {localSubscribed ? 'Actif' : status?.vapidConfigured ? 'Prêt' : 'VAPID requis'}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {localSubscribed ? (
              <button
                type="button"
                onClick={() => void handleDisablePush()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-500 disabled:opacity-50 cursor-pointer"
              >
                <BellOff className="h-3.5 w-3.5" />
                Désactiver
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleEnablePush()}
                disabled={busy || !status?.vapidConfigured}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
                Activer sur cet appareil
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleTestPush()}
              disabled={busy || !status?.vapidConfigured || !localSubscribed}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:border-[#1E40AF] hover:text-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Tester
            </button>
          </div>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-slate-500">
        L’autorisation du navigateur n’est demandée qu’une seule fois par appareil et se resynchronise automatiquement à l’ouverture de votre espace administrateur.
      </p>

      {feedback && (
        <p
          role="status"
          className={`mt-3 rounded-lg px-3 py-2 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-amber-50 text-amber-900 border border-amber-200'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </section>
  );
};
