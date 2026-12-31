import { CemacCountryCode, PlatformHoliday } from '../types/kora';

/**
 * Official KoraCapital Timezone: CEMAC / West Africa Time (WAT, UTC+1).
 * No daylight saving time observed in CEMAC.
 */
export const WAT_OFFSET_MS = 60 * 60 * 1000;

export const EMPLOYEE_WORK_START_HOUR = 7;
export const EMPLOYEE_WORK_END_HOUR = 19;

export const WITHDRAWAL_START_HOUR = 8;
export const WITHDRAWAL_END_HOUR = 19;

export interface HolidayDefinition {
  dateKey: string; // MM-DD (recurring) or YYYY-MM-DD (fixed)
  name: string;
  countryCode: CemacCountryCode | 'ALL' | string;
  source: 'cemac_common' | 'country_specific' | 'admin_custom';
}

/**
 * Fixed recurring CEMAC public holidays (common + country-specific) plus
 * Christian movable holidays computed dynamically by Easter year.
 */
export const BUILTIN_RECURRING_HOLIDAYS: HolidayDefinition[] = [
  // Common across CEMAC zone
  { dateKey: '01-01', name: 'Jour de l’An', countryCode: 'ALL', source: 'cemac_common' },
  { dateKey: '05-01', name: 'Fête du Travail', countryCode: 'ALL', source: 'cemac_common' },
  { dateKey: '08-15', name: 'Assomption', countryCode: 'ALL', source: 'cemac_common' },
  { dateKey: '11-01', name: 'Toussaint', countryCode: 'ALL', source: 'cemac_common' },
  { dateKey: '12-25', name: 'Noël', countryCode: 'ALL', source: 'cemac_common' },

  // Country-specific (CM — Cameroun)
  { dateKey: '02-11', name: 'Fête de la Jeunesse (CM)', countryCode: 'CM', source: 'country_specific' },
  { dateKey: '05-20', name: 'Fête Nationale (CM)', countryCode: 'CM', source: 'country_specific' },

  // Country-specific (GA — Gabon)
  { dateKey: '03-12', name: 'Journée de la Rénovation (GA)', countryCode: 'GA', source: 'country_specific' },
  { dateKey: '04-17', name: 'Journée de la Femme (GA)', countryCode: 'GA', source: 'country_specific' },
  { dateKey: '08-16', name: 'Fête de l’Indépendance (GA)', countryCode: 'GA', source: 'country_specific' },
  { dateKey: '08-17', name: 'Fête de l’Indépendance (GA)', countryCode: 'GA', source: 'country_specific' },

  // Country-specific (CG — Congo)
  { dateKey: '06-10', name: 'Commémoration Conférence Nationale (CG)', countryCode: 'CG', source: 'country_specific' },
  { dateKey: '08-15', name: 'Fête Nationale (CG)', countryCode: 'CG', source: 'country_specific' },
  { dateKey: '11-28', name: 'Journée de la République (CG)', countryCode: 'CG', source: 'country_specific' },

  // Country-specific (TD — Tchad)
  { dateKey: '08-11', name: 'Fête de l’Indépendance (TD)', countryCode: 'TD', source: 'country_specific' },
  { dateKey: '11-28', name: 'Fête de la République (TD)', countryCode: 'TD', source: 'country_specific' },
  { dateKey: '12-01', name: 'Journée de la Liberté et Démocratie (TD)', countryCode: 'TD', source: 'country_specific' },

  // Country-specific (CF — Centrafrique)
  { dateKey: '03-29', name: 'Journée Boganda (CF)', countryCode: 'CF', source: 'country_specific' },
  { dateKey: '08-13', name: 'Fête de l’Indépendance (CF)', countryCode: 'CF', source: 'country_specific' },
  { dateKey: '12-01', name: 'Fête Nationale (CF)', countryCode: 'CF', source: 'country_specific' },

  // Country-specific (GQ — Guinée Équatoriale)
  { dateKey: '08-03', name: 'Journée de la Liberté (GQ)', countryCode: 'GQ', source: 'country_specific' },
  { dateKey: '08-15', name: 'Journée de la Constitution (GQ)', countryCode: 'GQ', source: 'country_specific' },
  { dateKey: '10-12', name: 'Fête de l’Indépendance (GQ)', countryCode: 'GQ', source: 'country_specific' },
  { dateKey: '12-08', name: 'Immaculée Conception (GQ)', countryCode: 'GQ', source: 'country_specific' },
];

