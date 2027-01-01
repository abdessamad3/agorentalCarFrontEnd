import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-customer-credits', standalone: true, imports: [CommonModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="credits"><summary>{{ 'workspaceCustomerCredit' | translate }}</summary><p>{{ 'workspaceCustomerCreditHistoryHelp' | translate }}</p><button type="button" [disabled]="busy || locked" (click)="load()">{{ 'workspaceLoadCustomerCredits' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded"><h4>{{ 'workspaceTotalAvailableCustomerCredit' | translate }}: {{ availableCredit }} MAD</h4><p>{{ 'workspaceCreditTotalAllPages' | translate }}</p><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of rows"><h5>{{ 'workspaceCustomerCredit' | translate }} #{{ r.id }}</h5><button *ngIf="selectable" type="button" [disabled]="busy || locked || r.availableAmount === '0.00'" (click)="choose(r.id)">{{ 'workspaceChooseCredit' | translate }}</button><p>{{ 'workspaceSourceReceipt' | translate }} #{{ r.sourceReceiptId }} · {{ 'workspaceRentalReference' | translate }} #{{ r.reservationId }} · {{ r.recordedAt }}</p><p>{{ 'workspaceEffectiveCreditAmount' | translate }}: {{ r.amount }} MAD</p><p *ngIf="r.originalAmount !== undefined">{{ 'workspaceOriginalCreditAmount' | translate }}: {{ r.originalAmount }} MAD</p><p>{{ 'workspaceAvailableCredit' | translate }}: {{ r.availableAmount }} MAD · {{ 'workspaceTotalUsedCredit' | translate }}: {{ r.usedAmount }} MAD · {{ 'workspaceRefundedCredit' | translate }}: {{ r.refundedAmount }} MAD</p><p *ngIf="r.usedForCancellationFees !== undefined">{{ 'workspaceCreditUsedForRentals' | translate }}: {{ r.usedForRentals }} MAD · {{ 'workspaceCreditUsedForCancellationFees' | translate }}: {{ r.usedForCancellationFees }} MAD</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || locked || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || locked || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section></details>`,
  styles: [`.credits{padding:14px;margin-block:16px;border:1px solid var(--clr-border);border-radius:10px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}button{font:inherit;min-height:44px;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white)}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap}li{padding-block:10px;border-block-end:1px solid var(--clr-border)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceCustomerCreditsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) customerId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() selectable = false;
  @Input() locked = false;
  @Output() creditChosen = new EventEmitter<any>();
  @Output() invalidated = new EventEmitter<void>();
  rows: any[] = [];availableCredit: string | null = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && accountId(this.customerId) && ['customer.view', 'rental.view', 'vehicle.view', 'pricing.view'].every(k => this.context.allows(k)) && (this.context.allows('payment.record') || this.context.allows('report.financial_view')); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.availableCredit = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.invalidated.emit(); }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private validRow(r: any): boolean { return accountId(r?.id) && accountId(r.sourceReceiptId) && accountId(r.reservationId) && accountId(r.creditVersion) && accountInstant(r.recordedAt) && r.expiresAt === null && r.newCashMovement === '0.00' && r.newRentalIncome === '0.00' && ['amount', 'availableAmount', 'usedAmount', 'refundedAmount'].every(k => accountMoney(r[k])) && (r.originalAmount === undefined || accountMoney(r.originalAmount)) && (r.usedForCancellationFees === undefined && r.usedForRentals === undefined || accountMoney(r.usedForCancellationFees) && accountMoney(r.usedForRentals)); }
  choose(id: number): void { if (!this.eligible || !this.loaded || !this.selectable || this.locked || this.busy) return;const row = this.rows.find(x => x.id === id && x.availableAmount !== '0.00');if (row) this.creditChosen.emit(Object.freeze({ ...row, customerId: this.customerId, companyId: this.scope.companyId, agencyId: this.scope.agencyId })); }
  load(page = 1): void {
    if (!this.eligible || this.busy || this.locked || !accountId(page)) return;const state = this.context.snapshot;this.rows = [];this.availableCredit = null;this.loaded = false;this.busy = true;this.error = '';this.invalidated.emit();
    this.request.add(this.http.get<any>(`${environment.apiUrl}/client/${this.customerId}/credits`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({ next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
      if (r?.clientId !== this.customerId || r.currency !== 'MAD' || !accountMoney(r.availableCredit) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((x: any) => this.validRow(x)) || new Set(r.data.map((x: any) => x.id)).size !== r.data.length || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }
      this.rows = r.data.map((x: any) => { const row: any = {};for (const k of ['id', 'sourceReceiptId', 'reservationId', 'creditVersion', 'recordedAt', 'amount', 'availableAmount', 'usedAmount', 'refundedAmount', 'originalAmount', 'usedForCancellationFees', 'usedForRentals']) if (x[k] !== undefined) row[k] = x[k];return row; });this.availableCredit = r.availableCredit;this.page = page;this.total = r.meta.total;this.loaded = true;
    },error: () => { this.busy = false;this.error = 'loadError'; } }));
  }
}
