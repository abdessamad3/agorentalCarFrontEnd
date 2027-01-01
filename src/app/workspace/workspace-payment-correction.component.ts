import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney, accountSignedMoney } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-payment-correction', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="correction"><summary>{{ 'workspaceCorrectPayment' | translate }}</summary><p>{{ 'workspaceCorrectPaymentHelp' | translate }}</p><p>{{ 'workspaceLastCorrectedReceipt' | translate }}: {{ basis.lastCorrectedAmount }} MAD</p><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="needsRefresh"><button type="button" [disabled]="busy" (click)="reload.emit()">{{ 'workspaceLoadCorrectionHistory' | translate }}</button></section>
    <form *ngIf="!pendingCommand && !needsRefresh" (ngSubmit)="record()"><fieldset [disabled]="busy"><label>{{ 'workspaceCorrectionOperation' | translate }}<select name="paymentCorrectionOperation" [(ngModel)]="operation" (ngModelChange)="confirmed = false"><option value="correct" *ngIf="canCorrect">{{ 'workspaceCorrectPayment' | translate }}</option><option value="void" *ngIf="canVoid">{{ 'workspaceVoidErroneousPayment' | translate }}</option></select></label><label *ngIf="operation === 'correct'">{{ 'workspaceCorrectedActualAmount' | translate }} (MAD)<input name="paymentCorrectedAmount" [(ngModel)]="amount" (ngModelChange)="confirmed = false" type="text" inputmode="decimal" maxlength="12"></label><p *ngIf="operation === 'void'">{{ 'workspaceVoidErroneousPaymentHelp' | translate }}</p><label>{{ 'notes' | translate }}<textarea name="paymentCorrectionReason" [(ngModel)]="reason" maxlength="1000" required></textarea></label><label><input name="paymentCorrectionConfirmed" type="checkbox" [(ngModel)]="confirmed">{{ 'workspaceConfirmPaymentCorrection' | translate }}</label><button type="submit" [disabled]="!canSubmit">{{ 'save' | translate }}</button></fieldset></form>
    <section *ngIf="pendingCommand"><p>{{ 'workspacePaymentCorrectionUncertain' | translate }}</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetryPaymentCorrection' | translate }}</button></section>
  </details>`,
  styles: [`.correction{border:1px solid var(--clr-border);border-radius:10px;padding:14px;margin-block:16px}summary{font-weight:600;cursor:pointer}fieldset{border:0;padding:0}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}input,select,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspacePaymentCorrectionComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental: any;
  @Input({ required: true }) receipt: any;
  @Input({ required: true }) basis: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  @Output() reload = new EventEmitter<void>();
  operation = 'correct';amount = '';reason = '';confirmed = false;busy = false;error = '';needsRefresh = false;pendingCommand: any = null;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.rental?.bureau === this.scope.agencyId && accountId(this.rental.id) && accountId(this.rental.draftVersion) && this.rental.reservationStatus === 'confirmed' && this.receipt?.reservationId === this.rental.id && accountId(this.receipt.id) && accountId(this.receipt.accountId) && this.receipt.paymentStatus === 'payee' && this.receipt.customerCreditAmount === '0.00' && this.basis?.requestVersion === this.rental.draftVersion && this.basis.correctionType === undefined && accountMoney(this.basis.currentAmount) && accountMoney(this.basis.lastCorrectedAmount) && ['rental.view', 'customer.view', 'vehicle.view', 'pricing.view'].every(p => this.context.allows(p)) && ['payment.correct', 'payment.cancel'].some(p => this.context.allows(p)); }
  get canCorrect(): boolean { return this.eligible && this.context.allows('payment.correct'); }
  get canVoid(): boolean { return this.eligible && this.context.allows('payment.cancel'); }
  private normalized(): string | null { if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(this.amount.trim())) return null;const [a, b = ''] = this.amount.trim().split('.');return `${a}.${b.padEnd(2, '0')}`; }
  get canSubmit(): boolean { const value = this.normalized();return !this.busy && !this.pendingCommand && !this.needsRefresh && this.confirmed && !!this.reason.trim() && this.reason.trim().length <= 1000 && (this.operation === 'void' ? this.canVoid : this.operation === 'correct' && this.canCorrect && !!value && value !== '0.00' && value !== this.basis.lastCorrectedAmount); }
  get canRetry(): boolean { return this.eligible && !!this.pendingCommand && this.pendingCommand.body.expectedVersion === this.rental.draftVersion && (this.pendingCommand.operation === 'void' ? this.canVoid : this.canCorrect); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.amount = '';this.reason = '';this.confirmed = false;this.busy = false;this.error = '';this.needsRefresh = false;this.pendingCommand = null;this.operation = this.canCorrect ? 'correct' : 'void'; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  record(): void {
    if (!this.canSubmit) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericUpdateFailed';return; }
    const body: any = { expectedVersion: this.basis.requestVersion, requestKey: globalThis.crypto.randomUUID(), reason: this.reason.trim() };if (this.operation === 'correct') body.correctedAmount = this.normalized();
    this.pendingCommand = Object.freeze({ operation: this.operation, oldAmount: this.basis.lastCorrectedAmount, effectiveAmount: this.basis.currentAmount, body: Object.freeze(body) });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private validProof(r: any, c: any): boolean {
    const b = c.body;if (!accountId(r?.id) || r.receiptId !== this.receipt.id || r.reservationId !== this.rental.id || r.accountId !== this.receipt.accountId || !accountId(r.ledgerEntryId) || !accountId(r.actorUserId) || r.sourceVersion !== b.expectedVersion || r.requestVersion !== b.expectedVersion + 1 || r.reason !== b.reason || !accountInstant(r.recordedAt) || r.correctionOnly !== true || r.actualCustomerRefund !== '0.00' || r.currency !== 'MAD') return false;
    return c.operation === 'void' ? r.oldPaymentStatus === 'payee' && r.newPaymentStatus === 'annulee' && r.amount === c.effectiveAmount && accountMoney(r.paidAfterVoid) : r.oldAmount === c.oldAmount && r.newAmount === b.correctedAmount && accountSignedMoney(r.adjustmentAmount) && accountMoney(r.paidAfterCorrection) && r.newCashReceipt === '0.00';
  }
  private send(): void {
    const state = this.context.snapshot;const c = this.pendingCommand;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${this.rental.id}/payments/${this.receipt.id}/${c.operation === 'void' ? 'void' : 'corrections'}`, c.body, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!this.validProof(r, c)) { this.error = 'workspacePaymentCorrectionUncertain';return; }this.pendingCommand = null;this.needsRefresh = true;this.changed.emit(); },
      error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.needsRefresh = true;this.confirmed = false;this.error = typeof e?.error?.message === 'string' ? e.error.message : 'workspacePaymentCorrectionRefresh'; }else this.error = 'workspacePaymentCorrectionUncertain'; },
    }));
  }
}
