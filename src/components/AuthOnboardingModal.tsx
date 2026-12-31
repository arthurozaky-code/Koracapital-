import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Globe, Lock, Search, ShieldCheck, X } from 'lucide-react';
import {
  DISPLAY_CURRENCIES,
  fetchEligibleCountries,
  findGlobalCountry,
  GLOBAL_COUNTRIES,
} from '../constants/globalCountries';
import { MOBILE_OPERATORS } from '../constants/koraData';
import { EMPLOYEE_CODE_PATTERN, verifyEmployeeInviteCode } from '../services/employeeOpsService';
import { createInvestorProfile } from '../services/koraService';
import { DisplayCurrencyCode, GlobalCountry, MobileOperatorId, UserProfile } from '../types/kora';

interface AuthOnboardingModalProps {
  isOpen: boolean;
  authUser: User | null;
  initialReferralCode?: string;
  initialTeamCode?: string;
  onGoogleSignIn: () => Promise<void>;
  onProfileCreated: (profile: UserProfile) => void;
  onClose: () => void;
}

export const AuthOnboardingModal: React.FC<AuthOnboardingModalProps> = ({
  isOpen,
  authUser,
  initialReferralCode = '',
  initialTeamCode = '',
  onGoogleSignIn,
  onProfileCreated,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState(authUser?.displayName || '');
  const [eligibleCountries, setEligibleCountries] = useState<GlobalCountry[]>(GLOBAL_COUNTRIES);
  const [countrySearch, setCountrySearch] = useState('');
  const [countryCode, setCountryCode] = useState<string>('CM');
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>('XAF');
  const [preferredOperator, setPreferredOperator] = useState<MobileOperatorId>('orange');
  const [phoneNumber, setPhoneNumber] = useState('+237 ');
  const [referralCodeInput, setReferralCodeInput] = useState(initialReferralCode);
  const [teamCodeInput, setTeamCodeInput] = useState(initialTeamCode);
  const [teamCodeStatus, setTeamCodeStatus] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle');
  const [teamCodeFeedback, setTeamCodeFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialReferralCode) setReferralCodeInput(initialReferralCode);
  }, [initialReferralCode]);

  const hasOfficialTeamInvite = Boolean(initialTeamCode && initialTeamCode.trim());

  useEffect(() => {
    if (initialTeamCode) {
      const normalized = initialTeamCode.trim().toUpperCase();
      setTeamCodeInput(normalized);
      if (EMPLOYEE_CODE_PATTERN.test(normalized)) {
        let active = true;
        setTeamCodeStatus('checking');
        setTeamCodeFeedback(null);
        void verifyEmployeeInviteCode(normalized).then((check) => {
          if (!active) return;
          if (check.valid) {
            setTeamCodeStatus('valid');
            setTeamCodeFeedback('Code d’équipe employé officiel vérifié et actif.');
          } else {
            setTeamCodeStatus('invalid');
            setTeamCodeFeedback(check.error || 'Code d’équipe invalide ou désactivé.');
          }
        });
        return () => {
          active = false;
        };
      }
    } else {
      setTeamCodeInput('');
      setTeamCodeStatus('idle');
      setTeamCodeFeedback(null);
    }
  }, [initialTeamCode]);

  useEffect(() => {
    if (authUser?.displayName && !displayName) {
      setDisplayName(authUser.displayName);
    }
  }, [authUser?.displayName, displayName]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void fetchEligibleCountries().then((list) => {
      if (!active || list.length === 0) return;
      setEligibleCountries(list);
      setCountryCode((prev) => (list.some((c) => c.code === prev) ? prev : list[0].code));
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return eligibleCountries;
    return eligibleCountries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q)
    );
  }, [countrySearch, eligibleCountries]);

  if (!isOpen) return null;

  const selectedCountry = findGlobalCountry(countryCode);

  const handleCountryChange = (newCode: string) => {
    setCountryCode(newCode);
    const country = findGlobalCountry(newCode);
    setPreferredOperator(country.operators[0] || 'orange');
    setDisplayCurrency(country.defaultCurrency || 'XAF');
    setPhoneNumber(`${country.dialCode} `);
  };

  const handleCheckTeamCode = async () => {
    const normalized = teamCodeInput.trim().toUpperCase();
    setTeamCodeInput(normalized);
    if (!EMPLOYEE_CODE_PATTERN.test(normalized)) {
      setTeamCodeStatus('invalid');
      setTeamCodeFeedback('Format attendu : KCE-XXXX-XXXX ou KCD-XXXX-XXXX.');
      return;
    }
    setTeamCodeStatus('checking');
    setTeamCodeFeedback(null);
    const check = await verifyEmployeeInviteCode(normalized);
    if (check.valid) {
      setTeamCodeStatus('valid');
      setTeamCodeFeedback('Code d’équipe vérifié et actif.');
    } else {
      setTeamCodeStatus('invalid');
      setTeamCodeFeedback(check.error || 'Code invalide ou désactivé.');
    }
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
      setErrorMsg('Veuillez saisir un numéro de téléphone valide avec indicatif international.');
      return;
    }

    if (!eligibleCountries.some((c) => c.code === countryCode)) {
      setErrorMsg('Votre pays n’est pas encore éligible à la plateforme.');
      return;
    }

    const cleanReferral = (referralCodeInput || initialReferralCode || '').trim().toUpperCase();
    if (cleanReferral && !/^[A-Z0-9_-]{6,24}$/.test(cleanReferral)) {
      setErrorMsg(
        'Format de code de parrainage invalide (ex. KORA-ABC123). Laissez vide si vous n’en avez pas.'
      );
      return;
    }

    const normalizedTeamCode = hasOfficialTeamInvite ? teamCodeInput.trim().toUpperCase() : '';
    if (hasOfficialTeamInvite) {
      if (!normalizedTeamCode || !EMPLOYEE_CODE_PATTERN.test(normalizedTeamCode)) {
        setErrorMsg(
          'Code d’équipe employé invalide (format KCE-XXXX-XXXX ou KCD-XXXX-XXXX).'
        );
        return;
      }
      if (teamCodeStatus === 'invalid') {
        setErrorMsg(
          teamCodeFeedback || 'Ce code d’équipe employé n’est plus actif.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const profile = await createInvestorProfile({
        uid: authUser.uid,
        email: authUser.email || '',
        displayName: cleanName,
        countryCode,
        displayCurrency,
        phoneNumber: cleanPhone,
        preferredOperator,
        referralCodeInput: cleanReferral,
        ...(hasOfficialTeamInvite && normalizedTeamCode
          ? { employeeTeamCode: normalizedTeamCode }
          : {}),
      });
      try {
        window.localStorage.removeItem('kora_pending_ref');
        window.localStorage.removeItem('kora_pending_team');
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
      className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-[#FFFFFF] border border-[#BFDBFE] rounded-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto p-5 sm:p-7 text-[#1E293B] relative shadow-2xl my-2 sm:my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute top-4 right-4 p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {!authUser ? (
          <div className="space-y-5">
            <div className="space-y-2 pr-8">
              <p className="text-xs font-medium text-[#1E40AF] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>Plateforme internationale sécurisée</span>
              </p>
              <h2 id="auth-modal-title" className="text-2xl font-extrabold tracking-tight text-[#0F172A] font-display">
                Ouvrir ou accéder à votre compte
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                Authentifiez-vous via Google pour obtenir votre identifiant membre unique <strong className="font-mono text-[#1E40AF]">KC-M-...</strong>. Aucun code de parrainage obligatoire : un bonus de <strong className="text-emerald-700">+500 FCFA</strong> est crédité et verrouillé pour investir sur votre 1er dépôt vérifié (≥ 3 500 FCFA).
              </p>
            </div>

            {(initialReferralCode || initialTeamCode) && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-700 space-y-1">
                {initialReferralCode && (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Parrainage détecté : <strong className="font-mono">{initialReferralCode}</strong>
                    </span>
                  </div>
                )}
                {initialTeamCode && (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Code d’équipe employé pré-rempli : <strong className="font-mono">{initialTeamCode.slice(0, 5)}**-**{initialTeamCode.slice(-2)}</strong>
                    </span>
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-700">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleClick}
              className="w-full py-3.5 px-5 rounded-xl bg-[#1E40AF] text-white font-extrabold text-sm transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 hover:brightness-105"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1E40AF]" />
                Données protégées &amp; code employé vérifié
              </span>
              <span>Référence comptable : FCFA (XAF)</span>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleOnboardingSubmit(e)} className="space-y-4">
            <div className="space-y-1 pr-8">
              <p className="text-xs font-medium text-[#1E40AF]">Activation internationale du compte</p>
              <h2 id="auth-modal-title" className="text-xl font-extrabold tracking-tight text-[#0F172A] font-display">
                Finalisez votre inscription KoraCapital
              </h2>
              <p className="text-xs text-[#64748B]">
                Statut initial : <strong className="text-[#0F172A]">Stagiaire</strong> · {authUser.email}
              </p>
            </div>

            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-xs text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* CONDITIONAL EMPLOYEE TEAM CODE: visible, locked & non-blocking unless invited by an official employee */}
            <div
              className={`rounded-xl p-3.5 space-y-2 border ${
                hasOfficialTeamInvite
                  ? 'bg-[#F8FAFC] border-[#BFDBFE]'
                  : 'bg-[#F8FAFC]/95 border-[#E2E8F0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  className={`block text-xs font-bold ${
                    hasOfficialTeamInvite ? 'text-[#1E40AF]' : 'text-[#64748B]'
                  }`}
                  htmlFor="onb-team-code"
                >
                  {hasOfficialTeamInvite
                    ? 'Code d’équipe employé officiel *'
                    : 'Code d’équipe employé (verrouillé)'}
                </label>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#64748B]">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>{hasOfficialTeamInvite ? 'Lien officiel actif' : 'Non requis'}</span>
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id="onb-team-code"
                  type="text"
                  disabled={!hasOfficialTeamInvite}
                  required={hasOfficialTeamInvite}
                  maxLength={14}
                  value={teamCodeInput}
                  onChange={(e) => {
                    if (!hasOfficialTeamInvite) return;
                    setTeamCodeInput(e.target.value.toUpperCase());
                    setTeamCodeStatus('idle');
                    setTeamCodeFeedback(null);
                  }}
                  placeholder={hasOfficialTeamInvite ? 'Ex. KCE-ABCD-2345' : 'Réservé aux liens d’employés officiels'}
                  className={`flex-1 bg-[#FFFFFF] border rounded-lg px-3 py-2 text-sm font-mono tracking-wider focus:outline-none ${
                    !hasOfficialTeamInvite
                      ? 'border-[#E2E8F0] text-slate-500 placeholder-[#94A3B8] cursor-not-allowed opacity-75'
                      : teamCodeStatus === 'valid'
                        ? 'border-emerald-400 text-[#0F172A] placeholder-[#94A3B8]'
                        : teamCodeStatus === 'invalid'
                          ? 'border-rose-400 text-[#0F172A] placeholder-[#94A3B8]'
                          : 'border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8] focus:border-[#BFDBFE]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => void handleCheckTeamCode()}
                  disabled={!hasOfficialTeamInvite || teamCodeStatus === 'checking' || !teamCodeInput.trim()}
                  className="px-3.5 py-2 rounded-lg bg-[#F1F5F9] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {teamCodeStatus === 'checking' ? 'Vérif...' : 'Vérifier'}
                </button>
              </div>
              {hasOfficialTeamInvite ? (
                teamCodeFeedback ? (
                  <p
                    className={`text-[11px] flex items-center gap-1.5 ${
                      teamCodeStatus === 'valid' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {teamCodeStatus === 'valid' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span>{teamCodeFeedback}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Invitation d’un employé officiel détectée : vérifiez le code pour rejoindre son équipe.
                  </p>
                )
              ) : (
                <p className="text-[11px] text-[#64748B] leading-relaxed">
                  Verrouillé tant que l’invitation ne provient pas d’un employé officiel KoraCapital. Cela ne bloque pas votre inscription.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#475569]" htmlFor="onb-name">
                Nom complet du titulaire
              </label>
              <input
                id="onb-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex. Samuel Mbarga"
                className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#475569]" htmlFor="onb-country">
                  Sélectionnez votre pays
                </label>
                <div className="relative w-40">
                  <Search className="w-3 h-3 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                    placeholder="Rechercher un pays..."
                    aria-label="Rechercher votre pays"
                    className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg pl-7 pr-2 py-1 text-[11px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  id="onb-country"
                  value={countryCode}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                >
                  {filteredCountries.length === 0 ? (
                    <option value="">Aucun pays éligible trouvé</option>
                  ) : (
                    filteredCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.dialCode})
                      </option>
                    ))
                  )}
                </select>

                <select
                  id="onb-currency"
                  aria-label="Devise d'affichage"
                  value={displayCurrency}
                  onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode)}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                >
                  {DISPLAY_CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Si votre pays n’apparaît pas dans cette liste, la plateforme n’est pas encore disponible dans votre région.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#475569]" htmlFor="onb-operator">
                  Opérateur / Canal préféré
                </label>
                <select
                  id="onb-operator"
                  value={preferredOperator}
                  onChange={(e) => setPreferredOperator(e.target.value as MobileOperatorId)}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
                >
                  {selectedCountry.operators.map((opId) => (
                    <option key={opId} value={opId}>
                      {MOBILE_OPERATORS[opId].name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#475569]" htmlFor="onb-phone">
                  Téléphone ({selectedCountry.dialCode})
                </label>
                <input
                  id="onb-phone"
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder={`${selectedCountry.dialCode} ...`}
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2.5 text-xs font-mono text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#475569]" htmlFor="onb-ref">
                Code de parrainage{' '}
                <span className={initialReferralCode ? 'text-emerald-700' : 'text-[#64748B]'}>
                  {initialReferralCode ? '(rattaché automatiquement)' : '(facultatif)'}
                </span>
              </label>
              <input
                id="onb-ref"
                type="text"
                value={referralCodeInput}
                readOnly={Boolean(initialReferralCode)}
                onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                placeholder="Ex. KORA-ABC123 (laissez vide si vous n’avez pas de parrain)"
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-mono text-[#0F172A] placeholder-[#94A3B8] focus:outline-none ${
                  initialReferralCode
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-not-allowed'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] focus:border-[#BFDBFE]'
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 rounded-xl bg-[#1E40AF] text-white font-extrabold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 hover:brightness-105"
            >
              <span>{submitting ? 'Vérification & création...' : 'Créer mon compte KoraCapital'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
