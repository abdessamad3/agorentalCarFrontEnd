import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { validBankRepayment, visibleBankRepayment } from './workspace-bank-financing-data';
import { validBankPaymentEvent, visibleBankPaymentEvent, sameBankPaymentEvent } from './workspace-bank-payment-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-payment-history', standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="history"><summary>{{ 'workspaceBankPaymentHistory' | translate }}</summary><p>{{ 'workspaceBankPaymentHistoryHelp' | translate }}</p><button type="button" [disabled]="busy || disabled" (click)="load()">{{ 'workspaceLoadBankPaymentHistory' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded && currentRepayment"><h5>{{ 'workspaceBankRepaymentAtRead' | translate }}</h5><p>{{ 'workspaceBankActualPaid' | translate }} {{ currentRepayment.totalPaidAmount }} MAD · {{ 'workspaceBankOutstanding' | translate }} {{ currentRepayment.outstandingBankObligation }} MAD</p><p *ngIf="currentRepayment.awaitingBankScheduleUpdate">{{ 'workspaceBankAwaitingTable' | translate }}</p><p *ngIf="currentRepayment.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }} · {{ currentRepayment.bankClosureReference }} · {{ currentRepayment.bankConfirmedAt }}</p><button type="button" [disabled]="busy || disabled" (click)="refreshFinancing()">{{ 'workspaceRefreshCurrentBankTable' | translate }}</button><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of rows"><button type="button" [disabled]="busy || disabled" (click)="open(r.id)">#{{ r.id }} · {{ ('workspaceBankPaymentType_' + r.paymentType) | translate }} · {{ r.amount }} MAD</button><p>{{ r.paidAt }} · {{ 'workspaceBankPaymentOrder' | translate }} {{ r.paymentSequence }} · {{ 'workspaceBankTableVersion' | translate }} {{ r.sourceScheduleVersion }}</p><p *ngIf="r.installmentSequence !== null">{{ 'workspaceBankPaidInstallment' | translate }} #{{ r.installmentSequence }}</p><p>{{ 'workspaceBankRemainingAtPayment' | translate }} {{ r.remainingBankObligationAtPayment }} MAD</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || disabled || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || disabled || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section><section *ngIf="detail"><button type="button" [disabled]="busy || disabled" (click)="detail = null">{{ 'close' | translate }}</button><h5>{{ 'workspaceBankRecordedPayment' | translate }} #{{ detail.id }}</h5><p>{{ ('workspaceBankPaymentType_' + detail.paymentType) | translate }} · {{ detail.amount }} MAD · {{ detail.paidAt }}</p><p>{{ 'workspaceBankRemainingAtPayment' | translate }} {{ detail.remainingBankObligationAtPayment }} MAD</p><p>{{ 'workspaceBankHistoricalCashMovement' | translate }} {{ detail.recordedCashMovement }} MAD</p><p>{{ 'workspaceBankPaymentAccount' | translate }} #{{ detail.accountId }} · {{ 'workspaceBankLedgerEntry' | translate }} #{{ detail.ledgerEntryId }}</p><p>{{ detail.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ detail.actorUserId }}</p><p>{{ detail.reason }}</p><p>{{ 'workspaceBankTableVersion' | translate }} {{ detail.sourceScheduleVersion }} · {{ 'workspaceBankPaymentOrder' | translate }} {{ detail.paymentSequence }}</p><p *ngIf="detail.installmentSequence !== null">{{ 'workspaceBankPaidInstallment' | translate }} #{{ detail.installmentSequence }}</p></section></details>`,
  styles: [`.history{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}button{font:inherit;padding:10px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}nav{display:flex;gap:12px;flex-wrap:wrap}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankPaymentHistoryComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) financingId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  @Output() refreshRequested = new EventEmitter<void>();
  rows: any[] = [];detail: any = null;currentRepayment: any = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.financingId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && ['report.financial_view', 'financing.schedule_manage', 'financing.payment_record'].some(p => this.context.allows(p)); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private get base(): string { return `${environment.apiUrl}/workspaces/vehicle-financing/${this.financingId}/payments`; }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['financingId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.detail = null;this.currentRepayment = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0; }
  private validRead(r: any): boolean { return r?.readOnly === true && r.paymentRecorded === false && r.newCashMovement === '0.00' && validBankRepayment(r.currentRepayment); }
  load(page = 1): void {
    if (!this.eligible || this.busy || this.disabled || !accountId(page) || page > 999999) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.detail = null;this.currentRepayment = null;
    this.request.add(this.http.get<any>(this.base, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.validRead(r) || r.financingId !== this.financingId || !Array.isArray(r.items) || r.items.length > this.limit || !r.items.every((x: any, i: number) => validBankPaymentEvent(x, this.scope, this.financingId) && x.paymentSequence <= r.currentRepayment.paymentSequence && (i === 0 || x.paymentSequence < r.items[i - 1].paymentSequence)) || new Set(r.items.map((x: any) => x.id)).size !== r.items.length || r.page !== page || r.limit !== this.limit || !Number.isSafeInteger(r.total) || r.total < r.items.length) { this.error = 'loadError';return; }
        this.rows = r.items.map((x: any) => visibleBankPaymentEvent(x));this.currentRepayment = visibleBankRepayment(r.currentRepayment);this.page = page;this.total = r.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  open(id: number): void {
    if (!this.eligible || !this.loaded || this.busy || this.disabled) return;
    const known = this.rows.find(x => x.id === id);if (!known) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.detail = null;
    this.request.add(this.http.get<any>(`${this.base}/${id}`, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.validRead(r) || r.payment?.id !== id || !validBankPaymentEvent(r.payment, this.scope, this.financingId) || !sameBankPaymentEvent(r.payment, known) || r.payment.paymentSequence > r.currentRepayment.paymentSequence) { this.error = 'loadError';return; }
        this.detail = visibleBankPaymentEvent(r.payment);this.currentRepayment = visibleBankRepayment(r.currentRepayment);
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  refreshFinancing(): void { if (this.eligible && this.loaded && !this.busy && !this.disabled) this.refreshRequested.emit(); }
}
