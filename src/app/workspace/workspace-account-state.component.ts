import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, validFinancialAccount } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-account-state', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<section *ngIf="eligible" class="state"><h4>{{ 'workspaceAccountState' | translate }}</h4><p>{{ 'workspaceStateHelp' | translate }}</p><button type="button" [disabled]="busy" (click)="loadHistory()">{{ 'workspaceLoadStateHistory' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <ng-container *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows"><strong>{{ (row.action === 'archive' ? 'workspaceAccountArchived' : 'workspaceAccountReactivated') | translate }}</strong><p>{{ row.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p>{{ row.reason }}</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="loadHistory(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="loadHistory(page + 1)">{{ 'next' | translate }}</button></nav></ng-container>
    <section *ngIf="pendingCommand"><p>{{ 'workspaceStateUncertain' | translate }}</p><p>{{ (pendingCommand.action === 'archive' ? 'workspaceArchiveAccount' : 'workspaceReactivateAccount') | translate }}</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetryState' | translate }}</button></section>
    <form *ngIf="canManage && !pendingCommand" (ngSubmit)="record()"><p *ngIf="account.recordedBalance !== '0.00'">{{ 'workspaceStateRequiresZero' | translate }}</p><p *ngIf="needsReload">{{ 'workspaceStateReload' | translate }}</p><label>{{ 'workspaceStateReason' | translate }}<textarea name="accountStateReason" [(ngModel)]="reason" required maxlength="1000" [disabled]="busy"></textarea></label><button type="submit" [disabled]="busy || !canChange">{{ (action === 'archive' ? 'workspaceArchiveAccount' : 'workspaceReactivateAccount') | translate }}</button></form>
  </section>`,
  styles: [`.state{padding:16px;border:1px solid var(--clr-border);border-radius:10px;margin-block:18px;background:var(--clr-white)}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}button,textarea{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text)}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}textarea{min-height:80px;resize:vertical}button:focus-visible,textarea:focus-visible{outline:3px solid var(--clr-primary)}ol{padding-inline-start:24px}li{padding-block:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceAccountStateComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) account!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  rows: any[] = [];loaded = false;busy = false;error = '';reason = '';page = 1;total = 0;readonly limit = 20;pendingCommand: any = null;needsReload = false;
  private version: number | null = null;private status = '';private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view') && validFinancialAccount(this.account, this.scope) && !this.account.shared; }
  get action(): 'archive' | 'reactivate' { return this.account?.status === 'archived' ? 'reactivate' : 'archive'; }
  get canManage(): boolean { return this.eligible && this.context.allows('financial.account_manage_state') && this.loaded && this.version === this.account.version && this.status === this.account.status; }
  get canChange(): boolean { return this.canManage && !this.pendingCommand && !this.needsReload && this.account.recordedBalance === '0.00' && this.reason.trim().length > 0 && this.reason.trim().length <= 1000; }
  get canRetry(): boolean { return this.eligible && this.context.allows('financial.account_manage_state') && !!this.pendingCommand && this.pendingCommand.body.expectedVersion === this.account.version; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private validProof(r: any): boolean { return accountId(r?.id) && r.accountId === this.account.id && r.companyId === this.scope.companyId && r.agencyId === this.scope.agencyId && ['archive', 'reactivate'].includes(r.action) && r.status === (r.action === 'archive' ? 'archived' : 'active') && accountId(r.sourceVersion) && r.requestVersion === r.sourceVersion + 1 && accountInstant(r.recordedAt) && accountId(r.actorUserId) && typeof r.reason === 'string' && r.reason.trim().length > 0 && r.reason.length <= 1000 && r.recordedBalanceAtChange === '0.00' && r.newCashMovement === '0.00'; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.loaded = false;this.busy = false;this.error = '';this.reason = '';this.page = 1;this.total = 0;this.pendingCommand = null;this.version = null;this.status = '';this.needsReload = false; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  loadHistory(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.version = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/state-history`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;const a = r?.account;
        if (a?.id !== this.account.id || a.companyId !== this.scope.companyId || a.agencyId !== this.scope.agencyId || a.shared !== false || a.scope !== 'agency' || a.currency !== 'MAD' || !accountId(a.version) || !['active', 'archived'].includes(a.status) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((p: any) => this.validProof(p) && p.requestVersion <= a.version) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }
        if (a.version !== this.account.version || a.status !== this.account.status) { this.changed.emit();return; }
        this.rows = r.data;this.version = a.version;this.status = a.status;this.page = page;this.total = r.meta.total;this.loaded = true;this.needsReload = false;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.canChange || this.busy) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericUpdateFailed';return; }
    this.pendingCommand = Object.freeze({ action: this.action, body: Object.freeze({ expectedVersion: this.version, requestKey: globalThis.crypto.randomUUID(), reason: this.reason.trim() }) });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private send(): void {
    const command = this.pendingCommand;const state = this.context.snapshot;this.busy = true;this.error = '';this.version = null;
    this.request.add(this.http.post<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/${command.action}`, command.body, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.validProof(r) || r.action !== command.action || r.sourceVersion !== command.body.expectedVersion || r.reason !== command.body.reason) { this.needsReload = true;this.error = 'workspaceStateUncertain';return; }
        this.pendingCommand = null;this.loaded = false;this.changed.emit();
      }, error: e => { this.busy = false;
        if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.needsReload = true;this.loaded = false;this.error = typeof e?.error?.message === 'string' ? e.error.message : 'workspaceStateReload'; }
        else this.error = 'workspaceStateUncertain';
      },
    }));
  }
}