/**
 * Compute Gregorian Easter Sunday for a given year (Anonymous Gregorian algorithm).
 */
function computeEasterUtcDate(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 1-indexed
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWatDateParts(nowMs: number = Date.now()) {
  const shifted = new Date(nowMs + WAT_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const weekday = shifted.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timeFormatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    second,
    dateKey,
    mmdd,
    monthKey,
    timeFormatted,
  };
}

/**
 * Convert a WAT calendar date/time back to real UTC epoch ms.
 */
export function watToUtcMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0
): number {
  return Date.UTC(year, month - 1, day, hour, minute, 0, 0) - WAT_OFFSET_MS;
}

/**
 * Check if a given WAT date (YYYY-MM-DD) is a public holiday for the specified country.
 */
export function getHolidayForWatDate(
  year: number,
  month: number,
  day: number,
  countryCode: CemacCountryCode | string = 'CM',
  customHolidays: PlatformHoliday[] = []
): HolidayDefinition | null {
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  // 1. Admin custom holidays (highest priority)
  const adminMatch = customHolidays.find(
    (h) =>
      (h.dateKey === dateKey || (h.recurring && h.dateKey.slice(5) === mmdd)) &&
      (h.countryCode === 'ALL' || h.countryCode === countryCode)
  );
  if (adminMatch) {
    return {
      dateKey: adminMatch.dateKey,
      name: adminMatch.name,
      countryCode: adminMatch.countryCode,
      source: 'admin_custom',
    };
  }

  // 2. Fixed recurring built-in holidays (common + country-specific)
  const fixedMatch = BUILTIN_RECURRING_HOLIDAYS.find(
    (h) => h.dateKey === mmdd && (h.countryCode === 'ALL' || h.countryCode === countryCode)
  );
  if (fixedMatch) return fixedMatch;

  // 3. Movable Christian public holidays observed across CEMAC
  const easter = computeEasterUtcDate(year);
  const easterMs = easter.getTime();
  const dayMs = 86400000;
  const goodFridayKey = formatDateKey(new Date(easterMs - 2 * dayMs));
  const easterMondayKey = formatDateKey(new Date(easterMs + 1 * dayMs));
  const ascensionKey = formatDateKey(new Date(easterMs + 39 * dayMs));
  const pentecostMondayKey = formatDateKey(new Date(easterMs + 50 * dayMs));

  if (dateKey === goodFridayKey && (countryCode === 'CM' || countryCode === 'GQ')) {
    return { dateKey, name: 'Vendredi Saint', countryCode, source: 'country_specific' };
  }
  if (dateKey === easterMondayKey) {
    return { dateKey, name: 'Lundi de Pâques', countryCode: 'ALL', source: 'cemac_common' };
  }
  if (dateKey === ascensionKey) {
    return { dateKey, name: 'Ascension', countryCode: 'ALL', source: 'cemac_common' };
  }
  if (dateKey === pentecostMondayKey && (countryCode === 'GA' || countryCode === 'CG' || countryCode === 'TD' || countryCode === 'CF')) {
    return { dateKey, name: 'Lundi de Pentecôte', countryCode, source: 'country_specific' };
  }

  return null;
}

