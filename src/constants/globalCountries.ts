import { DisplayCurrencyCode, GlobalCountry, MobileOperatorId } from '../types/kora';
import { apiUrl } from '../utils/apiUrl';

export interface DisplayCurrencyMeta {
  code: DisplayCurrencyCode;
  label: string;
  symbol: string;
  /** Indicative rate: 1 XAF = rate * target currency. Core ledger ALWAYS uses XAF (FCFA). */
  rateFromXaf: number;
  decimals: number;
}

export const DISPLAY_CURRENCIES: DisplayCurrencyMeta[] = [
  { code: 'XAF', label: 'FCFA CEMAC (XAF — référence)', symbol: 'FCFA', rateFromXaf: 1, decimals: 0 },
  { code: 'XOF', label: 'FCFA UEMOA (XOF)', symbol: 'FCFA', rateFromXaf: 1, decimals: 0 },
  { code: 'EUR', label: 'Euro (EUR)', symbol: '€', rateFromXaf: 1 / 655.957, decimals: 2 },
  { code: 'USD', label: 'Dollar US (USD)', symbol: '$', rateFromXaf: 1 / 615, decimals: 2 },
  { code: 'GBP', label: 'Livre sterling (GBP)', symbol: '£', rateFromXaf: 1 / 775, decimals: 2 },
  { code: 'CAD', label: 'Dollar canadien (CAD)', symbol: 'CA$', rateFromXaf: 1 / 445, decimals: 2 },
  { code: 'CHF', label: 'Franc suisse (CHF)', symbol: 'CHF', rateFromXaf: 1 / 695, decimals: 2 },
  { code: 'NGN', label: 'Naira nigérian (NGN)', symbol: '₦', rateFromXaf: 2.6, decimals: 0 },
  { code: 'MAD', label: 'Dirham marocain (MAD)', symbol: 'MAD', rateFromXaf: 1 / 61, decimals: 2 },
  { code: 'ZAR', label: 'Rand sud-africain (ZAR)', symbol: 'R', rateFromXaf: 1 / 34, decimals: 2 },
  { code: 'AED', label: 'Dirham EAU (AED)', symbol: 'AED', rateFromXaf: 1 / 167, decimals: 2 },
  { code: 'BRL', label: 'Real brésilien (BRL)', symbol: 'R$', rateFromXaf: 1 / 108, decimals: 2 },
  { code: 'CNY', label: 'Yuan chinois (CNY)', symbol: '¥', rateFromXaf: 1 / 85, decimals: 2 },
];

type CountryTuple = [
  code: string,
  name: string,
  dialCode: string,
  region: GlobalCountry['region'],
  rawCurrency: string,
  operators?: MobileOperatorId[],
  isCemac?: boolean,
];

function mapDisplayCurrency(raw: string): DisplayCurrencyCode {
  switch (raw) {
    case 'XAF':
    case 'XOF':
    case 'EUR':
    case 'USD':
    case 'GBP':
    case 'CAD':
    case 'CHF':
    case 'NGN':
    case 'MAD':
    case 'ZAR':
    case 'AED':
    case 'BRL':
    case 'CNY':
      return raw;
    default:
      return 'USD';
  }
}

/**
 * Exact 171 eligible countries synced with the platform's active regional coverage.
 * Priority CEMAC countries appear first, then Africa, Europe, Americas, Asia/Middle East & Oceania.
 */
