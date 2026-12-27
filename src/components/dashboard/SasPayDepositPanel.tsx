import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  CreditCard,
  XCircle,
} from 'lucide-react';
import {
  formatFCFA,
  getCountryByCode,
  MIN_DEPOSIT_FCFA,
} from '../../constants/koraData';
import {
  cancelSasPayCheckoutSession,
  confirmSasPayOtp,
  formatSasPayDecimal,
  generateIdempotencyKey,
  initiateHostedCheckoutDeposit,
  initiateSoftpayDeposit,
  isSafeHttpsCheckoutUrl,
  retrySasPayPayment,
  SasPayApiResponsePayload,
  verifyAndSyncSasPayPayment,
} from '../../services/saspayService';
import {
  SasPayConfigState,
  SasPayPaymentRecord,
  SasPaySettings,
} from '../../types/enterprise';
import { UserProfile } from '../../types/kora';

interface SasPayDepositPanelProps {
  profile: UserProfile;
  saspayConfig: SasPayConfigState;
  saspaySettings: SasPaySettings;
  payments: SasPayPaymentRecord[];
  onSwitchToManual?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const DEFAULT_NETWORK_SUGGESTIONS: Record<string, Array<{ code: string; label: string }>> = {
  CM: [
    { code: 'mtn_cm', label: 'MTN Mobile Money (CM)' },
    { code: 'orange_cm', label: 'Orange Money (CM)' },
  ],
  GA: [
    { code: 'airtel_ga', label: 'Airtel Money (GA)' },
    { code: 'moov_ga', label: 'Moov Money (GA)' },
  ],
  CG: [
    { code: 'mtn_cg', label: 'MTN Mobile Money (CG)' },
    { code: 'airtel_cg', label: 'Airtel Money (CG)' },
  ],
  TD: [{ code: 'airtel_td', label: 'Airtel Money (TD)' }],
  CF: [{ code: 'orange_cf', label: 'Orange Money (CF)' }],
  GQ: [{ code: 'mtn_gq', label: 'MTN Mobile Money (GQ)' }],
};

function statusLabel(status: string): string {
  if (status === 'SUCCESS') return 'Confirmé';
  if (status === 'FAILED') return 'Échec';
  if (status === 'CANCELLED') return 'Annulé';
  return 'En attente';
}

function statusBadge(status: string, credited: boolean): { label: string; cls: string } {
  if (status === 'SUCCESS' && credited) {
    return { label: 'Crédité', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' };
  }
  if (status === 'SUCCESS') {
    return { label: 'Confirmé · Vérification en cours', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/30' };
  }
  if (status === 'FAILED') {
    return { label: 'Échec', cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30' };
  }
  if (status === 'CANCELLED') {
    return { label: 'Annulé', cls: 'bg-slate-500/20 text-slate-300 border-slate-400/30' };
  }
  return { label: 'En attente', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30' };
}

export const SasPayDepositPanel: React.FC<SasPayDepositPanelProps> = ({
  profile,
  saspayConfig,
  saspaySettings,
  payments,
  onSwitchToManual,
  onNotify,
}) => {
  const [flow, setFlow] = useState<'softpay' | 'checkout'>('softpay');
  const [amount, setAmount] = useState('3500');
  const [phone, setPhone] = useState(profile.phoneNumber || '');
  const [networkCode, setNetworkCode] = useState(
    DEFAULT_NETWORK_SUGGESTIONS[profile.countryCode]?.[0]?.code || 'mtn_cm'
  );
  const [preOtp, setPreOtp] = useState('');
  const [postOtp, setPostOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [activeIntentKey, setActiveIntentKey] = useState<string>(() => generateIdempotencyKey());
  const [lastResult, setLastResult] = useState<SasPayApiResponsePayload | null>(null);
  const [sessionPayments, setSessionPayments] = useState<SasPayPaymentRecord[]>([]);

  const countryInfo = getCountryByCode(profile.countryCode);
  const networkOptions = useMemo(
    () => DEFAULT_NETWORK_SUGGESTIONS[profile.countryCode] || [],
    [profile.countryCode]
  );

  const visiblePayments = useMemo(() => {
    const byId = new Map<string, SasPayPaymentRecord>();
    for (const p of sessionPayments) byId.set(p.paymentId, p);
    for (const p of payments) byId.set(p.paymentId, p);
    return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [payments, sessionPayments]);

  const numericAmount = Math.max(0, Math.round(Number(amount) || 0));

  const upsertSessionPayment = (record: SasPayPaymentRecord) => {
    setSessionPayments((prev) => {
      const filtered = prev.filter((item) => item.paymentId !== record.paymentId);
      return [record, ...filtered].slice(0, 15);
    });
  };

  const updateSessionPaymentStatus = (
    paymentId: string,
    patch: Partial<SasPayPaymentRecord>
  ) => {
    setSessionPayments((prev) =>
      prev.map((item) =>
        item.paymentId === paymentId ? { ...item, ...patch, updatedAtMs: Date.now() } : item
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saspayConfig.isConfigured) {
      onNotify(
        'error',
        'Service temporairement indisponible — utilisez le dépôt avec référence.'
      );
      return;
    }
    if (numericAmount < MIN_DEPOSIT_FCFA) {
      onNotify('error', `Dépôt minimum : ${formatFCFA(MIN_DEPOSIT_FCFA)}.`);
      return;
    }

    setBusy(true);
    try {
      if (flow === 'softpay') {
        if (!phone.trim() || !networkCode.trim()) {
          throw new Error('Renseignez votre numéro de téléphone et votre opérateur Mobile Money.');
        }
        const usedKey = activeIntentKey;
        const res = await initiateSoftpayDeposit({
          userId: profile.uid,
          userName: profile.displayName,
          idempotencyKey: usedKey,
          amount: numericAmount,
          currency: 'XAF',
          country: profile.countryCode,
          network: networkCode.trim(),
          phone: phone.trim(),
          email: profile.email,
          feeChargeMode: saspaySettings.feeChargeMode,
          otp: preOtp.trim() || undefined,
        });
        setLastResult(res);
        setPreOtp('');
        setActiveIntentKey(generateIdempotencyKey());

        if (res.id) {
          upsertSessionPayment({
            id: res.id,
            paymentId: res.id,
            flowType: 'softpay',
            userId: profile.uid,
            userName: profile.displayName,
            idempotencyKey: usedKey,
            amount: formatSasPayDecimal(numericAmount),
            charged: res.charged ? formatSasPayDecimal(res.charged) : undefined,
            netAmount: res.net_amount ? formatSasPayDecimal(res.net_amount) : undefined,
            feeChargeMode: saspaySettings.feeChargeMode,
            currency: (res.currency || 'XAF').toUpperCase(),
            country: profile.countryCode,
            network: networkCode.trim(),
            phone: phone.trim(),
            checkoutUrl: res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url) ? res.checkout_url : undefined,
            status: res.status || 'PENDING',
            credited: false,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          });
        }

        if (res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url)) {
          onNotify(
            'success',
            'Paiement initialisé. Ouvrez la page de paiement sécurisée pour finaliser.'
          );
        } else {
          onNotify(
            'success',
            `Demande envoyée (${statusLabel(res.status)}). Validez sur votre téléphone puis vérifiez le paiement.`
          );
        }
      } else {
        const res = await initiateHostedCheckoutDeposit({
          userId: profile.uid,
          userName: profile.displayName,
          amount: numericAmount,
          currency: 'XAF',
          country: profile.countryCode,
          phone: phone.trim(),
          email: profile.email,
          feeChargeMode: saspaySettings.feeChargeMode,
        });
        setLastResult(res);

        if (res.id) {
          upsertSessionPayment({
            id: res.id,
            paymentId: res.id,
            flowType: 'checkout',
            userId: profile.uid,
            userName: profile.displayName,
            idempotencyKey: res.idempotencyKey || '',
            amount: formatSasPayDecimal(numericAmount),
            charged: res.charged ? formatSasPayDecimal(res.charged) : undefined,
            netAmount: res.net_amount ? formatSasPayDecimal(res.net_amount) : undefined,
            feeChargeMode: saspaySettings.feeChargeMode,
            currency: (res.currency || 'XAF').toUpperCase(),
            country: profile.countryCode,
            phone: phone.trim(),
            checkoutUrl: res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url) ? res.checkout_url : undefined,
            status: res.status || 'PENDING',
            credited: false,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          });
        }

        if (res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url)) {
          onNotify('success', 'Session sécurisée créée. Ouvrez la page de paiement pour continuer.');
        } else {
          onNotify('success', 'Demande enregistrée. Vérifiez le paiement après validation.');
        }
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Échec de l’initialisation du paiement en ligne.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPostOtp = async (paymentId: string) => {
    if (!postOtp.trim()) {
      onNotify('error', 'Saisissez le code de confirmation (OTP) reçu.');
      return;
    }
    setBusyPaymentId(paymentId);
    try {
      const res = await confirmSasPayOtp(paymentId, postOtp.trim());
      setLastResult(res);
      setPostOtp('');
      updateSessionPaymentStatus(paymentId, { status: res.status });
      onNotify('success', `Code transmis. Statut actuel : ${statusLabel(res.status)}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Code de confirmation refusé.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleVerify = async (record: SasPayPaymentRecord) => {
    setBusyPaymentId(record.paymentId);
    try {
      const res = await verifyAndSyncSasPayPayment(record);
      setLastResult(res);
      updateSessionPaymentStatus(record.paymentId, {
        status: res.status,
        charged: res.charged ? formatSasPayDecimal(res.charged) : record.charged,
        netAmount: res.net_amount ? formatSasPayDecimal(res.net_amount) : record.netAmount,
        checkoutUrl:
          res.checkout_url && isSafeHttpsCheckoutUrl(res.checkout_url)
            ? res.checkout_url
            : record.checkoutUrl,
      });
      if (res.status === 'SUCCESS') {
        onNotify(
          'success',
          `Paiement confirmé (${res.net_amount || record.amount} ${res.currency || record.currency}). Le crédit de votre Portefeuille Dépôt est en cours de validation.`
        );
      } else {
        onNotify('success', `Statut actualisé : ${statusLabel(res.status)}.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Vérification impossible pour le moment.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleRetry = async (record: SasPayPaymentRecord) => {
    setBusyPaymentId(record.paymentId);
    try {
      const res = await retrySasPayPayment(record.paymentId, record.idempotencyKey);
      setLastResult(res);
      updateSessionPaymentStatus(record.paymentId, { status: res.status });
      onNotify('success', `Nouvelle tentative lancée (${statusLabel(res.status)}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Relance impossible pour le moment.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleCancel = async (sessionId: string) => {
    setBusyPaymentId(sessionId);
    try {
      await cancelSasPayCheckoutSession(sessionId);
      updateSessionPaymentStatus(sessionId, { status: 'CANCELLED' });
      onNotify('success', 'Session de paiement annulée.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Annulation impossible.');
    } finally {
      setBusyPaymentId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      <div
        className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${
          saspayConfig.isConfigured
            ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-100'
            : 'bg-amber-500/10 border-amber-400/30 text-amber-100'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0 text-[#E6B949]" />
          <div>
            <p className="font-bold text-white">
              {saspayConfig.isConfigured
                ? 'Paiement en ligne sécurisé disponible'
                : 'Service temporairement indisponible — utilisez le dépôt avec référence'}
            </p>
            <p className="text-[11px] opacity-85 mt-0.5">
              Chaque paiement est vérifié avant le crédit de votre Portefeuille Dépôt.
            </p>
          </div>
        </div>
        {!saspayConfig.isConfigured && saspaySettings.manualDepositFallback && onSwitchToManual && (
          <button
            type="button"
            onClick={onSwitchToManual}
            className="px-3 py-1.5 rounded-lg bg-[#E6B949] text-[#081124] font-bold text-[11px] cursor-pointer"
          >
            Dépôt avec référence
          </button>
        )}
      </div>

      {/* Flow Selector */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#070E1F] border border-white/10">
        <button
          type="button"
          onClick={() => setFlow('softpay')}
          className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            flow === 'softpay'
              ? 'bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124]'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>Mobile Money (push direct)</span>
        </button>
        <button
          type="button"
          onClick={() => setFlow('checkout')}
          className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            flow === 'checkout'
              ? 'bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124]'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Carte / Page de paiement sécurisée</span>
        </button>
      </div>

      {/* Payment Initiation Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="online-pay-amount" className="text-xs font-semibold text-slate-300">
              Montant du dépôt (min. {formatFCFA(MIN_DEPOSIT_FCFA)})
            </label>
            <input
              id="online-pay-amount"
              type="number"
              min={MIN_DEPOSIT_FCFA}
              step="100"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1F] border border-white/15 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-[#E6B949]"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="online-pay-phone" className="text-xs font-semibold text-slate-300">
              Téléphone ({countryInfo.name})
            </label>
            <input
              id="online-pay-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+2376XXXXXXXX"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1F] border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-[#E6B949]"
              required={flow === 'softpay'}
            />
          </div>
        </div>

        {flow === 'softpay' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="online-pay-network" className="text-xs font-semibold text-slate-300">
                Opérateur Mobile Money
              </label>
              <select
                id="online-pay-network"
                value={networkCode}
                onChange={(e) => setNetworkCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1F] border border-white/15 text-sm text-white focus:outline-none focus:border-[#E6B949]"
                required
              >
                {networkOptions.map((n) => (
                  <option key={n.code} value={n.code}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="online-pay-pre-otp" className="text-xs font-semibold text-slate-300">
                Code de confirmation (OTP) préalable (optionnel)
              </label>
              <input
                id="online-pay-pre-otp"
                type="text"
                value={preOtp}
                onChange={(e) => setPreOtp(e.target.value)}
                placeholder="Laisser vide si non demandé"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070E1F] border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-[#E6B949]"
              />
            </div>
          </div>
        )}

        <p className="text-[11px] text-slate-400">
          Aucun solde n’est crédité tant que le paiement n’est pas confirmé. Les opérations en attente sont automatiquement contrôlées après validation.
        </p>

        <button
          type="submit"
          disabled={busy || !saspayConfig.isConfigured}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#15803D] text-white font-bold text-sm hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy
            ? 'Initialisation du paiement...'
            : flow === 'softpay'
            ? `Déposer ${formatFCFA(numericAmount)} par Mobile Money`
            : `Continuer vers la page sécurisée (${formatFCFA(numericAmount)})`}
        </button>
      </form>

      {/* Latest Payment Response Box */}
      {lastResult && (
        <div className="rounded-xl bg-[#070E1F] border border-white/15 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-white">
                Référence : <span className="font-mono text-[#E6B949]">{lastResult.id || '—'}</span>
              </p>
              <p className="text-slate-400 mt-0.5">
                Statut : <strong className="text-white">{statusLabel(lastResult.status)}</strong> · Montant : {lastResult.amount || '—'} {lastResult.currency || 'XAF'}
              </p>
            </div>
          </div>

          {lastResult.checkout_url && isSafeHttpsCheckoutUrl(lastResult.checkout_url) && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={lastResult.checkout_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E6B949] text-[#081124] font-bold text-xs hover:brightness-105"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir la page de paiement sécurisée</span>
              </a>
            </div>
          )}

          {lastResult.id && lastResult.status === 'PENDING' && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
              <KeyRound className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={postOtp}
                onChange={(e) => setPostOtp(e.target.value)}
                placeholder="Code de confirmation (OTP)"
                className="px-3 py-1.5 rounded-lg bg-[#0B152A] border border-white/15 text-xs text-white font-mono focus:outline-none focus:border-[#E6B949]"
              />
              <button
                type="button"
                disabled={busyPaymentId === lastResult.id}
                onClick={() => void handleConfirmPostOtp(lastResult.id)}
                className="px-3 py-1.5 rounded-lg border border-white/20 bg-white/5 hover:bg-white/10 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                Confirmer le code
              </button>
            </div>
          )}
        </div>
      )}

      {/* User's Payment History */}
      {visiblePayments.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-white/10">
          <h4 className="text-sm font-bold text-white">Mes paiements en ligne ({visiblePayments.length})</h4>
          <div className="space-y-2.5">
            {visiblePayments.map((p) => {
              const badge = statusBadge(p.status, p.credited);
              const isBusy = busyPaymentId === p.paymentId;
              return (
                <div
                  key={p.id}
                  className="rounded-xl bg-[#070E1F] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-white">{p.paymentId}</span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {p.flowType === 'checkout' ? 'Page sécurisée' : 'Mobile Money'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono">
                      Montant : {p.amount} {p.currency}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {p.checkoutUrl && isSafeHttpsCheckoutUrl(p.checkoutUrl) && p.status === 'PENDING' && (
                      <a
                        href={p.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E6B949]/15 border border-[#E6B949]/40 text-[#E6B949] font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Payer</span>
                      </a>
                    )}
                    {!p.credited && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleVerify(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Vérifier le paiement</span>
                      </button>
                    )}
                    {p.status === 'FAILED' && p.flowType === 'softpay' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRetry(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Relancer</span>
                      </button>
                    )}
                    {p.status === 'PENDING' && p.flowType === 'checkout' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCancel(p.paymentId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-300 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Annuler</span>
                      </button>
                    )}
                    {p.credited && (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Crédité</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
