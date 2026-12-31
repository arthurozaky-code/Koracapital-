import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Coins,
  Newspaper,
  Percent,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { formatFCFA, getCountryByCode } from '../../constants/koraData';
import { generateFreshNews, fetchLatestNews } from '../../services/newsService';
import {
  adminApproveTradingDeposit,
  adminMarkTradingWithdrawalPaid,
  adminRejectTradingDeposit,
  adminRejectTradingWithdrawal,
} from '../../services/tradingService';
import {
  TradingDepositRequest,
  TradingFeeLedgerEntry,
  TradingWithdrawalRequest,
} from '../../types/kora';

interface AdminTradingNewsSectionProps {
  adminEmail: string;
  deposits: TradingDepositRequest[];
  withdrawals: TradingWithdrawalRequest[];
  feeLedger: TradingFeeLedgerEntry[];
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AdminTradingNewsSection: React.FC<AdminTradingNewsSectionProps> = ({
  adminEmail,
  deposits,
  withdrawals,
  feeLedger,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'deposits' | 'withdrawals' | 'ledger' | 'news'>('deposits');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [newsBusy, setNewsBusy] = useState(false);
  const [newsMeta, setNewsMeta] = useState<{ count: number; generatedAt: string | null } | null>(
    null
  );

  const stats = useMemo(() => {
    const withdrawalFees15 = feeLedger
      .filter((e) => e.feeType === 'withdrawal_fee_15')
      .reduce((s, e) => s + e.feeAmountFcfa, 0);
    const profitShares30 = feeLedger
      .filter((e) => e.feeType === 'profit_share_30')
      .reduce((s, e) => s + e.feeAmountFcfa, 0);
    const approvedDeposits = deposits
      .filter((d) => d.status === 'approved')
      .reduce((s, d) => s + d.amount, 0);
    const paidWithdrawals = withdrawals
      .filter((w) => w.status === 'paid')
      .reduce((s, w) => s + w.amountNet, 0);
    return {
      withdrawalFees15,
      profitShares30,
      totalRevenue: withdrawalFees15 + profitShares30,
      approvedDeposits,
      paidWithdrawals,
      pendingDeposits: deposits.filter((d) => d.status === 'pending').length,
      pendingWithdrawals: withdrawals.filter((w) => w.status === 'pending').length,
    };
  }, [deposits, withdrawals, feeLedger]);

  const handleLoadNewsMeta = async () => {
    try {
      const res = await fetchLatestNews();
      setNewsMeta({ count: res.articles.length, generatedAt: res.generatedAt });
    } catch {
      // Ignore silent load error
    }
  };

  React.useEffect(() => {
    void handleLoadNewsMeta();
  }, []);

  const handleRefreshNews = async () => {
    if (newsBusy) return;
    setNewsBusy(true);
    try {
      const res = await generateFreshNews();
      setNewsMeta({ count: res.articles.length, generatedAt: res.generatedAt });
      onNotify(
        'success',
        `Nouvelle édition IA publiée automatiquement (${res.articles.length} articles).`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Impossible d’actualiser les actualités IA.'
      );
    } finally {
      setNewsBusy(false);
    }
  };

  const handleApproveDep = async (dep: TradingDepositRequest) => {
    setBusyId(dep.id);
    try {
      await adminApproveTradingDeposit(dep, adminEmail, notes[dep.id]);
      onNotify('success', `Recharge Trading de ${formatFCFA(dep.amount)} créditée (0 % frais).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectDep = async (dep: TradingDepositRequest) => {
    setBusyId(dep.id);
    try {
      await adminRejectTradingDeposit(dep.id, adminEmail, notes[dep.id]);
      onNotify('success', `Demande de recharge ${dep.paymentReference} rejetée.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Rejet impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayWithdrawal = async (wd: TradingWithdrawalRequest) => {
    setBusyId(wd.id);
    try {
      await adminMarkTradingWithdrawalPaid(wd.id, adminEmail, notes[wd.id]);
      onNotify('success', `Retrait Trading ${wd.reference} marqué payé (${formatFCFA(wd.amountNet)} net).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectWithdrawal = async (wd: TradingWithdrawalRequest) => {
    setBusyId(wd.id);
    try {
      await adminRejectTradingWithdrawal(wd, adminEmail, notes[wd.id]);
      onNotify('success', `Retrait Trading ${wd.reference} rejeté et remboursé sur le portefeuille Trading.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Rejet impossible.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Exclusive Admin News Refresh CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#0F172A] font-display">
            Trading IA &amp; Actualités automatiques
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Revenus Trading (15 % frais retrait + 30 % partage gains), validation recharges/retraits et contrôle exclusif de l’édition Actualités IA.
          </p>
        </div>
        <button
          type="button"
          disabled={newsBusy}
          onClick={() => void handleRefreshNews()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {newsBusy ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>
            {newsBusy ? 'Génération en cours...' : 'Actualiser les actualités IA'}
          </span>
        </button>
      </div>

      {/* Revenue KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#BFDBFE] p-5">
          <div className="flex items-center gap-2 text-xs text-[#1E40AF] font-semibold">
            <Coins className="w-4 h-4" />
            <span>Revenus Trading totaux</span>
          </div>
          <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-2">
            {formatFCFA(stats.totalRevenue)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            Frais 15 % + part gains 30 %
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5">
          <div className="flex items-center gap-2 text-xs text-emerald-700 font-semibold">
            <Percent className="w-4 h-4" />
            <span>Frais retraits (15 %)</span>
          </div>
          <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-2">
            {formatFCFA(stats.withdrawalFees15)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            Retraits payés : {formatFCFA(stats.paidWithdrawals)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5">
          <div className="flex items-center gap-2 text-xs text-[#1E40AF] font-semibold">
            <Sparkles className="w-4 h-4" />
            <span>Part gains IA (30 %)</span>
          </div>
          <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-2">
            {formatFCFA(stats.profitShares30)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            0 % prélevé sur les pertes
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-5">
          <div className="flex items-center gap-2 text-xs text-[#475569] font-semibold">
            <ArrowDownToLine className="w-4 h-4 text-[#1E40AF]" />
            <span>Recharges validées (0 %)</span>
          </div>
          <p className="text-2xl font-extrabold text-[#0F172A] font-mono tabular-nums mt-2">
            {formatFCFA(stats.approvedDeposits)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            En attente : {stats.pendingDeposits} dép. · {stats.pendingWithdrawals} ret.
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3">
        {(
          [
            { id: 'deposits', label: `Recharges (${stats.pendingDeposits} en attente)`, icon: <ArrowDownToLine className="w-3.5 h-3.5" /> },
            { id: 'withdrawals', label: `Retraits 15 % (${stats.pendingWithdrawals} en attente)`, icon: <ArrowUpFromLine className="w-3.5 h-3.5" /> },
            { id: 'ledger', label: `Journal revenus (${feeLedger.length})`, icon: <Coins className="w-3.5 h-3.5" /> },
            { id: 'news', label: 'Édition Actualités IA', icon: <Newspaper className="w-3.5 h-3.5" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === tab.id
                ? 'bg-[#1E40AF] text-white'
                : 'bg-[#FFFFFF] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Deposits Queue */}
      {subTab === 'deposits' && (
        <div className="space-y-3">
          {deposits.length === 0 ? (
            <p className="text-xs text-[#64748B] bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 text-center">
              Aucune demande de recharge Trading enregistrée.
            </p>
          ) : (
            deposits.map((dep) => {
              const country = getCountryByCode(dep.countryCode);
              return (
                <div
                  key={dep.id}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0F172A]">{dep.userName}</span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="font-mono text-[#1E40AF] font-bold">
                        {formatFCFA(dep.amount)} (0 % frais)
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span
                        className={
                          dep.status === 'approved'
                            ? 'text-emerald-700 font-semibold'
                            : dep.status === 'rejected'
                            ? 'text-rose-700 font-semibold'
                            : 'text-amber-800 font-semibold'
                        }
                      >
                        {dep.status === 'approved'
                          ? 'Crédité'
                          : dep.status === 'rejected'
                          ? 'Rejeté'
                          : 'En attente'}
                      </span>
                    </div>
                    <p className="text-[#64748B] font-mono">
                      Réf. {dep.paymentReference} · {country.name} · {dep.operator} · {dep.phoneNumber} · Canal {dep.channel}
                    </p>
                  </div>

                  {dep.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Note admin (optionnel)"
                        value={notes[dep.id] || ''}
                        onChange={(e) => setNotes((p) => ({ ...p, [dep.id]: e.target.value }))}
                        className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-zinc-500 w-48"
                      />
                      <button
                        type="button"
                        disabled={busyId === dep.id}
                        onClick={() => void handleApproveDep(dep)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Créditer</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === dep.id}
                        onClick={() => void handleRejectDep(dep)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-500/30 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Rejeter</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Withdrawals Queue */}
      {subTab === 'withdrawals' && (
        <div className="space-y-3">
          {withdrawals.length === 0 ? (
            <p className="text-xs text-[#64748B] bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 text-center">
              Aucune demande de retrait Trading enregistrée.
            </p>
          ) : (
            withdrawals.map((wd) => (
              <div
                key={wd.id}
                className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0F172A]">{wd.userName}</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="font-mono text-[#0F172A]">Brut {formatFCFA(wd.amountGross)}</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="font-mono text-[#1E40AF]">
                      Frais 15 % : {formatFCFA(wd.feeAmount)}
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span className="font-mono text-emerald-700 font-bold">
                      Net à payer : {formatFCFA(wd.amountNet)}
                    </span>
                  </div>
                  <p className="text-[#64748B] font-mono">
                    Réf. {wd.reference} · {wd.operator} · {wd.phoneNumber} ·{' '}
                    {wd.status === 'paid'
                      ? 'Payé'
                      : wd.status === 'rejected'
                      ? 'Rejeté / remboursé'
                      : 'En attente de versement'}
                  </p>
                </div>

                {wd.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="text"
                      placeholder="Note / réf. virement"
                      value={notes[wd.id] || ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [wd.id]: e.target.value }))}
                      className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2 text-xs text-[#0F172A] placeholder-zinc-500 w-48"
                    />
                    <button
                      type="button"
                      disabled={busyId === wd.id}
                      onClick={() => void handlePayWithdrawal(wd)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] font-bold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Marquer payé</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === wd.id}
                      onClick={() => void handleRejectWithdrawal(wd)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-500/30 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejeter &amp; rembourser</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Fee Ledger */}
      {subTab === 'ledger' && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] text-[#64748B]">
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Membre</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-right">Base</th>
                <th className="py-3 px-4 text-right">Revenu Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {feeLedger.map((e) => (
                <tr key={e.id}>
                  <td className="py-3 px-4 whitespace-nowrap font-semibold text-[#1E40AF]">
                    {e.feeType === 'withdrawal_fee_15' ? 'Retrait 15 %' : 'Part gain 30 %'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-[#0F172A]">{e.userName}</td>
                  <td className="py-3 px-4 text-[#475569]">{e.description}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {formatFCFA(e.baseAmountFcfa)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                    +{formatFCFA(e.feeAmountFcfa)}
                  </td>
                </tr>
              ))}
              {feeLedger.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#64748B]">
                    Aucun revenu Trading enregistré pour l’instant.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* News Auto-Generation Admin Control */}
      {subTab === 'news' && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1E40AF] shrink-0">
              <Newspaper className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0F172A]">
                Publication automatique des actualités CEMAC &amp; Tourisme
              </h3>
              <p className="text-xs text-[#475569] leading-relaxed">
                Le serveur renouvelle automatiquement les articles au démarrage puis toutes les 6 heures (et à la demande si le flux est vide ou ancien de plus de 24 h). Les utilisateurs ne voient aucun bouton de génération : ce contrôle manuel vous est strictement réservé.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#E2E8F0]">
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
              <span className="text-[#64748B] block">Articles publiés</span>
              <span className="text-xl font-extrabold text-[#0F172A] font-mono mt-1 block">
                {newsMeta ? newsMeta.count : '—'}
              </span>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
              <span className="text-[#64748B] block">Dernière génération</span>
              <span className="text-sm font-bold text-[#1E40AF] font-mono mt-1.5 block">
                {newsMeta?.generatedAt
                  ? new Date(newsMeta.generatedAt).toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Aucune édition enregistrée'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={newsBusy}
            onClick={() => void handleRefreshNews()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
          >
            {newsBusy ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {newsBusy ? 'Génération d’une nouvelle édition...' : 'Publier une nouvelle édition maintenant'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