const ELIGIBLE_COUNTRY_TUPLES: CountryTuple[] = [
  // CEMAC (prioritaire)
  ['CM', 'Cameroun', '+237', 'CEMAC', 'XAF', ['orange', 'mtn'], true],
  ['GA', 'Gabon', '+241', 'CEMAC', 'XAF', ['airtel', 'moov'], true],
  ['CG', 'Congo', '+242', 'CEMAC', 'XAF', ['mtn', 'airtel'], true],
  ['CF', 'République Centrafricaine', '+236', 'CEMAC', 'XAF', ['orange', 'moov'], true],

  // Afrique
  ['CI', 'Côte d’Ivoire', '+225', 'Afrique', 'XOF', ['orange', 'mtn', 'moov']],
  ['SN', 'Sénégal', '+221', 'Afrique', 'XOF', ['orange', 'moov']],
  ['BJ', 'Bénin', '+229', 'Afrique', 'XOF', ['mtn', 'moov']],
  ['TG', 'Togo', '+228', 'Afrique', 'XOF', ['moov', 'mtn']],
  ['BF', 'Burkina Faso', '+226', 'Afrique', 'XOF', ['orange', 'moov']],
  ['ML', 'Mali', '+223', 'Afrique', 'XOF', ['orange', 'moov']],
  ['NE', 'Niger', '+227', 'Afrique', 'XOF', ['airtel', 'moov']],
  ['GN', 'Guinée', '+224', 'Afrique', 'GNF', ['orange', 'mtn']],
  ['CD', 'République Démocratique du Congo', '+243', 'Afrique', 'CDF', ['airtel', 'orange', 'mtn']],
  ['RW', 'Rwanda', '+250', 'Afrique', 'RWF', ['mtn', 'airtel']],
  ['BI', 'Burundi', '+257', 'Afrique', 'BIF', ['airtel', 'moov']],
  ['NG', 'Nigeria', '+234', 'Afrique', 'NGN', ['mtn', 'airtel']],
  ['GH', 'Ghana', '+233', 'Afrique', 'GHS', ['mtn', 'airtel']],
  ['KE', 'Kenya', '+254', 'Afrique', 'KES', ['airtel', 'mtn']],
  ['UG', 'Ouganda', '+256', 'Afrique', 'UGX', ['mtn', 'airtel']],
  ['TZ', 'Tanzanie', '+255', 'Afrique', 'TZS', ['airtel', 'mtn']],
  ['ZM', 'Zambie', '+260', 'Afrique', 'ZMW', ['mtn', 'airtel']],
  ['MW', 'Malawi', '+265', 'Afrique', 'MWK', ['airtel', 'mtn']],
  ['MZ', 'Mozambique', '+258', 'Afrique', 'MZN', ['mtn', 'airtel']],
  ['ET', 'Éthiopie', '+251', 'Afrique', 'ETB', ['airtel', 'mtn']],
  ['SL', 'Sierra Leone', '+232', 'Afrique', 'SLE', ['orange', 'airtel']],
  ['AO', 'Angola', '+244', 'Afrique', 'AOA'],
  ['BW', 'Botswana', '+267', 'Afrique', 'BWP'],
  ['CV', 'Cap-Vert', '+238', 'Afrique', 'CVE'],
  ['KM', 'Comores', '+269', 'Afrique', 'KMF'],
  ['DJ', 'Djibouti', '+253', 'Afrique', 'DJF'],
  ['DZ', 'Algérie', '+213', 'Afrique', 'DZD'],
  ['EG', 'Égypte', '+20', 'Afrique', 'EGP'],
  ['ER', 'Érythrée', '+291', 'Afrique', 'ERN'],
  ['SZ', 'Eswatini', '+268', 'Afrique', 'SZL'],
  ['GM', 'Gambie', '+220', 'Afrique', 'GMD'],
  ['LR', 'Libéria', '+231', 'Afrique', 'LRD'],
  ['LY', 'Libye', '+218', 'Afrique', 'LYD'],
  ['MG', 'Madagascar', '+261', 'Afrique', 'MGA', ['orange', 'airtel']],
  ['MA', 'Maroc', '+212', 'Afrique', 'MAD'],
  ['MU', 'Maurice', '+230', 'Afrique', 'MUR'],
  ['MR', 'Mauritanie', '+222', 'Afrique', 'MRU'],
  ['NA', 'Namibie', '+264', 'Afrique', 'NAD'],
  ['ST', 'Sao Tomé-et-Principe', '+239', 'Afrique', 'STN'],
  ['SC', 'Seychelles', '+248', 'Afrique', 'SCR'],
  ['SO', 'Somalie', '+252', 'Afrique', 'SOS'],
  ['SD', 'Soudan', '+249', 'Afrique', 'SDG'],
  ['SS', 'Soudan du Sud', '+211', 'Afrique', 'SSP'],
  ['TN', 'Tunisie', '+216', 'Afrique', 'TND'],
  ['ZW', 'Zimbabwe', '+263', 'Afrique', 'ZWL'],

  // Europe
  ['FR', 'France', '+33', 'Europe', 'EUR'],
  ['BE', 'Belgique', '+32', 'Europe', 'EUR'],
  ['CH', 'Suisse', '+41', 'Europe', 'CHF'],
  ['DE', 'Allemagne', '+49', 'Europe', 'EUR'],
  ['GB', 'Royaume-Uni', '+44', 'Europe', 'GBP'],
  ['ES', 'Espagne', '+34', 'Europe', 'EUR'],
  ['DK', 'Danemark', '+45', 'Europe', 'EUR'],
  ['NO', 'Norvège', '+47', 'Europe', 'NOK'],
  ['AD', 'Andorre', '+376', 'Europe', 'EUR'],
  ['AL', 'Albanie', '+355', 'Europe', 'ALL'],
  ['BA', 'Bosnie-Herzégovine', '+387', 'Europe', 'BAM'],
  ['BY', 'Biélorussie', '+375', 'Europe', 'BYN'],
  ['IS', 'Islande', '+354', 'Europe', 'ISK'],
  ['LI', 'Liechtenstein', '+423', 'Europe', 'CHF'],
  ['MC', 'Monaco', '+377', 'Europe', 'EUR'],
  ['MD', 'Moldavie', '+373', 'Europe', 'MDL'],
  ['ME', 'Monténégro', '+382', 'Europe', 'EUR'],
  ['MK', 'Macédoine du Nord', '+389', 'Europe', 'MKD'],
  ['RS', 'Serbie', '+381', 'Europe', 'RSD'],
  ['RU', 'Russie', '+7', 'Europe', 'RUB'],
  ['SM', 'Saint-Marin', '+378', 'Europe', 'EUR'],
  ['UA', 'Ukraine', '+380', 'Europe', 'UAH'],
  ['VA', 'Vatican', '+379', 'Europe', 'EUR'],
  ['XK', 'Kosovo', '+383', 'Europe', 'EUR'],

  // Amériques
  ['CA', 'Canada', '+1', 'Amériques', 'CAD'],
  ['MX', 'Mexique', '+52', 'Amériques', 'MXN'],
  ['BR', 'Brésil', '+55', 'Amériques', 'BRL'],
  ['AR', 'Argentine', '+54', 'Amériques', 'ARS'],
  ['CL', 'Chili', '+56', 'Amériques', 'CLP'],
  ['CO', 'Colombie', '+57', 'Amériques', 'COP'],
  ['PE', 'Pérou', '+51', 'Amériques', 'PEN'],
  ['EC', 'Équateur', '+593', 'Amériques', 'USD'],
  ['BO', 'Bolivie', '+591', 'Amériques', 'BOB'],
  ['PY', 'Paraguay', '+595', 'Amériques', 'PYG'],
  ['UY', 'Uruguay', '+598', 'Amériques', 'UYU'],
  ['VE', 'Venezuela', '+58', 'Amériques', 'VES'],
  ['GY', 'Guyana', '+592', 'Amériques', 'GYD'],
  ['SR', 'Suriname', '+597', 'Amériques', 'SRD'],
  ['CR', 'Costa Rica', '+506', 'Amériques', 'CRC'],
  ['PA', 'Panama', '+507', 'Amériques', 'PAB'],
  ['GT', 'Guatemala', '+502', 'Amériques', 'GTQ'],
  ['HN', 'Honduras', '+504', 'Amériques', 'HNL'],
  ['SV', 'Salvador', '+503', 'Amériques', 'USD'],
  ['NI', 'Nicaragua', '+505', 'Amériques', 'NIO'],
  ['BZ', 'Belize', '+501', 'Amériques', 'BZD'],
  ['HT', 'Haïti', '+509', 'Amériques', 'HTG'],
  ['DO', 'République Dominicaine', '+1809', 'Amériques', 'DOP'],
  ['CU', 'Cuba', '+53', 'Amériques', 'CUP'],
  ['JM', 'Jamaïque', '+1876', 'Amériques', 'JMD'],
  ['TT', 'Trinité-et-Tobago', '+1868', 'Amériques', 'TTD'],
  ['BS', 'Bahamas', '+1242', 'Amériques', 'BSD'],
  ['BB', 'Barbade', '+1246', 'Amériques', 'BBD'],
  ['AG', 'Antigua-et-Barbuda', '+1268', 'Amériques', 'XCD'],
  ['DM', 'Dominique', '+1767', 'Amériques', 'XCD'],
  ['GD', 'Grenade', '+1473', 'Amériques', 'XCD'],
  ['KN', 'Saint-Christophe-et-Niévès', '+1869', 'Amériques', 'XCD'],
  ['LC', 'Sainte-Lucie', '+1758', 'Amériques', 'XCD'],
  ['VC', 'Saint-Vincent-et-les-Grenadines', '+1784', 'Amériques', 'XCD'],

  // Moyen-Orient & Asie
  ['AE', 'Émirats Arabes Unis', '+971', 'Moyen-Orient & Asie', 'AED'],
  ['SA', 'Arabie Saoudite', '+966', 'Moyen-Orient & Asie', 'SAR'],
  ['QA', 'Qatar', '+974', 'Moyen-Orient & Asie', 'QAR'],
  ['KW', 'Koweït', '+965', 'Moyen-Orient & Asie', 'KWD'],
  ['BH', 'Bahreïn', '+973', 'Moyen-Orient & Asie', 'BHD'],
  ['OM', 'Oman', '+968', 'Moyen-Orient & Asie', 'OMR'],
  ['JO', 'Jordanie', '+962', 'Moyen-Orient & Asie', 'JOD'],
  ['LB', 'Liban', '+961', 'Moyen-Orient & Asie', 'LBP'],
  ['IL', 'Israël', '+972', 'Moyen-Orient & Asie', 'ILS'],
  ['PS', 'Palestine', '+970', 'Moyen-Orient & Asie', 'ILS'],
  ['IQ', 'Irak', '+964', 'Moyen-Orient & Asie', 'IQD'],
  ['IR', 'Iran', '+98', 'Moyen-Orient & Asie', 'IRR'],
  ['SY', 'Syrie', '+963', 'Moyen-Orient & Asie', 'SYP'],
  ['YE', 'Yémen', '+967', 'Moyen-Orient & Asie', 'YER'],
  ['TR', 'Turquie', '+90', 'Moyen-Orient & Asie', 'TRY'],
  ['AM', 'Arménie', '+374', 'Moyen-Orient & Asie', 'AMD'],
  ['AZ', 'Azerbaïdjan', '+994', 'Moyen-Orient & Asie', 'AZN'],
  ['GE', 'Géorgie', '+995', 'Moyen-Orient & Asie', 'GEL'],
  ['AF', 'Afghanistan', '+93', 'Moyen-Orient & Asie', 'AFN'],
  ['PK', 'Pakistan', '+92', 'Moyen-Orient & Asie', 'PKR'],
  ['IN', 'Inde', '+91', 'Moyen-Orient & Asie', 'INR', ['airtel', 'mtn']],
  ['BD', 'Bangladesh', '+880', 'Moyen-Orient & Asie', 'BDT'],
  ['LK', 'Sri Lanka', '+94', 'Moyen-Orient & Asie', 'LKR'],
  ['NP', 'Népal', '+977', 'Moyen-Orient & Asie', 'NPR'],
  ['BT', 'Bhoutan', '+975', 'Moyen-Orient & Asie', 'BTN'],
  ['MV', 'Maldives', '+960', 'Moyen-Orient & Asie', 'MVR'],
  ['KZ', 'Kazakhstan', '+7', 'Moyen-Orient & Asie', 'KZT'],
  ['KG', 'Kirghizistan', '+996', 'Moyen-Orient & Asie', 'KGS'],
  ['TJ', 'Tadjikistan', '+992', 'Moyen-Orient & Asie', 'TJS'],
  ['TM', 'Turkménistan', '+993', 'Moyen-Orient & Asie', 'TMT'],
  ['UZ', 'Ouzbékistan', '+998', 'Moyen-Orient & Asie', 'UZS'],
  ['MN', 'Mongolie', '+976', 'Moyen-Orient & Asie', 'MNT'],
  ['CN', 'Chine', '+86', 'Moyen-Orient & Asie', 'CNY'],
  ['HK', 'Hong Kong', '+852', 'Moyen-Orient & Asie', 'HKD'],
  ['MO', 'Macao', '+853', 'Moyen-Orient & Asie', 'MOP'],
  ['TW', 'Taïwan', '+886', 'Moyen-Orient & Asie', 'TWD'],
  ['JP', 'Japon', '+81', 'Moyen-Orient & Asie', 'JPY'],
  ['KR', 'Corée du Sud', '+82', 'Moyen-Orient & Asie', 'KRW'],
  ['KP', 'Corée du Nord', '+850', 'Moyen-Orient & Asie', 'KPW'],
  ['VN', 'Vietnam', '+84', 'Moyen-Orient & Asie', 'VND'],
  ['TH', 'Thaïlande', '+66', 'Moyen-Orient & Asie', 'THB'],
  ['KH', 'Cambodge', '+855', 'Moyen-Orient & Asie', 'KHR'],
  ['LA', 'Laos', '+856', 'Moyen-Orient & Asie', 'LAK'],
  ['MM', 'Myanmar', '+95', 'Moyen-Orient & Asie', 'MMK'],
  ['MY', 'Malaisie', '+60', 'Moyen-Orient & Asie', 'MYR'],
  ['SG', 'Singapour', '+65', 'Moyen-Orient & Asie', 'SGD'],
  ['ID', 'Indonésie', '+62', 'Moyen-Orient & Asie', 'IDR'],
  ['PH', 'Philippines', '+63', 'Moyen-Orient & Asie', 'PHP'],
  ['BN', 'Brunei', '+673', 'Moyen-Orient & Asie', 'BND'],
  ['TL', 'Timor Oriental', '+670', 'Moyen-Orient & Asie', 'USD'],

  // Océanie
  ['AU', 'Australie', '+61', 'Moyen-Orient & Asie', 'AUD'],
  ['NZ', 'Nouvelle-Zélande', '+64', 'Moyen-Orient & Asie', 'NZD'],
  ['PG', 'Papouasie-Nouvelle-Guinée', '+675', 'Moyen-Orient & Asie', 'PGK'],
  ['FJ', 'Fidji', '+679', 'Moyen-Orient & Asie', 'FJD'],
  ['SB', 'Îles Salomon', '+677', 'Moyen-Orient & Asie', 'SBD'],
  ['VU', 'Vanuatu', '+678', 'Moyen-Orient & Asie', 'VUV'],
  ['WS', 'Samoa', '+685', 'Moyen-Orient & Asie', 'WST'],
  ['TO', 'Tonga', '+676', 'Moyen-Orient & Asie', 'TOP'],
  ['KI', 'Kiribati', '+686', 'Moyen-Orient & Asie', 'AUD'],
  ['NR', 'Nauru', '+674', 'Moyen-Orient & Asie', 'AUD'],
  ['TV', 'Tuvalu', '+688', 'Moyen-Orient & Asie', 'AUD'],
  ['FM', 'Micronésie', '+691', 'Moyen-Orient & Asie', 'USD'],
  ['MH', 'Îles Marshall', '+692', 'Moyen-Orient & Asie', 'USD'],
  ['PW', 'Palaos', '+680', 'Moyen-Orient & Asie', 'USD'],
];

