import React, { useState } from 'react';
import { ArrowRight, Calculator, Check, Globe2, ShieldCheck } from 'lucide-react';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  CEMAC_COUNTRIES,
  formatFCFA,
  HERO_IMAGE_URL,
  INVESTMENT_PLANS,
  MIN_WITHDRAWAL_FCFA,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
  WITHDRAWAL_FEE_RATE,
} from '../constants/koraData';
import { CemacCountryCode, InvestmentPlan } from '../types/kora';
import { ProductImage } from './ProductImage';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  isAuthenticated: boolean;
  hasProfile: boolean;
  onOpenAuth: (preselectedPlan?: InvestmentPlan) => void;
  onGoToDashboard: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  isAuthenticated,
  hasProfile,
  onOpenAuth,
  onGoToDashboard,
}) => {
  const [simPlanId, setSimPlanId] = useState<string>('starter');
  const [selectedCountryCode, setSelectedCountryCode] = useState<CemacCountryCode>('CM');

  const simPlan = INVESTMENT_PLANS.find((p) => p.id === simPlanId) || INVESTMENT_PLANS[0];
  const simCapital = simPlan.amount;
  const simDaily = simPlan.dailyGain;
  const simTotalGross = simPlan.totalReturn;
  const simNetAfterFee = Math.round(simTotalGross * (1 - WITHDRAWAL_FEE_RATE));

  const activeCountry =
    CEMAC_COUNTRIES.find((c) => c.code === selectedCountryCode) || CEMAC_COUNTRIES[0];

  const handlePrimaryAction = (plan?: InvestmentPlan) => {
    if (isAuthenticated && hasProfile) {
      onGoToDashboard();
    } else {
      onOpenAuth(plan);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 selection:bg-amber-500/30 selection:text-amber-200">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#090D16]/90 backdrop-blur-md border-b border-white/8">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          <a
            href="#accueil"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            KoraCapital
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#produits"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Produits
            </a>
            <a
              href="#simulateur"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Simulateur
            </a>
            <a
              href="#cemac"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              CEMAC
            </a>
            <a
              href="#parrainage"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Parrainage
            </a>
          </nav>

          <button
            type="button"
            onClick={() => handlePrimaryAction()}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated && hasProfile ? 'Mon portefeuille' : 'Ouvrir un compte'}
          </button>
        </div>
      </header>

      <main id="accueil">
        {/* Hero Split Section */}
        <section className="max-w-[1440px] mx-auto px-6 lg:px-10 pt-10 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-amber-400 tracking-wide">
                Zone CEMAC · Franc CFA (XAF) · Retraits dès 2 000 FCFA
              </p>

              <h1
                className="font-display font-bold text-white tracking-tight text-balance leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)' }}
              >
                Investissez à long terme en FCFA avec double portefeuille séparé
              </h1>

              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                Accédez à 6 paliers sectoriels de 3 500 à 50 000 FCFA sur 90 à 180 jours (1 souscription par palier). Vos gains quotidiens sont versés dans un Portefeuille Retrait dédié dès {formatFCFA(MIN_WITHDRAWAL_FCFA)}, tandis que tout nouvel investissement passe par un Portefeuille Dépôt vérifié manuellement.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => handlePrimaryAction()}
                  className="px-6 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>
                    {isAuthenticated && hasProfile
                      ? 'Accéder au tableau de bord 4K'
                      : 'Créer mon portefeuille'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#produits"
                  className="px-5 py-3.5 rounded-lg border border-white/15 hover:border-white/30 text-slate-200 hover:text-white font-medium text-sm transition-colors whitespace-nowrap shrink-0"
                >
                  Explorer les 6 produits
                </a>
                <PWAInstallButton
                  className="!py-3.5 !px-5 !rounded-lg !text-sm"
                  onOpenCenter={() => handlePrimaryAction()}
                />
              </div>
            </div>

            <div className="lg:col-span-6 min-h-[300px] lg:min-h-[440px]">
              <div className="relative h-full w-full rounded-xl overflow-hidden border border-white/10 bg-[#111827]">
                <ProductImage
                  src={HERO_IMAGE_URL}
                  alt="Architecture financière moderne en Afrique Centrale CEMAC"
                  sectorLabel="Centre financier CEMAC"
                  className="w-full h-full object-cover aspect-[16/9] lg:aspect-auto"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#090D16]/85 via-[#090D16]/25 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs text-amber-300 font-medium">
                      Exemple palier d’entrée
                    </p>
                    <p className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">
                      3 500 FCFA → 50 FCFA / jour · 90 jours
                    </p>
                  </div>
                  <span className="text-xs text-slate-300">
                    Total contractuel : 4 500 FCFA
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Proof Strip */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-white/10 pt-8">
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-slate-400">Placements long terme</p>
              <p className="text-xl font-bold text-white font-mono tabular-nums mt-1.5">
                3 500 — 50 000 FCFA
              </p>
              <p className="text-xs text-slate-400 mt-1">6 paliers · 90 à 180 jours (1×/palier)</p>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-slate-400">Retrait minimum Mobile Money</p>
              <p className="text-xl font-bold text-emerald-400 font-mono tabular-nums mt-1.5">
                {formatFCFA(MIN_WITHDRAWAL_FCFA)}
              </p>
              <p className="text-xs text-slate-400 mt-1">Frais fixes transparents de 15 %</p>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-slate-400">Parrainage & Ambassadeurs</p>
              <p className="text-xl font-bold text-amber-400 font-mono tabular-nums mt-1.5">
                50 — 12 000 FCFA
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Poste à {formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)} / mois dès 100 filleuls
              </p>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-slate-400">Couverture Afrique Centrale</p>
              <p className="text-xl font-bold text-white font-mono tabular-nums mt-1.5">
                6 Pays CEMAC
              </p>
              <p className="text-xs text-slate-400 mt-1">Orange, MTN, Airtel & Moov</p>
            </div>
          </div>
        </section>

        {/* 6 Products Grid with High-Resolution Product Photography */}
        <section id="produits" className="max-w-[1440px] mx-auto px-6 lg:px-10 py-14 border-t border-white/8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-amber-400">Catalogue des placements</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
                Six paliers adossés aux filières réelles CEMAC
              </h2>
            </div>
            <p className="text-sm text-slate-400 max-w-md">
              Une seule souscription par palier. Chaque gain de 24 h rejoint votre Portefeuille Retrait dédié et ne peut pas être réinvesti.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {INVESTMENT_PLANS.map((plan) => (
              <article
                key={plan.id}
                className="bg-[#111827] border border-white/10 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                    <ProductImage
                      src={plan.imageUrl}
                      alt={`${plan.name} — ${plan.sector}`}
                      sectorLabel={plan.sector}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-transparent to-transparent opacity-80" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                      <span className="font-medium truncate">{plan.sector}</span>
                      <span className="font-mono tabular-nums text-amber-300 shrink-0 ml-2">
                        {plan.durationDays} j
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-lg font-bold text-white tracking-tight">
                          {plan.name}
                        </h3>
                        <span className="text-base font-bold text-amber-400 font-mono tabular-nums whitespace-nowrap">
                          {formatFCFA(plan.amount)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                        {plan.tagline}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/8 text-left">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Gain / jour</span>
                        <span className="text-sm font-bold text-emerald-400 font-mono tabular-nums">
                          +{plan.dailyGain.toLocaleString('fr-FR')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Taux / jour</span>
                        <span className="text-sm font-semibold text-slate-200 font-mono tabular-nums">
                          {plan.dailyRatePercent.toFixed(2)} %
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Total brut</span>
                        <span className="text-sm font-bold text-white font-mono tabular-nums">
                          {plan.totalReturn.toLocaleString('fr-FR')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5">
                  <button
                    type="button"
                    onClick={() => handlePrimaryAction(plan)}
                    className="w-full py-2.5 px-4 rounded-lg bg-white/8 hover:bg-amber-500 text-white hover:text-slate-950 font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Souscrire ({formatFCFA(plan.amount)})</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Interactive FCFA Simulator */}
        <section id="simulateur" className="max-w-[1440px] mx-auto px-6 lg:px-10 py-14 border-t border-white/8">
          <div className="bg-[#111827] border border-white/10 rounded-xl p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-amber-400 text-xs font-medium">
                    <Calculator className="w-4 h-4" />
                    <span>Simulateur de rendement en FCFA</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
                    Calculez vos gains quotidiens avant d’investir
                  </h2>
                  <p className="text-sm text-slate-400">
                    Sélectionnez un palier (limite de 1 contrat par palier, durée 90 à 180 jours) pour estimer le versement quotidien et le net retirable après commission de 15 %.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300 block">
                    Palier sélectionné (1 souscription max / palier)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {INVESTMENT_PLANS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSimPlanId(p.id)}
                        className={`px-3 py-2.5 rounded-lg text-left border transition-colors cursor-pointer ${
                          simPlanId === p.id
                            ? 'bg-amber-500/15 border-amber-400 text-white'
                            : 'bg-[#090D16] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span className="text-xs font-semibold block truncate">{p.name}</span>
                        <span className="text-xs font-mono tabular-nums text-amber-300">
                          {formatFCFA(p.amount)} · {p.durationDays} j
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#090D16] px-4 py-3 text-xs text-slate-300">
                  Pour passer au palier supérieur, un nouveau dépôt vérifié manuellement par l’administration est requis dans votre <strong className="text-white">Portefeuille Dépôt</strong>.
                </div>
              </div>

              <div className="lg:col-span-6 bg-[#090D16] border border-white/10 rounded-xl p-6 space-y-5">
                <div className="flex items-center justify-between pb-4 border-b border-white/10">
                  <div>
                    <p className="text-xs text-slate-400">Capital engagé</p>
                    <p className="text-2xl font-bold text-white font-mono tabular-nums mt-0.5">
                      {formatFCFA(simCapital)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Durée du contrat</p>
                    <p className="text-lg font-bold text-amber-400 font-mono tabular-nums mt-0.5">
                      {simPlan.durationDays} jours
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-slate-400">Crédit chaque 24 h</p>
                    <p className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-1">
                      +{formatFCFA(simDaily)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Rendement brut total</p>
                    <p className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                      {formatFCFA(simTotalGross)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Net après frais (15 %)</p>
                    <p className="text-lg font-bold text-amber-300 font-mono tabular-nums mt-1">
                      {formatFCFA(simNetAfterFee)}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">
                    Retrait possible dès {formatFCFA(MIN_WITHDRAWAL_FCFA)} cumulés
                  </span>
                  <button
                    type="button"
                    onClick={() => handlePrimaryAction(simPlan)}
                    className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Activer ce plan
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CEMAC Coverage & 3-Level Referral Section */}
        <section id="cemac" className="max-w-[1440px] mx-auto px-6 lg:px-10 py-14 border-t border-white/8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-medium">
                  <Globe2 className="w-4 h-4" />
                  <span>Couverture Mobile Money CEMAC</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  Dépôts et retraits adaptés à votre pays
                </h2>
                <p className="text-sm text-slate-400">
                  Sélectionnez votre pays pour vérifier les opérateurs pris en charge et les conditions de retrait (seuil minimum de {formatFCFA(MIN_WITHDRAWAL_FCFA)}, retenue transparente de 15 %).
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {CEMAC_COUNTRIES.map((country) => (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => setSelectedCountryCode(country.code)}
                    className={`px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedCountryCode === country.code
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-[#111827] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-semibold block truncate">{country.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">{country.dialCode}</span>
                  </button>
                ))}
              </div>

              <div className="bg-[#111827] border border-white/10 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{activeCountry.name} · {activeCountry.capital}</span>
                  <span className="font-mono text-amber-300">{activeCountry.dialCode}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeCountry.operators.map((opId) => {
                    const op = MOBILE_OPERATORS[opId];
                    return (
                      <div
                        key={op.id}
                        className="bg-[#090D16] border border-white/10 rounded-lg p-3.5 flex items-center justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-white">{op.name}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">{op.ussdHint}</p>
                        </div>
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div id="parrainage" className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Programme Quotas &amp; Ambassadeurs</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)} par filleul investi + primes de paliers
                </h2>
                <p className="text-sm text-slate-400">
                  Votre lien se rattache automatiquement lors de l’inscription. Les filleuls n’apparaissent et ne déclenchent vos primes qu’à partir de leur premier investissement confirmé.
                </p>
              </div>

              <div className="space-y-3">
                {REFERRAL_QUOTA_TIERS.map((tier) => (
                  <div
                    key={tier.tier}
                    className="bg-[#111827] border border-white/10 rounded-xl p-5 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">
                        {tier.label}
                      </p>
                      <p className="text-xs text-slate-400">
                        {tier.description}
                      </p>
                    </div>
                    <span className="text-xl font-bold text-amber-400 font-mono tabular-nums shrink-0">
                      +{formatFCFA(tier.bonusAmount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-white/10 bg-[#070A11] py-10">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="text-base font-bold text-white font-display">KoraCapital</p>
            <p className="text-xs text-slate-400">
              Gestion de portefeuille CEMAC · Devise FCFA (XAF) · Retrait minimum {formatFCFA(MIN_WITHDRAWAL_FCFA)} (frais 15 %)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <a href="#produits" className="hover:text-white transition-colors">
              Produits
            </a>
            <a href="#simulateur" className="hover:text-white transition-colors">
              Simulateur
            </a>
            <a href="#cemac" className="hover:text-white transition-colors">
              Opérateurs CEMAC
            </a>
            <button
              type="button"
              onClick={() => handlePrimaryAction()}
              className="text-amber-400 hover:text-amber-300 font-medium transition-colors cursor-pointer"
            >
              Espace membre
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
