import { accountId, accountMoney } from './workspace-account-data';
import { expenseDay, expenseZone } from './workspace-expense-data';
import { validBankRepayment } from './workspace-bank-financing-data';
const originKey = (v: any): string => `${v.scheduleVersion}:${v.sequence}`;
const validOrigin = (v: any, version: number): boolean => accountId(v?.scheduleVersion) && v.scheduleVersion <= version && accountId(v.sequence) && v.sequence <= 600;
export function validBankInstallmentProjection(r: any, financingId: number): boolean {
  if (r?.financingId !== financingId || !accountId(r.scheduleVersion) || r.readOnly !== true || r.paymentRecorded !== false || r.newCashMovement !== '0.00' || !validBankRepayment(r.currentRepayment) || !expenseZone(r.calendar?.timezone) || !expenseDay(r.calendar.asOfDate) || !Array.isArray(r.items) || r.items.length > 600 || !Array.isArray(r.historicalInstallments)) return false;
  if (!r.items.every((x: any, i: number) => !!x && x.sequence === i + 1 && expenseDay(x.dueDate) && validOrigin(x.origin, r.scheduleVersion) && ['originalBankAmount', 'bankRemainingAtCheckpoint', 'paidAmount', 'remainingAmount'].every(k => accountMoney(x[k])) && ['unpaid', 'partial', 'paid', 'bank_zero'].includes(x.status) && typeof x.overdue === 'boolean')) return false;
  const keys = new Set(r.items.map((x: any) => originKey(x.origin)));
  if (keys.size !== r.items.length || !r.items.every((x: any) => {
    const remaining = BigInt(x.remainingAmount.replace('.', '')), paid = BigInt(x.paidAmount.replace('.', ''));
    return remaining <= BigInt(x.bankRemainingAtCheckpoint.replace('.', '')) && x.status === (remaining === 0n ? paid > 0n ? 'paid' : 'bank_zero' : paid > 0n ? 'partial' : 'unpaid') && x.overdue === (remaining > 0n && x.dueDate < r.calendar.asOfDate);
  })) return false;
  const historic = r.historicalInstallments;
  return historic.every((x: any) => !!x && validOrigin(x.origin, r.scheduleVersion) && !keys.has(originKey(x.origin)) && expenseDay(x.originalDueDate) && accountMoney(x.originalBankAmount) && accountMoney(x.paidAmount) && BigInt(x.paidAmount.replace('.', '')) > 0n && x.historicalOnly === true) && new Set(historic.map((x: any) => originKey(x.origin))).size === historic.length;
}
export function visibleBankInstallment(x: any): any { return { sequence: x.sequence, dueDate: x.dueDate, origin: { scheduleVersion: x.origin.scheduleVersion, sequence: x.origin.sequence }, originalBankAmount: x.originalBankAmount, bankRemainingAtCheckpoint: x.bankRemainingAtCheckpoint, paidAmount: x.paidAmount, remainingAmount: x.remainingAmount, status: x.status, overdue: x.overdue }; }
export function visibleHistoricalBankInstallment(x: any): any { return { origin: { scheduleVersion: x.origin.scheduleVersion, sequence: x.origin.sequence }, originalBankAmount: x.originalBankAmount, originalDueDate: x.originalDueDate, paidAmount: x.paidAmount, historicalOnly: true }; }
