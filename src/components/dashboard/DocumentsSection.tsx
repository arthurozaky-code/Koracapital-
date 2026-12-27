import React from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { formatFCFA } from '../../constants/koraData';
import {
  buildFinancialStatementText,
  ReconciledWalletMetrics,
} from '../../services/ledgerReconciliation';
import { FinancialTransaction, InvestmentContract, UserProfile } from '../../types/kora';

interface DocumentsSectionProps {
  profile: UserProfile;
  reconciled: ReconciledWalletMetrics;
  contracts: InvestmentContract[];
  transactions: FinancialTransaction[];
  onExportCsv: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const DocumentsSection: React.FC<DocumentsSectionProps> = ({
  profile,
  reconciled,
  contracts,
  transactions,
  onExportCsv,
  onNotify,
}) => {
  const handleDownloadStatement = () => {
    const content = buildFinancialStatementText(profile, reconciled, contracts);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `koracapital-releve-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('success', 'Attestation de portefeuille téléchargée.');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Documents financiers et relevés vérifiés
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Générés en direct à partir de vos transactions confirmées et contrats enregistrés.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white cursor-pointer"
        >
          <Printer className="w-4 h-4 text-[#E6B949]" />
          <span>Imprimer / PDF</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-gradient-to-br from-[#10234A] to-[#081226] border border-blue-400/25 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-[#38BDF8] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">
              Attestation et relevé de situation FCFA
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Récapitulatif officiel de votre Portefeuille Dépôt ({formatFCFA(reconciled.confirmedDepositBalance)}), Portefeuille Retrait ({formatFCFA(reconciled.confirmedWithdrawBalance)}), {contracts.length} contrats et du contrôle d’intégrité.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadStatement}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F62FE] hover:bg-blue-600 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Télécharger le relevé</span>
          </button>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#281D0A] to-[#111524] border border-[#E6B949]/35 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#E6B949]/20 text-[#E6B949] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">
              Export Grand Livre CSV sécurisé ({transactions.length} écritures)
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Historique complet des opérations en XAF avec protection contre l’injection de formules tableur pour vos audits comptables.
            </p>
          </div>
          <button
            type="button"
            disabled={transactions.length === 0}
            onClick={onExportCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F3CA62] to-[#C99A2E] text-[#081124] text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Exporter le CSV ({transactions.length})</span>
          </button>
        </div>
      </div>

      {/* Preview Table of Statement Figures */}
      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-white">
          Aperçu des soldes consolidés (XAF)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4">
            <span className="text-slate-400 block">Portefeuille Dépôt</span>
            <span className="text-base font-bold text-[#38BDF8] font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedDepositBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4">
            <span className="text-slate-400 block">Portefeuille Retrait</span>
            <span className="text-base font-bold text-emerald-400 font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedWithdrawBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4">
            <span className="text-slate-400 block">Placements souscrits</span>
            <span className="text-base font-bold text-[#E6B949] font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedInvestments)}
            </span>
          </div>
          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4">
            <span className="text-slate-400 block">Gains, primes &amp; salaire</span>
            <span className="text-base font-bold text-emerald-400 font-mono tabular-nums mt-1 block">
              {formatFCFA(
                reconciled.confirmedDailyGains +
                  reconciled.confirmedReferralBonuses +
                  reconciled.confirmedStaffSalary
              )}
            </span>
          </div>
          <div className="rounded-xl bg-[#070E1F] border border-white/10 p-4">
            <span className="text-slate-400 block">Retraits nets (frais 15 %)</span>
            <span className="text-base font-bold text-violet-300 font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedWithdrawalsNet)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
