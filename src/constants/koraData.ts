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

export const MIN_DEPOSIT_FCFA = 3500;
export const MIN_WITHDRAWAL_FCFA = 2000;
export const WITHDRAWAL_FEE_RATE = 0.15;

export const REFERRAL_PER_INVESTOR_BONUS_FCFA = 50;
export const AMBASSADOR_UNLOCK_QUOTA = 100;
export const AMBASSADOR_MONTHLY_SALARY_FCFA = 30000;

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
  'Respect des objectifs mensuels de capital mobilisé et de bénéfices validés par l’administration (avec propositions assistées par IA).',
  'Obligation de maintenir un investissement personnel actif sur KoraCapital et de soumettre des preuves vérifiables dans la Communauté.',
  'Plafond strict de 4 groupes : 1 branche principale officielle réservée aux employés et 3 groupes clients maximum soumis à validation préalable de l’administrateur.',
  'Interdiction formelle de toute promesse de rendement garanti, fraude documentaire, doublon de preuve ou sollicitation hors cadre légal CEMAC.',
  'Rémunération mensuelle versée dans le Portefeuille Retrait uniquement après vérification de la conformité et validation finale par la direction.',
];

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

export const HERO_IMAGE_URL = '/src/assets/images/hero_cemac_finance_1797398391346.jpg';
export const MARKET_BANNER_IMAGE_URL = '/src/assets/images/banner_market_trading_1798300999898.jpg';
export const COMMUNITY_BANNER_IMAGE_URL = '/src/assets/images/banner_community_trust_1798300999094.jpg';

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
    imageUrl: '/src/assets/images/product_starter_solar_1797398390542.jpg',
    riskLabel: 'Long terme · 90 jours',
    audience: 'Premiers placements',
  },
  {
    id: 'essor',
    name: 'Essor Agro-Cacao',
    sector: 'Agro-industrie & Négoce Cacao',
    tagline: 'Cycle de 105 jours lié à la transformation et à l’export agricole.',
    amount: 7500,
    dailyGain: 100,
    durationDays: 105,
    totalReturn: 10500,
    dailyRatePercent: 1.33,
    imageUrl: '/src/assets/images/product_essor_agritech_1797398390780.jpg',
    riskLabel: 'Long terme · 105 jours',
    audience: 'Progression régulière',
  },
  {
    id: 'horizon',
    name: 'Horizon Portuaire',
    sector: 'Logistique & Corridors Portuaires',
    tagline: 'Rendement stable sur 120 jours porté par les opérations de fret maritime.',
    amount: 15000,
    dailyGain: 190,
    durationDays: 120,
    totalReturn: 22800,
    dailyRatePercent: 1.27,
    imageUrl: '/src/assets/images/product_horizon_logistics_1797398390561.jpg',
    riskLabel: 'Long terme · 120 jours',
    audience: 'Portefeuilles intermédiaires',
  },
  {
    id: 'elite',
    name: 'Élite Fibre Optique',
    sector: 'Télécoms & Datacenters CEMAC',
    tagline: 'Infrastructures de connectivité haut débit sur un horizon de 135 jours.',
    amount: 25000,
    dailyGain: 300,
    durationDays: 135,
    totalReturn: 40500,
    dailyRatePercent: 1.2,
    imageUrl: '/src/assets/images/product_elite_telecom_1797398398419.jpg',
    riskLabel: 'Long terme · 135 jours',
    audience: 'Investisseurs réguliers',
  },
  {
    id: 'prestige',
    name: 'Prestige Réserve Or',
    sector: 'Métaux Précieux & Trésorerie',
    tagline: 'Allocation long terme de 150 jours adossée aux réserves de trésorerie.',
    amount: 35000,
    dailyGain: 410,
    durationDays: 150,
    totalReturn: 61500,
    dailyRatePercent: 1.17,
    imageUrl: '/src/assets/images/product_prestige_gold_vault_1797398390790.jpg',
    riskLabel: 'Long terme · 150 jours',
    audience: 'Capitalisation avancée',
  },
  {
    id: 'souverain',
    name: 'Souverain Immobilier',
    sector: 'Infrastructure & Immobilier Institutionnel',
    tagline: 'Palier patrimonial supérieur sur 180 jours avec revenus journaliers cumulés.',
    amount: 50000,
    dailyGain: 560,
    durationDays: 180,
    totalReturn: 100800,
    dailyRatePercent: 1.12,
    imageUrl: '/src/assets/images/product_souverain_realestate_1798300998185.jpg',
    riskLabel: 'Long terme · 180 jours',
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

export function getCountryByCode(code: CemacCountryCode): CemacCountry {
  return CEMAC_COUNTRIES.find((c) => c.code === code) || CEMAC_COUNTRIES[0];
}

export function generateReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6).padEnd(6, 'X');
  const suffix = Math.floor(100 + Math.random() * 899);
  return `KORA-${clean}${suffix}`;
}

export function generateReference(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${cleanPrefix}-${stamp}-${rand}`;
}
