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
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
            Documents financiers et relevés vérifiés
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Générés en direct à partir de vos transactions confirmées et contrats enregistrés.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] cursor-pointer"
        >
          <Printer className="w-4 h-4 text-[#1E40AF]" />
          <span>Imprimer / PDF</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#FFFFFF] border border-[#BFDBFE] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1E40AF] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#0F172A]">
              Attestation et relevé de situation FCFA
            </h3>
            <p className="text-xs text-[#475569] leading-relaxed">
              Récapitulatif officiel de votre Portefeuille Dépôt ({formatFCFA(reconciled.confirmedDepositBalance)}), Portefeuille Retrait ({formatFCFA(reconciled.confirmedWithdrawBalance)}), {contracts.length} contrats et du contrôle d’intégrité.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadStatement}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-blue-600 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Télécharger le relevé</span>
          </button>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#FFFFFF] border border-[#BFDBFE] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1E40AF] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#0F172A]">
              Export Grand Livre CSV sécurisé ({transactions.length} écritures)
            </h3>
            <p className="text-xs text-[#475569] leading-relaxed">
              Historique complet des opérations en XAF avec protection contre l’injection de formules tableur pour vos audits comptables.
            </p>
          </div>
          <button
            type="button"
            disabled={transactions.length === 0}
            onClick={onExportCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Exporter le CSV ({transactions.length})</span>
          </button>
        </div>
      </div>

      {/* Preview Table of Statement Figures */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#0F172A]">
          Aperçu des soldes consolidés (XAF)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[#64748B] block">Portefeuille Dépôt</span>
            <span className="text-base font-bold text-[#1E40AF] font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedDepositBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[#64748B] block">Portefeuille Retrait</span>
            <span className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedWithdrawBalance)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[#64748B] block">Placements souscrits</span>
            <span className="text-base font-bold text-[#1E40AF] font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedInvestments)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[#64748B] block">Gains, primes &amp; salaire</span>
            <span className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-1 block">
              {formatFCFA(
                reconciled.confirmedDailyGains +
                  reconciled.confirmedReferralBonuses +
                  reconciled.confirmedStaffSalary
              )}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4">
            <span className="text-[#64748B] block">Retraits nets (frais 15 %)</span>
            <span className="text-base font-bold text-violet-700 font-mono tabular-nums mt-1 block">
              {formatFCFA(reconciled.confirmedWithdrawalsNet)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
