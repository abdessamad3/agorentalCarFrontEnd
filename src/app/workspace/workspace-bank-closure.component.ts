import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { validBankFinancing, visibleBankFinancing } from './workspace-bank-financing-data';
import { bankPayoutInstant, freezeBankPayout, sameBankPayout } from './workspace-bank-payout-data';
import { validBankClosureReview, validBankClosureProof, visibleBankClosureProof } from './workspace-bank-closure-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-closure', standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="closure">
    <summary>{{ 'workspaceBankClosure' | translate }}</summary>
    <p>{{ 'workspaceBankClosureHelp' | translate }}</p>
    <button type="button" [disabled]="busy || disabled || !!pendingCommand" (click)="load()">{{ 'workspaceLoadBankClosureSource' | translate }}</button>
    <p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <section *ngIf="source && !pendingCommand">
      <p>{{ source.schedule.vehicleRegistration }} · {{ 'workspaceBankTableVersion' | translate }} {{ source.schedule.version }} · {{ 'workspaceBankOutstanding' | translate }} {{ source.repayment.outstandingBankObligation }} MAD</p>
      <p *ngIf="!closable">{{ 'workspaceBankClosureNotReady' | translate }}</p>
      <form *ngIf="closable" (ngSubmit)="preview()"><fieldset [disabled]="busy || disabled || needsRefresh">
        <label>{{ 'workspaceBankClosureReference' | translate }} *<input name="closureReference" maxlength="150" required [(ngModel)]="bankReference" (ngModelChange)="invalidateReview()"></label>
        <label>{{ 'workspaceBankClosureTime' | translate }} *<input name="closureTime" type="datetime-local" step="1" required [(ngModel)]="confirmedAt" (ngModelChange)="invalidateReview()"></label>
        <label>{{ 'workspaceBankTableReason' | translate }} *<textarea name="closureReason" maxlength="1000" required [(ngModel)]="reason" (ngModelChange)="invalidateReview()"></textarea></label>
        <button type="submit" [disabled]="!canPreview">{{ 'workspacePreviewBankClosure' | translate }}</button>
      </fieldset></form>
    </section>
    <section *ngIf="review && !pendingCommand"><h5>{{ 'workspacePreviewBankClosure' | translate }}</h5>
      <p>{{ review.vehicleRegistration }} · {{ review.bankReference }} · {{ review.confirmedAt }}</p>
      <p>{{ 'workspaceBankActualPaid' | translate }} {{ review.totalPaidAmount }} MAD · {{ 'workspaceBankOutstanding' | translate }} {{ review.outstandingBankObligation }} MAD</p>
      <p>{{ 'workspaceBankClosureNoCash' | translate }}</p>
      <label><input name="closureConfirmation" type="checkbox" [(ngModel)]="confirmed" [disabled]="busy || disabled">{{ 'workspaceConfirmBankClosure' | translate }}</label>
      <button type="button" [disabled]="!canSave" (click)="record()">{{ 'workspaceSaveBankClosure' | translate }}</button>
    </section>
    <section *ngIf="pendingCommand"><p>{{ 'workspaceBankClosureUncertain' | translate }}</p><button type="button" [disabled]="busy || disabled || !eligible" (click)="retry()">{{ 'workspaceRetryBankClosure' | translate }}</button></section>
    <p *ngIf="proof">{{ 'workspaceBankConfirmedClosed' | translate }} · {{ proof.bankReference }} · {{ proof.confirmedAt }}</p>
  </details>`,
  styles: [`.closure{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer;min-height:44px}summary{align-content:center}fieldset{display:flex;gap:12px;align-items:end;flex-wrap:wrap;border:0;padding:0}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}button,input,textarea{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}p{overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankClosureComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) financingId!: number;
  @Input({ required: true }) vehicleId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  @Output() reviewed = new EventEmitter<any>();
  @Output() closed = new EventEmitter<any>();
  source: any = null;review: any = null;reviewedDraft: any = null;pendingCommand: any = null;proof: any = null;
  bankReference = '';confirmedAt = '';reason = '';confirmed = false;busy = false;needsRefresh = false;error = '';
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.financingId) && accountId(this.vehicleId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && this.context.allows('financing.schedule_manage'); }
  get closable(): boolean { return !!this.source && !this.source.repayment.financingClosed && this.source.repayment.paymentSequence > 0 && this.source.repayment.outstandingBankObligation === '0.00'; }
  get draft(): any {
    const time = bankPayoutInstant(this.confirmedAt);
    if (!this.closable || !this.bankReference.trim() || this.bankReference.length > 150 || !time || !this.reason.trim() || this.reason.length > 1000) return null;
    return { input: { expectedScheduleVersion: this.source.schedule.version, expectedPaymentSequence: this.source.repayment.paymentSequence, bankReference: this.bankReference.trim(), confirmedAt: time }, reason: this.reason.trim() };
  }
  get canPreview(): boolean { return this.eligible && !this.disabled && !this.busy && !this.needsRefresh && !this.pendingCommand && !!this.draft; }
  get canSave(): boolean { return this.canPreview && !!this.review && this.confirmed && sameBankPayout(this.draft, this.reviewedDraft); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId'] || c['financingId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private resetReview(): void { this.review = null;this.reviewedDraft = null;this.confirmed = false; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.source = null;this.resetReview();this.pendingCommand = null;this.proof = null;this.bankReference = '';this.confirmedAt = '';this.reason = '';this.busy = false;this.needsRefresh = false;this.error = '';this.lockedChange.emit(false); }
  invalidateReview(): void { if (this.busy || this.pendingCommand) return;this.resetReview();this.error = ''; }
  load(): void {
    if (!this.eligible || this.busy || this.disabled || this.pendingCommand) return;
    const state = this.context.snapshot;const id = this.financingId;this.busy = true;this.needsRefresh = true;this.error = '';this.source = null;this.resetReview();
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${id}`, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (r?.id !== id || !validBankFinancing(r, this.scope, this.vehicleId, true)) { this.error = 'workspaceBankClosureRefreshNeeded';return; }this.source = visibleBankFinancing(r, true);this.needsRefresh = false;this.reviewed.emit({ ...this.source, schedule: { ...this.source.schedule, scheduleRecorded: true, paymentRecorded: false, newCashMovement: '0.00' }, paymentRecorded: false, newCashMovement: '0.00' }); },
      error: () => { this.busy = false;this.error = 'workspaceBankClosureRefreshNeeded'; },
    }));
  }
  preview(): void {
    if (!this.canPreview) return;const state = this.context.snapshot;const draft = freezeBankPayout(this.draft);this.busy = true;this.error = '';this.resetReview();
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${this.financingId}/closure-preview`, draft.input, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!sameBankPayout(draft, this.draft) || !validBankClosureReview(r, this.scope, this.source, draft.input)) { this.error = 'loadError';return; }this.review = freezeBankPayout(JSON.parse(JSON.stringify(r)));this.reviewedDraft = draft; },
      error: () => { this.busy = false;this.needsRefresh = true;this.error = 'workspaceBankClosureRefreshNeeded'; },
    }));
  }
  record(): void { if (!this.canSave) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }this.pendingCommand = freezeBankPayout({ financingId: this.financingId, body: { ...this.reviewedDraft.input, reviewedClosure: this.review, requestKey: globalThis.crypto.randomUUID(), reason: this.reviewedDraft.reason, confirmedBankClosure: true } });this.lockedChange.emit(true);this.send(); }
  retry(): void { if (this.eligible && !this.busy && !this.disabled && this.pendingCommand) this.send(); }
  private send(): void {
    const state = this.context.snapshot;const c = this.pendingCommand;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${c.financingId}/closure`, c.body, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!validBankClosureProof(r, this.scope, c.financingId, c.body)) { this.error = 'workspaceBankClosureUncertain';return; }this.proof = visibleBankClosureProof(r);this.pendingCommand = null;this.source = null;this.resetReview();this.bankReference = '';this.confirmedAt = '';this.reason = '';this.lockedChange.emit(false);this.closed.emit(this.proof); },
      error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.resetReview();this.needsRefresh = true;this.lockedChange.emit(false);this.error = 'workspaceBankClosureRefreshNeeded'; }else this.error = 'workspaceBankClosureUncertain'; },
    }));
  }
}
