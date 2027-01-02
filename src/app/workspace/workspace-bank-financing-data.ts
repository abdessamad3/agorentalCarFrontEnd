import { PrivateDocumentScope } from '../services/private-document.service';
import { accountId, accountInstant, accountMoney } from './workspace-account-data';
import { expenseDay } from './workspace-expense-data';
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max;
const cents = (v: string) => BigInt(v.replace('.', ''));
/** Checks native proof integrity only; financial totals displayed below remain native values. */
export function validBankFinancingIdentity(r: any, scope: PrivateDocumentScope, vehicleId: number | null): boolean {
  if (!accountId(r?.id) || !accountId(r.vehicleId) || vehicleId !== null && r.vehicleId !== vehicleId || r.companyId !== scope.companyId || r.agencyId !== scope.agencyId || r.financingType !== 'bank' || !text(r.bankName, 150) || r.contractReference !== null && !text(r.contractReference, 100) || !accountId(r.actorUserId) || !text(r.reason, 1000) || !accountInstant(r.recordedAt)) return false;
  const b = r.financingBasis;
  if (b !== null && (!b || !['purchaseAmount', 'downPaymentAmount', 'financedAmount'].every(k => accountMoney(b[k])) || cents(b.purchaseAmount) <= cents(b.downPaymentAmount) || cents(b.purchaseAmount) - cents(b.downPaymentAmount) !== cents(b.financedAmount))) return false;
  return true;
}
export function validBankSchedule(s: any, financingId: number, detail: boolean): boolean {
  if (!s || !accountId(s.id) || s.financingId !== financingId || !accountId(s.version) || !accountId(s.actorUserId) || !text(s.reason, 1000) || !accountInstant(s.recordedAt) || s.scheduleRecorded !== true || s.paymentRecorded !== false || s.newCashMovement !== '0.00') return false;
  if (s.installmentOrigins !== undefined && (!Array.isArray(s.installmentOrigins) || s.installmentOrigins.length !== s.installmentCount || !s.installmentOrigins.every((x: any) => accountId(x?.scheduleVersion) && x.scheduleVersion <= s.version && accountId(x.sequence) && x.sequence <= 600) || new Set(s.installmentOrigins.map((x: any) => `${x.scheduleVersion}:${x.sequence}`)).size !== s.installmentOrigins.length)) return false;
  const z = s.zeroObligationConfirmation;
  if (z !== undefined && (s.inputMode !== 'bank_confirmed_zero' || !z || typeof z.bankReference !== 'string' || !z.bankReference.trim() || z.bankReference.length > 150 || !accountInstant(z.confirmedAt) || z.confirmedZeroObligation !== true)) return false;
  return validBankScheduleValues(s, detail);
}
export function validBankScheduleValues(s: any, detail: boolean): boolean {
  if (!s || !text(s.vehicleRegistration, 255) || s.currency !== 'MAD' || !accountMoney(s.totalScheduledAmount) || !count(s.installmentCount) || s.installmentCount > 600 || !['regular', 'manual', 'bank_confirmed_zero'].includes(s.inputMode)) return false;
  if (s.inputMode === 'regular') {
    if (!s.frequency || !['months', 'weeks', 'days'].includes(s.frequency.unit) || !accountId(s.frequency.interval) || s.frequency.interval > 120 || s.installmentCount < 1) return false;
  } else if (s.frequency !== null || s.inputMode === 'manual' && s.installmentCount < 1 || s.inputMode === 'bank_confirmed_zero' && (s.installmentCount !== 0 || s.totalScheduledAmount !== '0.00')) return false;
  if (!detail) return s.installments === undefined;
  if (!Array.isArray(s.installments) || s.installments.length !== s.installmentCount || !s.installments.every((x: any, i: number) => !!x && x.sequence === i + 1 && expenseDay(x.dueDate) && accountMoney(x.amount))) return false;
  return s.installments.reduce((sum: bigint, x: any) => sum + cents(x.amount), 0n) === cents(s.totalScheduledAmount);
}
export function validBankFinancing(r: any, scope: PrivateDocumentScope, vehicleId: number | null, detail: boolean): boolean {
  if (!validBankFinancingIdentity(r, scope, vehicleId) || r.paymentRecorded !== false || r.newCashMovement !== '0.00') return false;
  if (!validBankRepayment(r.repayment)) return false;
  return validBankSchedule(r.schedule, r.id, detail);
}
export function validBankRepayment(p: any): boolean {
  if (!p || !count(p.paymentSequence) || !count(p.bankSchedulePaymentCheckpoint) || p.bankSchedulePaymentCheckpoint > p.paymentSequence || !accountMoney(p.totalPaidAmount) || !accountMoney(p.outstandingBankObligation) || typeof p.awaitingBankScheduleUpdate !== 'boolean' || typeof p.financingClosed !== 'boolean') return false;
  if (p.financingClosed && (p.outstandingBankObligation !== '0.00' || p.awaitingBankScheduleUpdate || !accountId(p.bankClosureId) || !text(p.bankClosureReference, 150) || !accountInstant(p.bankConfirmedAt))) return false;
  return true;
}
export function visibleBankFinancingIdentity(r: any): any {
  const v: any = {};
  for (const k of ['id', 'vehicleId', 'companyId', 'agencyId', 'financingType', 'bankName', 'contractReference', 'actorUserId', 'reason', 'recordedAt']) v[k] = r[k];
  v.financingBasis = r.financingBasis === null ? null : { purchaseAmount: r.financingBasis.purchaseAmount, downPaymentAmount: r.financingBasis.downPaymentAmount, financedAmount: r.financingBasis.financedAmount };
  return v;
}
export function visibleBankSchedule(s: any, detail: boolean): any {
  const v: any = {};
  for (const k of ['id', 'financingId', 'version', 'actorUserId', 'reason', 'recordedAt', 'vehicleRegistration', 'currency', 'totalScheduledAmount', 'installmentCount', 'inputMode']) v[k] = s[k];
  v.frequency = s.frequency === null ? null : { unit: s.frequency.unit, interval: s.frequency.interval };
  if (detail) v.installments = s.installments.map((x: any) => ({ sequence: x.sequence, dueDate: x.dueDate, amount: x.amount }));
  if (s.installmentOrigins !== undefined) v.installmentOrigins = s.installmentOrigins.map((x: any) => ({ scheduleVersion: x.scheduleVersion, sequence: x.sequence }));
  if (s.zeroObligationConfirmation !== undefined) v.zeroObligationConfirmation = { bankReference: s.zeroObligationConfirmation.bankReference, confirmedAt: s.zeroObligationConfirmation.confirmedAt, confirmedZeroObligation: true };
  return v;
}
export function visibleBankFinancing(r: any, detail: boolean): any {
  const v = visibleBankFinancingIdentity(r);
  v.repayment = visibleBankRepayment(r.repayment);
  v.schedule = visibleBankSchedule(r.schedule, detail);
  return v;
}
export function visibleBankRepayment(p: any): any {
  const v: any = {};
  for (const k of ['paymentSequence', 'totalPaidAmount', 'bankSchedulePaymentCheckpoint', 'outstandingBankObligation', 'awaitingBankScheduleUpdate', 'financingClosed']) v[k] = p[k];
  if (p.financingClosed) for (const k of ['bankClosureId', 'bankClosureReference', 'bankConfirmedAt']) v[k] = p[k];
  return v;
}
