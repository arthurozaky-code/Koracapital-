import {
  CemacCountry,
  CemacCountryCode,
  EmployeePositionConfig,
  EmployeePositionId,
  InvestmentPlan,
  MobileOperator,
  MobileOperatorId,
  ReferralQuotaTier,
} from '../types/kora';
import { GLOBAL_COUNTRIES } from './globalCountries';
import { secureRandomInt, secureRandomToken } from '../utils/cryptoRandom';

export const MIN_DEPOSIT_FCFA = 3500;
export const WELCOME_BONUS_FCFA = 500;
export const MIN_WITHDRAWAL_FCFA = 2000;
export const WITHDRAWAL_FEE_RATE = 0.15;

// Dedicated Trading Wallet & AI Trading rules
export const TRADING_MIN_DEPOSIT_FCFA = 1000;
export const TRADING_DEPOSIT_FEE_RATE = 0;
export const TRADING_MIN_WITHDRAWAL_FCFA = 1000;
export const TRADING_WITHDRAWAL_FEE_RATE = 0.15;
export const TRADING_MIN_ORDER_STAKE_FCFA = 250;
export const TRADING_PROFIT_SHARE_PLATFORM_RATE = 0.30;
export const TRADING_PROFIT_SHARE_TRADER_RATE = 0.70;

export const REFERRAL_PER_INVESTOR_BONUS_FCFA = 50;
export const AMBASSADOR_UNLOCK_QUOTA = 100;
export const AMBASSADOR_MONTHLY_SALARY_FCFA = 30000;

export const PUBLIC_APP_URL = (
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL) ||
  'https://coracapitale.ai.studio'
)
  .trim()
  .replace(/\/+$/, '');

export function buildReferralUrl(referralCode: string): string {
  const cleanCode = referralCode.trim().toUpperCase();
  if (!cleanCode) return PUBLIC_APP_URL;
  return `${PUBLIC_APP_URL}/?ref=${encodeURIComponent(cleanCode)}`;
}

export const PHASE1_MAX_EMPLOYEES = 50;
export const MAX_EMPLOYEE_TOTAL_GROUPS = 4;
export const MAX_EMPLOYEE_CLIENT_GROUPS = 3;
export const OFFICIAL_EMPLOYEE_BRANCH_ID = 'KC-BRANCH-EMPLOYEES-01';
export const ALLOWED_EMPLOYEE_SALARIES_FCFA = [30000, 60000, 100000, 150000] as const;

export const DEFAULT_EMPLOYEE_POSITIONS: EmployeePositionConfig[] = [
  {
    id: 'advisor',
    title: 'Conseiller Communautaire',
    description: 'Animation terrain, accompagnement des nouveaux investisseurs et suivi des groupes clients.',
    rank: 1,
    monthlySalaryFcfa: 30000,
    maxSeats: 25,
    employmentMode: 'full_time',
    capitalTargetFcfa: 250000,
    profitTargetFcfa: 35000,
    minActiveInvestors: 10,
    updatedAtMs: 0,
  },
  {
    id: 'team_lead',
    title: 'Chef d’Équipe Régional',
    description: 'Encadrement des conseillers, contrôle qualité des preuves et développement d’une zone.',
    rank: 2,
    monthlySalaryFcfa: 60000,
    maxSeats: 15,
    employmentMode: 'full_time',
    capitalTargetFcfa: 600000,
    profitTargetFcfa: 85000,
    minActiveInvestors: 25,
    updatedAtMs: 0,
  },
  {
    id: 'supervisor',
    title: 'Superviseur CEMAC',
    description: 'Pilotage multi-pays, revue de conformité des groupes et reporting hebdomadaire à la direction.',
    rank: 3,
    monthlySalaryFcfa: 100000,
    maxSeats: 7,
    employmentMode: 'full_time',
    capitalTargetFcfa: 1200000,
    profitTargetFcfa: 170000,
    minActiveInvestors: 50,
    updatedAtMs: 0,
  },
  {
    id: 'director',
    title: 'Directeur des Opérations',
    description: 'Coordination stratégique de la Phase 1 (50 employés), expansion et pilotage des marges.',
    rank: 4,
    monthlySalaryFcfa: 150000,
    maxSeats: 3,
    employmentMode: 'full_time',
    capitalTargetFcfa: 2500000,
    profitTargetFcfa: 350000,
    minActiveInvestors: 100,
    updatedAtMs: 0,
  },
];

