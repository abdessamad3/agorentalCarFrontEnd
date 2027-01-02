import { Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId } from './workspace-account-data';
import { validBankFinancingIdentity, validBankSchedule, visibleBankFinancingIdentity, visibleBankSchedule } from './workspace-bank-financing-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-schedule-history', standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="history"><summary>{{ 'workspaceBankTableHistory' | translate }}</summary><p>{{ 'workspaceBankTableHistoryHelp' | translate }}</p><button type="button" [disabled]="busy || disabled" (click)="load()">{{ 'workspaceLoadBankTableHistory' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let r of rows"><button type="button" [disabled]="busy || disabled" (click)="open(r.version)">{{ 'workspaceBankTableVersion' | translate }} {{ r.version }}</button><p>{{ r.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ r.actorUserId }}</p><p>{{ r.reason }}</p><p>{{ r.vehicleRegistration }} · {{ r.installmentCount }} · {{ r.totalScheduledAmount }} MAD</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || disabled || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || disabled || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section><section *ngIf="detail"><button type="button" [disabled]="busy || disabled" (click)="detail = null">{{ 'close' | translate }}</button><h5>{{ 'workspaceBankHistoricalTable' | translate }} · {{ detail.schedule.version }}</h5><p>{{ detail.bankName }} · {{ detail.contractReference || '—' }} · {{ detail.schedule.vehicleRegistration }}</p><p>{{ detail.schedule.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ detail.schedule.actorUserId }}</p><p>{{ detail.schedule.reason }}</p><p>{{ 'workspaceBankTableAmount' | translate }} {{ detail.schedule.totalScheduledAmount }} MAD</p><div class="table-scroll" role="region" [attr.aria-label]="'workspaceBankHistoricalTable' | translate" tabindex="0"><table><caption>{{ 'workspaceBankInstallments' | translate }}</caption><thead><tr><th scope="col">#</th><th scope="col">{{ 'workspaceBankDueDate' | translate }}</th><th scope="col">MAD</th></tr></thead><tbody><tr *ngFor="let r of detail.schedule.installments"><th scope="row">{{ r.sequence }}</th><td>{{ r.dueDate }}</td><td>{{ r.amount }}</td></tr></tbody></table></div><p *ngIf="detail.schedule.zeroObligationConfirmation">{{ 'workspaceBankZeroReference' | translate }} {{ detail.schedule.zeroObligationConfirmation.bankReference }} · {{ detail.schedule.zeroObligationConfirmation.confirmedAt }}</p><p *ngIf="!detail.schedule.installments.length">{{ 'workspaceBankZeroTable' | translate }}</p></section></details>`,
  styles: [`.history{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer}summary{min-height:44px;align-content:center}button{font:inherit;padding:10px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible,.table-scroll:focus-visible{outline:3px solid var(--clr-primary)}p,li{overflow-wrap:anywhere}nav{display:flex;gap:12px;flex-wrap:wrap}.table-scroll{max-width:100%;overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:start;border-block-end:1px solid var(--clr-border)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankScheduleHistoryComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) financingId!: number;
  @Input({ required: true }) vehicleId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() disabled = false;
  rows: any[] = [];detail: any = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && accountId(this.financingId) && accountId(this.vehicleId) && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('vehicle.view') && (this.context.allows('report.financial_view') || this.context.allows('financing.schedule_manage')); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private get base(): string { return `${environment.apiUrl}/workspaces/vehicle-financing/${this.financingId}/schedule-history`; }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId'] || c['financingId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.detail = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0; }
  load(page = 1): void {
    if (!this.eligible || this.busy || this.disabled || !accountId(page) || page > 999999) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.detail = null;
    this.request.add(this.http.get<any>(this.base, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (r?.financingId !== this.financingId || !Array.isArray(r.items) || r.items.length > this.limit || !r.items.every((x: any, i: number) => validBankSchedule(x, this.financingId, false) && (i === 0 || x.version < r.items[i - 1].version)) || new Set(r.items.map((x: any) => x.id)).size !== r.items.length || r.page !== page || r.limit !== this.limit || !Number.isSafeInteger(r.total) || r.total < r.items.length) { this.error = 'loadError';return; }
        this.rows = r.items.map((x: any) => visibleBankSchedule(x, false));this.page = page;this.total = r.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  open(version: number): void {
    if (!this.eligible || !this.loaded || this.busy || this.disabled || !accountId(version) || !this.rows.some(r => r.version === version)) return;
    const state = this.context.snapshot;this.busy = true;this.error = '';this.detail = null;
    this.request.add(this.http.get<any>(`${this.base}/${version}`, { headers: this.context.headers(true) }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (r?.id !== this.financingId || !validBankFinancingIdentity(r, this.scope, this.vehicleId) || !validBankSchedule(r.schedule, this.financingId, true) || r.schedule.version !== version) { this.error = 'loadError';return; }
        this.detail = { ...visibleBankFinancingIdentity(r), schedule: visibleBankSchedule(r.schedule, true) };
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
}
