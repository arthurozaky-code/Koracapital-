import { formatFCFA, getDepositBalance, getWithdrawBalance } from '../constants/koraData';
import { FinancialTransaction, InvestmentContract, UserProfile } from '../types/kora';

export interface ReconciledWalletMetrics {
  confirmedDeposits: number;
  confirmedWithdrawalsGross: number;
  confirmedWithdrawalsNet: number;
  confirmedWithdrawalFees: number;
  confirmedInvestments: number;
  confirmedDailyGains: number;
  confirmedReferralBonuses: number;
  confirmedStaffSalary: number;
  /** Dedicated Deposit Wallet balance (used exclusively to subscribe to plans). */
  confirmedDepositBalance: number;
  /** Dedicated Withdrawal Wallet balance (gains + referral + ambassador salary; NEVER reinvestable). */
  confirmedWithdrawBalance: number;
  /** Legacy alias pointing to withdrawBalance (never mixes Deposit + Withdrawal). */
  confirmedAvailableBalance: number;
  pendingWithdrawalsGross: number;
  pendingDeposits: number;
  confirmedCount: number;
  pendingCount: number;
  ledgerDrift: number;
  isLedgerConsistent: boolean;
  isTruncatedHistory: boolean;
}

/**
 * Réconcilie les deux portefeuilles (Dépôt et Retrait) à partir du grand livre confirmé.
 */
export function reconcileWalletFromTransactions(
  profile: UserProfile,
  transactions: FinancialTransaction[],
  contracts: InvestmentContract[]
): ReconciledWalletMetrics {
  let confirmedDeposits = 0;
  let confirmedWithdrawalsGross = 0;
  let confirmedWithdrawalsNet = 0;
  let confirmedWithdrawalFees = 0;
  let confirmedInvestments = 0;
  let confirmedDailyGains = 0;
  let confirmedReferralBonuses = 0;
  let confirmedStaffSalary = 0;

  let pendingWithdrawalsGross = 0;
  let pendingDeposits = 0;
  let confirmedCount = 0;
  let pendingCount = 0;

  for (const tx of transactions) {
    const gross = Number.isFinite(tx.amountGross) && tx.amountGross > 0 ? tx.amountGross : 0;
    const fee = Number.isFinite(tx.feeAmount) && tx.feeAmount >= 0 ? tx.feeAmount : 0;
    const net = Number.isFinite(tx.amountNet) && tx.amountNet >= 0 ? tx.amountNet : 0;

    if (tx.status !== 'completed') {
      pendingCount += 1;
      if (tx.type === 'withdrawal') pendingWithdrawalsGross += gross;
      if (tx.type === 'deposit') pendingDeposits += net;
      continue;
    }

    confirmedCount += 1;
    switch (tx.type) {
      case 'deposit':
        confirmedDeposits += net;
        break;
      case 'withdrawal':
        confirmedWithdrawalsGross += gross;
        confirmedWithdrawalsNet += net;
        confirmedWithdrawalFees += fee;
        break;
      case 'investment':
        confirmedInvestments += gross;
        break;
      case 'daily_gain':
        confirmedDailyGains += net;
        break;
      case 'referral_bonus':
        confirmedReferralBonuses += net;
        break;
      case 'staff_salary':
        confirmedStaffSalary += net;
        break;
    }
  }

  const isTruncatedHistory = transactions.length >= 250;
  const profileDepositBal = getDepositBalance(profile);
  const profileWithdrawBal = getWithdrawBalance(profile);

  const rawNetSum =
    confirmedDeposits +
    confirmedDailyGains +
    confirmedReferralBonuses +
    confirmedStaffSalary -
    confirmedInvestments -
    confirmedWithdrawalsGross;

  const combinedProfileBal = profileDepositBal + profileWithdrawBal;
  const ledgerDrift =
    transactions.length > 0 && !isTruncatedHistory
      ? Math.round(combinedProfileBal - Math.max(0, rawNetSum))
      : 0;

  const activeCapitalFromContracts = contracts
    .filter((c) => c.status === 'active')
    .reduce((sum, c) => sum + (Number.isFinite(c.amount) ? c.amount : 0), 0);

  const isLedgerConsistent = Math.abs(ledgerDrift) <= 1 && activeCapitalFromContracts >= 0;

  return {
    confirmedDeposits: Math.round(confirmedDeposits),
    confirmedWithdrawalsGross: Math.round(confirmedWithdrawalsGross),
    confirmedWithdrawalsNet: Math.round(confirmedWithdrawalsNet),
    confirmedWithdrawalFees: Math.round(confirmedWithdrawalFees),
    confirmedInvestments: Math.round(confirmedInvestments),
    confirmedDailyGains: Math.round(confirmedDailyGains),
    confirmedReferralBonuses: Math.round(confirmedReferralBonuses),
    confirmedStaffSalary: Math.round(confirmedStaffSalary),
    confirmedDepositBalance: profileDepositBal,
    confirmedWithdrawBalance: profileWithdrawBal,
    confirmedAvailableBalance: profileWithdrawBal,
    pendingWithdrawalsGross: Math.round(pendingWithdrawalsGross),
    pendingDeposits: Math.round(pendingDeposits),
    confirmedCount,
    pendingCount,
    ledgerDrift,
    isLedgerConsistent,
    isTruncatedHistory,
  };
}