export function getEmployeePositionMeta(
  positionId: EmployeePositionId,
  positions: EmployeePositionConfig[] = DEFAULT_EMPLOYEE_POSITIONS
): EmployeePositionConfig {
  return (
    positions.find((p) => p.id === positionId) ||
    DEFAULT_EMPLOYEE_POSITIONS.find((p) => p.id === positionId) ||
    DEFAULT_EMPLOYEE_POSITIONS[0]
  );
}

export const EMPLOYEE_CONTRACT_TERMS: string[] = [
  'Engagement à temps plein pour le développement, le suivi et l’accompagnement des investisseurs KoraCapital (Phase 1 : 50 employés maximum).',
  'Horaires officiels stricts : lundi à vendredi, 07h00 à 19h00 (Heure CEMAC, WAT UTC+1). Repos légal les jours fériés (parrainage toujours accessible).',
  'Obligation d’accomplir et soumettre les missions propres à votre catégorie de poste pendant les heures ouvrées afin d’être éligible à la paie de fin de mois.',
  'Respect des objectifs mensuels de capital mobilisé et de bénéfices validés par l’administration, avec un investissement personnel actif vérifiable.',
  'Plafond strict de 4 groupes : 1 branche principale officielle réservée aux employés et 3 groupes clients maximum soumis à validation préalable de l’administrateur.',
  'Interdiction formelle de toute promesse de rendement garanti, fraude documentaire, doublon de preuve ou sollicitation hors cadre légal CEMAC.',
  'Rémunération mensuelle versée dans le Portefeuille Retrait en fin de mois uniquement si toutes les tâches requises sont respectées et validées par la direction.',
];

export const EMPLOYEE_MISSIONS_BY_POSITION: Record<
  EmployeePositionId,
  Array<{
    id: string;
    title: string;
    description: string;
    cadence: 'daily' | 'weekly' | 'monthly';
    requiredForPayroll: boolean;
    targetMetricLabel: string;
  }>
