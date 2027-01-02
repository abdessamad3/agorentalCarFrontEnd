import { WorkspaceBankInstallmentStatusComponent } from './workspace-bank-installment-status.component';
import { WorkspaceBankPaymentHistoryComponent } from './workspace-bank-payment-history.component';
import { WorkspaceBankFinancingFormComponent } from './workspace-bank-financing-form.component';
import { WorkspaceBankScheduleHistoryComponent } from './workspace-bank-schedule-history.component';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { validBankFinancing, validBankFinancingIdentity, validBankSchedule, visibleBankFinancing } from './workspace-bank-financing-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-vehicle-bank-financing', standalone: true,
  imports: [CommonModule, TranslatePipe, WorkspaceBankScheduleHistoryComponent, WorkspaceBankFinancingFormComponent, WorkspaceBankPaymentHistoryComponent, WorkspaceBankInstallmentStatusComponent],
  template: `<details *ngIf="eligible" class="financing"><summary>{{ 'workspaceVehicleBankFinancing' | translate }}</summary><p>{{ 'workspaceBankFinancingReadHelp' | translate }}</p><app-workspace-bank-financing-form *ngIf="vehicleId !== null" [vehicleId]="vehicleId!" [scope]="scope" [disabled]="busy || disabled" (lockedChange)="creationLocked = $event; lockedChange.emit($event)" (saved)="financingSaved($event)"></app-workspace-bank-financing-form><button type="button" [disabled]="busy || disabled || creationLocked" (click)="load()">{{ 'workspaceLoadBankFinancing' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of rows"><button type="button" [disabled]="busy || disabled || creationLocked" (click)="open(r.id)">#{{ r.id }} · {{ r.bankName }} · {{ r.contractReference || '—' }}</button><p>{{ r.schedule.vehicleRegistration }} · {{ 'workspaceBankTableVersion' | translate }} {{ r.schedule.version }}</p><p>{{ 'workspaceBankActualPaid' | translate }} {{ r.repayment.totalPaidAmount }} MAD · {{ 'workspaceBankOutstanding' | translate }} {{ r.repayment.outstandingBankObligation }} MAD</p><p *ngIf="r.repayment.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }}</p><p *ngIf="r.repayment.awaitingBankScheduleUpdate">{{ 'workspaceBankAwaitingTable' | translate }}</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || disabled || creationLocked || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || disabled || creationLocked || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section><section *ngIf="detail"><button type="button" [disabled]="busy || disabled || creationLocked" (click)="detail = null">{{ 'close' | translate }}</button><h4>{{ detail.bankName }} · {{ detail.contractReference || '—' }}</h4><p>{{ 'workspaceBankTableVersion' | translate }} {{ detail.schedule.version }} · {{ detail.schedule.vehicleRegistration }} · {{ detail.schedule.recordedAt }}</p><p>{{ detail.schedule.reason }}</p><dl><div><dt>{{ 'workspaceBankTableAmount' | translate }}</dt><dd>{{ detail.schedule.totalScheduledAmount }} MAD</dd></div><div><dt>{{ 'workspaceBankActualPaid' | translate }}</dt><dd>{{ detail.repayment.totalPaidAmount }} MAD</dd></div><div><dt>{{ 'workspaceBankOutstanding' | translate }}</dt><dd>{{ detail.repayment.outstandingBankObligation }} MAD</dd></div></dl><dl *ngIf="detail.financingBasis"><div><dt>{{ 'workspaceBankPurchaseAmount' | translate }}</dt><dd>{{ detail.financingBasis.purchaseAmount }} MAD</dd></div><div><dt>{{ 'workspaceBankDownPaymentAmount' | translate }}</dt><dd>{{ detail.financingBasis.downPaymentAmount }} MAD</dd></div><div><dt>{{ 'workspaceBankFinancedAmount' | translate }}</dt><dd>{{ detail.financingBasis.financedAmount }} MAD</dd></div></dl><p *ngIf="detail.repayment.awaitingBankScheduleUpdate">{{ 'workspaceBankAwaitingTable' | translate }}</p><p *ngIf="detail.repayment.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }} · {{ detail.repayment.bankClosureReference }} · {{ detail.repayment.bankConfirmedAt }}</p><div class="table-scroll" role="region" [attr.aria-label]="'workspaceBankInstallments' | translate" tabindex="0"><table><caption>{{ 'workspaceBankInstallments' | translate }}</caption><thead><tr><th scope="col">#</th><th scope="col">{{ 'workspaceBankDueDate' | translate }}</th><th scope="col">MAD</th></tr></thead><tbody><tr *ngFor="let row of detail.schedule.installments"><th scope="row">{{ row.sequence }}</th><td>{{ row.dueDate }}</td><td>{{ row.amount }}</td></tr></tbody></table></div><app-workspace-bank-installment-status [financingId]="detail.id" [scope]="scope" [disabled]="busy || disabled || creationLocked" (refreshRequested)="open(detail.id)"></app-workspace-bank-installment-status><app-workspace-bank-payment-history [financingId]="detail.id" [scope]="scope" [disabled]="busy || disabled || creationLocked" (refreshRequested)="open(detail.id)"></app-workspace-bank-payment-history><app-workspace-bank-schedule-history [financingId]="detail.id" [vehicleId]="detail.vehicleId" [scope]="scope" [disabled]="busy || disabled || creationLocked"></app-workspace-bank-schedule-history><p *ngIf="!detail.schedule.installments.length">{{ 'workspaceBankZeroTable' | translate }}</p></section></details>`,
  styles: [`.financing{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}button{font:inherit;padding:10px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible,.table-scroll:focus-visible{outline:3px solid var(--clr-primary)}p,li,dd{overflow-wrap:anywhere}dl,nav{display:flex;gap:16px;flex-wrap:wrap}dd{margin:8px 0}.table-scroll{max-width:100%;overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:start;border-block-end:1px solid var(--clr-border)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceVehicleBankFinancingComponent implements OnChanges, OnDestroy {
  @Input() vehicleId: number | null = null;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  creationLocked = false;private created: any = null;
  rows: any[] = [];detail: any = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && (this.vehicleId === null || accountId(this.vehicleId)) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && (this.context.allows('report.financial_view') || this.context.allows('financing.schedule_manage')); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.creationLocked = false;this.created = null;this.lockedChange.emit(false); this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.detail = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0; }
  financingSaved(r: any): void { if (!this.eligible || !validBankFinancingIdentity(r, this.scope, this.vehicleId) || !validBankSchedule(r.schedule, r.id, true) || r.schedule.version !== 1) return;this.created = { id: r.id };this.load(1, r.id); }
  load(page = 1, reopenId: number | null = null): void {
    if (!this.eligible || this.busy || this.disabled || this.creationLocked || !accountId(page) || page > 999999) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.detail = null;
    let params = new HttpParams().set('page', page).set('limit', this.limit);if (this.vehicleId !== null) params = params.set('vehicleId', this.vehicleId);
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing`, { headers: this.context.headers(true), params }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!Array.isArray(r?.items) || r.items.length > this.limit || !r.items.every((x: any) => validBankFinancing(x, this.scope, this.vehicleId, false)) || new Set(r.items.map((x: any) => x.id)).size !== r.items.length || r.page !== page || r.limit !== this.limit || !Number.isSafeInteger(r.total) || r.total < r.items.length) { this.error = 'loadError';return; }
        this.rows = r.items.map((x: any) => visibleBankFinancing(x, false));this.page = page;this.total = r.total;this.loaded = true;if (reopenId !== null) this.open(reopenId);
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  refreshKnown(id: number): void { if (this.detail?.id === id || this.rows.some(x => x.id === id)) this.open(id); }
  open(id: number): void {
    if (!this.eligible || !this.loaded || this.busy || this.disabled || this.creationLocked || !(this.rows.some(r => r.id === id) || this.created?.id === id)) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.detail = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${id}`, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (r?.id !== id || !validBankFinancing(r, this.scope, this.vehicleId, true)) { this.error = 'loadError';return; }this.detail = visibleBankFinancing(r, true);this.rows = this.rows.map(x => x.id === id ? visibleBankFinancing(r, false) : x); },
      error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
}