export const GLOBAL_COUNTRIES: GlobalCountry[] = ELIGIBLE_COUNTRY_TUPLES.map(
  ([code, name, dialCode, region, rawCurrency, operators, isCemac]) => ({
    code,
    name,
    dialCode,
    region,
    defaultCurrency: mapDisplayCurrency(rawCurrency),
    operators: operators || ['orange', 'mtn'],
    ...(isCemac ? { isCemac: true } : {}),
  })
);

export const ELIGIBLE_COUNTRY_CODES = new Set(GLOBAL_COUNTRIES.map((c) => c.code));

const COUNTRY_BY_CODE = new Map(GLOBAL_COUNTRIES.map((c) => [c.code, c]));

/**
 * Dynamically refreshes the eligible country list from the neutral server endpoint
 * so availability stays synchronized without revealing internal payment infrastructure.
 */
export async function fetchEligibleCountries(): Promise<GlobalCountry[]> {
  try {
    const res = await fetch(apiUrl('/api/countries/eligible'));
    if (!res.ok) return GLOBAL_COUNTRIES;
    const payload = (await res.json()) as {
      countries?: Array<{ code?: string; name?: string; currency?: string }>;
    };
    const remote = Array.isArray(payload.countries) ? payload.countries : [];
    if (remote.length === 0) return GLOBAL_COUNTRIES;

    const allowedRemote = new Set(
      remote
        .map((r) => String(r.code || '').trim().toUpperCase())
        .filter((code) => /^[A-Z]{2}$/.test(code))
    );
    const merged: GlobalCountry[] = [];
    for (const local of GLOBAL_COUNTRIES) {
      if (allowedRemote.has(local.code)) {
        merged.push(local);
        allowedRemote.delete(local.code);
      }
    }
    // Include any newly activated country returned by server
    for (const item of remote) {
      const code = String(item.code || '').trim().toUpperCase();
      if (!allowedRemote.has(code)) continue;
      merged.push({
        code,
        name: String(item.name || code).trim(),
        dialCode: '+',
        region: 'Afrique',
        defaultCurrency: mapDisplayCurrency(String(item.currency || 'USD').toUpperCase()),
        operators: ['orange', 'mtn'],
      });
    }
    return merged.length > 0 ? merged : GLOBAL_COUNTRIES;
  } catch {
    return GLOBAL_COUNTRIES;
  }
}

export function findGlobalCountry(code?: string): GlobalCountry {
  const upper = (code || 'CM').toUpperCase();
  return COUNTRY_BY_CODE.get(upper) || GLOBAL_COUNTRIES[0];
}

export function getDisplayCurrencyMeta(code?: DisplayCurrencyCode): DisplayCurrencyMeta {
  return DISPLAY_CURRENCIES.find((c) => c.code === code) || DISPLAY_CURRENCIES[0];
}

export function formatIndicativeCurrency(amountXaf: number, code?: DisplayCurrencyCode): string | null {
  if (!code || code === 'XAF') return null;
  const meta = getDisplayCurrencyMeta(code);
  const converted = amountXaf * meta.rateFromXaf;
  const formatted = converted
    .toLocaleString('fr-FR', {
      minimumFractionDigits: meta.decimals,
      maximumFractionDigits: meta.decimals,
    })
    .replace(/\u202f|\u00a0/g, ' ');
  return `≈ ${formatted} ${meta.symbol}`;
}

export function isValidIsoCountryCode(code?: string): boolean {
  if (!code) return false;
  return ELIGIBLE_COUNTRY_CODES.has(code.toUpperCase());
}
