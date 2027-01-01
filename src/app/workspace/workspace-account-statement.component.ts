import { WorkspaceCashCorrectionHistoryComponent } from './workspace-cash-correction-history.component';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { WorkspaceCashSettlementComponent } from './workspace-cash-settlement.component';
import { WorkspaceCashReviewComponent } from './workspace-cash-review.component';
import { WorkspaceOpeningCorrectionComponent } from './workspace-opening-correction.component';
import { WorkspaceAccountTransferComponent } from './workspace-account-transfer.component';
import { WorkspaceAccountStateComponent } from './workspace-account-state.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMovementLabel, accountSignedMoney, validFinancialAccount, visibleFinancialAccount } from './workspace-account-data';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-workspace-account-statement', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspaceCashCorrectionHistoryComponent, WorkspaceAccountStateComponent, WorkspaceAccountTransferComponent, WorkspaceOpeningCorrectionComponent, WorkspaceCashReviewComponent, WorkspaceCashSettlementComponent],
  template: `<section *ngIf="eligible" class="statement"><h3>{{ 'workspaceAccountStatement' | translate }} #{{ selectedId }}</h3><p *ngIf="account">{{ account.name }} · {{ (account.kind === 'cash' ? 'workspaceCashAccount' : 'workspaceBankAccount') | translate }}</p><p *ngIf="account?.shared">{{ 'workspaceSharedBankChannel' | translate }}</p><p *ngIf="balance !== null">{{ 'workspaceCurrentRecordedBalance' | translate }}: {{ balance }} MAD</p><p>{{ 'workspaceStatementHelp' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p>
    <form *ngIf="account" (ngSubmit)="loadEntries()"><fieldset [disabled]="busy"><label>{{ 'workspaceFrom' | translate }}<input type="date" name="statementFrom" [(ngModel)]="dateFrom"></label><label>{{ 'workspaceTo' | translate }}<input type="date" name="statementTo" [(ngModel)]="dateTo"></label><button type="submit">{{ 'search' | translate }}</button></fieldset></form><small>{{ 'workspaceCompanyCalendar' | translate }} {{ calendarTimezone }}</small>
    <div class="table" *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><table *ngIf="rows.length"><thead><tr><th>{{ 'workspaceMovementKind' | translate }}</th><th>{{ 'date' | translate }}</th><th>{{ 'workspaceSignedAmount' | translate }}</th><th>{{ 'workspaceRecordedBy' | translate }}</th><th>{{ 'notes' | translate }}</th></tr></thead><tbody><tr *ngFor="let row of rows"><td>{{ kindLabel(row.kind) | translate }}</td><td>{{ row.occurredAt }}</td><td>{{ row.amount }} MAD</td><td>#{{ row.actorUserId }}</td><td>{{ row.reason }}</td></tr></tbody></table><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="loadEntries(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="loadEntries(page + 1)">{{ 'next' | translate }}</button></nav></div>
    <app-workspace-cash-settlement *ngIf="account" [account]="account" [scope]="scope" (changed)="accountChanged.emit()"></app-workspace-cash-settlement>
    <app-workspace-cash-correction-history *ngIf="account" [account]="account" [scope]="scope"></app-workspace-cash-correction-history>
    <app-workspace-cash-review *ngIf="account" [account]="account" [scope]="scope" (changed)="accountChanged.emit()"></app-workspace-cash-review>
    <app-workspace-opening-correction *ngIf="account" [account]="account" [scope]="scope" (changed)="accountChanged.emit()"></app-workspace-opening-correction>
    <app-workspace-account-transfer *ngIf="account" [source]="account" [scope]="scope" (changed)="accountChanged.emit()"></app-workspace-account-transfer>
    <app-workspace-account-state *ngIf="account" [account]="account" [scope]="scope" (changed)="accountChanged.emit()"></app-workspace-account-state>
    <section *ngIf="context.allows('list.export') && account"><small>{{ 'workspaceStatementExportHelp' | translate }}</small><nav><button type="button" [disabled]="busy || !canExport" (click)="exportFile('pdf')">PDF</button><button type="button" [disabled]="busy || !canExport" (click)="exportFile('excel')">Excel</button></nav></section>
  </section>`,
  styles: [`.statement{padding:18px;margin-block:20px;border:1px solid var(--clr-border);border-radius:12px;background:var(--clr-bg-alt)}fieldset{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;border:0;padding:0;margin-block:16px}label{display:flex;flex-direction:column;gap:8px}input,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white)}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible{outline:3px solid var(--clr-primary)}small{display:block;color:var(--clr-text-4);margin-block:10px}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceAccountStatementComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) selectedId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() accountChanged = new EventEmitter<void>();
  account: any = null;rows: any[] = [];dateFrom = '';dateTo = '';calendarTimezone = '';loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private applied = '';private request = new Subscription();private readonly changes: Subscription;private urls = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private http: HttpClient, public context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && accountId(this.selectedId) && this.context.allows('report.financial_view'); }
  get balance(): string | null { return this.account && !this.account.shared && this.account.balanceVisible !== false && accountSignedMoney(this.account.recordedBalance) ? this.account.recordedBalance : null; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  get canExport(): boolean { return this.eligible && !!this.account && this.loaded && this.context.allows('list.export') && this.validDates && this.applied === this.filter; }
  private get filter(): string { return JSON.stringify([this.dateFrom, this.dateTo]); }
  private validDay(value: string): boolean { if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) > 9998) return false;const date = new Date(`${value}T00:00:00Z`);return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; }
  private get validDates(): boolean { return (!this.dateFrom || this.validDay(this.dateFrom)) && (!this.dateTo || this.validDay(this.dateTo)) && (!this.dateFrom || !this.dateTo || this.dateFrom <= this.dateTo); }
  private params(): HttpParams { let p = new HttpParams();if (this.dateFrom) p = p.set('dateFrom', this.dateFrom);if (this.dateTo) p = p.set('dateTo', this.dateTo);return p; }
  kindLabel(kind: string): string { return accountMovementLabel(kind); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();for (const [url, timer] of this.urls) { clearTimeout(timer);URL.revokeObjectURL(url); }this.urls.clear();this.account = null;this.rows = [];this.dateFrom = '';this.dateTo = '';this.calendarTimezone = '';this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.applied = ''; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();if (!this.eligible) return;const state = this.context.snapshot;this.busy = true;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.selectedId}`, { headers: this.context.headers(true) }).subscribe({
      next: a => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (a?.id !== this.selectedId || !validFinancialAccount(a, this.scope)) { this.error = 'loadError';return; }this.account = visibleFinancialAccount(a);this.loadEntries(); },
      error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  loadEntries(page = 1): void {
    if (!this.eligible || !this.account || this.account.id !== this.selectedId || this.busy || !accountId(page)) return;
    if (!this.validDates) { this.error = 'workspaceStatementDateError';return; }
    const filter = this.filter;if (filter !== this.applied) page = 1;const from = this.dateFrom || null;const to = this.dateTo || null;const state = this.context.snapshot;
    this.busy = true;this.loaded = false;this.rows = [];this.error = '';this.calendarTimezone = '';
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.selectedId}/entries`, { headers: this.context.headers(true), params: this.params().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        const rowOk = (e: any) => accountId(e?.id) && e.accountId === this.selectedId && e.agencyId === this.scope.agencyId && typeof e.kind === 'string' && e.kind.length > 0 && e.kind.length <= 30 && accountSignedMoney(e.amount) && accountInstant(e.occurredAt) && accountInstant(e.recordedAt) && accountId(e.actorUserId) && typeof e.reason === 'string' && e.reason.trim().length > 0 && e.reason.length <= 1000 && (!this.account.shared || !['opening_balance', 'opening_correction'].includes(e.kind));
        if (r?.accountId !== this.selectedId || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every(rowOk) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length || (from || to) && (r.calendar?.dateFrom !== from || r.calendar?.dateTo !== to || typeof r.calendar?.timezone !== 'string' || !r.calendar.timezone.trim())) { this.error = 'loadError';return; }
        this.rows = r.data;this.page = page;this.total = r.meta.total;this.applied = filter;this.calendarTimezone = from || to ? r.calendar.timezone : '';this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  exportFile(format: 'pdf' | 'excel'): void {
    if (!this.canExport || this.busy || !['pdf', 'excel'].includes(format)) return;const state = this.context.snapshot;const id = this.selectedId;this.busy = true;this.error = '';
    this.request.add(this.http.get(`${environment.apiUrl}/financial-accounts/${id}/entries/export/${format}`, { headers: this.context.headers(true), params: this.params(), responseType: 'blob', observe: 'response' }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible || id !== this.selectedId) return;this.busy = false;const expected = format === 'pdf' ? 'application/pdf' : 'application/vnd.ms-excel';
        if (!r.body || r.body.size < 1 || r.body.size > 10 * 1024 * 1024 || r.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== expected) { this.error = 'loadError';return; }
        const url = URL.createObjectURL(r.body);const a = document.createElement('a');a.href = url;a.download = `account-${id}-entries.${format === 'pdf' ? 'pdf' : 'xml'}`;a.click();const timer = setTimeout(() => { URL.revokeObjectURL(url);this.urls.delete(url); }, 30000);this.urls.set(url, timer);
      }, error: e => { this.busy = false;this.error = e.status === 413 ? 'workspaceNarrowStatement' : 'loadError'; },
    }));
  }
}
