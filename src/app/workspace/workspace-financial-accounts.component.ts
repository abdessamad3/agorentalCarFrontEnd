import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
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
const signedMoney = (v: unknown): v is string => typeof v === 'string' && /^-?\d{1,8}\.\d{2}$/.test(v);
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
@Component({
  selector: 'app-workspace-financial-accounts', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<section *ngIf="authorized" class="accounts"><h2>{{ 'workspaceFinancialAccounts' | translate }}</h2><p>{{ 'workspaceAccountHelp' | translate }}</p><form class="filters" (ngSubmit)="load()"><label>{{ 'search' | translate }}<input name="accountSearch" type="search" [(ngModel)]="search" maxlength="100"></label><label>{{ 'workspaceAccountKind' | translate }}<select name="accountKind" [(ngModel)]="kind"><option value="">{{ 'all' | translate }}</option><option value="cash">{{ 'workspaceCashAccount' | translate }}</option><option value="bank">{{ 'workspaceBankAccount' | translate }}</option></select></label><label>{{ 'workspaceStatus' | translate }}<select name="accountStatus" [(ngModel)]="status"><option value="active">{{ 'active' | translate }}</option><option value="archived">{{ 'workspaceAccountArchived' | translate }}</option><option value="all">{{ 'all' | translate }}</option></select></label><button type="submit" [disabled]="busy">{{ 'search' | translate }}</button></form>
    <button *ngIf="canOpen && !creating && !pendingCommand" type="button" [disabled]="busy || needsRefresh" (click)="openCreation()">{{ 'workspaceOpenAccount' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><p *ngIf="needsRefresh">{{ 'workspaceAccountRefresh' | translate }}</p>
    <div class="table" *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><table *ngIf="rows.length"><thead><tr><th>{{ 'name' | translate }}</th><th>{{ 'workspaceAccountKind' | translate }}</th><th>{{ 'workspaceStatus' | translate }}</th><th>{{ 'workspaceRecordedBalance' | translate }}</th></tr></thead><tbody><tr *ngFor="let row of rows"><td>{{ row.name }}<small *ngIf="row.shared">{{ 'workspaceSharedBankChannel' | translate }}</small></td><td>{{ (row.kind === 'cash' ? 'workspaceCashAccount' : 'workspaceBankAccount') | translate }}</td><td>{{ (row.status === 'active' ? 'active' : 'workspaceAccountArchived') | translate }}</td><td>{{ balance(row) === null ? '—' : balance(row) }} {{ balance(row) === null ? '' : row.currency }}</td></tr></tbody></table><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></div>
    <section *ngIf="pendingCommand" class="pending"><p>{{ 'workspaceOpeningUncertain' | translate }}</p><p>{{ pendingCommand.name }} · {{ pendingCommand.openingAmount }} MAD</p><button type="button" [disabled]="busy || !canOpen" (click)="retryOpening()">{{ 'workspaceRetryOpening' | translate }}</button></section>
    <form *ngIf="creating && canOpen && !pendingCommand" (ngSubmit)="recordAccount()"><h3>{{ 'workspaceOpenAccount' | translate }}</h3><p>{{ 'workspaceOpeningHelp' | translate }}</p><fieldset [disabled]="busy"><label>{{ 'name' | translate }}<input name="newAccountName" [(ngModel)]="name" required maxlength="100"></label><label>{{ 'workspaceAccountKind' | translate }}<select name="newAccountKind" [(ngModel)]="newKind"><option value="cash">{{ 'workspaceCashAccount' | translate }}</option><option value="bank">{{ 'workspaceBankAccount' | translate }}</option></select></label><label>{{ 'workspaceOpeningFunds' | translate }} (MAD)<input name="openingFunds" type="text" inputmode="decimal" [(ngModel)]="openingAmount" required maxlength="12"></label><label>{{ 'workspaceOpeningTime' | translate }}<input name="openingTime" type="datetime-local" [(ngModel)]="openedAt" required></label><button type="button" (click)="useNow()">{{ 'workspaceUseNow' | translate }}</button><small>{{ 'workspaceDeviceTime' | translate }}: {{ deviceTimezone }}</small><label>{{ 'workspaceOpeningReason' | translate }}<textarea name="openingReason" [(ngModel)]="reason" required maxlength="1000"></textarea></label><div class="actions"><button type="button" (click)="cancelCreation()">{{ 'cancel' | translate }}</button><button type="submit" [disabled]="!validForm">{{ 'workspaceOpenAccount' | translate }}</button></div></fieldset></form>
  </section>`,
  styles: [`.accounts{padding:20px;margin-block:20px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}.filters{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;margin-block:20px}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}input,select,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid var(--clr-primary)}fieldset{border:0;padding:0;margin:0}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:12px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}small{display:block;color:var(--clr-text-4);margin-block:8px}nav,.actions{display:flex;gap:12px;align-items:center;margin-block:12px}.actions{justify-content:flex-end}.pending{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:14px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceFinancialAccountsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  rows: any[] = [];loaded = false;busy = false;error = '';search = '';kind = '';status = 'active';page = 1;total = 0;readonly limit = 20;
  creating = false;name = '';newKind = 'cash';openingAmount = '';openedAt = '';reason = '';pendingCommand: any = null;needsRefresh = false;
  readonly deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  private filter = '';private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get authorized(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view'); }
  get canOpen(): boolean { return this.authorized && this.context.allows('financial.account_open'); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  get validForm(): boolean { return this.canOpen && this.creating && !this.pendingCommand && !this.needsRefresh && this.name.trim().length > 0 && this.name.trim().length <= 100 && ['cash', 'bank'].includes(this.newKind) && this.normalizedAmount() !== null && !!this.openingInstant() && this.reason.trim().length > 0 && this.reason.trim().length <= 1000; }
  balance(row: any): string | null { return !row.shared && row.balanceVisible !== false && signedMoney(row.recordedBalance) ? row.recordedBalance : null; }
  private normalizedAmount(): string | null { const p = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(this.openingAmount).trim());return p ? `${p[1].replace(/^0+(?=\d)/, '')}.${(p[2] ?? '').padEnd(2, '0')}` : null; }
  private openingInstant(): string | null {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(this.openedAt)) return null;const d = new Date(this.openedAt);if (!Number.isFinite(d.getTime()) || d.getTime() > Date.now()) return null;
    const pad = (v: number) => String(v).padStart(2, '0');if (`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` !== this.openedAt) return null;return d.toISOString().replace('.000Z', 'Z');
  }
  useNow(): void { if (!this.canOpen || this.busy || this.pendingCommand) return;const d = new Date();const pad = (v: number) => String(v).padStart(2, '0');this.openedAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  openCreation(): void { if (!this.canOpen || this.busy || this.pendingCommand || this.needsRefresh) return;this.resetForm();this.creating = true; }
  cancelCreation(): void { if (this.busy || this.pendingCommand) return;this.resetForm(); }
  private resetForm(): void { this.creating = false;this.name = '';this.newKind = 'cash';this.openingAmount = '';this.openedAt = '';this.reason = ''; }
  private validAccount(a: any): boolean {
    if (!positive(a?.id) || a.companyId !== this.scope.companyId || a.agencyId !== this.scope.agencyId || typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100 || !['cash', 'bank'].includes(a.kind) || a.currency !== 'MAD' || !['active', 'archived'].includes(a.status) || !positive(a.version) || typeof a.shared !== 'boolean') return false;
    return a.shared ? a.kind === 'bank' && a.scope === 'agency_movements' && positive(a.sharedBankId) && a.balanceVisible === false && a.movementScope === 'selected_agency' : a.scope === 'agency' && money(a.openingAmount) && instant(a.openedAt) && instant(a.createdAt) && positive(a.actorUserId) && signedMoney(a.recordedBalance) && Number.isSafeInteger(a.entryCount) && a.entryCount >= 1;
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.loaded = false;this.busy = false;this.error = '';this.search = '';this.kind = '';this.status = 'active';this.page = 1;this.total = 0;this.filter = '';this.pendingCommand = null;this.needsRefresh = false;this.resetForm(); }
  ngOnChanges(): void { this.clear();if (this.authorized) this.load(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(page = 1): void {
    if (!this.authorized || this.busy || !positive(page) || !['', 'cash', 'bank'].includes(this.kind) || !['active', 'archived', 'all'].includes(this.status) || this.search.trim().length > 100) return;
    const filter = JSON.stringify([this.search.trim(), this.kind, this.status]);if (filter !== this.filter) page = 1;this.filter = filter;
    this.busy = true;this.error = '';this.loaded = false;this.rows = [];const state = this.context.snapshot;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit).set('search', this.search.trim()).set('kind', this.kind).set('status', this.status) }).subscribe({
      next: data => { if (state !== this.context.snapshot || !this.authorized) return;this.busy = false;
        if (!Array.isArray(data?.data) || data.data.length > this.limit || !data.data.every((a: any) => this.validAccount(a)) || data.meta?.page !== page || data.meta?.limit !== this.limit || !Number.isSafeInteger(data.meta.total) || data.meta.total < data.data.length) { this.error = 'loadError';return; }
        this.rows = data.data.map((a: any) => a.shared ? { id: a.id, companyId: a.companyId, agencyId: a.agencyId, name: a.name, kind: 'bank', currency: 'MAD', scope: 'agency_movements', shared: true, sharedBankId: a.sharedBankId, status: a.status, version: a.version, balanceVisible: false, movementScope: 'selected_agency' } : a);this.page = page;this.total = data.meta.total;this.loaded = true;this.needsRefresh = false;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  recordAccount(): void {
    if (!this.validForm || this.busy) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }
    this.pendingCommand = Object.freeze({ requestKey: globalThis.crypto.randomUUID(), name: this.name.trim(), kind: this.newKind, openingAmount: this.normalizedAmount(), openedAt: this.openingInstant(), reason: this.reason.trim() });this.send();
  }
  retryOpening(): void { if (!this.canOpen || this.busy || !this.pendingCommand) return;this.send(); }
  private send(): void {
    const payload = this.pendingCommand;const state = this.context.snapshot;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/financial-accounts`, payload, { headers: this.context.headers(true) }).subscribe({
      next: account => { if (state !== this.context.snapshot || !this.canOpen) return;this.busy = false;
        if (!this.validAccount(account) || account.shared || account.name !== payload.name || account.kind !== payload.kind || account.openingAmount !== payload.openingAmount || Date.parse(account.openedAt) !== Date.parse(payload.openedAt)) { this.needsRefresh = true;this.error = 'workspaceOpeningUncertain';return; }
        this.pendingCommand = null;this.needsRefresh = false;this.resetForm();this.load();
      }, error: error => { this.busy = false;
        if (error.status >= 400 && error.status < 500) { this.pendingCommand = null;this.needsRefresh = true;this.error = typeof error?.error?.message === 'string' ? error.error.message : 'workspaceAccountRefresh'; }
        else this.error = 'workspaceOpeningUncertain';
      },
    }));
  }
}
