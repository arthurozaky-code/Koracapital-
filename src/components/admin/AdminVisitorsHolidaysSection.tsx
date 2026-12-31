import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  Monitor,
  Plus,
  Smartphone,
  Tablet,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { CEMAC_COUNTRIES } from '../../constants/koraData';
import { db } from '../../firebase';
import {
  addPlatformHoliday,
  deleteVisitorAlert,
  markVisitorAlertRead,
  removePlatformHoliday,
  reviewEmployeeMissionLog,
} from '../../services/platformOpsService';
import {
  CemacCountryCode,
  EmployeeMissionLog,
  EmployeePositionId,
  PlatformHoliday,
  VisitorAlert,
} from '../../types/kora';
import { BUILTIN_RECURRING_HOLIDAYS, getWatDateParts } from '../../utils/cemacSchedule';

interface AdminVisitorsHolidaysSectionProps {
  adminEmail: string;
  onUnreadVisitorCountChange?: (count: number) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AdminVisitorsHolidaysSection: React.FC<AdminVisitorsHolidaysSectionProps> = ({
  adminEmail,
  onUnreadVisitorCountChange,
  onNotify,
}) => {
  const [visitors, setVisitors] = useState<VisitorAlert[]>([]);
  const [holidays, setHolidays] = useState<PlatformHoliday[]>([]);
  const [missionLogs, setMissionLogs] = useState<EmployeeMissionLog[]>([]);
  const [visitorFilter, setVisitorFilter] = useState<'all' | 'unread'>('all');

  const [newHolidayDate, setNewHolidayDate] = useState(getWatDateParts().dateKey);
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayCountry, setNewHolidayCountry] = useState<CemacCountryCode | 'ALL'>('ALL');
  const [newHolidayRecurring, setNewHolidayRecurring] = useState(false);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const unsubVisitors = onSnapshot(
      query(collection(db, 'visitorAlerts'), limit(120)),
      (snap) => {
        const list: VisitorAlert[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            visitorId: String(data.visitorId || d.id),
            deviceType: (data.deviceType || 'desktop') as VisitorAlert['deviceType'],
            language: String(data.language || 'fr'),
            entryPath: String(data.entryPath || '/'),
            referrerHost: String(data.referrerHost || 'direct'),
            hasReferralCode: Boolean(data.hasReferralCode),
            read: Boolean(data.read),
            createdAtMs: Number(data.createdAtMs || 0),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setVisitors(list);
        onUnreadVisitorCountChange?.(list.filter((v) => !v.read).length);
      },
      () => {
        // Non-blocking fallback
      }
    );

    const unsubHolidays = onSnapshot(
      query(collection(db, 'platformHolidays'), limit(100)),
      (snap) => {
        const list: PlatformHoliday[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            dateKey: String(data.dateKey || ''),
            name: String(data.name || ''),
            countryCode: (data.countryCode || 'ALL') as CemacCountryCode | 'ALL',
            recurring: Boolean(data.recurring),
            createdBy: String(data.createdBy || ''),
            createdAtMs: Number(data.createdAtMs || 0),
          };
        });
        list.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
        setHolidays(list);
      },
      () => {
        // Non-blocking fallback
      }
    );

    const unsubMissions = onSnapshot(
      query(collection(db, 'employeeMissionLogs'), limit(120)),
      (snap) => {
        const list: EmployeeMissionLog[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId || ''),
            userName: String(data.userName || ''),
            contractId: String(data.contractId || ''),
            positionId: (data.positionId || 'advisor') as EmployeePositionId,
            missionId: String(data.missionId || ''),
            missionTitle: String(data.missionTitle || ''),
            monthKey: String(data.monthKey || ''),
            workDateKey: String(data.workDateKey || ''),
            summary: String(data.summary || ''),
            evidenceUrl: data.evidenceUrl ? String(data.evidenceUrl) : undefined,
            status: (data.status || 'pending_review') as EmployeeMissionLog['status'],
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
            createdAtMs: Number(data.createdAtMs || 0),
            updatedAtMs: Number(data.updatedAtMs || 0),
            reviewedAtMs: data.reviewedAtMs ? Number(data.reviewedAtMs) : undefined,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMissionLogs(list);
      },
      () => {
        // Non-blocking fallback
      }
    );

    return () => {
      unsubVisitors();
      unsubHolidays();
      unsubMissions();
    };
  }, [onUnreadVisitorCountChange]);

  const unreadCount = visitors.filter((v) => !v.read).length;
  const visibleVisitors = visitorFilter === 'unread' ? visitors.filter((v) => !v.read) : visitors;
  const pendingMissions = missionLogs.filter((m) => m.status === 'pending_review');

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHoliday) return;
    setSavingHoliday(true);
    try {
      await addPlatformHoliday({
        dateKey: newHolidayDate,
        name: newHolidayName,
        countryCode: newHolidayCountry,
        recurring: newHolidayRecurring,
        adminEmail,
      });
      setNewHolidayName('');
      onNotify('success', 'Jour férié enregistré. Les retraits et tâches seront bloqués à cette date.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Erreur lors de l’ajout du jour férié.');
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleMissionDecision = async (logId: string, decision: 'approved' | 'rejected') => {
    setBusyId(logId);
    try {
      await reviewEmployeeMissionLog({ logId, decision, adminEmail });
      onNotify(
        'success',
        decision === 'approved'
          ? 'Mission validée (comptabilisée pour la paie mensuelle).'
          : 'Mission rejetée.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const DeviceIcon = ({ type }: { type: VisitorAlert['deviceType'] }) => {
    if (type === 'mobile') return <Smartphone className="w-4 h-4 text-[#1E40AF]" />;
    if (type === 'tablet') return <Tablet className="w-4 h-4 text-[#1E40AF]" />;
    return <Monitor className="w-4 h-4 text-emerald-700" />;
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1">
          <p className="text-xs text-[#64748B] flex items-center justify-between">
            Premières visites non lues <Users className="w-4 h-4 text-[#1E40AF]" />
          </p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0F172A]">{unreadCount}</p>
          <p className="text-[11px] text-[#64748B]">{visitors.length} visiteurs anonymes enregistrés</p>
        </div>
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1">
          <p className="text-xs text-[#64748B] flex items-center justify-between">
            Jours fériés personnalisés <CalendarOff className="w-4 h-4 text-[#1E40AF]" />
          </p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0F172A]">{holidays.length}</p>
          <p className="text-[11px] text-[#64748B]">+ {BUILTIN_RECURRING_HOLIDAYS.length} dates CEMAC intégrées</p>
        </div>
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5 space-y-1">
          <p className="text-xs text-[#64748B] flex items-center justify-between">
            Missions à valider <ClipboardCheck className="w-4 h-4 text-emerald-700" />
          </p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-800">{pendingMissions.length}</p>
          <p className="text-[11px] text-[#64748B]">Conditionne la paie mensuelle employés</p>
        </div>
      </div>

      {/* 1. Anonymous First-Visit Alerts */}
      <section className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] font-display">
              Notifications de première visite (anonymes)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Alerte temps réel sans données personnelles (ni nom, ni e-mail, ni téléphone, ni IP brute).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisitorFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                visitorFilter === 'all' ? 'bg-[#1E40AF] text-white' : 'bg-[#F8FAFC] text-[#475569]'
              }`}
            >
              Toutes ({visitors.length})
            </button>
            <button
              type="button"
              onClick={() => setVisitorFilter('unread')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                visitorFilter === 'unread' ? 'bg-[#1E40AF] text-white' : 'bg-[#F8FAFC] text-[#475569]'
              }`}
            >
              Non lues ({unreadCount})
            </button>
          </div>
        </div>

        {visibleVisitors.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">
            Aucune alerte de première visite dans cette vue.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] max-h-96 overflow-y-auto">
            {visibleVisitors.slice(0, 40).map((v) => (
              <div
                key={v.id}
                className={`py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  v.read ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <DeviceIcon type={v.deviceType} />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] truncate">
                      Nouveau visiteur ({v.deviceType})
                      {v.hasReferralCode ? ' · Via lien parrain' : ''}
                    </p>
                    <p className="text-[11px] text-[#64748B] font-mono truncate">
                      {v.entryPath} · {v.referrerHost} · {v.language} ·{' '}
                      {new Date(v.createdAtMs).toLocaleString('fr-FR')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!v.read && (
                    <button
                      type="button"
                      onClick={() => void markVisitorAlertRead(v.id, true)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold cursor-pointer"
                    >
                      Marquer lu
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteVisitorAlert(v.id)}
                    aria-label="Supprimer l'alerte"
                    className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-rose-50 text-[#64748B] hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Employee Mission Reviews */}
      <section className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] font-display">
            Validation des missions employés (condition de paie)
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Vérifiez les missions accomplies par chaque catégorie de poste (07h00–19h00 WAT, hors jours fériés) avant la paie mensuelle.
          </p>
        </div>

        {missionLogs.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">
            Aucune mission soumise pour le moment.
          </p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {missionLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0F172A]">{log.userName}</span>
                    <span className="font-mono text-[#1E40AF]">{log.positionId}</span>
                    <span className="text-[#64748B]">· {log.workDateKey}</span>
                    <span
                      className={`font-semibold ${
                        log.status === 'approved'
                          ? 'text-emerald-700'
                          : log.status === 'rejected'
                            ? 'text-rose-700'
                            : 'text-amber-800'
                      }`}
                    >
                      {log.status === 'approved'
                        ? 'Validée'
                        : log.status === 'rejected'
                          ? 'Rejetée'
                          : 'En attente'}
                    </span>
                  </div>
                  <p className="font-semibold text-[#1E293B]">{log.missionTitle}</p>
                  <p className="text-[#64748B] leading-relaxed">{log.summary}</p>
                  {log.evidenceUrl && (
                    <a
                      href={log.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1E40AF] hover:underline inline-flex items-center gap-1"
                    >
                      <Globe className="w-3 h-3" />
                      <span>Voir le lien de preuve</span>
                    </a>
                  )}
                </div>

                {log.status === 'pending_review' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === log.id}
                      onClick={() => void handleMissionDecision(log.id, 'approved')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Valider</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === log.id}
                      onClick={() => void handleMissionDecision(log.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejeter</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Admin Custom Public Holidays Manager */}
      <section className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] font-display">
            Calendrier officiel des jours fériés (WAT UTC+1)
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Les jours fériés communs CEMAC et nationaux (CM, GA, CG, TD, CF, GQ) sont déjà actifs. Ajoutez ici tout jour férié exceptionnel (retraits fermés, employés au repos, dépôts &amp; parrainage maintenus).
          </p>
        </div>

        <form onSubmit={(e) => void handleAddHoliday(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="date"
            required
            value={newHolidayDate}
            onChange={(e) => setNewHolidayDate(e.target.value)}
            className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
          />
          <input
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={newHolidayName}
            onChange={(e) => setNewHolidayName(e.target.value)}
            placeholder="Nom (ex. Fête de l’Aïd)"
            className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#BFDBFE] lg:col-span-2"
          />
          <select
            value={newHolidayCountry}
            onChange={(e) => setNewHolidayCountry(e.target.value as CemacCountryCode | 'ALL')}
            className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#BFDBFE]"
          >
            <option value="ALL">Toute la zone CEMAC</option>
            {CEMAC_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={savingHoliday}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{savingHoliday ? 'Ajout...' : 'Ajouter'}</span>
          </button>
          <label className="sm:col-span-2 lg:col-span-5 inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={newHolidayRecurring}
              onChange={(e) => setNewHolidayRecurring(e.target.checked)}
              className="rounded border-[#CBD5E1] bg-[#F8FAFC]"
            />
            <span>Répéter chaque année à la même date (jour/mois)</span>
          </label>
        </form>

        {holidays.length > 0 && (
          <div className="divide-y divide-[#E2E8F0] pt-2">
            {holidays.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono text-[#1E40AF] font-semibold">{h.dateKey}</span>
                  <span className="text-[#0F172A] font-semibold ml-3">{h.name}</span>
                  <span className="text-[#64748B] ml-2">
                    · {h.countryCode === 'ALL' ? 'Zone CEMAC' : h.countryCode}
                    {h.recurring ? ' · Annuel' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void removePlatformHoliday(h.id)}
                  className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-rose-50 text-[#64748B] hover:text-rose-700 cursor-pointer"
                  aria-label="Supprimer ce jour férié"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