export function getNextBusinessDayOpeningUtcMs(
  nowMs: number = Date.now(),
  countryCode: CemacCountryCode | string = 'CM',
  customHolidays: PlatformHoliday[] = [],
  openHour: number = WITHDRAWAL_START_HOUR
): { utcMs: number; labelFr: string; dateKey: string } {
  const parts = getWatDateParts(nowMs);
  for (let offset = 0; offset <= 14; offset++) {
    const candidateMs = watToUtcMs(parts.year, parts.month, parts.day + offset, openHour, 0);
    if (offset === 0 && candidateMs <= nowMs) continue;
    const c = getWatDateParts(candidateMs);
    const isWeekend = c.weekday === 0 || c.weekday === 6;
    const holiday = getHolidayForWatDate(c.year, c.month, c.day, countryCode, customHolidays);
    if (!isWeekend && !holiday) {
      const dayNames = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
      const monthNames = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
      return {
        utcMs: candidateMs,
        dateKey: c.dateKey,
        labelFr: `${dayNames[c.weekday]} ${c.day} ${monthNames[c.month - 1]} à ${String(openHour).padStart(2, '0')}h00 WAT`,
      };
    }
  }
  const fallback = watToUtcMs(parts.year, parts.month, parts.day + 1, openHour, 0);
  return { utcMs: fallback, dateKey: getWatDateParts(fallback).dateKey, labelFr: `prochain jour ouvré à ${openHour}h00 WAT` };
}