> = {
  advisor: [
    {
      id: 'adv_daily_support',
      title: 'Accueil & accompagnement des nouveaux membres',
      description: 'Assister les filleuls inscrits sur les règles Dépôt/Retrait, le délai 1h–2h et les horaires WAT.',
      cadence: 'daily',
      requiredForPayroll: true,
      targetMetricLabel: '1 compte-rendu / jour ouvré',
    },
    {
      id: 'adv_weekly_group',
      title: 'Animation vérifiée des groupes clients',
      description: 'Publier des informations utiles et répondre aux questions dans vos groupes validés (sans promesse garantie).',
      cadence: 'weekly',
      requiredForPayroll: true,
      targetMetricLabel: '1 synthèse / semaine',
    },
    {
      id: 'adv_monthly_proofs',
      title: 'Bilan mensuel d’acquisitions & preuves conformes',
      description: 'Déposer le récapitulatif des nouveaux investisseurs accompagnés et preuves communautaires conformes.',
      cadence: 'monthly',
      requiredForPayroll: true,
      targetMetricLabel: '1 bilan validé / mois',
    },
  ],
  team_lead: [
    {
      id: 'lead_daily_check',
      title: 'Supervision des conseillers de votre zone',
      description: 'Vérifier la ponctualité 07h–19h WAT et la qualité des réponses dans la branche officielle.',
      cadence: 'daily',
      requiredForPayroll: true,
      targetMetricLabel: '1 point d’équipe / jour',
    },
    {
      id: 'lead_weekly_audit',
      title: 'Contrôle qualité des preuves & groupes',
      description: 'Signaler toute anomalie ou doublon et valider la conformité des supports partagés par l’équipe.',
      cadence: 'weekly',
      requiredForPayroll: true,
      targetMetricLabel: '1 audit / semaine',
    },
    {
      id: 'lead_monthly_kpi',
      title: 'Rapport régional capital & rétention',
      description: 'Présenter l’évolution mensuelle des objectifs de capital et des investisseurs actifs de la zone.',
      cadence: 'monthly',
      requiredForPayroll: true,
      targetMetricLabel: '1 rapport validé / mois',
    },
  ],
  supervisor: [
    {
      id: 'sup_weekly_compliance',
      title: 'Revue de conformité multi-pays CEMAC',
      description: 'Contrôler le respect des horaires WAT, jours fériés pays et règles de confidentialité dans les 6 pays.',
      cadence: 'weekly',
      requiredForPayroll: true,
      targetMetricLabel: '1 revue CEMAC / semaine',
    },
    {
      id: 'sup_weekly_coaching',
      title: 'Briefing des chefs d’équipe régionaux',
      description: 'Organiser et documenter l’alignement opérationnel hebdomadaire avec les Team Leads.',
      cadence: 'weekly',
      requiredForPayroll: true,
      targetMetricLabel: '1 compte-rendu / semaine',
    },
    {
      id: 'sup_monthly_exec',
      title: 'Synthèse mensuelle de performance opérationnelle',
      description: 'Consolidation des résultats de la zone et recommandations soumises à la direction.',
      cadence: 'monthly',
      requiredForPayroll: true,
      targetMetricLabel: '1 synthèse validée / mois',
    },
  ],
  director: [
    {
      id: 'dir_weekly_governance',
      title: 'Gouvernance Phase 1 (50 employés)',
      description: 'Valider l’équilibre entre effectifs, productivité par poste et qualité du service client.',
      cadence: 'weekly',
      requiredForPayroll: true,
      targetMetricLabel: '1 note de gouvernance / semaine',
    },
    {
      id: 'dir_monthly_margins',
      title: 'Rapport stratégique croissance & conformité',
      description: 'Évaluer la croissance nette des investisseurs, les marges et la discipline d’exécution de fin de mois.',
      cadence: 'monthly',
      requiredForPayroll: true,
      targetMetricLabel: '1 rapport direction / mois',
    },
    {
      id: 'dir_monthly_payroll_review',
      title: 'Revue de conformité avant clôture de paie',
      description: 'Contrôler l’achèvement des tâches de tous les chefs d’équipe et superviseurs avant validation finale.',
      cadence: 'monthly',
      requiredForPayroll: true,
      targetMetricLabel: '1 clôture mensuelle',
    },
  ],
};

export const REFERRAL_QUOTA_TIERS: ReferralQuotaTier[] = [
  {
    tier: 5,
    level: 1,
    label: 'Niveau 1 — 5 filleuls investis',
    bonusAmount: 1000,
    unlocksAmbassador: false,
    description: 'Prime unique créditée dans le Portefeuille Retrait dès 5 filleuls actifs.',
  },
  {
    tier: 10,
    level: 2,
    label: 'Niveau 2 — 10 filleuls investis',
    bonusAmount: 5000,
    unlocksAmbassador: false,
    description: 'Prime unique créditée dans le Portefeuille Retrait dès 10 filleuls actifs.',
  },
  {
    tier: 100,
    level: 3,
    label: 'Niveau 3 — 100 filleuls investis',
    bonusAmount: 12000,
    unlocksAmbassador: true,
    description: 'Prime de 12 000 FCFA + poste de Responsable / Ambassadeur (30 000 FCFA / mois).',
  },
];

// Kept for backward compatibility if referenced by legacy components
export const REFERRAL_LEVELS = REFERRAL_QUOTA_TIERS.map((t) => ({
  level: t.level,
  ratePercent: 0 as const,
  label: t.label,
  quota: t.tier,
  bonusAmount: t.bonusAmount,
}));

