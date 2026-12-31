import React from 'react';
import { CheckCircle2, Clock, Crown } from 'lucide-react';
import { formatFCFA } from '../../constants/koraData';
import { useProductCatalog } from '../../hooks/useProductCatalog';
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
  const { activeProducts, allProducts } = useProductCatalog();
  const subscribedPlanIds = new Set(contracts.map((c) => c.planId));
  const minDays = activeProducts.reduce((m, p) => Math.min(m, p.durationDays), 365);
  const maxDays = activeProducts.reduce((m, p) => Math.max(m, p.durationDays), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#EFF6FF] via-[#FFFFFF] to-[#FFFFFF] border border-[#BFDBFE] p-5 lg:p-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1E40AF] shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
              {activeProducts.length} formules long terme ({minDays} à {maxDays} jours · 1× par palier)
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Portefeuille Dépôt disponible :{' '}
              <strong className="font-mono text-[#1E40AF] tabular-nums">
                {formatFCFA(depositBalance)}
              </strong>{' '}
              · Les gains du Portefeuille Retrait ({formatFCFA(withdrawBalance)}) ne peuvent pas être réinvestis.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onGoToWalletDeposit()}
          className="px-4 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-bold hover:brightness-105 transition-all cursor-pointer"
        >
          Créditer le Portefeuille Dépôt
        </button>
      </div>

      <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {activeProducts.map((plan) => {
          const alreadySubscribed = subscribedPlanIds.has(plan.id);
          const canAfford = depositBalance >= plan.amount;
          const busy = subscribingPlanId === plan.id;
          return (
            <article
              key={plan.id}
              className="bg-[#FFFFFF] border border-[#E2E8F0] hover:border-[#BFDBFE] rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5"
            >
              <div>
                <div className="relative aspect-[4/3] w-full bg-[#FFFFFF] overflow-hidden">
                  <ProductImage
                    src={plan.imageUrl}
                    alt={`${plan.name} — ${plan.sector}`}
                    sectorLabel={plan.sector}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/35 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-[#0F172A]">
                    <span className="font-medium truncate">{plan.sector}</span>
                    <span className="font-mono tabular-nums font-bold text-[#1E40AF] shrink-0 ml-2">
                      {plan.durationDays} jours
                    </span>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-[#0F172A] tracking-tight">
                      {plan.name}
                    </h3>
                    <span className="text-base font-bold text-[#1E40AF] font-mono tabular-nums">
                      {formatFCFA(plan.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] leading-relaxed">{plan.tagline}</p>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E2E8F0]">
                    <div>
                      <span className="text-[11px] text-[#64748B] block">Gain / jour</span>
                      <span className="text-sm font-bold text-emerald-700 font-mono tabular-nums">
                        +{plan.dailyGain.toLocaleString('fr-FR')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#64748B] block">Taux / jour</span>
                      <span className="text-sm font-semibold text-[#1E293B] font-mono tabular-nums">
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
                {alreadySubscribed ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-50 border border-emerald-200 text-emerald-700 inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Déjà souscrit (limite 1×/palier)</span>
                  </button>
                ) : canAfford ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onSubscribe(plan)}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-[#1E40AF] text-white hover:brightness-105 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Activation...' : `Souscrire (${formatFCFA(plan.amount)})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onGoToWalletDeposit(plan.id, plan.amount)}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-[#F8FAFC] border border-[#E2E8F0] text-[#1E293B] hover:bg-[#F1F5F9] transition-all cursor-pointer"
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
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-5 lg:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0F172A] tracking-tight">
          Registre de vos contrats ({contracts.length})
        </h3>
        {contracts.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">
            Vous n’avez encore activé aucun contrat d’investissement.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2.5 pr-4">Produit</th>
                  <th className="py-2.5 px-4 text-right">Capital</th>
                  <th className="py-2.5 px-4 text-right">Gain / jour</th>
                  <th className="py-2.5 px-4 text-right">Progression</th>
                  <th className="py-2.5 px-4 text-right">Prochain cycle</th>
                  <th className="py-2.5 pl-4 text-right">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-xs">
                {contracts.map((c) => {
                  const meta =
                    allProducts.find((p) => p.id === c.planId) || allProducts[0];
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-lg overflow-hidden shrink-0 bg-[#FFFFFF] border border-[#E2E8F0]">
                            <ProductImage
                              src={meta.imageUrl}
                              alt={c.planName}
                              sectorLabel={c.sector}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-[#0F172A]">{c.planName}</p>
                            <p className="text-[11px] text-[#64748B]">{c.sector}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                        {formatFCFA(c.amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        +{formatFCFA(c.dailyGain)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                        {c.daysCredited} / {c.durationDays} j
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                        {c.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-[#1E40AF]">
                            <Clock className="w-3 h-3" />
                            {formatCountdown(c.nextCreditAtMs, nowMs)}
                          </span>
                        ) : (
                          'Échu'
                        )}
                      </td>
                      <td className="py-3 pl-4 text-right font-semibold">
                        <span className={c.status === 'active' ? 'text-emerald-700' : 'text-[#64748B]'}>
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
