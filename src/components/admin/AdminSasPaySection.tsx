import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Webhook,
  XCircle,
} from 'lucide-react';
import {
  adminInitializeSasPayPayout,
  adminReconcileAndCreditSasPayPayment,
  adminVerifySasPayPayout,
  fetchSasPayAdminDiagnostics,
  formatSasPayDecimal,
  generateIdempotencyKey,
  saveSasPaySettings,
} from '../../services/saspayService';
import {
  SasPayConfigState,
  SasPayDiagnosticReport,
  SasPayFeeChargeMode,
  SasPayPaymentRecord,
  SasPayPayoutMode,
  SasPayPayoutRecord,
  SasPaySettings,
} from '../../types/enterprise';
import { UserProfile } from '../../types/kora';

interface AdminSasPaySectionProps {
  adminEmail: string;
  saspayConfig: SasPayConfigState;
  saspaySettings: SasPaySettings;
  payments: SasPayPaymentRecord[];
  payouts: SasPayPayoutRecord[];
  users: UserProfile[];
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AdminSasPaySection: React.FC<AdminSasPaySectionProps> = ({
  adminEmail,
  saspayConfig,
  saspaySettings,
  payments,
  payouts,
  users,
  onNotify,
}) => {
  const [diag, setDiag] = useState<SasPayDiagnosticReport | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);

