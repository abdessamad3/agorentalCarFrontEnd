import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { visibleBankRepayment } from './workspace-bank-financing-data';
import { validBankInstallmentProjection, visibleBankInstallment } from './workspace-bank-installment-data';
import { bankPayoutAmount, bankPayoutInstant, freezeBankPayout, sameBankPayout, validBankPayoutSource, visibleBankPayoutSource, validBankPayoutAccount, validBankPayoutProposal, validBankPayoutProof, visibleBankPayoutProof } from './workspace-bank-payout-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-payout', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="payout"><summary>{{ 'workspaceRecordActualBankPayout' | translate }}</summary><p>{{ 'workspaceBankPayoutHelp' | translate }}</p><button type="button" [disabled]="busy || disabled || !!pendingCommand" (click)="loadSources()">{{ 'workspaceLoadBankPayoutSources' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="sourcesLoaded && !pendingCommand"><p *ngIf="!sources.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of sources"><button type="button" [disabled]="busy || disabled || r.financingClosed || r.outstandingBankObligation === '0.00'" (click)="chooseSource(r.financingId)">{{ r.vehicleRegistration }} · {{ r.bankName }} · {{ r.contractReference || '—' }} · #{{ r.financingId }}</button><p>{{ 'workspaceBankOutstanding' | translate }} {{ r.outstandingBankObligation }} MAD</p><p *ngIf="r.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }}</p></li></ol><nav *ngIf="sourceTotal > limit"><button type="button" [disabled]="busy || disabled || sourcePage <= 1" (click)="loadSources(sourcePage - 1)">{{ 'previous' | translate }}</button><span>{{ sourcePage }} / {{ sourcePages }}</span><button type="button" [disabled]="busy || disabled || sourcePage >= sourcePages" (click)="loadSources(sourcePage + 1)">{{ 'next' | translate }}</button></nav></section><section *ngIf="selectedSource && !pendingCommand"><h4>{{ selectedSource.vehicleRegistration }} · {{ selectedSource.bankName }} · {{ selectedSource.contractReference || '—' }}</h4><button type="button" [disabled]="busy || disabled" (click)="refreshSource()">{{ 'workspaceRefreshBankPayoutSource' | translate }}</button><ng-container *ngIf="projection"><p>{{ 'workspaceBankTableVersion' | translate }} {{ projection.scheduleVersion }} · {{ 'workspaceBankOutstanding' | translate }} {{ projection.currentRepayment.outstandingBankObligation }} MAD</p><p *ngIf="projection.currentRepayment.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }}</p><p *ngIf="projection.currentRepayment.outstandingBankObligation === '0.00' && !projection.currentRepayment.financingClosed">{{ 'workspaceBankNoPayoutDue' | translate }}</p><section *ngIf="accountsLoaded"><h5>{{ 'workspaceBankPayoutChooseAccount' | translate }}</h5><p *ngIf="!accounts.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let a of accounts"><button type="button" [disabled]="busy || disabled" [attr.aria-pressed]="account?.id === a.id" (click)="chooseAccount(a.id)">{{ a.name }} · {{ (a.kind === 'cash' ? 'workspaceCashAccount' : 'workspaceBankAccount') | translate }}</button></li></ol><nav *ngIf="accountTotal > limit"><button type="button" [disabled]="busy || disabled || accountPage <= 1" (click)="loadAccounts(accountPage - 1)">{{ 'previous' | translate }}</button><span>{{ accountPage }} / {{ accountPages }}</span><button type="button" [disabled]="busy || disabled || accountPage >= accountPages" (click)="loadAccounts(accountPage + 1)">{{ 'next' | translate }}</button></nav></section><form (ngSubmit)="preview()"><fieldset [disabled]="busy || disabled || needsRefresh"><label>{{ 'workspaceBankPayoutMode' | translate }}<select name="bankPayoutMode" [(ngModel)]="mode" (ngModelChange)="invalidateReview()"><option value="installment">{{ 'workspaceBankPaymentType_installment' | translate }}</option><option value="early">{{ 'workspaceBankPaymentType_early' | translate }}</option></select></label><label *ngIf="mode === 'installment'">{{ 'workspaceBankPaidInstallment' | translate }} *<select name="bankPayoutInstallment" [(ngModel)]="installmentSequence" (ngModelChange)="invalidateReview()"><option [ngValue]="null">{{ 'workspaceBankChooseInstallment' | translate }}</option><option *ngFor="let row of payableRows" [ngValue]="row.sequence">#{{ row.sequence }} · {{ row.dueDate }} · {{ row.remainingAmount }} MAD</option></select></label><p *ngIf="mode === 'early'">{{ 'workspaceBankEarlyPayoutHelp' | translate }}</p><label>{{ 'workspaceAmount' | translate }} (MAD) *<input name="bankPayoutAmount" inputmode="decimal" maxlength="12" required [(ngModel)]="amount" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspaceBankPayoutPaidAt' | translate }} *<input name="bankPayoutPaidAt" type="datetime-local" step="1" required [(ngModel)]="paidAt" (ngModelChange)="invalidateReview()"></label><label>{{ 'workspacePaymentReason' | translate }} *<textarea name="bankPayoutReason" maxlength="1000" required [(ngModel)]="reason" (ngModelChange)="invalidateReview()"></textarea></label><button type="submit" [disabled]="!canPreview">{{ 'workspacePreviewBankPayout' | translate }}</button></fieldset></form></ng-container></section><section *ngIf="review && !pendingCommand"><h5>{{ 'workspacePreviewBankPayout' | translate }}</h5><p>{{ 'workspaceBankPayoutCurrentObligation' | translate }} {{ review.currentBankObligation }} MAD · {{ 'workspaceBankPayoutProposedObligation' | translate }} {{ review.proposedRemainingBankObligation }} MAD</p><p *ngIf="review.paymentType === 'installment'">{{ 'workspaceBankPaidInstallment' | translate }} #{{ review.sourceInstallmentSequence }} · {{ 'workspaceBankRowRemaining' | translate }} {{ review.currentInstallmentOutstanding }} → {{ review.proposedRemainingInstallment }} MAD</p><p *ngIf="!review.accountBalanceHidden">{{ 'workspaceBankPayoutAccountBefore' | translate }} {{ review.accountBalance }} MAD · {{ 'workspaceBankPayoutAccountAfter' | translate }} {{ review.proposedAccountBalance }} MAD</p><label><input name="bankPayoutActualConfirmation" type="checkbox" [(ngModel)]="confirmed" [disabled]="busy || disabled">{{ 'workspaceConfirmActualBankPayout' | translate }}</label><button type="button" [disabled]="!canRecord" (click)="record()">{{ 'workspaceRecordActualBankPayout' | translate }}</button></section><section *ngIf="pendingCommand"><p>{{ 'workspaceBankPayoutUncertain' | translate }}</p><p>#{{ pendingCommand.financingId }} · {{ pendingCommand.body.amount }} MAD · {{ pendingCommand.body.paidAt }}</p><button type="button" [disabled]="busy || disabled || !eligible" (click)="retry()">{{ 'workspaceRetryBankPayout' | translate }}</button></section><section *ngIf="proof" role="status"><h5>{{ 'workspaceBankRecordedPayment' | translate }} #{{ proof.id }}</h5><p>#{{ proof.financingId }} · {{ proof.amount }} MAD · {{ proof.paidAt }}</p><p>{{ 'workspaceBankRemainingAtPayment' | translate }} {{ proof.remainingBankObligationAtPayment }} MAD</p><p>{{ 'workspaceBankHistoricalCashMovement' | translate }} {{ proof.recordedCashMovement }} MAD</p></section></details>`,
  styles: [`.payout{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}fieldset{display:flex;gap:12px;align-items:end;flex-wrap:wrap;border:0;padding:0}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}button,input,textarea,select{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{min-height:44px}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}nav{display:flex;gap:12px;flex-wrap:wrap}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankPayoutComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() vehicleId: number | null = null;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  @Output() paid = new EventEmitter<any>();
  sources: any[] = [];sourcesLoaded = false;sourcePage = 1;sourceTotal = 0;selectedSource: any = null;projection: any = null;accounts: any[] = [];accountsLoaded = false;accountPage = 1;accountTotal = 0;account: any = null;readonly limit = 20;
  mode = 'installment';installmentSequence: number | null = null;amount = '';paidAt = '';reason = '';confirmed = false;busy = false;error = '';needsRefresh = false;review: any = null;proof: any = null;pendingCommand: any = null;
  private reviewedDraft: any = null;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && (this.vehicleId === null || accountId(this.vehicleId)) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && this.context.allows('financing.payment_record'); }
  get sourcePages(): number { return Math.max(1, Math.ceil(this.sourceTotal / this.limit)); }
  get accountPages(): number { return Math.max(1, Math.ceil(this.accountTotal / this.limit)); }
  get payableRows(): any[] { return (this.projection?.items ?? []).filter((x: any) => x.remainingAmount !== '0.00'); }
  private get draft(): any {
    const source = this.selectedSource, amount = bankPayoutAmount(this.amount), paidAt = bankPayoutInstant(this.paidAt), reason = this.reason.trim();
    if (!source || !this.projection || !this.accountsLoaded || !this.account || !this.accounts.some(x => x.id === this.account.id) || !amount || !paidAt || !reason || reason.length > 1000 || source.financingClosed || this.projection.currentRepayment.financingClosed || BigInt(amount.replace('.', '')) > BigInt(this.projection.currentRepayment.outstandingBankObligation.replace('.', ''))) return null;
    const input: any = { expectedScheduleVersion: this.projection.scheduleVersion, accountId: this.account.id, amount, paidAt };
    if (this.mode === 'installment') { const row = this.projection.items.find((x: any) => x.sequence === this.installmentSequence);if (!row || row.remainingAmount === '0.00' || BigInt(amount.replace('.', '')) > BigInt(row.remainingAmount.replace('.', ''))) return null;input.installmentSequence = row.sequence; }
    else if (this.mode !== 'early') return null;
    return { financingId: source.financingId, input, reason };
  }
  get canPreview(): boolean { return this.eligible && !this.disabled && !this.busy && !this.needsRefresh && !this.pendingCommand && !!this.draft; }
  get canRecord(): boolean { return this.canPreview && !!this.review && this.confirmed && sameBankPayout(this.draft, this.reviewedDraft); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private resetReview(): void { this.review = null;this.reviewedDraft = null;this.confirmed = false; }
  private resetSourceRead(): void { this.projection = null;this.accounts = [];this.accountsLoaded = false;this.account = null;this.accountPage = 1;this.accountTotal = 0;this.installmentSequence = null;this.resetReview(); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.sources = [];this.sourcesLoaded = false;this.sourcePage = 1;this.sourceTotal = 0;this.selectedSource = null;this.resetSourceRead();this.mode = 'installment';this.amount = '';this.paidAt = '';this.reason = '';this.busy = false;this.error = '';this.needsRefresh = false;this.proof = null;this.pendingCommand = null;this.lockedChange.emit(false); }
  invalidateReview(): void { if (this.busy || this.pendingCommand) return;this.resetReview();this.error = ''; }
  private validRead(r: any): boolean { return r?.readOnly === true && r.paymentRecorded === false && r.newCashMovement === '0.00'; }
  loadSources(page = 1): void {
    if (!this.eligible || this.busy || this.disabled || this.pendingCommand || !accountId(page) || page > 999999) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.sources = [];this.sourcesLoaded = false;this.selectedSource = null;this.resetSourceRead();this.proof = null;this.amount = '';this.paidAt = '';this.reason = '';this.needsRefresh = false;
    let params = new HttpParams().set('page', page).set('limit', this.limit);if (this.vehicleId !== null) params = params.set('vehicleId', this.vehicleId);
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/payment-sources`, { headers: this.context.headers(true), params }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!this.validRead(r) || !Array.isArray(r.items) || r.items.length > this.limit || !r.items.every((x: any) => validBankPayoutSource(x, this.scope, this.vehicleId)) || new Set(r.items.map((x: any) => x.financingId)).size !== r.items.length || r.page !== page || r.limit !== this.limit || !Number.isSafeInteger(r.total) || r.total < r.items.length) { this.error = 'loadError';return; }this.sources = r.items.map((x: any) => visibleBankPayoutSource(x));this.sourcePage = page;this.sourceTotal = r.total;this.sourcesLoaded = true; },
      error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  chooseSource(id: number): void {
    if (!this.eligible || !this.sourcesLoaded || this.busy || this.disabled || this.pendingCommand) return;
    const source = this.sources.find(x => x.financingId === id);if (!source || source.financingClosed || source.outstandingBankObligation === '0.00') return;
    this.selectedSource = visibleBankPayoutSource(source);this.resetSourceRead();this.amount = '';this.paidAt = '';this.reason = '';this.proof = null;this.refreshSource();
  }
  refreshSource(): void {
    if (!this.eligible || !this.selectedSource || this.busy || this.disabled || this.pendingCommand) return;
    const state = this.context.snapshot;const id = this.selectedSource.financingId;this.busy = true;this.error = '';this.resetSourceRead();this.needsRefresh = true;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${id}/installments`, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible || this.selectedSource?.financingId !== id) return;this.busy = false;
        if (!validBankInstallmentProjection(r, id)) { this.error = 'loadError';return; }
        this.projection = { scheduleVersion: r.scheduleVersion, currentRepayment: visibleBankRepayment(r.currentRepayment), items: r.items.map((x: any) => visibleBankInstallment(x)), calendar: { timezone: r.calendar.timezone, asOfDate: r.calendar.asOfDate } };
        this.selectedSource = { ...this.selectedSource, scheduleVersion: r.scheduleVersion, paymentSequence: r.currentRepayment.paymentSequence, outstandingBankObligation: r.currentRepayment.outstandingBankObligation, financingClosed: r.currentRepayment.financingClosed };
        this.sources = this.sources.map(x => x.financingId === id ? visibleBankPayoutSource(this.selectedSource) : x);this.needsRefresh = false;
        if (!r.currentRepayment.financingClosed && r.currentRepayment.outstandingBankObligation !== '0.00') this.loadAccounts();
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  loadAccounts(page = 1): void {
    if (!this.eligible || !this.selectedSource || !this.projection || this.projection.currentRepayment.financingClosed || this.projection.currentRepayment.outstandingBankObligation === '0.00' || this.busy || this.disabled || this.pendingCommand || !accountId(page) || page > 999999) return;
    const state = this.context.snapshot;const id = this.selectedSource.financingId;this.busy = true;this.error = '';this.accountsLoaded = false;this.accounts = [];this.account = null;this.resetReview();
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${id}/payment-options`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible || this.selectedSource?.financingId !== id) return;this.busy = false;if (!this.validRead(r) || r.financingId !== id || r.companyId !== this.scope.companyId || r.agencyId !== this.scope.agencyId || !Array.isArray(r.items) || r.items.length > this.limit || !r.items.every((x: any) => validBankPayoutAccount(x)) || new Set(r.items.map((x: any) => x.id)).size !== r.items.length || r.page !== page || r.limit !== this.limit || !Number.isSafeInteger(r.total) || r.total < r.items.length) { this.needsRefresh = true;this.error = 'loadError';return; }this.accounts = r.items.map((x: any) => ({ id: x.id, name: x.name, kind: x.kind }));this.accountPage = page;this.accountTotal = r.total;this.accountsLoaded = true; },
      error: () => { this.busy = false;this.needsRefresh = true;this.error = 'loadError'; },
    }));
  }
  chooseAccount(id: number): void { if (!this.eligible || !this.accountsLoaded || this.busy || this.disabled || this.pendingCommand) return;const account = this.accounts.find(x => x.id === id);if (account) { this.account = { ...account };this.invalidateReview(); } }
  preview(): void {
    if (!this.canPreview) return;const state = this.context.snapshot;const draft = freezeBankPayout(this.draft);const source = { ...this.selectedSource };const row = draft.input.installmentSequence === undefined ? null : this.projection.items.find((x: any) => x.sequence === draft.input.installmentSequence);
    this.busy = true;this.error = '';this.resetReview();
    const path = draft.input.installmentSequence === undefined ? 'early-payment-preview' : 'installment-payment-preview';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${draft.financingId}/${path}`, draft.input, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!sameBankPayout(draft, this.draft) || !validBankPayoutProposal(r, this.scope, source, draft.input, row, this.context.allows('report.financial_view'))) { this.error = 'loadError';return; }this.review = freezeBankPayout(JSON.parse(JSON.stringify(r)));this.reviewedDraft = draft; },
      error: () => { this.busy = false;this.needsRefresh = true;this.error = 'workspaceBankPayoutRefreshNeeded'; },
    }));
  }
  record(): void {
    if (!this.canRecord) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }
    this.pendingCommand = freezeBankPayout({ financingId: this.reviewedDraft.financingId, path: this.review.paymentType === 'installment' ? 'installment-payments' : 'early-payments', body: { ...this.reviewedDraft.input, reviewedProposal: this.review, requestKey: globalThis.crypto.randomUUID(), reason: this.reviewedDraft.reason, confirmedActualPayment: true } });this.lockedChange.emit(true);this.send();
  }
  retry(): void { if (this.eligible && !this.busy && !this.disabled && this.pendingCommand) this.send(); }
  private send(): void {
    const state = this.context.snapshot;const c = this.pendingCommand;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${c.financingId}/${c.path}`, c.body, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!validBankPayoutProof(r, this.scope, c.financingId, c.body)) { this.error = 'workspaceBankPayoutUncertain';return; }
        this.proof = visibleBankPayoutProof(r);this.pendingCommand = null;this.resetReview();this.amount = '';this.paidAt = '';this.reason = '';this.account = null;this.lockedChange.emit(false);this.paid.emit(this.proof);this.refreshSource();
      },
      error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.resetReview();this.needsRefresh = true;this.lockedChange.emit(false);this.error = 'workspaceBankPayoutRefreshNeeded'; }else this.error = 'workspaceBankPayoutUncertain'; },
    }));
  }
}
