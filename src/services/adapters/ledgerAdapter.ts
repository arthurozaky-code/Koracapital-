import {
  ChartOfAccountsCode,
  DoubleEntryJournalEntry,
  DoubleEntryLine,
  LedgerAccountClass,
} from '../../types/enterprise';
import { FinancialTransaction } from '../../types/kora';

const ACCOUNT_CATALOG: Record<
  ChartOfAccountsCode,
  { label: string; accountClass: LedgerAccountClass }
> = {
  '1010_CLEARING_MOBILE_MONEY': {
    label: 'Trésorerie Compensation Mobile Money',
    accountClass: 'ASSET',
  },
  '2010_USER_WALLET_LIABILITY': {
    label: 'Disponibilités Portefeuille Client',
    accountClass: 'LIABILITY',
  },
  '2020_INVESTED_PRINCIPAL_POOL': {
    label: 'Engagements Contrats Actifs',
    accountClass: 'LIABILITY',
  },
  '4010_PLATFORM_WITHDRAWAL_FEES': {
    label: 'Commissions de Retrait (15 %)',
    accountClass: 'REVENUE',
  },
  '5010_DAILY_YIELD_EXPENSE': {
    label: 'Distribution Rendements Journaliers',
    accountClass: 'EXPENSE',
  },
  '5020_REFERRAL_COMMISSION_EXPENSE': {
    label: 'Charges Commissions Parrainage',
    accountClass: 'EXPENSE',
  },
  '5030_STAFF_SALARY_EXPENSE': {
    label: 'Rémunération Mensuelle Ambassadeurs',
    accountClass: 'EXPENSE',
  },
};

function makeLine(
  accountCode: ChartOfAccountsCode,
  debitXaf: number,
  creditXaf: number
): DoubleEntryLine {
  const meta = ACCOUNT_CATALOG[accountCode];
  return {
    accountCode,
    accountLabel: meta.label,
    accountClass: meta.accountClass,
    debitXaf: Math.round(debitXaf),
    creditXaf: Math.round(creditXaf),
  };
}

export function isJournalEntryBalanced(lines: DoubleEntryLine[]): boolean {
  const totalDebit = lines.reduce((sum, l) => sum + l.debitXaf, 0);
  const totalCredit = lines.reduce((sum, l) => sum + l.creditXaf, 0);
  return totalDebit > 0 && totalDebit === totalCredit;
}

export function projectTransactionToJournalEntry(
  tx: FinancialTransaction
): DoubleEntryJournalEntry {
  const lines: DoubleEntryLine[] = [];

  switch (tx.type) {
    case 'deposit':
      lines.push(makeLine('1010_CLEARING_MOBILE_MONEY', tx.amountGross, 0));
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', 0, tx.amountNet));
      break;

    case 'withdrawal':
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', tx.amountGross, 0));
      lines.push(makeLine('1010_CLEARING_MOBILE_MONEY', 0, tx.amountNet));
      if (tx.feeAmount > 0) {
        lines.push(makeLine('4010_PLATFORM_WITHDRAWAL_FEES', 0, tx.feeAmount));
      }
      break;

    case 'investment':
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', tx.amountGross, 0));
      lines.push(makeLine('2020_INVESTED_PRINCIPAL_POOL', 0, tx.amountNet));
      break;

    case 'daily_gain':
      lines.push(makeLine('5010_DAILY_YIELD_EXPENSE', tx.amountGross, 0));
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', 0, tx.amountNet));
      break;

    case 'referral_bonus':
      lines.push(makeLine('5020_REFERRAL_COMMISSION_EXPENSE', tx.amountGross, 0));
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', 0, tx.amountNet));
      break;

    case 'staff_salary':
      lines.push(makeLine('5030_STAFF_SALARY_EXPENSE', tx.amountGross, 0));
      lines.push(makeLine('2010_USER_WALLET_LIABILITY', 0, tx.amountNet));
      break;
  }

  return {
    journalId: `JRN-${tx.reference}`,
    sourceTransactionId: tx.id,
    sourceType: tx.type,
    reference: tx.reference,
    currency: 'XAF',
    postedAtMs: tx.createdAtMs,
    memo: tx.description,
    lines,
    isBalanced: isJournalEntryBalanced(lines),
  };
}
