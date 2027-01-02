import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { visibleBankRepayment } from './workspace-bank-financing-data';
import { validBankInstallmentProjection, visibleBankInstallment, visibleHistoricalBankInstallment } from './workspace-bank-installment-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-installment-status', standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="installments"><summary>{{ 'workspaceBankInstallmentStatus' | translate }}</summary><p>{{ 'workspaceBankInstallmentStatusHelp' | translate }}</p><button type="button" [disabled]="busy || disabled" (click)="load()">{{ 'workspaceLoadBankInstallmentStatus' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded && currentRepayment"><p>{{ 'workspaceBankTableVersion' | translate }} {{ scheduleVersion }} · {{ calendar.asOfDate }} · {{ calendar.timezone }}</p><p>{{ 'workspaceBankActualPaid' | translate }} {{ currentRepayment.totalPaidAmount }} MAD · {{ 'workspaceBankOutstanding' | translate }} {{ currentRepayment.outstandingBankObligation }} MAD</p><p *ngIf="currentRepayment.awaitingBankScheduleUpdate">{{ 'workspaceBankAwaitingTable' | translate }}</p><p *ngIf="currentRepayment.financingClosed">{{ 'workspaceBankConfirmedClosed' | translate }} · {{ currentRepayment.bankClosureReference }} · {{ currentRepayment.bankConfirmedAt }}</p><button type="button" [disabled]="busy || disabled" (click)="refreshFinancing()">{{ 'workspaceRefreshCurrentBankTable' | translate }}</button><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><div *ngIf="rows.length" class="table-scroll" role="region" [attr.aria-label]="'workspaceBankInstallmentStatus' | translate" tabindex="0"><table><caption>{{ 'workspaceBankInstallmentStatus' | translate }}</caption><thead><tr><th scope="col">#</th><th scope="col">{{ 'workspaceBankDueDate' | translate }}</th><th scope="col">{{ 'workspaceBankRowCurrentTableAmount' | translate }}</th><th scope="col">{{ 'workspaceBankRowAllocatedPaid' | translate }}</th><th scope="col">{{ 'workspaceBankRowRemaining' | translate }}</th><th scope="col">{{ 'workspaceStatus' | translate }}</th></tr></thead><tbody><tr *ngFor="let r of rows"><th scope="row">{{ r.sequence }}<details><summary>{{ 'workspaceBankOriginalLine' | translate }}</summary><p>{{ 'workspaceBankTableVersion' | translate }} {{ r.origin.scheduleVersion }} · #{{ r.origin.sequence }} · {{ r.originalBankAmount }} MAD</p></details></th><td>{{ r.dueDate }}</td><td>{{ r.bankRemainingAtCheckpoint }} MAD</td><td>{{ r.paidAmount }} MAD</td><td>{{ r.remainingAmount }} MAD</td><td>{{ ('workspaceBankInstallmentState_' + r.status) | translate }}<p *ngIf="r.overdue" class="overdue">{{ 'workspaceExpenseOverdue' | translate }}</p></td></tr></tbody></table></div><details *ngIf="historical.length"><summary>{{ 'workspaceBankHistoricalLines' | translate }} ({{ historical.length }})</summary><p>{{ 'workspaceBankHistoricalLinesHelp' | translate }}</p><ol><li *ngFor="let r of historicalRows"><p>{{ 'workspaceBankTableVersion' | translate }} {{ r.origin.scheduleVersion }} · #{{ r.origin.sequence }} · {{ r.originalDueDate }}</p><p>{{ 'workspaceBankOriginalLine' | translate }} {{ r.originalBankAmount }} MAD · {{ 'workspaceBankRowAllocatedPaid' | translate }} {{ r.paidAmount }} MAD</p></li></ol><nav *ngIf="historical.length > historyLimit"><button type="button" [disabled]="busy || disabled || historyPage <= 1" (click)="historyPageTo(historyPage - 1)">{{ 'previous' | translate }}</button><span>{{ historyPage }} / {{ historyPages }}</span><button type="button" [disabled]="busy || disabled || historyPage >= historyPages" (click)="historyPageTo(historyPage + 1)">{{ 'next' | translate }}</button></nav></details></section></details>`,
  styles: [`.installments{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}button{font:inherit;padding:10px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible,.table-scroll:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}nav{display:flex;gap:12px;flex-wrap:wrap}.table-scroll{max-width:100%;overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:start;vertical-align:top;border-block-end:1px solid var(--clr-border)}.overdue,[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankInstallmentStatusComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) financingId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  @Output() refreshRequested = new EventEmitter<void>();
  rows: any[] = [];historical: any[] = [];currentRepayment: any = null;calendar: any = null;scheduleVersion: number | null = null;loaded = false;busy = false;error = '';historyPage = 1;readonly historyLimit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.financingId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && ['report.financial_view', 'financing.schedule_manage', 'financing.payment_record'].some(p => this.context.allows(p)); }
  get historyPages(): number { return Math.max(1, Math.ceil(this.historical.length / this.historyLimit)); }
  get historicalRows(): any[] { return this.historical.slice((this.historyPage - 1) * this.historyLimit, this.historyPage * this.historyLimit); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['financingId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private resetRead(): void { this.rows = [];this.historical = [];this.currentRepayment = null;this.calendar = null;this.scheduleVersion = null;this.loaded = false;this.historyPage = 1; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.resetRead();this.busy = false;this.error = ''; }
  load(): void {
    if (!this.eligible || this.busy || this.disabled) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.resetRead();
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${this.financingId}/installments`, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!validBankInstallmentProjection(r, this.financingId)) { this.error = 'loadError';return; }
        this.rows = r.items.map((x: any) => visibleBankInstallment(x));this.historical = r.historicalInstallments.map((x: any) => visibleHistoricalBankInstallment(x));this.currentRepayment = visibleBankRepayment(r.currentRepayment);this.calendar = { timezone: r.calendar.timezone, asOfDate: r.calendar.asOfDate };this.scheduleVersion = r.scheduleVersion;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  historyPageTo(page: number): void { if (this.eligible && this.loaded && !this.busy && !this.disabled && accountId(page) && page <= this.historyPages) this.historyPage = page; }
  refreshFinancing(): void { if (this.eligible && this.loaded && !this.busy && !this.disabled) this.refreshRequested.emit(); }
}
