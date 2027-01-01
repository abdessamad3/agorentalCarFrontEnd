import { WorkspacePaymentCorrectionHistoryComponent } from './workspace-payment-correction-history.component';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const money = (v: unknown): v is string => typeof v === 'string' && /^\d{1,8}\.\d{2}$/.test(v);
const receiptCents = (v: string): bigint => BigInt(v.replace('.', ''));
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
@Component({
  selector: 'app-workspace-rental-payments', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspacePaymentCorrectionHistoryComponent],
  template: `<section *ngIf="eligible" class="payments"><h3>{{ 'workspaceRentalPayments' | translate }}</h3><p>{{ 'workspacePaymentHelp' | translate }}</p><small>{{ 'workspaceDeviceTime' | translate }}: {{ deviceTimezone }}</small><button type="button" [disabled]="busy" (click)="loadHistory()">{{ 'workspaceLoadPayments' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <ng-container *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows"><strong>{{ row.correctedAmount }} {{ row.currency }}</strong><p>{{ 'workspaceEffectiveAllocation' | translate }}: {{ row.effectiveAmount }} {{ row.currency }}</p><p *ngIf="row.customerCreditAmount !== '0.00'">{{ 'workspaceOriginalReceiptCredit' | translate }}: {{ row.customerCreditAmount }} {{ row.currency }}</p><p *ngIf="row.correctedAmount !== row.amount">{{ 'workspaceOriginalReceipt' | translate }}: {{ row.amount }} {{ row.currency }}</p><p>{{ (row.paymentStatus === 'annulee' ? 'workspaceVoidedPayment' : 'workspaceReceivedPayment') | translate }} · {{ row.receivedAt | date:'medium' }}</p><p>{{ 'workspaceReceivingAccount' | translate }} #{{ row.accountId }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p>{{ row.reason }}</p><button type="button" [disabled]="busy || !!pendingCommand" (click)="openCorrections(row.id)">{{ 'workspaceReceiptCorrectionHistory' | translate }}</button></li></ol>
    <nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="loadHistory(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="loadHistory(page + 1)">{{ 'next' | translate }}</button></nav></ng-container>
    <section *ngIf="selectedReceipt"><button type="button" (click)="selectedReceipt = null">{{ 'close' | translate }}</button><app-workspace-payment-correction-history [rental]="rental" [receipt]="selectedReceipt" [scope]="scope" (stale)="selectedReceipt = null; changed.emit()"></app-workspace-payment-correction-history></section>
    <section *ngIf="pendingCommand" class="pending"><p>{{ 'workspacePaymentUncertain' | translate }}</p><p>{{ pendingCommand.amount }} MAD · {{ 'workspaceReceivingAccount' | translate }} #{{ pendingCommand.accountId }}</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetrySamePayment' | translate }}</button></section>
    <form *ngIf="canRecord && !pendingCommand" (ngSubmit)="record()"><h4>{{ 'workspaceRecordPayment' | translate }}</h4><fieldset [disabled]="busy"><button type="button" (click)="loadAccounts()">{{ 'workspaceLoadAccounts' | translate }}</button><p *ngIf="accountsLoaded && !accounts.length">{{ 'workspaceNoReceivingAccount' | translate }}</p>
      <label>{{ 'workspaceReceivingAccount' | translate }}<select name="accountId" [(ngModel)]="accountId" required><option [ngValue]="null" disabled>{{ 'workspaceChooseAccount' | translate }}</option><option *ngFor="let account of accounts" [ngValue]="account.id">{{ account.name }} · {{ (account.kind === 'cash' ? 'workspaceCashAccount' : 'workspaceBankAccount') | translate }}</option></select></label><nav *ngIf="accountTotal > limit"><button type="button" [disabled]="accountPage <= 1" (click)="loadAccounts(accountPage - 1)">{{ 'previous' | translate }}</button><span>{{ accountPage }} / {{ accountPages }}</span><button type="button" [disabled]="accountPage >= accountPages" (click)="loadAccounts(accountPage + 1)">{{ 'next' | translate }}</button></nav>
      <label>{{ 'workspaceActuallyReceived' | translate }} (MAD)<input type="text" inputmode="decimal" name="amount" [(ngModel)]="amount" (ngModelChange)="retainExcessAsCredit = false" required maxlength="12"></label><label>{{ 'workspaceReceiptTime' | translate }}<input type="datetime-local" name="receivedAt" [(ngModel)]="receivedAt" required></label><button type="button" (click)="useNow()">{{ 'workspaceUseNow' | translate }}</button><label>{{ 'workspacePaymentReason' | translate }}<textarea name="paymentReason" [(ngModel)]="reason" required maxlength="1000"></textarea></label><p>{{ 'workspacePaymentLimitHelp' | translate }}</p><label><input type="checkbox" name="retainExcessAsCredit" [(ngModel)]="retainExcessAsCredit">{{ 'workspaceRetainExcessAsCredit' | translate }}</label><p *ngIf="retainExcessAsCredit">{{ 'workspaceRetainExcessConsentHelp' | translate }}</p><button type="submit" [disabled]="!validForm">{{ 'workspaceRecordPayment' | translate }}</button></fieldset></form>
  </section>`,
  styles: [`.payments{padding:16px;margin-block:20px;border:1px solid var(--clr-border);border-radius:12px;background:var(--clr-bg-alt)}fieldset{border:0;padding:0;margin:0}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}input,select,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid var(--clr-primary)}ol{padding-inline-start:24px}li{padding-block:12px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}small{display:block;margin-block:10px;color:var(--clr-text-4)}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-block:12px}.pending{padding:14px;border:1px solid var(--clr-border);border-radius:10px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRentalPaymentsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  selectedReceipt: any = null;
  rows: any[] = [];accounts: any[] = [];loaded = false;accountsLoaded = false;busy = false;error = '';page = 1;total = 0;accountPage = 1;accountTotal = 0;readonly limit = 20;
  accountId: number | null = null;retainExcessAsCredit = false;amount = '';receivedAt = '';reason = '';pendingCommand: any = null;private version: number | null = null;
  readonly deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.rental?.bureau === this.scope.agencyId && positive(this.rental.id) && positive(this.rental.draftVersion) && ['rental.view', 'customer.view', 'vehicle.view', 'pricing.view'].every(p => this.context.allows(p)) && (this.context.allows('payment.record') || this.context.allows('report.financial_view')); }
  get canRecord(): boolean { return this.eligible && this.loaded && this.context.allows('payment.record') && this.rental.reservationStatus === 'confirmed' && this.rental.pricingStatus === 'confirmed' && this.version === this.rental.draftVersion; }
  get canRetry(): boolean { return this.eligible && this.context.allows('payment.record') && this.rental.reservationStatus === 'confirmed' && this.pendingCommand?.expectedVersion === this.rental.draftVersion; }
  get validForm(): boolean { return this.canRecord && !this.pendingCommand && positive(this.accountId) && this.accounts.some(a => a.id === this.accountId) && !!this.normalizedAmount() && !!this.receiptInstant() && this.reason.trim().length > 0 && this.reason.trim().length <= 1000; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  get accountPages(): number { return Math.max(1, Math.ceil(this.accountTotal / this.limit)); }
  private normalizedAmount(): string | null { const parts = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(this.amount).trim());if (!parts) return null;const value = `${parts[1].replace(/^0+(?=\d)/, '')}.${(parts[2] ?? '').padEnd(2, '0')}`;return value === '0.00' ? null : value; }
  private receiptInstant(): string | null {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(this.receivedAt)) return null;
    const d = new Date(this.receivedAt);if (!Number.isFinite(d.getTime()) || d.getTime() > Date.now()) return null;
    const pad = (v: number) => String(v).padStart(2, '0');
    if (`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` !== this.receivedAt) return null;
    return d.toISOString().replace('.000Z', 'Z');
  }
  useNow(): void { if (!this.canRecord || this.busy || this.pendingCommand) return;const d = new Date();const pad = (v: number) => String(v).padStart(2, '0');this.receivedAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  private validRow(row: any): boolean { return positive(row?.id) && row.reservationId === this.rental.id && positive(row.paymentId) && positive(row.accountId) && positive(row.ledgerEntryId) && positive(row.actorUserId) && positive(row.sourceVersion) && row.requestVersion === row.sourceVersion + 1 && ['payee', 'annulee'].includes(row.paymentStatus) && row.currency === 'MAD' && money(row.amount) && money(row.rentalAllocatedAmount) && money(row.customerCreditAmount) && money(row.outstandingAfterPayment) && positive(row.acceptedPriceId) && positive(row.confirmationId) && instant(row.receivedAt) && instant(row.recordedAt) && typeof row.reason === 'string' && row.reason.trim().length > 0 && row.reason.length <= 1000; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.selectedReceipt = null;this.accounts = [];this.loaded = false;this.accountsLoaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.accountPage = 1;this.accountTotal = 0;this.accountId = null;this.retainExcessAsCredit = false;this.amount = '';this.receivedAt = '';this.reason = '';this.pendingCommand = null;this.version = null; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  loadHistory(page = 1): void {
    if (!this.eligible || this.busy || this.pendingCommand || !positive(page)) return;
    const state = this.context.snapshot;this.retainExcessAsCredit = false;this.busy = true;this.error = '';this.version = null;this.loaded = false;this.rows = [];this.selectedReceipt = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/reservation/${this.rental.id}/payments`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: data => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!positive(data?.requestVersion) || !Array.isArray(data.data) || data.data.length > this.limit || !data.data.every((r: any) => this.validRow(r) && r.requestVersion <= data.requestVersion && money(r.effectiveAmount) && money(r.correctedAmount)) || data.meta?.page !== page || data.meta?.limit !== this.limit || !Number.isSafeInteger(data.meta.total) || data.meta.total < data.data.length) { this.error = 'loadError';return; }
        if (data.requestVersion !== this.rental.draftVersion) { this.changed.emit();return; }
        this.rows = data.data;this.version = data.requestVersion;this.page = page;this.total = data.meta.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  openCorrections(id: number): void { if (!this.eligible || !this.loaded || this.busy || this.pendingCommand) return;const row = this.rows.find(r => r.id === id);if (row) this.selectedReceipt = row; }
  loadAccounts(page = 1): void {
    if (!this.canRecord || this.busy || this.pendingCommand || !positive(page)) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.accountsLoaded = false;this.accounts = [];this.accountId = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/receiving-options`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: data => { if (state !== this.context.snapshot || !this.canRecord) return;this.busy = false;
        if (!Array.isArray(data?.data) || data.data.length > this.limit || !data.data.every((a: any) => positive(a?.id) && typeof a.name === 'string' && a.name.trim().length > 0 && a.name.length <= 100 && ['cash', 'bank'].includes(a.kind)) || data.meta?.page !== page || data.meta?.limit !== this.limit || !Number.isSafeInteger(data.meta.total) || data.meta.total < data.data.length) { this.error = 'loadError';return; }
        this.accounts = data.data.map((a: any) => ({ id: a.id, name: a.name, kind: a.kind }));this.accountPage = page;this.accountTotal = data.meta.total;this.accountsLoaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.validForm || this.busy) return;
    if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }
    this.pendingCommand = Object.freeze({ expectedVersion: this.version, requestKey: globalThis.crypto.randomUUID(), accountId: this.accountId, amount: this.normalizedAmount(), receivedAt: this.receiptInstant(), reason: this.reason.trim(), retainExcessAsCredit: this.retainExcessAsCredit === true });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private validAllocation(proof: any, payload: any): boolean {
    if (proof.retainExcessAsCredit !== payload.retainExcessAsCredit) return false;
    if (!payload.retainExcessAsCredit) return proof.rentalAllocatedAmount === payload.amount && proof.customerCreditAmount === '0.00';
    return receiptCents(proof.rentalAllocatedAmount) > 0n && receiptCents(proof.rentalAllocatedAmount) + receiptCents(proof.customerCreditAmount) === receiptCents(proof.amount) && (proof.customerCreditAmount === '0.00' || proof.outstandingAfterPayment === '0.00');
  }
  private send(): void {
    const payload = this.pendingCommand;const state = this.context.snapshot;this.retainExcessAsCredit = false;this.busy = true;this.error = '';this.version = null;
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${this.rental.id}/payments`, payload, { headers: this.context.headers(true) }).subscribe({
      next: proof => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.validRow(proof) || proof.accountId !== payload.accountId || proof.sourceVersion !== payload.expectedVersion || proof.amount !== payload.amount || !this.validAllocation(proof, payload) || proof.reason !== payload.reason || Date.parse(proof.receivedAt) !== Date.parse(payload.receivedAt) || proof.paymentStatus !== 'payee') { this.loaded = false;this.error = 'workspacePaymentUncertain';return; }
        this.pendingCommand = null;this.retainExcessAsCredit = false;this.loaded = false;this.changed.emit();
      }, error: error => { this.busy = false;
        if (error.status >= 400 && error.status < 500) { this.pendingCommand = null;this.retainExcessAsCredit = false;this.loaded = false;this.error = typeof error?.error?.message === 'string' ? error.error.message : 'workspacePaymentReload'; }
        else this.error = 'workspacePaymentUncertain';
      },
    }));
  }
}