export const HERO_IMAGE_URL = '/src/assets/images/hero_cemac_finance_1797398391346.webp';
export const TELEWORK_HERO_IMAGE_URL = '/src/assets/images/hero_teletravail_cemac_1798450067786.webp';
export const BRAND_EMBLEM_URL = '/src/assets/images/koracapital_emblem_gold_1798450061078.webp';
export const MARKET_BANNER_IMAGE_URL = '/src/assets/images/banner_market_trading_1798300999898.webp';
export const COMMUNITY_BANNER_IMAGE_URL = '/src/assets/images/banner_community_trust_1798300999094.webp';

export const CEMAC_COUNTRIES: CemacCountry[] = [
  {
    code: 'CM',
    name: 'Cameroun',
    dialCode: '+237',
    capital: 'Yaoundé · Douala',
    operators: ['orange', 'mtn'],
  },
  {
    code: 'GA',
    name: 'Gabon',
    dialCode: '+241',
    capital: 'Libreville · Port-Gentil',
    operators: ['airtel', 'moov'],
  },
  {
    code: 'CG',
    name: 'République du Congo',
    dialCode: '+242',
    capital: 'Brazzaville · Pointe-Noire',
    operators: ['mtn', 'airtel'],
  },
  {
    code: 'TD',
    name: 'Tchad',
    dialCode: '+235',
    capital: 'N’Djamena',
    operators: ['airtel', 'moov'],
  },
  {
    code: 'CF',
    name: 'République Centrafricaine',
    dialCode: '+236',
    capital: 'Bangui',
    operators: ['orange', 'moov'],
  },
  {
    code: 'GQ',
    name: 'Guinée Équatoriale',
    dialCode: '+240',
    capital: 'Malabo · Bata',
    operators: ['orange', 'mtn'],
  },
];

export const MOBILE_OPERATORS: Record<MobileOperatorId, MobileOperator> = {
  orange: {
    id: 'orange',
    name: 'Orange Money',
    shortName: 'Orange',
    accentHex: '#F97316',
    badgeTextHex: '#9A3412',
    ussdHint: '#150# · Validation manuelle vérifiée',
  },
  mtn: {
    id: 'mtn',
    name: 'MTN Mobile Money',
    shortName: 'MTN MoMo',
    accentHex: '#EAB308',
    badgeTextHex: '#854D0E',
    ussdHint: '*126# · Validation manuelle vérifiée',
  },
  airtel: {
    id: 'airtel',
    name: 'Airtel Money',
    shortName: 'Airtel',
    accentHex: '#EF4444',
    badgeTextHex: '#991B1B',
    ussdHint: '*150# · Validation manuelle vérifiée',
  },
  moov: {
    id: 'moov',
    name: 'Moov Money',
    shortName: 'Moov',
    accentHex: '#0EA5E9',
    badgeTextHex: '#075985',
    ussdHint: '*555# · Validation manuelle vérifiée',
  },
};