export function formatCountdownFr(targetUtcMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((targetUtcMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}j ${hours}h ${String(mins).padStart(2, '0')}min`;
  return `${hours}h ${String(mins).padStart(2, '0')}min`;
}

export interface WithdrawalWindowStatus {
  mode: 'open' | 'queued_weekend' | 'queued_after_hours' | 'closed_holiday';
  canSubmitRequest: boolean;
  canProcessImmediately: boolean;
  holiday: HolidayDefinition | null;
  watTimeLabel: string;
  watDateKey: string;
  nextOpeningUtcMs: number;
  nextOpeningLabel: string;
  countdownLabel: string;
  badgeLabel: string;
  shortReason: string;
}

export function getWithdrawalWindowStatus(
  nowMs: number = Date.now(),
  countryCode: CemacCountryCode | string = 'CM',
  customHolidays: PlatformHoliday[] = []
): WithdrawalWindowStatus {
  const parts = getWatDateParts(nowMs);
  const holiday = getHolidayForWatDate(parts.year, parts.month, parts.day, countryCode, customHolidays);
  const isWeekend = parts.weekday === 0 || parts.weekday === 6;
  const isWithinHours = parts.hour >= WITHDRAWAL_START_HOUR && parts.hour < WITHDRAWAL_END_HOUR;
  const nextOpening = getNextBusinessDayOpeningUtcMs(nowMs, countryCode, customHolidays, WITHDRAWAL_START_HOUR);
  const countdownLabel = formatCountdownFr(nextOpening.utcMs, nowMs);

  if (holiday) {
    return {
      mode: 'closed_holiday',
      canSubmitRequest: false,
      canProcessImmediately: false,
      holiday,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      nextOpeningUtcMs: nextOpening.utcMs,
      nextOpeningLabel: nextOpening.labelFr,
      countdownLabel,
      badgeLabel: 'Fermé · Jour férié',
      shortReason: `Jour férié (${holiday.name}). Les dépôts restent ouverts 7j/7 ; les retraits reprendront ${nextOpening.labelFr}.`,
    };
  }

  if (isWeekend) {
    return {
      mode: 'queued_weekend',
      canSubmitRequest: true,
      canProcessImmediately: false,
      holiday: null,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      nextOpeningUtcMs: nextOpening.utcMs,
      nextOpeningLabel: nextOpening.labelFr,
      countdownLabel,
      badgeLabel: 'File d’attente lundi 08h',
      shortReason: `Week-end : les demandes déposées maintenant sont placées en file d’attente prioritaire pour le ${nextOpening.labelFr} (traitement 1h à 2h dès l’ouverture).`,
    };
  }

  if (!isWithinHours) {
    return {
      mode: 'queued_after_hours',
      canSubmitRequest: true,
      canProcessImmediately: false,
      holiday: null,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      nextOpeningUtcMs: nextOpening.utcMs,
      nextOpeningLabel: nextOpening.labelFr,
      countdownLabel,
      badgeLabel: 'Hors 08h–19h WAT',
      shortReason: `Guichet retrait ouvert du lundi au vendredi de 08h00 à 19h00 WAT. Votre demande sera prise en charge le ${nextOpening.labelFr} (délai 1h à 2h).`,
    };
  }

  return {
    mode: 'open',
    canSubmitRequest: true,
    canProcessImmediately: true,
    holiday: null,
    watTimeLabel: `${parts.timeFormatted} WAT`,
    watDateKey: parts.dateKey,
    nextOpeningUtcMs: nowMs,
    nextOpeningLabel: 'Immédiat (1h à 2h)',
    countdownLabel: 'Ouvert',
    badgeLabel: 'Ouvert · 1h à 2h',
    shortReason: 'Guichet retrait ouvert (lun–ven, 08h00–19h00 WAT). Délai habituel de traitement : 1h à 2h.',
  };
}

export interface EmployeeShiftStatus {
  mode: 'on_duty' | 'off_hours' | 'weekend_rest' | 'holiday_rest';
  canSubmitTasks: boolean;
  canInviteReferrals: boolean;
  holiday: HolidayDefinition | null;
  watTimeLabel: string;
  watDateKey: string;
  label: string;
  detail: string;
}

export function getEmployeeShiftStatus(
  nowMs: number = Date.now(),
  countryCode: CemacCountryCode | string = 'CM',
  customHolidays: PlatformHoliday[] = []
): EmployeeShiftStatus {
  const parts = getWatDateParts(nowMs);
  const holiday = getHolidayForWatDate(parts.year, parts.month, parts.day, countryCode, customHolidays);
  const isWeekend = parts.weekday === 0 || parts.weekday === 6;
  const isWithinShift = parts.hour >= EMPLOYEE_WORK_START_HOUR && parts.hour < EMPLOYEE_WORK_END_HOUR;

  if (holiday) {
    return {
      mode: 'holiday_rest',
      canSubmitTasks: false,
      canInviteReferrals: true,
      holiday,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      label: `Repos légal · ${holiday.name}`,
      detail: 'Les employés ne travaillent pas les jours fériés. Vous pouvez toutefois continuer à partager votre lien de parrainage.',
    };
  }

  if (isWeekend) {
    return {
      mode: 'weekend_rest',
      canSubmitTasks: false,
      canInviteReferrals: true,
      holiday: null,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      label: 'Repos week-end',
      detail: 'Service employé du lundi au vendredi (07h00–19h00 WAT). Le parrainage reste accessible.',
    };
  }

  if (!isWithinShift) {
    return {
      mode: 'off_hours',
      canSubmitTasks: false,
      canInviteReferrals: true,
      holiday: null,
      watTimeLabel: `${parts.timeFormatted} WAT`,
      watDateKey: parts.dateKey,
      label: 'Hors horaire (07h00–19h00 WAT)',
      detail: 'La soumission des missions de poste reprend dès 07h00 WAT. Vous pouvez toujours inviter de nouveaux membres.',
    };
  }

  return {
    mode: 'on_duty',
    canSubmitTasks: true,
    canInviteReferrals: true,
    holiday: null,
    watTimeLabel: `${parts.timeFormatted} WAT`,
    watDateKey: parts.dateKey,
    label: 'En service (07h00–19h00 WAT)',
    detail: 'Période ouvrée active : réalisez et validez vos missions assignées selon votre catégorie de poste.',
  };
}

/**
 * Privacy masking helpers for emails and phone numbers in member-facing views.
 */
export function maskEmail(email: string): string {
  const trimmed = (email || '').trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(4, Math.max(2, local.length - 2)))}${domain}`;
}

export function maskPhoneNumber(phone: string): string {
  const clean = (phone || '').replace(/\s+/g, '');
  if (clean.length < 6) return '***';
  return `${clean.slice(0, 4)} •••• ${clean.slice(-2)}`;
}
