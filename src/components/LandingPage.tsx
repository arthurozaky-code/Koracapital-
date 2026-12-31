import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Calculator,
  CalendarOff,
  Check,
  Clock,
  Globe2,
  HelpCircle,
  Lock,
  Menu,
  Quote,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  AMBASSADOR_MONTHLY_SALARY_FCFA,
  CEMAC_COUNTRIES,
  formatFCFA,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
  MOBILE_OPERATORS,
  REFERRAL_PER_INVESTOR_BONUS_FCFA,
  REFERRAL_QUOTA_TIERS,
  TRADING_MIN_DEPOSIT_FCFA,
  WELCOME_BONUS_FCFA,
  WITHDRAWAL_FEE_RATE,
} from '../constants/koraData';
import { useProductCatalog } from '../hooks/useProductCatalog';
import { usePublicProofs } from '../hooks/usePublicProofs';
import { CemacCountryCode, InvestmentPlan } from '../types/kora';
import { KoraLogo } from './KoraLogo';
import {
  AnimatedCounter,
  AnimatedYieldCurve,
  FAQAccordion,
  FAQItem,
  LiveMarketTicker,
  ScrollReveal,
} from './LandingVisuals';
import { LegalDocKey, LegalDocsModal } from './LegalDocsModal';
import { LiveProofBanderole } from './LiveProofBanderole';
import { ProductImage } from './ProductImage';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  isAuthenticated: boolean;
  hasProfile: boolean;
  onOpenAuth: (preselectedPlan?: InvestmentPlan) => void;
  onGoToDashboard: () => void;
}

type ProofFilter = 'all' | 'withdrawal' | 'investment';

const CORPORATE_HQ_IMAGE = '/src/assets/images/kora_corporate_hq_hero_1798655851589.jpg';
const EXECUTIVE_BOARDROOM_IMAGE = '/src/assets/images/kora_executive_boardroom_1798655852745.jpg';
const ADVISORY_MEETING_IMAGE = '/src/assets/images/kora_advisory_meeting_1798655853398.jpg';