  const [feeMode, setFeeMode] = useState<SasPayFeeChargeMode>(saspaySettings.feeChargeMode);
  const [payoutMode, setPayoutMode] = useState<SasPayPayoutMode>(saspaySettings.payoutMode);
  const [manualFallback, setManualFallback] = useState<boolean>(saspaySettings.manualDepositFallback);
  const [savingSettings, setSavingSettings] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);

  // Payout form state
  const [payoutUserUid, setPayoutUserUid] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('2000');
  const [payoutCurrency, setPayoutCurrency] = useState('XAF');
  const [payoutCountry, setPayoutCountry] = useState('CM');
  const [payoutMethod, setPayoutMethod] = useState('mtn_cm');
  const [payoutMsisdn, setPayoutMsisdn] = useState('');
  const [payoutKey, setPayoutKey] = useState<string>(() => generateIdempotencyKey());
  const [payoutBusy, setPayoutBusy] = useState(false);

  const runDiagnostics = async () => {
    setDiagBusy(true);
    try {
      const report = await fetchSasPayAdminDiagnostics();
      setDiag(report);
      onNotify('success', 'Diagnostic API SasPay actualisé.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur lors du diagnostic.');
    } finally {
      setDiagBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await saveSasPaySettings({
        feeChargeMode: feeMode,
        payoutMode,
        manualDepositFallback: manualFallback,
        adminEmail,
      });
      onNotify('success', 'Paramètres SasPay enregistrés.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Échec de sauvegarde.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReconcile = async (record: SasPayPaymentRecord) => {
    setBusyId(record.paymentId);
    try {
      const res = await adminReconcileAndCreditSasPayPayment(record, adminEmail);
      if (res.alreadyCredited) {
        onNotify('success', 'Paiement déjà crédité auparavant (protection anti-doublon active).');
      } else {
        onNotify('success', `Paiement vérifié SUCCESS : +${res.netCreditedFcfa} FCFA crédités sur le Portefeuille Dépôt.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Réconciliation refusée.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSelectPayoutUser = (uid: string) => {
    setPayoutUserUid(uid);
    const u = users.find((x) => x.uid === uid);
    if (u) {
      setPayoutCountry(u.countryCode);
      setPayoutMsisdn(u.phoneNumber);
      setPayoutMethod(`${u.preferredOperator}_${u.countryCode.toLowerCase()}`);
    }
  };

  const handleInitPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = users.find((x) => x.uid === payoutUserUid);
    if (!u) {
      onNotify('error', 'Sélectionnez le bénéficiaire.');
      return;
    }
    const amt = Math.round(Number(payoutAmount) || 0);
    if (amt < 500) {
      onNotify('error', 'Montant de retrait invalide.');
      return;
    }
    setPayoutBusy(true);
    try {
      const res = await adminInitializeSasPayPayout({
        userId: u.uid,
        userName: u.displayName,
        userEmail: u.email,
        idempotencyKey: payoutKey,
        amount: amt,
        currency: payoutCurrency.trim().toUpperCase(),
        country: payoutCountry.trim().toUpperCase(),
        method: payoutMethod.trim(),
        recipientMsisdn: payoutMsisdn.trim(),
        feeChargeMode: feeMode,
        adminEmail,
      });
      onNotify('success', `Payout SasPay initialisé (${res.id} · ${res.status}). Vérifiez son statut final.`);
      setPayoutKey(generateIdempotencyKey());
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Échec du retrait SasPay.');
    } finally {
      setPayoutBusy(false);
    }
  };

  const handleVerifyPayout = async (payoutId: string) => {
    setBusyId(payoutId);
    try {
      const res = await adminVerifySasPayPayout(payoutId);
      onNotify('success', `Statut payout ${payoutId} : ${res.status}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Vérification payout impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const uncreditedSuccessCount = payments.filter((p) => p.status === 'SUCCESS' && !p.credited).length;

  return (
    <div className="space-y-6">
      {/* Top Status & KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#64748B]">Passerelle SasPay</p>
          <p className={`text-lg font-extrabold ${saspayConfig.isConfigured ? 'text-emerald-700' : 'text-amber-800'}`}>
            {saspayConfig.isConfigured ? `Actif (${saspayConfig.environment})` : 'Non configurée'}
          </p>
          <p className="text-[11px] font-mono text-[#64748B]">{saspayConfig.baseUrlHost || 'api.saspay.me'}</p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#64748B]">Webhook signé (raw body)</p>
          <p className={`text-lg font-extrabold ${saspayConfig.webhookSecretConfigured ? 'text-emerald-700' : 'text-amber-800'}`}>
            {saspayConfig.webhookSecretConfigured ? 'Secret présent' : 'Secret manquant'}
          </p>
          <p className="text-[11px] font-mono text-[#64748B]">HMAC SHA-256 · ≤ 300 s</p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#64748B]">Paiements SUCCESS à créditer</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-[#1E40AF]">
            {uncreditedSuccessCount}
          </p>
          <p className="text-[11px] text-[#64748B]">Total suivis : {payments.length}</p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#64748B]">Payouts enregistrés</p>
          <p className="text-lg font-extrabold font-mono tabular-nums text-[#0F172A]">{payouts.length}</p>
          <p className="text-[11px] text-[#64748B]">IP whitelist requise</p>
        </div>
      </div>

      {/* Settings & Live Diagnostic */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#1E40AF]" />
            <h3 className="text-sm font-bold text-[#0F172A]">Paramètres SasPay (Larson)</h3>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-[#64748B] font-semibold">Mode de frais (`fee_charge_mode`)</label>
              <select
                value={feeMode}
                onChange={(e) => setFeeMode(e.target.value as SasPayFeeChargeMode)}
                className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]"
              >
                <option value="DEDUCTED">DEDUCTED — frais prélevés sur le montant reçu (net_amount)</option>
                <option value="ADD_ON">ADD_ON — frais ajoutés au montant payé par le client (charged)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[#64748B] font-semibold">Déclenchement des retraits (`payouts`)</label>
              <select
                value={payoutMode}
                onChange={(e) => setPayoutMode(e.target.value as SasPayPayoutMode)}
                className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]"
              >
                <option value="manual_approval">Validation manuelle par Larson avant appel API (recommandé)</option>
                <option value="auto_payout">Mode automatique préparé (nécessite clé live + IP whitelistée)</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={manualFallback}
                onChange={(e) => setManualFallback(e.target.checked)}
                className="rounded border-[#CBD5E1]"
              />
              <span>Conserver le dépôt manuel en secours lorsque nécessaire</span>
            </label>
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={() => void handleSaveSettings()}
            className="w-full py-2.5 rounded-xl bg-[#1E40AF] text-white font-bold text-xs cursor-pointer disabled:opacity-60"
          >
            {savingSettings ? 'Enregistrement...' : 'Enregistrer les paramètres'}
          </button>
        </div>

        <div className="lg:col-span-6 rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1E40AF]" />
              <h3 className="text-sm font-bold text-[#0F172A]">Diagnostic serveur SasPay</h3>
            </div>
            <button
              type="button"
              disabled={diagBusy}
              onClick={() => void runDiagnostics()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F1F5F9] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${diagBusy ? 'animate-spin' : ''}`} />
              <span>Tester la connexion</span>
            </button>
          </div>

          {!diag ? (
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-xs text-[#64748B] leading-relaxed space-y-2">
              <p>
                Avant tout paiement réel, configurez dans les secrets serveur : <span className="font-mono text-[#1E293B]">SASPAY_API_KEY</span>, <span className="font-mono text-[#1E293B]">SASPAY_WEBHOOK_SECRET</span> et <span className="font-mono text-[#1E293B]">APP_URL</span>.
              </p>
              <p>
                Endpoint webhook à déclarer dans <span className="font-mono text-[#1E293B]">app.saspay.me</span> : <span className="font-mono text-[#1E40AF]">/api/webhooks/saspay</span>.
              </p>
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {Object.entries(diag.checks).map(([k, info]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2"
                >
                  <span className="font-mono font-semibold text-[#1E293B]">{k}</span>
                  <span className={`inline-flex items-center gap-1.5 text-[11px] ${info.ok ? 'text-emerald-700' : 'text-amber-800'}`}>
                    {info.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    <span>{info.detail}</span>
                  </span>
                </div>
              ))}
              <p className="text-[10px] text-[#64748B] pt-1">Vérifié à {new Date(diag.checkedAt).toLocaleTimeString('fr-FR')}</p>
            </div>
          )}
        </div>
      </div>

      {/* Incoming SasPay Payments Reconciliation */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-[#1E40AF]" />
          <h3 className="text-sm font-bold text-[#0F172A]">Encaissements SasPay (charged / net_amount)</h3>
        </div>
        {payments.length === 0 ? (
          <p className="text-xs text-[#64748B] py-4 text-center">Aucun paiement SasPay enregistré pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 pr-3">ID / Flux</th>
                  <th className="py-2 pr-3">Client</th>
                  <th className="py-2 pr-3">Montant / Facturé / Net</th>
                  <th className="py-2 pr-3">Frais</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pr-3 font-mono text-[#0F172A]">
                      <div>{p.paymentId}</div>
                      <div className="text-[10px] text-[#64748B] uppercase">{p.flowType}</div>
                    </td>
                    <td className="py-3 pr-3 text-[#1E293B]">{p.userName || p.userId}</td>
                    <td className="py-3 pr-3 font-mono tabular-nums text-[#1E293B]">
                      {p.amount} / <span className="text-amber-800">{p.charged || p.amount}</span> /{' '}
                      <span className="text-emerald-700">{p.netAmount || p.amount}</span> {p.currency}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-[#64748B]">{p.feeChargeMode}</td>
                    <td className="py-3 pr-3">
                      <span className={`font-mono font-bold ${p.status === 'SUCCESS' ? 'text-emerald-700' : p.status === 'FAILED' ? 'text-rose-700' : 'text-amber-800'}`}>
                        {p.status}{p.credited ? ' · Crédité' : ''}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {!p.credited ? (
                        <button
                          type="button"
                          disabled={busyId === p.paymentId}
                          onClick={() => void handleReconcile(p)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          {busyId === p.paymentId ? '...' : 'Vérifier & Créditer'}
                        </button>
                      ) : (
                        <span className="text-emerald-700 font-semibold text-[11px]">Verrouillé</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payout Initialization Form */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#1E40AF]" />
            <h3 className="text-sm font-bold text-[#0F172A]">Initier un retrait SasPay (payouts/initialize)</h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-800">
            <ShieldAlert className="w-3.5 h-3.5" />
            IP serveur whitelistée requise (sinon 403 ip_not_whitelisted)
          </span>
        </div>

        <form onSubmit={(e) => void handleInitPayout(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <select
            value={payoutUserUid}
            onChange={(e) => handleSelectPayoutUser(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A]"
            required
          >
            <option value="">Sélectionner le bénéficiaire...</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({u.countryCode} · {u.phoneNumber})
              </option>
            ))}
          </select>

          <input
            type="number"
            min="500"
            value={payoutAmount}
            onChange={(e) => setPayoutAmount(e.target.value)}
            placeholder="Montant"
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-mono"
            required
          />

          <input
            type="text"
            value={payoutCurrency}
            onChange={(e) => setPayoutCurrency(e.target.value.toUpperCase())}
            placeholder="Devise (ex: XAF)"
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-mono"
            required
          />

          <input
            type="text"
            value={payoutCountry}
            onChange={(e) => setPayoutCountry(e.target.value.toUpperCase())}
            placeholder="Pays ISO (ex: CM)"
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-mono"
            required
          />

          <input
            type="text"
            value={payoutMethod}
            onChange={(e) => setPayoutMethod(e.target.value)}
            placeholder="Méthode (ex: mtn_cm)"
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-mono"
            required
          />

          <input
            type="tel"
            value={payoutMsisdn}
            onChange={(e) => setPayoutMsisdn(e.target.value)}
            placeholder="MSISDN (+2376...)"
            className="px-3 py-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] font-mono"
            required
          />

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] font-mono text-[#64748B]">
              Montant transmis : &quot;{formatSasPayDecimal(Number(payoutAmount) || 0)}&quot; {payoutCurrency} · Clé d’idempotence prête
            </span>
            <button
              type="submit"
              disabled={payoutBusy || !saspayConfig.isConfigured}
              className="px-4 py-2 rounded-xl bg-[#1E40AF] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {payoutBusy ? 'Exécution...' : 'Exécuter le payout SasPay'}
            </button>
          </div>
        </form>

        {payouts.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-[#E2E8F0]">
            {payouts.map((po) => (
              <div
                key={po.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs"
              >
                <div className="font-mono text-[#1E293B]">
                  <span className="font-bold text-[#0F172A]">{po.payoutId}</span> · {po.userName || po.userId} · {po.amount} {po.currency} · {po.status}
                </div>
                <button
                  type="button"
                  disabled={busyId === po.payoutId}
                  onClick={() => void handleVerifyPayout(po.payoutId)}
                  className="px-2.5 py-1 rounded bg-[#F1F5F9] hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#0F172A] cursor-pointer disabled:opacity-50"
                >
                  Vérifier payout
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Verified Webhook Events */}
      {diag && diag.recentWebhookEvents.length > 0 && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#1E40AF]" />
            <h3 className="text-sm font-bold text-[#0F172A]">Derniers webhooks SasPay vérifiés ({diag.recentWebhookEvents.length})</h3>
          </div>
          <div className="space-y-2 text-xs">
            {diag.recentWebhookEvents.map((ev) => (
              <div
                key={ev.eventId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 font-mono text-[11px]"
              >
                <span className="text-[#1E40AF] font-bold">{ev.event}</span>
                <span className="text-[#475569]">{ev.referenceId || '—'} {ev.status ? `· ${ev.status}` : ''}</span>
                <span className="text-[#64748B]">{new Date(ev.receivedAt).toLocaleString('fr-FR')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
