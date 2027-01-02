import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountMoney } from './workspace-account-data';
import { expenseDay } from './workspace-expense-data';
import { validBankFinancingIdentity, validBankSchedule, validBankScheduleValues, visibleBankFinancingIdentity, visibleBankSchedule } from './workspace-bank-financing-data';
import { environment } from '../../environments/environment';
const inputMoney = (v: unknown): string | null => { const m = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(v).trim());return m ? `${m[1].replace(/^0+(?=\d)/, '')}.${(m[2] ?? '').padEnd(2, '0')}` : null; };
const frozen = (v: any): any => { if (v && typeof v === 'object') { Object.values(v).forEach(frozen);Object.freeze(v); }return v; };
const same = (a: any, b: any): boolean => { if (a === b) return true;if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => same(v, b[i]));const keys = Object.keys(a);return keys.length === Object.keys(b).length && keys.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k])); };
@Component({
  selector: 'app-workspace-bank-financing-form', standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="bank-form"><summary>{{ 'workspaceNewBankFinancing' | translate }}</summary><p>{{ 'workspaceBankDefinitionHelp' | translate }}</p><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><form *ngIf="!pendingCommand" (ngSubmit)="preview()"><fieldset [disabled]="busy || disabled"><label>{{ 'workspaceBankName' | translate }} *<input name="bankName" maxlength="150" required [(ngModel)]="bankName" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankContractReference' | translate }}<input name="bankContractReference" maxlength="100" [(ngModel)]="contractReference" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankEntryMode' | translate }}<select name="bankEntryMode" [(ngModel)]="mode" (ngModelChange)="invalidateReview()"><option value="regular">{{ 'workspaceBankRepeatingRows' | translate }}</option><option value="manual">{{ 'workspaceBankManualRows' | translate }}</option></select></label></fieldset><fieldset *ngIf="mode === 'regular'" [disabled]="busy || disabled"><label>{{ 'workspaceBankInstallmentCount' | translate }} *<input name="bankInstallmentCount" type="number" min="1" max="600" step="1" required [(ngModel)]="installmentCount" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankRegularAmount' | translate }} *<input name="bankRegularAmount" inputmode="decimal" maxlength="12" required [(ngModel)]="regularAmount" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankLastAmount' | translate }}<input name="bankLastAmount" inputmode="decimal" maxlength="12" [(ngModel)]="lastAmount" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankFirstDueDate' | translate }} *<input name="bankFirstDueDate" type="date" required [(ngModel)]="firstDueDate" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankFrequency' | translate }}<select name="bankFrequencyUnit" [(ngModel)]="frequencyUnit" (ngModelChange)="invalidateReview()"><option value="months">{{ 'workspaceBankMonths' | translate }}</option><option value="weeks">{{ 'workspaceBankWeeks' | translate }}</option><option value="days">{{ 'workspaceBankDays' | translate }}</option></select></label><label>{{ 'workspaceBankFrequencyInterval' | translate }}<input name="bankFrequencyInterval" type="number" min="1" max="120" step="1" [(ngModel)]="frequencyInterval" (ngModelChange)="invalidateReview()"></label></fieldset><section *ngIf="mode === 'manual'"><fieldset *ngFor="let row of manualRows; let i = index" [disabled]="busy || disabled"><label>#{{ i + 1 }} · {{ 'workspaceBankDueDate' | translate }} *<input [name]="'bankRowDate' + i" type="date" required [(ngModel)]="row.dueDate" (ngModelChange)="invalidateReview()"></label><label>MAD *<input [name]="'bankRowAmount' + i" inputmode="decimal" maxlength="12" required [(ngModel)]="row.amount" (ngModelChange)="invalidateReview()"></label><button type="button" [disabled]="manualRows.length <= 1" (click)="removeRow(i)">{{ 'workspaceBankRemoveRow' | translate }}</button></fieldset><button type="button" [disabled]="busy || disabled || manualRows.length >= 600" (click)="addRow()">{{ 'workspaceBankAddRow' | translate }}</button></section><fieldset [disabled]="busy || disabled"><label><input name="bankWithPurchaseBasis" type="checkbox" [(ngModel)]="withBasis" (ngModelChange)="invalidateReview()">{{ 'workspaceBankIncludePurchaseBasis' | translate }}</label><ng-container *ngIf="withBasis"><label>{{ 'workspaceBankPurchaseAmount' | translate }} *<input name="bankPurchaseAmount" inputmode="decimal" maxlength="12" [(ngModel)]="purchaseAmount" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankDownPaymentAmount' | translate }} *<input name="bankDownPaymentAmount" inputmode="decimal" maxlength="12" [(ngModel)]="downPaymentAmount" (ngModelChange)="invalidateReview()"></label></ng-container><label>{{ 'workspaceBankTableReason' | translate }} *<textarea name="bankTableReason" maxlength="1000" required [(ngModel)]="reason" (ngModelChange)="invalidateReview()"></textarea></label><button type="submit" [disabled]="!canPreview">{{ 'workspacePreviewBankTable' | translate }}</button></fieldset></form><section *ngIf="review && !pendingCommand"><h5>{{ 'workspacePreviewBankTable' | translate }}</h5><p>{{ review.vehicleRegistration }} · {{ review.totalScheduledAmount }} MAD</p><p *ngIf="review.archived">{{ 'workspaceBankArchivedVehicle' | translate }}</p><p *ngIf="review.financingBasis">{{ 'workspaceBankFinancedAmount' | translate }} {{ review.financingBasis.financedAmount }} MAD</p><div class="table-scroll" role="region" [attr.aria-label]="'workspaceBankInstallments' | translate" tabindex="0"><table><caption>{{ 'workspaceBankInstallments' | translate }}</caption><thead><tr><th scope="col">#</th><th scope="col">{{ 'workspaceBankDueDate' | translate }}</th><th scope="col">MAD</th></tr></thead><tbody><tr *ngFor="let row of review.installments"><th scope="row">{{ row.sequence }}</th><td>{{ row.dueDate }}</td><td>{{ row.amount }}</td></tr></tbody></table></div><label><input name="bankConfirmTable" type="checkbox" [(ngModel)]="confirmed" [disabled]="busy || disabled">{{ 'workspaceConfirmBankTable' | translate }}</label><button type="button" [disabled]="!canSave" (click)="record()">{{ 'workspaceRecordBankFinancing' | translate }}</button></section><section *ngIf="pendingCommand"><p>{{ 'workspaceBankDefinitionUncertain' | translate }}</p><p>{{ pendingCommand.bankName }} · {{ pendingCommand.contractReference || '—' }}</p><button type="button" [disabled]="busy || disabled || !eligible" (click)="retry()">{{ 'workspaceRetryBankDefinition' | translate }}</button></section></details>`,
  styles: [`.bank-form{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}fieldset{display:flex;gap:12px;align-items:end;flex-wrap:wrap;border:0;padding:0}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}button,input,textarea,select{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{min-height:44px}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}.table-scroll{max-width:100%;overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:start;border-block-end:1px solid var(--clr-border)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankFinancingFormComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) vehicleId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  @Output() saved = new EventEmitter<any>();
  bankName = '';contractReference = '';reason = '';mode = 'regular';installmentCount: number | null = null;regularAmount = '';lastAmount = '';firstDueDate = '';frequencyUnit = 'months';frequencyInterval = 1;manualRows = [{ dueDate: '', amount: '' }];withBasis = false;purchaseAmount = '';downPaymentAmount = '';confirmed = false;busy = false;error = '';review: any = null;pendingCommand: any = null;
  private reviewedInput: any = null;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.vehicleId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && this.context.allows('financing.schedule_manage'); }
  private get candidate(): any {
    const bankName = this.bankName.trim(), contractReference = this.contractReference.trim() || null, reason = this.reason.trim();
    if (!bankName || bankName.length > 150 || (contractReference?.length ?? 0) > 100 || !reason || reason.length > 1000) return null;
    let scheduleInput: any;
    if (this.mode === 'regular') {
      const amount = inputMoney(this.regularAmount), last = this.lastAmount.trim() ? inputMoney(this.lastAmount) : null;
      if (!accountId(this.installmentCount) || this.installmentCount > 600 || amount === null || this.lastAmount.trim() && last === null || !expenseDay(this.firstDueDate) || !['months', 'weeks', 'days'].includes(this.frequencyUnit) || !accountId(this.frequencyInterval) || this.frequencyInterval > 120 || amount === '0.00' && (last === null || last === '0.00')) return null;
      scheduleInput = { installmentCount: this.installmentCount, regularAmount: amount, firstDueDate: this.firstDueDate, frequency: { unit: this.frequencyUnit, interval: this.frequencyInterval } };
      if (last !== null) scheduleInput.lastAmount = last;
    } else if (this.mode === 'manual') {
      if (!this.manualRows.length || this.manualRows.length > 600) return null;
      const rows = this.manualRows.map(r => ({ dueDate: r.dueDate, amount: inputMoney(r.amount) }));
      if (rows.some(r => !expenseDay(r.dueDate) || r.amount === null) || rows.every(r => r.amount === '0.00')) return null;
      scheduleInput = { rows };
    } else return null;
    let financingBasis: any = null;
    if (this.withBasis) {
      const purchase = inputMoney(this.purchaseAmount), down = inputMoney(this.downPaymentAmount);
      if (purchase === null || down === null || BigInt(purchase.replace('.', '')) <= BigInt(down.replace('.', ''))) return null;
      financingBasis = { purchaseAmount: purchase, downPaymentAmount: down };
    }
    return { vehicleId: this.vehicleId, bankName, contractReference, reason, scheduleInput, financingBasis };
  }
  get canPreview(): boolean { return this.eligible && !this.disabled && !this.busy && !this.pendingCommand && !!this.candidate; }
  get canSave(): boolean { return this.canPreview && !!this.review && this.confirmed && same(this.candidate, this.reviewedInput); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.bankName = '';this.contractReference = '';this.reason = '';this.mode = 'regular';this.installmentCount = null;this.regularAmount = '';this.lastAmount = '';this.firstDueDate = '';this.frequencyUnit = 'months';this.frequencyInterval = 1;this.manualRows = [{ dueDate: '', amount: '' }];this.withBasis = false;this.purchaseAmount = '';this.downPaymentAmount = '';this.confirmed = false;this.busy = false;this.error = '';this.review = null;this.reviewedInput = null;this.pendingCommand = null;this.lockedChange.emit(false); }
  invalidateReview(): void { if (this.pendingCommand || this.busy) return;this.review = null;this.reviewedInput = null;this.confirmed = false;this.error = ''; }
  addRow(): void { if (this.disabled || this.busy || this.pendingCommand || this.manualRows.length >= 600) return;this.invalidateReview();this.manualRows.push({ dueDate: '', amount: '' }); }
  removeRow(index: number): void { if (this.disabled || this.busy || this.pendingCommand || !Number.isInteger(index) || index < 0 || index >= this.manualRows.length || this.manualRows.length <= 1) return;this.invalidateReview();this.manualRows.splice(index, 1); }
  private validPreview(r: any, d: any): boolean {
    const keys = ['vehicleId', 'vehicleRegistration', 'archived', 'companyId', 'agencyId', 'inputMode', 'frequency', 'installmentCount', 'installments', 'totalScheduledAmount', 'currency', 'advisoryOnly', 'scheduleRecorded', 'paymentRecorded', 'newCashMovement', 'financingBasis'];
    if (!r || Object.keys(r).some(k => !keys.includes(k)) || r.vehicleId !== this.vehicleId || r.companyId !== this.scope.companyId || r.agencyId !== this.scope.agencyId || typeof r.vehicleRegistration !== 'string' || !r.vehicleRegistration.trim() || r.vehicleRegistration.length > 255 || typeof r.archived !== 'boolean' || r.advisoryOnly !== true || r.scheduleRecorded !== false || r.paymentRecorded !== false || r.newCashMovement !== '0.00' || !validBankScheduleValues(r, true) || BigInt(r.totalScheduledAmount.replace('.', '')) <= 0n) return false;
    if (r.installments.some((x: any) => Object.keys(x).some(k => !['sequence', 'dueDate', 'amount'].includes(k))) || r.frequency && Object.keys(r.frequency).some(k => !['unit', 'interval'].includes(k))) return false;
    if (d.financingBasis === null ? r.financingBasis !== undefined : !r.financingBasis || Object.keys(r.financingBasis).some(k => !['purchaseAmount', 'downPaymentAmount', 'financedAmount'].includes(k)) || r.financingBasis.purchaseAmount !== d.financingBasis.purchaseAmount || r.financingBasis.downPaymentAmount !== d.financingBasis.downPaymentAmount || !accountMoney(r.financingBasis.financedAmount) || BigInt(r.financingBasis.purchaseAmount.replace('.', '')) - BigInt(r.financingBasis.downPaymentAmount.replace('.', '')) !== BigInt(r.financingBasis.financedAmount.replace('.', ''))) return false;
    if (d.scheduleInput.rows) return r.inputMode === 'manual' && same(r.installments.map((x: any) => ({ dueDate: x.dueDate, amount: x.amount })), d.scheduleInput.rows);
    return r.inputMode === 'regular' && r.installmentCount === d.scheduleInput.installmentCount && same(r.frequency, d.scheduleInput.frequency) && r.installments[0]?.dueDate === d.scheduleInput.firstDueDate && r.installments.every((x: any, i: number) => x.amount === (i === r.installments.length - 1 ? d.scheduleInput.lastAmount ?? d.scheduleInput.regularAmount : d.scheduleInput.regularAmount));
  }
  preview(): void {
    if (!this.canPreview) return;
    const state = this.context.snapshot;const d = frozen(this.candidate);const body: any = { vehicleId: d.vehicleId, ...d.scheduleInput };if (d.financingBasis) body.financingBasis = d.financingBasis;
    this.busy = true;this.error = '';this.review = null;this.reviewedInput = null;this.confirmed = false;
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing/schedule-preview`, body, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!same(d, this.candidate) || !this.validPreview(r, d)) { this.error = 'loadError';return; }this.review = frozen(JSON.parse(JSON.stringify(r)));this.reviewedInput = d; },
      error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.canSave) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }
    this.pendingCommand = frozen({ ...this.reviewedInput, reviewedSchedule: this.review, requestKey: globalThis.crypto.randomUUID() });this.lockedChange.emit(true);this.send();
  }
  retry(): void { if (!this.eligible || this.disabled || this.busy || !this.pendingCommand) return;this.send(); }
  private send(): void {
    const state = this.context.snapshot;const d = this.pendingCommand;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing`, d, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        const keys = ['inputMode', 'frequency', 'installmentCount', 'installments', 'totalScheduledAmount', 'currency', 'vehicleRegistration'];
        if (!validBankFinancingIdentity(r, this.scope, this.vehicleId) || r.financingRecorded !== true || r.paymentRecorded !== false || r.newCashMovement !== '0.00' || r.bankName !== d.bankName || r.contractReference !== d.contractReference || r.reason !== d.reason || !same(r.financingBasis, d.reviewedSchedule.financingBasis ?? null) || !validBankSchedule(r.schedule, r.id, true) || r.schedule.version !== 1 || r.schedule.reason !== d.reason || r.schedule.actorUserId !== r.actorUserId || Date.parse(r.schedule.recordedAt) !== Date.parse(r.recordedAt) || !keys.every(k => same(r.schedule[k], d.reviewedSchedule[k]))) { this.error = 'workspaceBankDefinitionUncertain';return; }
        const saved = { ...visibleBankFinancingIdentity(r), schedule: { ...visibleBankSchedule(r.schedule, true), scheduleRecorded: true, paymentRecorded: false, newCashMovement: '0.00' } };this.clear();this.saved.emit(saved);
      },
      error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.review = null;this.reviewedInput = null;this.confirmed = false;this.lockedChange.emit(false);this.error = 'workspaceBankDefinitionReviewAgain'; }else this.error = 'workspaceBankDefinitionUncertain'; },
    }));
  }
}