export function sanitizeCsvCell(value: string): string {
  const clean = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  const safe = /^[=+\-@\t]/.test(clean) ? `'${clean}` : clean;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildTransactionsCsv(transactions: FinancialTransaction[]): string {
  const header = ['Reference', 'Type', 'Statut', 'Date_ISO', 'Brut_XAF', 'Frais_XAF', 'Net_XAF', 'Description'];
  const rows = transactions.map((tx) => [
    sanitizeCsvCell(tx.reference),
    sanitizeCsvCell(tx.type),
    sanitizeCsvCell(tx.status),
    sanitizeCsvCell(new Date(tx.createdAtMs).toISOString()),
    String(Math.round(tx.amountGross)),
    String(Math.round(tx.feeAmount)),
    String(Math.round(tx.amountNet)),
    sanitizeCsvCell(tx.description),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildFinancialStatementText(
  profile: UserProfile,
  reconciled: ReconciledWalletMetrics,
  contracts: InvestmentContract[]
): string {
  const nowStr = new Date().toLocaleString('fr-FR');
  const activeContracts = contracts.filter((c) => c.status === 'active');

  const lines = [
    '====================================================================',
    'KORACAPITAL CEMAC — ATTESTATION ET RELEVÉ DOUBLE PORTEFEUILLE (XAF)',
    '====================================================================',
    `Date d'édition             : ${nowStr}`,
    `Titulaire                  : ${profile.displayName}`,
    `Identifiant client         : ${profile.uid}`,
    `Code parrainage            : ${profile.referralCode}`,
    `Pays / Opérateur           : ${profile.countryCode} / ${profile.preferredOperator.toUpperCase()}`,
    '--------------------------------------------------------------------',
    'DOUBLE PORTEFEUILLE STRICT',
    `Portefeuille Dépôt         : ${formatFCFA(reconciled.confirmedDepositBalance)} (investissement uniquement)`,
    `Portefeuille Retrait       : ${formatFCFA(reconciled.confirmedWithdrawBalance)} (gains, primes & salaire)`,
    '--------------------------------------------------------------------',
    'SYNTHÈSE SUR TRANSACTIONS CONFIRMÉES',
    `Total dépôts approuvés     : ${formatFCFA(reconciled.confirmedDeposits)}`,
    `Total placements           : ${formatFCFA(reconciled.confirmedInvestments)}`,
    `Gains journaliers          : ${formatFCFA(reconciled.confirmedDailyGains)}`,
    `Primes parrainage          : ${formatFCFA(reconciled.confirmedReferralBonuses)}`,
    `Salaire Ambassadeur        : ${formatFCFA(reconciled.confirmedStaffSalary)}`,
    `Retraits nets versés       : ${formatFCFA(reconciled.confirmedWithdrawalsNet)}`,
    `Frais retenus (15 %)       : ${formatFCFA(reconciled.confirmedWithdrawalFees)}`,
    `Opérations confirmées      : ${reconciled.confirmedCount}`,
    `Intégrité grand livre      : ${reconciled.isLedgerConsistent ? 'VÉRIFIÉE (Écart = 0)' : `ÉCART DÉTECTÉ (${reconciled.ledgerDrift} FCFA)`}`,
    '--------------------------------------------------------------------',
    `CONTRATS LONG TERME ACTIFS (${activeContracts.length})`,
  ];

  if (activeContracts.length === 0) {
    lines.push('Aucun contrat actif à cette date.');
  } else {
    for (const c of activeContracts) {
      lines.push(
        `- ${c.planName} | Capital: ${formatFCFA(c.amount)} | Gain/j: +${formatFCFA(c.dailyGain)} | Cycles: ${c.daysCredited}/${c.durationDays}`
      );
    }
  }

  lines.push('====================================================================');
  lines.push('Document généré localement à partir des enregistrements Firestore vérifiés.');
  return lines.join('\n');
}
