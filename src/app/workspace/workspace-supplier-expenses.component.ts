import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { expenseFilterDay, expenseTotalMoney, expenseZone, validWorkspaceExpense, visibleWorkspaceExpense } from './workspace-expense-data';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-workspace-supplier-expenses', standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="supplier-expenses"><summary>{{ 'workspaceSupplierExpenses' | translate }}</summary><p>{{ 'workspaceSupplierExpensesHelp' | translate }}</p><form (ngSubmit)="applyFilters()"><fieldset [disabled]="busy || disabled"><label>{{ 'search' | translate }}<input name="supplierExpenseSearch" type="search" maxlength="255" [(ngModel)]="search"></label><label>{{ 'workspaceExpenseCategory' | translate }}<input name="supplierExpenseCategory" maxlength="50" [(ngModel)]="category"></label><label>{{ 'workspaceStatus' | translate }}<select name="supplierExpenseStatus" [(ngModel)]="status"><option value="all">{{ 'all' | translate }}</option><option value="unpaid">{{ 'workspaceExpenseStatus_unpaid' | translate }}</option><option value="partial">{{ 'workspaceExpenseStatus_partial' | translate }}</option><option value="paid">{{ 'workspaceExpenseStatus_paid' | translate }}</option></select></label><label>{{ 'workspaceExpenseDateFrom' | translate }}<input name="supplierExpenseFrom" type="date" [(ngModel)]="dateFrom"></label><label>{{ 'workspaceExpenseDateTo' | translate }}<input name="supplierExpenseTo" type="date" [(ngModel)]="dateTo"></label><button type="submit">{{ 'workspaceLoadSupplierExpenses' | translate }}</button></fieldset></form><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded && totals"><p>{{ 'workspaceExpenseTotalsAllPages' | translate }} · {{ timezone }}</p><p *ngIf="supplierArchived">{{ 'workspaceSupplierArchived' | translate }}</p><dl><div><dt>{{ 'workspaceExpenseGross' | translate }}</dt><dd>{{ totals.expenseAmount }} MAD</dd></div><div><dt>{{ 'workspaceExpensePaid' | translate }}</dt><dd>{{ totals.paidAmount }} MAD</dd></div><div><dt>{{ 'workspaceExpenseOutstanding' | translate }}</dt><dd>{{ totals.outstandingAmount }} MAD</dd></div><div><dt>{{ 'workspaceExpenseOperatingCost' | translate }}</dt><dd>{{ totals.operatingCost }} MAD</dd></div></dl><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of rows"><button type="button" [disabled]="busy || disabled || selectionDisabled" (click)="selectExpense(r.expenseId)">#{{ r.expenseId }} · {{ r.category }}</button><p>{{ r.incurredAt }} · {{ r.description }}</p><p *ngIf="r.supplierName">{{ r.supplierName }}</p><p>{{ ('workspaceExpenseStatus_' + r.paymentStatus) | translate }} · {{ 'workspaceExpenseGross' | translate }} {{ r.amount }} MAD · {{ 'workspaceExpensePaid' | translate }} {{ r.paidAmount }} MAD · {{ 'workspaceExpenseOutstanding' | translate }} {{ r.outstandingAmount }} MAD</p><p *ngIf="r.overdue">{{ 'workspaceExpenseOverdue' | translate }} · {{ r.dueDate }}</p><p *ngIf="r.archived">{{ 'workspaceArchivedExpenseHistory' | translate }}</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || disabled || page <= 1" (click)="loadPage(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || disabled || page >= pages" (click)="loadPage(page + 1)">{{ 'next' | translate }}</button></nav></section></details>`,
  styles: [`.supplier-expenses{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}fieldset{display:flex;gap:12px;align-items:end;flex-wrap:wrap;border:0;padding:0}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}input,select,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{min-height:44px}button:disabled{opacity:.5}button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}dl,nav{display:flex;gap:16px;flex-wrap:wrap}dd{margin:8px 0}p,li{overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceSupplierExpensesComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input({ required: true }) supplierId!: number;
  @Input() disabled = false;
  @Input() selectionDisabled = false;
  @Output() expenseSelected = new EventEmitter<any>();
  rows: any[] = [];totals: any = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;timezone = '';supplierArchived = false;
  search = '';category = '';status = 'all';dateFrom = '';dateTo = '';
  private applied: any = null;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.supplierId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view'); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['supplierId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.totals = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.timezone = '';this.supplierArchived = false;this.search = '';this.category = '';this.status = 'all';this.dateFrom = '';this.dateTo = '';this.applied = null; }
  applyFilters(): void {
    if (!this.eligible || this.busy || this.disabled) return;
    const q = { supplierId: this.supplierId, vehicleId: null, search: this.search.trim(), category: this.category.trim() || null, paymentStatus: this.status, dateFrom: this.dateFrom || null, dateTo: this.dateTo || null };
    if (q.search.length > 255 || (q.category?.length ?? 0) > 50 || !['all', 'unpaid', 'partial', 'paid'].includes(q.paymentStatus) || q.dateFrom !== null && !expenseFilterDay(q.dateFrom) || q.dateTo !== null && !expenseFilterDay(q.dateTo) || q.dateFrom && q.dateTo && q.dateFrom > q.dateTo) { this.error = 'workspaceExpenseFilterInvalid';return; }
    this.applied = Object.freeze(q);this.loadPage(1);
  }
  loadPage(page = 1): void {
    if (!this.eligible || this.busy || this.disabled || !this.applied || !accountId(page)) return;
    const state = this.context.snapshot;const q = this.applied;
    let params = new HttpParams().set('page', page).set('limit', this.limit).set('status', q.paymentStatus);
    for (const k of ['search', 'category', 'dateFrom', 'dateTo']) if (q[k]) params = params.set(k, q[k]);
    this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.totals = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/expenses/suppliers/${this.supplierId}`, { headers: this.context.headers(true), params }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        const f = r?.supplier;
        if (f?.id !== this.supplierId || f.agencyId !== this.scope.agencyId || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 255 || !accountId(f.version) || !accountId(f.stateVersion) || !['active', 'archived'].includes(f.status) || f.archived !== (f.status === 'archived') || r.liabilityType !== 'supplier_expense' || !r.filters || !Object.keys(q).every(k => r.filters[k] === q[k]) || !expenseZone(r.filters.timezone) || !r.totals || !['expenseAmount', 'paidAmount', 'outstandingAmount', 'operatingCost'].every(k => expenseTotalMoney(r.totals[k])) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((x: any) => validWorkspaceExpense(x, this.scope) && x.source === 'registered_expense' && x.supplierId === this.supplierId) || new Set(r.data.map((x: any) => x.expenseId)).size !== r.data.length || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }
        this.rows = r.data.map((x: any) => visibleWorkspaceExpense(x, this.context.allows('vehicle.view')));
        this.totals = { expenseAmount: r.totals.expenseAmount, paidAmount: r.totals.paidAmount, outstandingAmount: r.totals.outstandingAmount, operatingCost: r.totals.operatingCost };
        this.timezone = r.filters.timezone;this.supplierArchived = f.archived;this.page = page;this.total = r.meta.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  selectExpense(id: number): void {
    if (!this.eligible || !this.loaded || this.busy || this.disabled || this.selectionDisabled) return;
    const row = this.rows.find(x => x.expenseId === id);if (row) this.expenseSelected.emit(visibleWorkspaceExpense(row, this.context.allows('vehicle.view')));
  }
}
