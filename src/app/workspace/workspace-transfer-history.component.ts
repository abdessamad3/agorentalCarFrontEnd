import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-transfer-history', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="history"><summary>{{ 'workspaceAgencyTransferHistory' | translate }}</summary><p>{{ 'workspaceTransferHistoryHelp' | translate }}</p><form (ngSubmit)="load()"><fieldset [disabled]="busy"><label>{{ 'workspaceFrom' | translate }}<input type="date" name="transferHistoryFrom" [(ngModel)]="dateFrom"></label><label>{{ 'workspaceTo' | translate }}<input type="date" name="transferHistoryTo" [(ngModel)]="dateTo"></label><button type="submit">{{ 'workspaceLoadTransfers' | translate }}</button></fieldset></form><small>{{ 'workspaceCompanyCalendar' | translate }} {{ calendarTimezone }}</small><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <div class="table" *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><table *ngIf="rows.length"><thead><tr><th>{{ 'date' | translate }}</th><th>{{ 'workspaceTransferSource' | translate }}</th><th>{{ 'workspaceTransferTarget' | translate }}</th><th>{{ 'workspaceTransferAmount' | translate }}</th><th>{{ 'workspaceActualBankFee' | translate }}</th><th>{{ 'notes' | translate }}</th></tr></thead><tbody><tr *ngFor="let row of rows"><td>{{ row.transferredAt }}</td><td>#{{ row.sourceAccountId }} · {{ agencyName(row.sourceAgencyId) }}</td><td>#{{ row.targetAccountId }} · {{ agencyName(row.targetAgencyId) }}</td><td>{{ row.amount }} MAD</td><td>{{ row.bankFeeAmount === undefined ? '—' : row.bankFeeAmount + ' MAD' }}<small *ngIf="row.sourceDebitAmount !== undefined">{{ 'workspaceSourceDebit' | translate }}: {{ row.sourceDebitAmount }} MAD</small></td><td>{{ row.reason }}<small>{{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</small></td></tr></tbody></table><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></div>
    <section *ngIf="canSeeExport"><small>{{ 'workspaceStatementExportHelp' | translate }}</small><nav><button type="button" [disabled]="busy || !canExport" (click)="exportFile('pdf')">PDF</button><button type="button" [disabled]="busy || !canExport" (click)="exportFile('excel')">Excel</button></nav></section>
  </details>`,
  styles: [`.history{padding:16px;border:1px solid var(--clr-border);border-radius:12px;margin-block:18px;background:var(--clr-bg-alt)}summary{cursor:pointer;font-weight:600;padding-block:8px}fieldset{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;border:0;padding:0;margin-block:16px}label{display:flex;flex-direction:column;gap:8px}input,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white)}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}small{display:block;color:var(--clr-text-4);margin-block:8px}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceTransferHistoryComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  rows: any[] = [];dateFrom = '';dateTo = '';calendarTimezone = '';loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private applied = '';private request = new Subscription();private readonly changes: Subscription;private urls = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view'); }
  get canSeeExport(): boolean { return this.eligible && this.context.allows('list.export'); }
  get canExport(): boolean { return this.canSeeExport && this.loaded && this.validDates && this.applied === this.filter; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  agencyName(id: number): string { return this.context.snapshot.agencies.find(a => a.id === id)?.nom ?? `#${id}`; }
  private get filter(): string { return JSON.stringify([this.dateFrom, this.dateTo]); }
  private day(v: string): boolean { if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(v) || Number(v.slice(0, 4)) > 9998) return false;const d = new Date(`${v}T00:00:00Z`);return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v; }
  private get validDates(): boolean { return (!this.dateFrom || this.day(this.dateFrom)) && (!this.dateTo || this.day(this.dateTo)) && (!this.dateFrom || !this.dateTo || this.dateFrom <= this.dateTo); }
  private params(): HttpParams { let p = new HttpParams();if (this.dateFrom) p = p.set('dateFrom', this.dateFrom);if (this.dateTo) p = p.set('dateTo', this.dateTo);return p; }
  private validRow(r: any): boolean {
    if (!accountId(r?.id) || r.companyId !== this.scope.companyId || !accountId(r.sourceAgencyId) || r.agencyId !== r.sourceAgencyId || !accountId(r.targetAgencyId) || ![r.sourceAgencyId, r.targetAgencyId].includes(this.scope.agencyId) || !accountId(r.sourceAccountId) || !accountId(r.targetAccountId) || r.sourceAccountId === r.targetAccountId || !accountId(r.outgoingEntryId) || !accountId(r.incomingEntryId) || r.outgoingEntryId === r.incomingEntryId || !accountMoney(r.amount) || r.amount === '0.00' || r.currency !== 'MAD' || !accountInstant(r.transferredAt) || !accountInstant(r.recordedAt) || !accountId(r.actorUserId) || typeof r.reason !== 'string' || !r.reason.trim() || r.reason.length > 1000 || r.confirmedActualTransfer !== true || r.newRentalIncome !== '0.00' || r.newCustomerPayment !== '0.00' || r.bankIntegration !== false) return false;
    if (r.sourceAgencyId !== this.scope.agencyId) return r.visibility === 'destination_transfer';
    const ids = [r.bankFeeExpenseId, r.bankFeePaymentId, r.bankFeeEntryId];return accountMoney(r.bankFeeAmount) && accountMoney(r.sourceDebitAmount) && (r.bankFeeAmount === '0.00' ? ids.every(i => i === null) && r.sourceDebitAmount === r.amount : ids.every(accountId) && ![r.outgoingEntryId, r.incomingEntryId].includes(r.bankFeeEntryId));
  }
  private visibleRow(r: any): any {
    const result = { id: r.id, sourceAgencyId: r.sourceAgencyId, targetAgencyId: r.targetAgencyId, sourceAccountId: r.sourceAccountId, targetAccountId: r.targetAccountId, amount: r.amount, currency: r.currency, transferredAt: r.transferredAt, recordedAt: r.recordedAt, actorUserId: r.actorUserId, reason: r.reason };
    return r.sourceAgencyId === this.scope.agencyId ? { ...result, bankFeeAmount: r.bankFeeAmount, sourceDebitAmount: r.sourceDebitAmount } : result;
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();for (const [url, timer] of this.urls) { clearTimeout(timer);URL.revokeObjectURL(url); }this.urls.clear();this.rows = [];this.dateFrom = '';this.dateTo = '';this.calendarTimezone = '';this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.applied = ''; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page)) return;if (!this.validDates) { this.error = 'workspaceStatementDateError';return; }
    const filter = this.filter;if (filter !== this.applied) page = 1;const from = this.dateFrom || null;const to = this.dateTo || null;const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.calendarTimezone = '';
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/transfers`, { headers: this.context.headers(true), params: this.params().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!Array.isArray(r?.data) || r.data.length > this.limit || !r.data.every((t: any) => this.validRow(t)) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length || (from || to) && (r.calendar?.dateFrom !== from || r.calendar?.dateTo !== to || typeof r.calendar?.timezone !== 'string' || !r.calendar.timezone.trim())) { this.error = 'loadError';return; }
        this.rows = r.data.map((t: any) => this.visibleRow(t));this.page = page;this.total = r.meta.total;this.applied = filter;this.calendarTimezone = from || to ? r.calendar.timezone : '';this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  exportFile(format: 'pdf' | 'excel'): void {
    if (!this.canExport || this.busy || !['pdf', 'excel'].includes(format)) return;const state = this.context.snapshot;const agency = this.scope.agencyId;this.busy = true;this.error = '';
    this.request.add(this.http.get(`${environment.apiUrl}/financial-accounts/transfers/export/${format}`, { headers: this.context.headers(true), params: this.params(), responseType: 'blob', observe: 'response' }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible || this.scope.agencyId !== agency) return;this.busy = false;const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.ms-excel';
        if (!r.body || r.body.size < 1 || r.body.size > 10 * 1024 * 1024 || r.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== mime) { this.error = 'loadError';return; }
        const url = URL.createObjectURL(r.body);const a = document.createElement('a');a.href = url;a.download = `agency-${agency}-transfers.${format === 'pdf' ? 'pdf' : 'xml'}`;a.click();const timer = setTimeout(() => { URL.revokeObjectURL(url);this.urls.delete(url); }, 30000);this.urls.set(url, timer);
      }, error: e => { this.busy = false;this.error = e.status === 413 ? 'workspaceNarrowStatement' : 'loadError'; },
    }));
  }
}
