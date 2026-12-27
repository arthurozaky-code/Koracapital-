import React from 'react';
import { CheckCircle2, Clock, Crown } from 'lucide-react';
import { formatFCFA, INVESTMENT_PLANS } from '../../constants/koraData';
import { InvestmentContract, InvestmentPlan, PlanId } from '../../types/kora';
import { ProductImage } from '../ProductImage';

interface InvestmentsSectionProps {
  depositBalance: number;
  withdrawBalance: number;
  contracts: InvestmentContract[];
  subscribingPlanId: string | null;
  nowMs: number;
  onSubscribe: (plan: InvestmentPlan) => Promise<void>;
  onGoToWalletDeposit: (targetPlanId?: PlanId, amount?: number) => void;
}

function formatCountdown(nextCreditAtMs: number, nowMs: number): string {
  const diff = Math.max(0, nextCreditAtMs - nowMs);
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const InvestmentsSection: React.FC<InvestmentsSectionProps> = ({
  depositBalance,
  withdrawBalance,
  contracts,
  subscribingPlanId,
  nowMs,
  onSubscribe,
  onGoToWalletDeposit,
}) => {
  const subscribedPlanIds = new Set(contracts.map((c) => c.planId));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#281D0A] via-[#171411] to-[#0B152A] border border-[#E6B949]/35 p-5 lg:p-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#E6B949]/15 border border-[#E6B949]/35 flex items-center justify-center text-[#E6B949] shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              6 formules long terme (90 à 180 jours · 1× par palier)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Portefeuille Dépôt disponible :{' '}
              <strong className="font-mono text-[#38BDF8] tabular-nums">
                {formatFCFA(depositBalance)}
              </strong>{' '}
              · Les gains du Portefeuille Retrait ({formatFCFA(withdrawBalance)}) ne peuvent pas être réinvestis.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onGoToWalletDeposit()}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold hover:brightness-105 transition-all cursor-pointer"
        >
          Créditer le Portefeuille Dépôt
        </button>
      </div>

      <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {INVESTMENT_PLANS.map((plan) => {
          const alreadySubscribed = subscribedPlanIds.has(plan.id);
          const canAfford = depositBalance >= plan.amount;
          const busy = subscribingPlanId === plan.id;
          return (
            <article
              key={plan.id}
              className="bg-[#0B152A] border border-white/10 hover:border-[#E6B949]/40 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5"
            >
              <div>
                <div className="relative aspect-[4/3] w-full bg-[#070E1F] overflow-hidden">
                  <ProductImage
                    src={plan.imageUrl}
                    alt={`${plan.name} — ${plan.sector}`}
                    sectorLabel={plan.sector}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081124] via-[#081124]/25 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white">
                    <span className="font-medium truncate">{plan.sector}</span>
                    <span className="font-mono tabular-nums font-bold text-[#E6B949] shrink-0 ml-2">
                      {plan.durationDays} jours
                    </span>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-white tracking-tight">
                      {plan.name}
                    </h3>
                    <span className="text-base font-bold text-[#E6B949] font-mono tabular-nums">
                      {formatFCFA(plan.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{plan.tagline}</p>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10">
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
                {alreadySubscribed ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-950/60 border border-emerald-500/35 text-emerald-300 inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Déjà souscrit (limite 1×/palier)</span>
                  </button>
                ) : canAfford ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onSubscribe(plan)}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] hover:brightness-105 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Activation...' : `Souscrire (${formatFCFA(plan.amount)})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onGoToWalletDeposit(plan.id, plan.amount)}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-white/5 border border-white/15 text-slate-200 hover:bg-white/10 transition-all cursor-pointer"
                  >
                    Déposer {formatFCFA(plan.amount)} pour ce palier
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* All Contracts Registry Table */}
      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 space-y-4">
        <h3 className="text-base font-bold text-white tracking-tight">
          Registre de vos contrats ({contracts.length})
        </h3>
        {contracts.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Vous n’avez encore activé aucun contrat d’investissement.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-400">
                  <th className="py-2.5 pr-4">Produit</th>
                  <th className="py-2.5 px-4 text-right">Capital</th>
                  <th className="py-2.5 px-4 text-right">Gain / jour</th>
                  <th className="py-2.5 px-4 text-right">Progression</th>
                  <th className="py-2.5 px-4 text-right">Prochain cycle</th>
                  <th className="py-2.5 pl-4 text-right">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs">
                {contracts.map((c) => {
                  const meta =
                    INVESTMENT_PLANS.find((p) => p.id === c.planId) || INVESTMENT_PLANS[0];
                  return (
                    <tr key={c.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-lg overflow-hidden shrink-0 bg-[#070E1F] border border-white/10">
                            <ProductImage
                              src={meta.imageUrl}
                              alt={c.planName}
                              sectorLabel={c.sector}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-white">{c.planName}</p>
                            <p className="text-[11px] text-slate-400">{c.sector}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white">
                        {formatFCFA(c.amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        +{formatFCFA(c.dailyGain)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {c.daysCredited} / {c.durationDays} j
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {c.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-[#E6B949]">
                            <Clock className="w-3 h-3" />
                            {formatCountdown(c.nextCreditAtMs, nowMs)}
                          </span>
                        ) : (
                          'Échu'
                        )}
                      </td>
                      <td className="py-3 pl-4 text-right font-semibold">
                        <span className={c.status === 'active' ? 'text-emerald-400' : 'text-slate-400'}>
                          {c.status === 'active' ? 'Actif' : 'Terminé'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
