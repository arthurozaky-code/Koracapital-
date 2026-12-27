import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import { CEMAC_COUNTRIES, MOBILE_OPERATORS } from '../constants/koraData';
import { createInvestorProfile } from '../services/koraService';
import { CemacCountryCode, MobileOperatorId, UserProfile } from '../types/kora';

interface AuthOnboardingModalProps {
  isOpen: boolean;
  authUser: User | null;
  initialReferralCode?: string;
  onGoogleSignIn: () => Promise<void>;
  onProfileCreated: (profile: UserProfile) => void;
  onClose: () => void;
}

export const AuthOnboardingModal: React.FC<AuthOnboardingModalProps> = ({
  isOpen,
  authUser,
  initialReferralCode = '',
  onGoogleSignIn,
  onProfileCreated,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(authUser?.displayName || '');
  const [countryCode, setCountryCode] = useState<CemacCountryCode>('CM');
  const [preferredOperator, setPreferredOperator] = useState<MobileOperatorId>('orange');
  const [phoneNumber, setPhoneNumber] = useState('+237 ');
  const [referralCodeInput, setReferralCodeInput] = useState(initialReferralCode);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialReferralCode) {
      setReferralCodeInput(initialReferralCode);
    }
  }, [initialReferralCode]);

  useEffect(() => {
    if (authUser?.displayName && !displayName) {
      setDisplayName(authUser.displayName);
    }
  }, [authUser?.displayName, displayName]);

  if (!isOpen) return null;

  const selectedCountry = CEMAC_COUNTRIES.find((c) => c.code === countryCode) || CEMAC_COUNTRIES[0];

  const handleCountryChange = (newCode: CemacCountryCode) => {
    setCountryCode(newCode);
    const country = CEMAC_COUNTRIES.find((c) => c.code === newCode) || CEMAC_COUNTRIES[0];
    setPreferredOperator(country.operators[0]);
    setPhoneNumber(`${country.dialCode} `);
  };

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'La connexion Google a été interrompue.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    setErrorMsg(null);

    const cleanName = (displayName || authUser.displayName || '').trim();
    if (cleanName.length < 2) {
      setErrorMsg('Veuillez renseigner votre nom complet (minimum 2 caractères).');
      return;
    }

    const cleanPhone = phoneNumber.trim();
    if (!/^[+0-9 ]{6,24}$/.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 8) {
      setErrorMsg('Veuillez saisir un numéro Mobile Money CEMAC valide.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await createInvestorProfile({
        uid: authUser.uid,
        email: authUser.email || '',
        displayName: cleanName,
        countryCode,
        phoneNumber: cleanPhone,
        preferredOperator,
        referralCodeInput: referralCodeInput || initialReferralCode,
      });
      try {
        window.localStorage.removeItem('kora_pending_ref');
      } catch {
        // Ignore storage errors
      }
      onProfileCreated(profile);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de finaliser la création du profil.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-[#111827] border border-white/10 rounded-xl w-full max-w-lg p-6 sm:p-8 text-slate-100 relative shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute top-5 right-5 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {!authUser ? (
          <div className="space-y-6">
            <div className="space-y-2 pr-8">
              <p className="text-xs font-medium text-amber-400">Espace Investisseur CEMAC</p>
              <h2 id="auth-modal-title" className="text-2xl font-bold tracking-tight text-white">
                Ouvrir ou accéder à votre portefeuille
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Authentifiez-vous via Google pour sécuriser votre compte KoraCapital et configurer votre numéro Mobile Money.
              </p>
            </div>

            {initialReferralCode && (
              <div className="bg-emerald-950/50 border border-emerald-500/30 rounded-lg px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Lien de parrainage rattaché automatiquement :{' '}
                  <strong className="font-mono">{initialReferralCode}</strong> (aucune saisie requise)
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="bg-red-950/60 border border-red-500/40 rounded-lg px-4 py-3 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleClick}
              className="w-full py-3.5 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Session chiffrée Firebase Auth
              </span>
              <span>Zone FCFA · Retrait dès 2 000 FCFA</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleOnboardingSubmit} className="space-y-4">
            <div className="space-y-1.5 pr-8">
              <p className="text-xs font-medium text-amber-400">Activation du profil Mobile Money</p>
              <h2 id="auth-modal-title" className="text-xl font-bold tracking-tight text-white">
                Configurez votre compte CEMAC
              </h2>
              <p className="text-xs text-slate-400">
                Connecté en tant que <span className="text-slate-200">{authUser.email}</span>
              </p>
            </div>

            {errorMsg && (
              <div className="bg-red-950/60 border border-red-500/40 rounded-lg px-3.5 py-2.5 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300" htmlFor="onb-name">
                Nom complet du titulaire
              </label>
              <input
                id="onb-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex. Samuel Mbarga"
                className="w-full bg-[#090D16] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300" htmlFor="onb-country">
                  Pays CEMAC
                </label>
                <select
                  id="onb-country"
                  value={countryCode}
                  onChange={(e) => handleCountryChange(e.target.value as CemacCountryCode)}
                  className="w-full bg-[#090D16] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  {CEMAC_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300" htmlFor="onb-operator">
                  Opérateur Mobile Money
                </label>
                <select
                  id="onb-operator"
                  value={preferredOperator}
                  onChange={(e) => setPreferredOperator(e.target.value as MobileOperatorId)}
                  className="w-full bg-[#090D16] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  {selectedCountry.operators.map((opId) => (
                    <option key={opId} value={opId}>
                      {MOBILE_OPERATORS[opId].name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300" htmlFor="onb-phone">
                Numéro Mobile Money ({selectedCountry.dialCode})
              </label>
              <input
                id="onb-phone"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder={`${selectedCountry.dialCode} 6XX XXX XXX`}
                className="w-full bg-[#090D16] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300" htmlFor="onb-ref">
                Code de parrainage {initialReferralCode ? '(rattaché automatiquement)' : '(optionnel)'}
              </label>
              <input
                id="onb-ref"
                type="text"
                value={referralCodeInput}
                readOnly={Boolean(initialReferralCode)}
                onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                placeholder="Ex. KORA-ABC123"
                className={`w-full border rounded-lg px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:outline-none ${
                  initialReferralCode
                    ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200 cursor-not-allowed'
                    : 'bg-[#090D16] border-white/15 focus:border-amber-400'
                }`}
              />
              {initialReferralCode && (
                <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Lien détecté et appliqué automatiquement — aucune action requise.</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-2"
            >
              <span>{submitting ? 'Création du portefeuille...' : 'Activer mon portefeuille'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
