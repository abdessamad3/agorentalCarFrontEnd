import { PrivateDocumentScope } from '../services/private-document.service';
import { accountId, accountInstant } from './workspace-account-data';
import { validBankFinancingIdentity, validBankSchedule, validBankScheduleValues, visibleBankFinancingIdentity, visibleBankSchedule } from './workspace-bank-financing-data';
import { sameBankPayout } from './workspace-bank-payout-data';
export const bankScheduleMoney = (v: unknown): string | null => { const p = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(v).trim());return p ? `${p[1].replace(/^0+(?=\d)/, '')}.${(p[2] ?? '').padEnd(2, '0')}` : null; };
const tableFields = ['inputMode', 'frequency', 'installmentCount', 'installments', 'totalScheduledAmount', 'currency', 'vehicleRegistration', 'installmentOrigins'] as const;
export function validBankScheduleAmendmentPreview(r: any, scope: PrivateDocumentScope, source: any, projection: any, input: any): boolean {
  const keys = ['installmentOrigins', 'installmentOriginsInput', 'zeroObligationConfirmation', 'financingBasis', 'paymentCheckpoint', 'financingId', 'sourceScheduleVersion', 'vehicleId', 'vehicleRegistration', 'companyId', 'agencyId', 'inputMode', 'frequency', 'installmentCount', 'installments', 'totalScheduledAmount', 'currency', 'advisoryOnly', 'scheduleRecorded', 'paymentRecorded', 'newCashMovement'];
  if (!r || Object.keys(r).some(k => !keys.includes(k)) || r.financingId !== source.id || r.sourceScheduleVersion !== input.expectedVersion || r.vehicleId !== source.vehicleId || r.vehicleRegistration !== source.schedule.vehicleRegistration || r.companyId !== scope.companyId || r.agencyId !== scope.agencyId || !Number.isSafeInteger(r.paymentCheckpoint) || r.paymentCheckpoint < projection.currentRepayment.paymentSequence || r.advisoryOnly !== true || r.scheduleRecorded !== false || r.paymentRecorded !== false || r.newCashMovement !== '0.00' || !validBankScheduleValues(r, true) || !sameBankPayout(r.installmentOriginsInput, input.installmentOrigins) || !Array.isArray(r.installmentOrigins) || r.installmentOrigins.length !== r.installmentCount) return false;
  if (r.installments.some((x: any) => Object.keys(x).some(k => !['sequence', 'dueDate', 'amount'].includes(k))) || r.frequency && Object.keys(r.frequency).some(k => !['unit', 'interval'].includes(k))) return false;
  if (source.financingBasis === null ? r.financingBasis !== undefined : !sameBankPayout(r.financingBasis, source.financingBasis)) return false;
  if (!r.installmentOrigins.every((v: any, i: number) => {
    const link = input.installmentOrigins[i];const known = link === null ? { scheduleVersion: input.expectedVersion + 1, sequence: i + 1 } : projection.items.find((x: any) => x.sequence === link.sequence)?.origin;
    return !!known && sameBankPayout(v, known);
  })) return false;
  if (input.scheduleInput.bankConfirmedZero) {
    const z = r.zeroObligationConfirmation, wanted = input.zeroObligationConfirmation;
    return r.inputMode === 'bank_confirmed_zero' && !!z && Object.keys(z).every(k => ['bankReference', 'confirmedAt', 'confirmedZeroObligation'].includes(k)) && z.bankReference === wanted.bankReference && z.confirmedZeroObligation === true && accountInstant(z.confirmedAt) && Date.parse(z.confirmedAt) === Date.parse(wanted.confirmedAt);
  }
  if (r.zeroObligationConfirmation !== undefined || r.totalScheduledAmount === '0.00') return false;
  if (input.scheduleInput.rows) return r.inputMode === 'manual' && sameBankPayout(r.installments.map((x: any) => ({ dueDate: x.dueDate, amount: x.amount })), input.scheduleInput.rows);
  return r.inputMode === 'regular' && r.installmentCount === input.scheduleInput.installmentCount && sameBankPayout(r.frequency, input.scheduleInput.frequency) && r.installments[0]?.dueDate === input.scheduleInput.firstDueDate && r.installments.every((x: any, i: number) => x.amount === (i === r.installments.length - 1 ? input.scheduleInput.lastAmount ?? input.scheduleInput.regularAmount : input.scheduleInput.regularAmount));
}
export function validBankScheduleAmendmentProof(r: any, scope: PrivateDocumentScope, source: any, command: any): boolean {
  const s = r?.schedule, reviewed = command.reviewedSchedule;
  return r?.id === source.id && validBankFinancingIdentity(r, scope, source.vehicleId) && r.bankName === source.bankName && r.contractReference === source.contractReference && r.actorUserId === source.actorUserId && r.reason === source.reason && Date.parse(r.recordedAt) === Date.parse(source.recordedAt) && sameBankPayout(r.financingBasis, source.financingBasis) && r.paymentRecorded === false && r.newCashMovement === '0.00' && validBankSchedule(s, source.id, true) && s.version === command.expectedVersion + 1 && s.reason === command.reason && tableFields.every(k => sameBankPayout(s[k], reviewed[k])) && sameBankPayout(s.zeroObligationConfirmation ?? null, reviewed.zeroObligationConfirmation ?? null);
}
export function visibleBankScheduleAmendmentProof(r: any): any { return { ...visibleBankFinancingIdentity(r), schedule: { ...visibleBankSchedule(r.schedule, true), scheduleRecorded: true, paymentRecorded: false, newCashMovement: '0.00' }, paymentRecorded: false, newCashMovement: '0.00' }; }