const FAQ_ITEMS: FAQItem[] = [
  {
    id: 'ref-optional',
    question: 'Faut-il un code de parrainage pour créer un compte ?',
    answer:
      'Non. Si vous arrivez directement sur KoraCapital sans lien d’invitation, vous pouvez créer votre compte librement en laissant le champ parrainage vide. Si un proche vous a partagé son code, saisissez-le simplement pour lui rattacher votre compte.',
  },
  {
    id: 'welcome-bonus',
    question: 'Comment fonctionne le bonus de bienvenue de 500 FCFA ?',
    answer:
      'Votre premier dépôt vérifié d’au moins 3 500 FCFA reçoit automatiquement un bonus unique de 500 FCFA crédité dans votre Portefeuille Dépôt. Ce bonus est verrouillé pour investir (non retirable directement en espèces) afin de vous aider à démarrer ou viser un palier supérieur tout en préservant l’équilibre financier de la plateforme.',
  },
  {
    id: 'withdrawal-delay',
    question: 'Quand et comment puis-je retirer mes gains ?',
    answer:
      'Les gains journaliers, primes de parrainage et salaires sont versés dans votre Portefeuille Retrait. Les retraits sont possibles dès 2 000 FCFA brut (frais fixes transparents de 15 %), traités en 1h à 2h du lundi au vendredi de 08h00 à 19h00 WAT. Les demandes du week-end sont placées en file prioritaire pour le lundi à 08h00 WAT.',
  },
  {
    id: 'dual-wallet',
    question: 'Pourquoi le Portefeuille Dépôt et le Portefeuille Retrait sont-ils séparés ?',
    answer:
      'Cette séparation stricte garantit une comptabilité lisible et protège vos gains acquis : le Portefeuille Dépôt sert uniquement à activer vos contrats (90 à 100 jours), tandis que le Portefeuille Retrait rassemble vos revenus disponibles au retrait sans confusion possible.',
  },
  {
    id: 'trading-access',
    question: 'Comment accéder au module Trading IA 70/30 ?',
    answer:
      'L’espace Trading IA est accessible aux membres ayant déjà souscrit à un palier d’au moins 3 500 FCFA. Vous y conservez 70 % des gains réalisés (30 % pour la plateforme) avec une gestion des risques transparente et un avertissement préalable obligatoire.',
  },
  {
    id: 'privacy-security',
    question: 'Mes coordonnées personnelles sont-elles protégées ?',
    answer:
      'Oui. Votre e-mail et votre numéro de téléphone sont masqués par défaut dans l’interface et protégés par des règles de sécurité strictes. Les preuves publiées pour les invités sont systématiquement anonymisées et vérifiées avant affichage.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  isAuthenticated,
  hasProfile,
  onOpenAuth,
  onGoToDashboard,
}) => {
  const { activeProducts } = useProductCatalog();
  const { proofs: publicProofs, loading: proofsLoading } = usePublicProofs(24);
  const [heroPlanId, setHeroPlanId] = useState<string>('essor');
  const [simPlanId, setSimPlanId] = useState<string>('horizon');
  const [selectedCountryCode, setSelectedCountryCode] = useState<CemacCountryCode>('CM');
  const [proofFilter, setProofFilter] = useState<ProofFilter>('all');
  const [showMobileBar, setShowMobileBar] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  const heroPlan =
    activeProducts.find((p) => p.id === heroPlanId) || activeProducts[1] || activeProducts[0];
  const simPlan =
    activeProducts.find((p) => p.id === simPlanId) || activeProducts[2] || activeProducts[0];
  const maxPlanAmount = activeProducts.reduce((m, p) => Math.max(m, p.amount), 0);
  const minPlanDays = activeProducts.reduce((m, p) => Math.min(m, p.durationDays), 365);
  const maxPlanDays = activeProducts.reduce((m, p) => Math.max(m, p.durationDays), 0);
  const minDailyRate = activeProducts.reduce((m, p) => Math.min(m, p.dailyRatePercent), 999);
  const maxDailyRate = activeProducts.reduce((m, p) => Math.max(m, p.dailyRatePercent), 0);
  const simCapital = simPlan.amount;
  const simDaily = simPlan.dailyGain;
  const simTotalGross = simPlan.totalReturn;
  const simFee = Math.round(simTotalGross * WITHDRAWAL_FEE_RATE);
  const simNetAfterFee = simTotalGross - simFee;

  const activeCountry =
    CEMAC_COUNTRIES.find((c) => c.code === selectedCountryCode) || CEMAC_COUNTRIES[0];

  const filteredProofs = useMemo(() => {
    const base =
      proofFilter === 'all'
        ? publicProofs
        : publicProofs.filter((p) => p.proofKind === proofFilter);
    return base.slice(0, 6);
  }, [proofFilter, publicProofs]);

  const approvedWithdrawalsCount = useMemo(
    () => publicProofs.filter((p) => p.proofKind === 'withdrawal').length,
    [publicProofs]
  );

  const handlePrimaryAction = (plan?: InvestmentPlan) => {
    if (isAuthenticated && hasProfile) {
      onGoToDashboard();
    } else {
      onOpenAuth(plan);
    }
  };

  useEffect(() => {
    const onScroll = () => {
      setShowMobileBar(window.scrollY > 480);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] selection:bg-[#1E40AF]/15 selection:text-[#0F172A] pb-16 lg:pb-0">
      {/* Strict 3-Zone Top Bar — Crisp Pure White */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-6">
          <a href="#accueil" className="whitespace-nowrap shrink-0">
            <KoraLogo size={36} wordmarkSize="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <a href="#produits" className="hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0">
              Produits
            </a>
            <a href="#simulateur" className="hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0">
              Simulateur
            </a>
            <a href="#preuves" className="hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0">
              Preuves
            </a>
            <a href="#teletravail" className="hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0">
              Télétravail
            </a>
            <a href="#faq" className="hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePrimaryAction()}
              className="hidden sm:inline-flex px-4 py-2 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              {isAuthenticated && hasProfile ? 'Mon espace' : 'Ouvrir un compte'}
            </button>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="md:hidden h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0F172A] bg-[#FFFFFF] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3" aria-label="Navigation mobile">
            <div className="grid grid-cols-2 gap-2">
              {[
                ['Produits', '#produits'],
                ['Simulateur', '#simulateur'],
                ['Preuves', '#preuves'],
                ['Télétravail', '#teletravail'],
                ['FAQ', '#faq'],
              ].map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#475569] hover:text-[#1E40AF] hover:border-[#BFDBFE] transition-colors"
                >
                  {label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handlePrimaryAction();
                }}
                className="sm:hidden col-span-2 rounded-lg bg-[#1E40AF] px-3 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {isAuthenticated && hasProfile ? 'Mon espace' : 'Ouvrir un compte'}
              </button>
            </div>
          </nav>
        )}
        {/* Global Real-Proof Scrolling Banderole */}
        <LiveProofBanderole
          proofs={publicProofs}
          onCtaClick={() => {
            const el = document.getElementById('preuves');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      </header>

      <main id="accueil">
        {/* Band 1: Pure White & Soft Slate Institutional Hero */}
        <section className="bg-[#FFFFFF] text-[#0F172A] border-b border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6 animate-kora-enter">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF]">
                  KoraCapital · Investissement &amp; Télétravail
                </p>

                <h1
                  className="font-display font-extrabold text-[#0F172A] tracking-tight text-balance leading-[1.08]"
                  style={{ fontSize: 'clamp(1.95rem, 3.6vw, 3.2rem)' }}
                >
                  Vous souhaitez générer des revenus et évoluer professionnellement ? Avec KoraCapital, l’investissement et le télétravail s’unissent.
                </h1>

                <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-xl">
                  Une plateforme financière structurée accessible dès{' '}
                  <strong className="text-[#0F172A]">{formatFCFA(MIN_DEPOSIT_FCFA)}</strong> (bonus de{' '}
                  <strong className="text-[#15803D]">+{formatFCFA(WELCOME_BONUS_FCFA)}</strong> sur le 1er dépôt vérifié). Développez votre capital grâce aux contrats de {minPlanDays} à {maxPlanDays} jours, au Trading IA (partage 70/30 dès {formatFCFA(TRADING_MIN_DEPOSIT_FCFA)}) et à notre filière de télétravail encadrée de{' '}
                  <strong className="text-[#0F172A]">Stagiaire</strong> à{' '}
                  <strong className="text-[#1E40AF]">Employé plein temps</strong>.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handlePrimaryAction()}
                    className="px-6 py-3.5 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold text-sm transition-colors inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>
                      {isAuthenticated && hasProfile
                        ? 'Accéder à mon tableau de bord'
                        : 'Créer mon compte gratuit'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#simulateur"
                    className="px-5 py-3.5 rounded-lg bg-[#FFFFFF] border border-[#CBD5E1] hover:border-[#1E40AF] hover:text-[#1E40AF] text-[#0F172A] font-medium text-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    Simuler mes gains
                  </a>
                  <PWAInstallButton
                    className="!py-3.5 !px-4 !rounded-lg !text-sm"
                    onOpenCenter={() => handlePrimaryAction()}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#64748B] pt-1">
                  <span>Inscription en 1 minute</span>
                  <span aria-hidden="true">·</span>
                  <span>Sans code parrain obligatoire</span>
                  <span aria-hidden="true">·</span>
                  <span>Preuves vérifiées publiques</span>
                </div>
              </div>

              {/* Right: Corporate HQ Backdrop + Crisp Light Projection Card */}
              <div className="lg:col-span-6 flex flex-col">
                <div className="relative rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#0F172A] flex-1 min-h-[380px] lg:min-h-[450px] flex flex-col justify-between shadow-sm">
                  <div className="absolute inset-0 overflow-hidden bg-[#0F172A]">
                    <img
                      src={CORPORATE_HQ_IMAGE}
                      alt="Siège moderne KoraCapital"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover animate-kora-hero-drift"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/35 to-[#0F172A]/45" />
                  </div>

                  <div className="relative z-10 p-5 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-200 font-semibold">Projection contractuelle</p>
                      <p className="text-base sm:text-lg font-extrabold text-white font-display">
                        {heroPlan.name} · {formatFCFA(heroPlan.amount)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-200">Crédit / 24 h</p>
                      <p className="text-lg font-extrabold text-emerald-300 font-mono tabular-nums">
                        +{formatFCFA(heroPlan.dailyGain)}
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 px-4 sm:px-6 pb-4 sm:pb-6">
                    <div className="rounded-xl bg-[#FFFFFF]/96 backdrop-blur-md border border-[#E2E8F0] p-4 space-y-3 shadow-lg">
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {activeProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setHeroPlanId(p.id)}
                            className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              heroPlanId === p.id
                                ? 'bg-[#1E40AF] text-white font-semibold'
                                : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
                            }`}
                          >
                            {p.amount.toLocaleString('fr-FR')}
                          </button>
                        ))}
                      </div>

                      <AnimatedYieldCurve plan={heroPlan} compact />

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] text-xs">
                        <span className="text-[#475569]">
                          Total brut sur <strong className="text-[#0F172A]">{heroPlan.durationDays} j</strong>
                        </span>
                        <span className="font-mono font-bold text-[#1E40AF] tabular-nums">
                          {formatFCFA(heroPlan.totalReturn)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* High-Contrast January Opportunity Banner */}
            <div className="mt-10 rounded-2xl bg-[#1E40AF] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-sm">
              <div className="space-y-1.5 max-w-3xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-100">
                  Nouveau départ · Investissement &amp; télétravail
                </p>
                <h2 className="font-display text-lg sm:text-xl lg:text-2xl font-extrabold leading-snug text-white">
                  Vous pouvez développer un capital chaque jour tout en bâtissant une activité professionnelle encadrée.
                </h2>
                <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
                  Avec KoraCapital, générez des revenus quotidiens grâce à l’investissement et au Trading IA, tout en bâtissant une rémunération mensuelle régulière grâce à notre programme de télétravail encadré.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handlePrimaryAction()}
                className="px-6 py-3 rounded-lg bg-white hover:bg-blue-50 text-[#1E40AF] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{isAuthenticated && hasProfile ? 'Accéder à mon espace' : 'Passer à l’action'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* 4-Column Hairline Key Metrics Strip */}
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-[#E2E8F0] pt-8">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 kora-card-lift">
                <p className="text-xs font-medium text-[#475569]">Palier d’entrée accessible</p>
                <p className="text-xl font-bold text-[#0F172A] font-mono tabular-nums mt-1.5">
                  <AnimatedCounter value={MIN_DEPOSIT_FCFA} suffix=" FCFA" />
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  {activeProducts.length} formules jusqu’à {formatFCFA(maxPlanAmount)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 kora-card-lift">
                <p className="text-xs font-medium text-[#475569]">Cycles de rendement</p>
                <p className="text-xl font-bold text-[#0F172A] font-mono tabular-nums mt-1.5">
                  {minPlanDays} — <AnimatedCounter value={maxPlanDays} suffix=" jours" />
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  {minDailyRate.toFixed(2).replace('.', ',')} % à {maxDailyRate.toFixed(2).replace('.', ',')} % / jour
                </p>
              </div>
              <div className="rounded-xl border border-[#1E40AF]/30 bg-[#EFF6FF] p-5 kora-card-lift">
                <p className="text-xs font-semibold text-[#1E40AF]">Bonus 1er dépôt vérifié</p>
                <p className="text-xl font-bold text-[#15803D] font-mono tabular-nums mt-1.5">
                  +<AnimatedCounter value={WELCOME_BONUS_FCFA} suffix=" FCFA" />
                </p>
                <p className="text-xs text-[#475569] mt-1">Verrouillé pour investir</p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 kora-card-lift">
                <p className="text-xs font-medium text-[#475569]">Retraits vérifiés</p>
                <p className="text-xl font-bold text-[#0F172A] font-mono tabular-nums mt-1.5">
                  <AnimatedCounter value={MIN_WITHDRAWAL_FCFA} suffix=" FCFA" />
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  {approvedWithdrawalsCount > 0
                    ? `${approvedWithdrawalsCount} preuve(s) publiée(s) · 1h–2h`
                    : 'Dès 2 000 FCFA · frais fixes 15 %'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Live Market Quotes Strip */}
        <LiveMarketTicker />

        {/* Band 2: Pure White Editorial — 3 Simple Steps */}
        <section className="bg-[#FFFFFF] text-[#0F172A]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF]">
                  Méthode structurée et transparente
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight text-balance font-display">
                  Trois étapes simples pour investir et évoluer
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handlePrimaryAction()}
                className="text-sm font-semibold text-[#1E40AF] hover:text-[#1D4ED8] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
              >
                <span>Commencer gratuitement</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </ScrollReveal>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <ScrollReveal delayMs={40}>
                <div className="h-full rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-6 space-y-3 kora-card-lift">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-[#1E40AF]">01 · Inscription libre</span>
                    <UserPlus className="w-4 h-4 text-[#0F172A]" />
                  </div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Créez votre compte en 1 minute</h3>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                    Connexion Google sécurisée, choix de votre pays et aucun code de parrainage exigé si vous venez par vous-même.
                  </p>
                </div>
              </ScrollReveal>

              <ScrollReveal delayMs={100}>
                <div className="h-full rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] p-6 space-y-3 kora-card-lift">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-[#1E40AF]">02 · 1er dépôt + bonus</span>
                    <Wallet className="w-4 h-4 text-[#1E40AF]" />
                  </div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Activez un palier dès {formatFCFA(MIN_DEPOSIT_FCFA)}</h3>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                    Dès validation de votre premier dépôt, <strong className="text-[#15803D]">+{formatFCFA(WELCOME_BONUS_FCFA)}</strong> s’ajoutent dans votre Portefeuille Dépôt pour renforcer votre mise.
                  </p>
                </div>
              </ScrollReveal>

              <ScrollReveal delayMs={160}>
                <div className="h-full rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-6 space-y-3 kora-card-lift">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-[#15803D]">03 · Gains &amp; retraits</span>
                    <TrendingUp className="w-4 h-4 text-[#15803D]" />
                  </div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Suivez chaque crédit de 24 h</h3>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                    Vos rendements arrivent dans votre Portefeuille Retrait séparé. Retrait dès {formatFCFA(MIN_WITHDRAWAL_FCFA)} (frais 15 %, traitement 1h–2h lun–ven).
                  </p>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* Band 3: Soft Slate — Investment Products Catalog */}
        <section id="produits" className="bg-[#F8FAFC] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF]">
                  Catalogue des placements
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight text-balance font-display">
                  {activeProducts.length} paliers à rendements progressifs ({minPlanDays} à {maxPlanDays} jours)
                </h2>
              </div>
              <p className="text-sm text-[#475569] max-w-md">
                Limite d’une souscription par palier. Chaque crédit quotidien rejoint votre Portefeuille Retrait dédié, totalement séparé du capital investi.
              </p>
            </ScrollReveal>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeProducts.map((plan, idx) => (
                <ScrollReveal key={plan.id} delayMs={Math.min(idx * 50, 220)}>
                  <article className="h-full bg-[#FFFFFF] border border-[#E2E8F0] hover:border-[#1E40AF]/60 rounded-xl overflow-hidden flex flex-col justify-between kora-card-lift">
                    <div>
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0F172A]">
                        <ProductImage
                          src={plan.imageUrl}
                          alt={`${plan.name} — ${plan.sector}`}
                          sectorLabel={plan.sector}
                          className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-transparent" />
                        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white">
                          <span className="font-medium truncate">{plan.sector}</span>
                          <span className="font-mono tabular-nums text-white font-semibold shrink-0 ml-2">
                            {plan.durationDays} j
                          </span>
                        </div>
                      </div>

                      <div className="p-5 space-y-4">
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="text-lg font-bold text-[#0F172A] tracking-tight">
                              {plan.name}
                            </h3>
                            <span className="text-base font-bold text-[#1E40AF] font-mono tabular-nums whitespace-nowrap">
                              {formatFCFA(plan.amount)}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                            {plan.tagline}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#F1F5F9] text-left">
                          <div>
                            <span className="text-[11px] text-[#64748B] block">Gain / jour</span>
                            <span className="text-sm font-bold text-[#15803D] font-mono tabular-nums">
                              +{plan.dailyGain.toLocaleString('fr-FR')}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-[#64748B] block">Taux / jour</span>
                            <span className="text-sm font-semibold text-[#0F172A] font-mono tabular-nums">
                              {plan.dailyRatePercent.toFixed(2)} %
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] text-[#64748B] block">Total brut</span>
                            <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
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
                        className="w-full py-2.5 px-4 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>Choisir ce palier ({formatFCFA(plan.amount)})</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* Band 4: Pure White — Interactive Simulator */}
        <section id="simulateur" className="bg-[#FFFFFF] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-6 sm:p-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-5 space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[#1E40AF] text-xs font-semibold uppercase tracking-[0.12em]">
                      <Calculator className="w-4 h-4" />
                      <span>Simulateur interactif en FCFA</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight text-balance font-display">
                      Estimez vos rendements avec précision
                    </h2>
                    <p className="text-sm text-[#475569] leading-relaxed">
                      Sélectionnez un palier et survolez la courbe pour visualiser votre cumul quotidien ainsi que le montant net après commission fixe de 15 %.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                    {activeProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSimPlanId(p.id)}
                        className={`px-3.5 py-3 rounded-lg text-left border transition-colors cursor-pointer ${
                          simPlanId === p.id
                            ? 'bg-[#EFF6FF] border-[#1E40AF] text-[#0F172A]'
                            : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                        }`}
                      >
                        <span className="text-xs font-bold block truncate">{p.name}</span>
                        <span className="text-xs font-mono tabular-nums text-[#1E40AF]">
                          {formatFCFA(p.amount)} · {p.durationDays} j
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] p-4 text-xs text-[#475569] leading-relaxed">
                    Sur votre <strong className="text-[#0F172A]">1er dépôt vérifié</strong> (≥ {formatFCFA(MIN_DEPOSIT_FCFA)}), un bonus unique de{' '}
                    <strong className="text-[#15803D] font-mono">+{formatFCFA(WELCOME_BONUS_FCFA)}</strong> est crédité dans votre Portefeuille Dépôt pour renforcer votre mise de départ.
                  </div>
                </div>

                <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 sm:p-7 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                    <div>
                      <p className="text-xs text-[#64748B]">Palier simulé</p>
                      <p className="text-xl sm:text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-0.5">
                        {formatFCFA(simCapital)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[#64748B]">Taux &amp; durée</p>
                      <p className="text-base sm:text-lg font-bold text-[#1E40AF] font-mono tabular-nums mt-0.5">
                        {simPlan.dailyRatePercent.toFixed(2)} %/j · {simPlan.durationDays} jours
                      </p>
                    </div>
                  </div>

                  <AnimatedYieldCurve plan={simPlan} includeWelcomeBonusHint />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#E2E8F0]">
                    <div>
                      <p className="text-xs text-[#64748B]">Crédit chaque 24 h</p>
                      <p className="text-lg font-bold text-[#15803D] font-mono tabular-nums mt-1">
                        +{formatFCFA(simDaily)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#64748B]">Brut total ({simPlan.durationDays} j)</p>
                      <p className="text-lg font-bold text-[#0F172A] font-mono tabular-nums mt-1">
                        {formatFCFA(simTotalGross)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#64748B]">Net après frais (15 %)</p>
                      <p className="text-lg font-bold text-[#1E40AF] font-mono tabular-nums mt-1">
                        {formatFCFA(simNetAfterFee)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-[#64748B] font-mono tabular-nums">
                      Retenue de service : {formatFCFA(simFee)} · Retrait dès {formatFCFA(MIN_WITHDRAWAL_FCFA)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePrimaryAction(simPlan)}
                      className="px-5 py-2.5 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Activer ce palier
                    </button>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Band 5: Soft Slate — Real Verified Proofs & Testimonials Visible to ALL Guests */}
        <section id="preuves" className="bg-[#F8FAFC] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mb-12">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF]">
                  Preuves réelles &amp; témoignages vérifiés
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight text-balance font-display">
                  La confiance fondée sur des opérations réelles et vérifiées
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed max-w-2xl">
                  Même avant de créer votre compte, consultez les retraits et investissements réels approuvés par la modération. Chaque identité reste anonymisée pour protéger nos membres.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {(
                    [
                      { key: 'all', label: 'Tout' },
                      { key: 'withdrawal', label: 'Retraits vérifiés' },
                      { key: 'investment', label: 'Investissements' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setProofFilter(item.key)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        proofFilter === item.key
                          ? 'bg-[#1E40AF] text-white'
                          : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="relative rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#0F172A] aspect-[4/3]">
                  <img
                    src={ADVISORY_MEETING_IMAGE}
                    alt="Conseillers financiers KoraCapital en échange client"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/80 via-transparent to-transparent" />
                  <p className="absolute bottom-3 left-4 right-4 text-xs font-medium text-white">
                    Accompagnement structuré · Modération manuelle avant publication publique
                  </p>
                </div>
              </div>
            </ScrollReveal>

            {proofsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
                {[0, 1, 2].map((skeleton) => (
                  <div
                    key={skeleton}
                    className="h-44 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredProofs.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
                {filteredProofs.map((proof) => {
                  const opLabel = MOBILE_OPERATORS[proof.operator]?.name || proof.operator;
                  return (
                    <article
                      key={proof.id}
                      className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 flex flex-col justify-between gap-4 kora-card-lift"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
                          <span className="font-semibold text-[#1E40AF]">
                            {proof.proofKind === 'investment' ? 'Investissement vérifié' : 'Retrait vérifié'}
                          </span>
                          <span className="font-mono">{proof.maskedPhone}</span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#0F172A]">{proof.displayNameShort}</p>
                          <p className="text-2xl font-extrabold text-[#15803D] font-mono tabular-nums mt-0.5">
                            {formatFCFA(proof.amountNet)}
                          </p>
                          <p className="text-xs text-[#475569] mt-1">
                            {opLabel}
                            {proof.planName ? ` · ${proof.planName}` : ''}
                          </p>
                        </div>
                        {proof.testimonialQuote && (
                          <blockquote className="pt-2 border-t border-[#E2E8F0] text-xs text-[#334155] leading-relaxed flex gap-2">
                            <Quote className="w-3.5 h-3.5 text-[#1E40AF] shrink-0 mt-0.5" />
                            <span>« {proof.testimonialQuote} »</span>
                          </blockquote>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#64748B]">
                          Opération validée et anonymisée
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePrimaryAction()}
                          className="text-xs font-semibold text-[#1E40AF] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Démarrer →
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-8 mb-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-1.5 max-w-2xl">
                  <p className="text-sm font-bold text-[#0F172A]">
                    Les premières preuves approuvées apparaîtront ici en temps réel
                  </p>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                    Nous refusons d’afficher des captures inventées ou des témoignages fictifs. Dès qu’un membre réalise un retrait ou un investissement et que la modération valide son justificatif, il rejoint automatiquement ce mur et le bandeau défilant.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrimaryAction()}
                  className="px-5 py-3 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2"
                >
                  <span>Ouvrir mon compte</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 flex gap-3.5">
                <Clock className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <h3 className="text-sm font-bold text-[#0F172A]">Dépôts ouverts 7j/7</h3>
                  <p className="text-[#475569] leading-relaxed">
                    Soumettez un dépôt vers votre Portefeuille Dépôt à tout moment. Le 1er dépôt vérifié ≥ {formatFCFA(MIN_DEPOSIT_FCFA)} déclenche +{formatFCFA(WELCOME_BONUS_FCFA)} verrouillés.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 flex gap-3.5">
                <CalendarOff className="w-5 h-5 text-[#1E40AF] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <h3 className="text-sm font-bold text-[#0F172A]">Retraits 1h–2h (Lun–Ven, 08h–19h WAT)</h3>
                  <p className="text-[#475569] leading-relaxed">
                    Les demandes du week-end passent en file prioritaire pour lundi 08h00 WAT. Fermeture stricte les jours fériés officiels.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 flex gap-3.5">
                <Lock className="w-5 h-5 text-[#0F172A] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <h3 className="text-sm font-bold text-[#0F172A]">Double portefeuille &amp; confidentialité</h3>
                  <p className="text-[#475569] leading-relaxed">
                    Séparation comptable totale entre dépôts et retraits. Aucun e-mail ni numéro complet n’est jamais exposé publiquement.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 6: Pure White — Corporate Governance & Telework */}
        <section id="teletravail" className="bg-[#FFFFFF] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-6">
                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF] inline-flex items-center gap-2">
                    <Briefcase className="w-4 h-4" />
                    <span>Gouvernance &amp; télétravail KoraCapital</span>
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight text-balance font-display">
                    De Stagiaire à Employé plein temps selon vos résultats réels
                  </h2>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    Au-delà des placements, notre entreprise bâtit une filière de télétravail disciplinée. Chacun évolue au mérite, avec des horaires clairs et des missions vérifiables.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-5 space-y-2">
                    <p className="text-xs font-mono font-semibold text-[#64748B]">Étape 01 · Inscription</p>
                    <h3 className="text-base font-bold text-[#0F172A]">Statut Stagiaire</h3>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Accès immédiat à votre portefeuille, aux investissements, au Trading IA (dès {formatFCFA(TRADING_MIN_DEPOSIT_FCFA)} investi) et à votre lien officiel de parrainage.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] p-5 space-y-2">
                    <p className="text-xs font-mono font-semibold text-[#1E40AF]">Étape 02 · Contrat actif</p>
                    <h3 className="text-base font-bold text-[#0F172A]">Employé plein temps</h3>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Postes à responsabilité (30 000 à 150 000 FCFA / mois). Présence quotidienne, rapports validés et paie mensuelle encadrée.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
                    <p className="font-semibold text-[#0F172A]">Horaires officiels</p>
                    <p className="font-mono text-[#1E40AF] font-semibold tabular-nums">07h00 – 19h00 WAT</p>
                    <p className="text-[#64748B]">Du lundi au vendredi</p>
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
                    <p className="font-semibold text-[#0F172A]">Jours fériés</p>
                    <p className="text-[#15803D] font-semibold">Repos légal</p>
                    <p className="text-[#64748B]">Parrainage ouvert</p>
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
                    <p className="font-semibold text-[#0F172A]">Paie fin de mois</p>
                    <p className="text-[#0F172A] font-semibold">Conditionnée</p>
                    <p className="text-[#64748B]">Rapports validés requis</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#0F172A] aspect-[16/10]">
                  <img
                    src={EXECUTIVE_BOARDROOM_IMAGE}
                    alt="Équipe dirigeante KoraCapital en salle de réunion"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5">
                    <p className="text-xs font-semibold text-blue-200">Phase 1 · 50 postes encadrés</p>
                    <p className="text-sm font-bold text-white mt-0.5">
                      Conseiller, Chef d’Équipe, Superviseur &amp; Directeur
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Band 7: Soft Slate — CEMAC Operators & Referral Quotas */}
        <section id="cemac" className="bg-[#F8FAFC] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-16">
            <ScrollReveal className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#1E40AF] text-xs font-semibold uppercase tracking-[0.12em]">
                    <Globe2 className="w-4 h-4" />
                    <span>Mobile Money &amp; couverture internationale</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight font-display">
                    Opérateurs régionaux &amp; vérification de disponibilité
                  </h2>
                  <p className="text-sm text-[#475569]">
                    Principaux canaux Mobile Money en zone CEMAC. La disponibilité exacte pour les autres pays s’affiche directement lors de la création de votre compte.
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
                          ? 'bg-[#EFF6FF] border-[#1E40AF] text-[#0F172A]'
                          : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8]'
                      }`}
                    >
                      <span className="text-xs font-semibold block truncate">{country.name}</span>
                      <span className="text-[11px] font-mono text-[#64748B]">{country.dialCode}</span>
                    </button>
                  ))}
                </div>

                <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#475569]">
                    <span>{activeCountry.name} · {activeCountry.capital}</span>
                    <span className="font-mono font-semibold text-[#1E40AF]">{activeCountry.dialCode}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeCountry.operators.map((opId) => {
                      const op = MOBILE_OPERATORS[opId];
                      return (
                        <div
                          key={op.id}
                          className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3.5 flex items-center justify-between"
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">{op.name}</p>
                            <p className="text-[11px] text-[#64748B] mt-0.5">{op.ussdHint}</p>
                          </div>
                          <Check className="w-4 h-4 text-[#15803D] shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div id="parrainage" className="lg:col-span-6 space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#1E40AF] text-xs font-semibold uppercase tracking-[0.12em]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Programme Quotas &amp; Ambassadeurs</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight font-display">
                    {formatFCFA(REFERRAL_PER_INVESTOR_BONUS_FCFA)} par filleul investi + primes de paliers
                  </h2>
                  <p className="text-sm text-[#475569]">
                    Facultatif pour s’inscrire, mais valorisant si vous recommandez la plateforme : chaque filleul actif vous rapproche du poste Ambassadeur ({formatFCFA(AMBASSADOR_MONTHLY_SALARY_FCFA)}/mois).
                  </p>
                </div>

                <div className="space-y-3">
                  {REFERRAL_QUOTA_TIERS.map((tier) => (
                    <div
                      key={tier.tier}
                      className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 flex items-center justify-between gap-4 kora-card-lift"
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-[#0F172A]">{tier.label}</p>
                        <p className="text-xs text-[#475569]">{tier.description}</p>
                      </div>
                      <span className="text-xl font-bold text-[#1E40AF] font-mono tabular-nums shrink-0">
                        +{formatFCFA(tier.bonusAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Band 8: Pure White FAQ */}
        <section id="faq" className="bg-[#FFFFFF] text-[#0F172A] border-t border-[#E2E8F0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14">
            <ScrollReveal className="max-w-4xl mx-auto space-y-7">
              <div className="space-y-2 text-center">
                <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#1E40AF] inline-flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4" />
                  <span>Questions fréquentes</span>
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight font-display">
                  Tout savoir avant d’ouvrir votre compte
                </h2>
              </div>

              <FAQAccordion items={FAQ_ITEMS} />
            </ScrollReveal>
          </div>
        </section>

        {/* Final High-Conviction CTA Banner — Clean Royal Blue */}
        <section className="bg-[#FFFFFF] pb-16 pt-2">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <ScrollReveal className="rounded-2xl bg-[#1E40AF] text-white p-8 sm:p-12 text-center space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-100">
                Offre de bienvenue · +{formatFCFA(WELCOME_BONUS_FCFA)} verrouillés sur votre 1er dépôt vérifié
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight text-balance font-display max-w-2xl mx-auto">
                Rejoignez KoraCapital et développez vos revenus dès {formatFCFA(MIN_DEPOSIT_FCFA)}
              </h2>
              <p className="text-sm text-blue-100 max-w-xl mx-auto leading-relaxed">
                L’inscription est gratuite, sans engagement et sans code de parrainage obligatoire.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handlePrimaryAction()}
                  className="px-7 py-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#F1F5F9] text-[#1E40AF] font-bold text-sm transition-colors inline-flex items-center gap-2.5 cursor-pointer"
                >
                  <span>
                    {isAuthenticated && hasProfile
                      ? 'Accéder à mon espace'
                      : 'Créer mon compte gratuitement'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer — Soft Slate */}
      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] py-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <KoraLogo size={34} wordmarkSize="md" />
            <p className="text-xs text-[#64748B]">
              Investissement &amp; Télétravail · Heure officielle WAT (UTC+1) · Retrait minimum {formatFCFA(MIN_WITHDRAWAL_FCFA)} (frais 15 %, délai 1h–2h lun–ven 08h–19h)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 sm:gap-6 text-xs text-[#475569]">
            <a href="#produits" className="hover:text-[#0F172A] transition-colors">
              Produits
            </a>
            <a href="#simulateur" className="hover:text-[#0F172A] transition-colors">
              Simulateur
            </a>
            <a href="#preuves" className="hover:text-[#0F172A] transition-colors">
              Preuves
            </a>
            <a href="#faq" className="hover:text-[#0F172A] transition-colors">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-[#0F172A] transition-colors cursor-pointer"
            >
              Conditions
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-[#0F172A] transition-colors cursor-pointer"
            >
              Confidentialité
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('risk')}
              className="hover:text-[#0F172A] transition-colors cursor-pointer"
            >
              Risques
            </button>
            <button
              type="button"
              onClick={() => handlePrimaryAction()}
              className="text-[#1E40AF] hover:text-[#1D4ED8] font-semibold transition-colors cursor-pointer"
            >
              Espace membre
            </button>
          </div>
        </div>
      </footer>

      <LegalDocsModal docKey={legalDoc} onClose={() => setLegalDoc(null)} />

      {/* Discreet Mobile Sticky Bottom CTA (under 15% mobile viewport height) */}
      <div
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E2E8F0] px-4 py-2.5 transition-transform duration-200 ${
          showMobileBar ? 'translate-y-0' : 'translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-[#1E40AF] font-semibold truncate">
              +{formatFCFA(WELCOME_BONUS_FCFA)} sur 1er dépôt
            </p>
            <p className="text-[11px] text-[#64748B] truncate">Investissement &amp; Télétravail</p>
          </div>
          <button
            type="button"
            onClick={() => handlePrimaryAction()}
            className="px-4 py-2 rounded-lg bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated && hasProfile ? 'Mon espace' : 'S’inscrire'}
          </button>
        </div>
      </div>
    </div>
  );
};