export const INVESTMENT_PLANS: InvestmentPlan[] = [
  {
    id: 'starter',
    name: 'Starter Solaire',
    sector: 'Énergie Solaire & Micro-réseaux',
    tagline: 'Ticket d’entrée long terme sur 90 jours adossé aux centrales solaires régionales.',
    amount: 3500,
    dailyGain: 50,
    durationDays: 90,
    totalReturn: 4500,
    dailyRatePercent: 1.43,
    imageUrl: '/src/assets/images/product_starter_solar_1797398390542.webp',
    riskLabel: 'Long terme · 90 jours',
    audience: 'Premiers placements',
  },
  {
    id: 'essor',
    name: 'Essor Agro-Cacao',
    sector: 'Agro-industrie & Négoce Cacao',
    tagline: 'Cycle optimisé de 100 jours lié à la transformation et à l’export agricole.',
    amount: 7500,
    dailyGain: 120,
    durationDays: 100,
    totalReturn: 12000,
    dailyRatePercent: 1.6,
    imageUrl: '/src/assets/images/product_essor_agritech_1797398390780.webp',
    riskLabel: 'Long terme · 100 jours',
    audience: 'Progression régulière',
  },
  {
    id: 'horizon',
    name: 'Horizon Portuaire',
    sector: 'Logistique & Corridors Portuaires',
    tagline: 'Rendement accéléré sur 100 jours porté par les opérations de fret maritime.',
    amount: 15000,
    dailyGain: 260,
    durationDays: 100,
    totalReturn: 26000,
    dailyRatePercent: 1.73,
    imageUrl: '/src/assets/images/product_horizon_logistics_1797398390561.webp',
    riskLabel: 'Long terme · 100 jours',
    audience: 'Portefeuilles intermédiaires',
  },
  {
    id: 'elite',
    name: 'Élite Fibre Optique',
    sector: 'Télécoms & Datacenters CEMAC',
    tagline: 'Infrastructures de connectivité haut débit sur un horizon de 100 jours.',
    amount: 25000,
    dailyGain: 475,
    durationDays: 100,
    totalReturn: 47500,
    dailyRatePercent: 1.9,
    imageUrl: '/src/assets/images/product_elite_telecom_1797398398419.webp',
    riskLabel: 'Long terme · 100 jours',
    audience: 'Investisseurs réguliers',
  },
  {
    id: 'prestige',
    name: 'Prestige Réserve Or',
    sector: 'Métaux Précieux & Trésorerie',
    tagline: 'Allocation structurée de 100 jours adossée aux réserves de trésorerie.',
    amount: 35000,
    dailyGain: 720,
    durationDays: 100,
    totalReturn: 72000,
    dailyRatePercent: 2.06,
    imageUrl: '/src/assets/images/product_prestige_gold_vault_1797398390790.webp',
    riskLabel: 'Long terme · 100 jours',
    audience: 'Capitalisation avancée',
  },
  {
    id: 'souverain',
    name: 'Souverain Immobilier',
    sector: 'Infrastructure & Immobilier Institutionnel',
    tagline: 'Palier patrimonial supérieur sur 100 jours avec revenus journaliers maximisés.',
    amount: 50000,
    dailyGain: 1100,
    durationDays: 100,
    totalReturn: 110000,
    dailyRatePercent: 2.2,
    imageUrl: '/src/assets/images/product_souverain_realestate_1798300998185.webp',
    riskLabel: 'Long terme · 100 jours',
    audience: 'Gestion patrimoniale',
  },
];

export function getDepositBalance(profile: { depositBalance?: number }): number {
  const val = Number(profile.depositBalance ?? 0);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

export function getWithdrawBalance(profile: { withdrawBalance?: number; balance?: number }): number {
  const raw =
    typeof profile.withdrawBalance === 'number'
      ? profile.withdrawBalance
      : Number(profile.balance ?? 0);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatFCFA(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;
}

export function formatCompactFCFA(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return safe.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
}

export function getCountryByCode(code: string): CemacCountry {
  const upper = (code || 'CM').toUpperCase();
  const cemac = CEMAC_COUNTRIES.find((c) => c.code === upper);
  if (cemac) return cemac;
  const global = GLOBAL_COUNTRIES.find((c) => c.code === upper);
  if (global) {
    return {
      code: global.code as CemacCountryCode,
      name: global.name,
      dialCode: global.dialCode,
      capital: global.region,
      operators: global.operators,
    };
  }
  return {
    code: upper as CemacCountryCode,
    name: upper || 'International',
    dialCode: '+',
    capital: 'International',
    operators: ['orange', 'mtn'],
  };
}

export function generateMemberId(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'K');
  const num = secureRandomInt(1000, 9999);
  return `KC-M-${clean}${num}`;
}

export function buildTeamInviteUrl(referralCode: string, employeeCode: string): string {
  const cleanRef = referralCode.trim().toUpperCase();
  const cleanTeam = employeeCode.trim().toUpperCase();
  const params = new URLSearchParams();
  if (cleanRef) params.set('ref', cleanRef);
  if (cleanTeam) params.set('team', cleanTeam);
  const qs = params.toString();
  return qs ? `${PUBLIC_APP_URL}/?${qs}` : PUBLIC_APP_URL;
}

export function generateReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6).padEnd(6, 'X');
  const suffix = secureRandomToken(5);
  return `KORA-${clean}${suffix}`;
}

export function generateReference(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = secureRandomToken(6);
  return `${cleanPrefix}-${stamp}-${rand}`;
}

