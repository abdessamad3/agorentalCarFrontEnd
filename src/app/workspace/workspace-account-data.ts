import { PrivateDocumentScope } from '../services/private-document.service';
export const accountId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
export const accountMoney = (v: unknown): v is string => typeof v === 'string' && /^\d{1,8}\.\d{2}$/.test(v);
export const accountSignedMoney = (v: unknown): v is string => typeof v === 'string' && /^-?\d{1,8}\.\d{2}$/.test(v);
export const accountInstant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
export function validFinancialAccount(a: any, scope: PrivateDocumentScope): boolean {
  if (!scope || !accountId(a?.id) || a.companyId !== scope.companyId || a.agencyId !== scope.agencyId || typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100 || !['cash', 'bank'].includes(a.kind) || a.currency !== 'MAD' || !['active', 'archived'].includes(a.status) || !accountId(a.version) || typeof a.shared !== 'boolean') return false;
  return a.shared ? a.kind === 'bank' && a.scope === 'agency_movements' && accountId(a.sharedBankId) && a.balanceVisible === false && a.movementScope === 'selected_agency' : a.scope === 'agency' && accountMoney(a.openingAmount) && accountInstant(a.openedAt) && accountInstant(a.createdAt) && accountId(a.actorUserId) && accountSignedMoney(a.recordedBalance) && Number.isSafeInteger(a.entryCount) && a.entryCount >= 1;
}
export function visibleFinancialAccount(a: any): any {
  return a.shared ? { id: a.id, companyId: a.companyId, agencyId: a.agencyId, name: a.name, kind: 'bank', currency: 'MAD', scope: 'agency_movements', shared: true, sharedBankId: a.sharedBankId, status: a.status, version: a.version, balanceVisible: false, movementScope: 'selected_agency' } : a;
}

const kinds = ['opening_balance', 'rental_payment', 'rental_refund', 'cancellation_fee_payment', 'customer_credit_refund', 'payment_void', 'payment_correction', 'account_transfer_in', 'account_transfer_out', 'opening_correction', 'cash_settlement', 'cash_settlement_reversal', 'expense_payment', 'transfer_bank_fee', 'rental_excess_correction', 'vehicle_bank_payment'];
export const accountMovementLabel = (kind: string): string => kinds.includes(kind) ? `workspaceMovement_${kind}` : 'workspaceOtherMovement';
