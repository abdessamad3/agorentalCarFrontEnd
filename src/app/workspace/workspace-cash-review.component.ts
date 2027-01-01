import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney, accountMovementLabel, accountSignedMoney, validFinancialAccount } from './workspace-account-data';
import { environment } from '../../environments/environment';
const index = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const difference = (v: unknown): v is string => typeof v === 'string' && /^-?\d{1,9}\.\d{2}$/.test(v);
@Component({
  selector: 'app-workspace-cash-review', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="cash"><summary>{{ 'workspaceCashCount' | translate }}</summary><p>{{ 'workspaceCashCountHelp' | translate }}</p><nav><button type="button" [disabled]="busy || !!pendingCommand" (click)="preview()">{{ 'workspacePrepareCashCount' | translate }}</button><button type="button" [disabled]="busy" (click)="loadHistory()">{{ 'workspaceCashCountHistory' | translate }}</button></nav><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <section *ngIf="basis"><p>{{ 'workspaceExpectedCash' | translate }}: {{ basis.expectedAmount }} MAD</p><p>{{ 'workspaceCountedMovements' | translate }}: {{ basis.movementCount }}</p><form *ngIf="canRecord && !pendingCommand" (ngSubmit)="record()"><fieldset [disabled]="busy"><label>{{ 'workspaceCountedCash' | translate }} (MAD)<input name="countedCash" type="text" inputmode="decimal" [(ngModel)]="countedAmount" required maxlength="12"></label><label>{{ 'workspaceCashDifferenceReason' | translate }}<textarea name="cashReviewReason" [(ngModel)]="reason" maxlength="1000"></textarea></label><label class="confirm"><input type="checkbox" name="physicalCountConfirmed" [(ngModel)]="confirmed">{{ 'workspaceConfirmPhysicalCount' | translate }}</label><small>{{ 'workspaceCashCountNow' | translate }}</small><button type="submit" [disabled]="!validForm">{{ 'workspaceRecordCashCount' | translate }}</button></fieldset></form></section>
    <section *ngIf="pendingCommand"><p>{{ 'workspaceCashReviewUncertain' | translate }}</p><p>{{ pendingCommand.body.countedAmount }} MAD</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetryCashReview' | translate }}</button></section>
    <section *ngIf="historyLoaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows"><strong>{{ (row.status === 'matched' ? 'workspaceCashMatched' : 'workspaceCashDifferenceFound') | translate }}</strong><p>{{ 'workspaceExpectedCash' | translate }}: {{ row.expectedAmount }} MAD · {{ 'workspaceCountedCash' | translate }}: {{ row.countedAmount }} MAD</p><p>{{ 'workspaceCashDifference' | translate }}: {{ row.differenceAmount }} MAD</p><p>{{ row.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p *ngIf="row.reason">{{ row.reason }}</p><button type="button" [disabled]="busy" (click)="openReview(row.id)">{{ 'workspaceReviewMovements' | translate }}</button></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="loadHistory(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="loadHistory(page + 1)">{{ 'next' | translate }}</button></nav></section>
    <section *ngIf="detail"><h5>{{ 'workspaceReviewMovements' | translate }} #{{ detail.id }}</h5><p *ngIf="!entries.length">{{ 'noDataAvailable' | translate }}</p><div class="table"><table *ngIf="entries.length"><thead><tr><th>{{ 'workspaceMovementKind' | translate }}</th><th>{{ 'workspaceLedgerRecordedTime' | translate }}</th><th>{{ 'workspaceSignedAmount' | translate }}</th><th>{{ 'notes' | translate }}</th></tr></thead><tbody><tr *ngFor="let entry of entries"><td>{{ movementLabel(entry.kind) | translate }}</td><td>{{ entry.occurred_at }}</td><td>{{ entry.amount }} MAD</td><td>{{ entry.reason }}</td></tr></tbody></table></div><nav *ngIf="detailTotal > limit"><button type="button" [disabled]="busy || detailPage <= 1" (click)="openReview(detail.id, detailPage - 1)">{{ 'previous' | translate }}</button><span>{{ detailPage }} / {{ detailPages }}</span><button type="button" [disabled]="busy || detailPage >= detailPages" (click)="openReview(detail.id, detailPage + 1)">{{ 'next' | translate }}</button></nav></section>
  </details>`,
  styles: [`.cash{padding:16px;border:1px solid var(--clr-border);border-radius:10px;margin-block:18px;background:var(--clr-white)}summary{cursor:pointer;font-weight:600;padding-block:8px}fieldset{border:0;padding:0;margin:0}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}.confirm{flex-direction:row;align-items:flex-start}input,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}small{display:block;color:var(--clr-text-4);margin-block:8px}ol{padding-inline-start:24px}li{padding-block:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-block:12px}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:10px;border-block-end:1px solid var(--clr-border)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceCashReviewComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) account!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  basis: any = null;rows: any[] = [];detail: any = null;entries: any[] = [];countedAmount = '';reason = '';confirmed = false;busy = false;error = '';historyLoaded = false;page = 1;total = 0;detailPage = 1;detailTotal = 0;readonly limit = 20;pendingCommand: any = null;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view') && validFinancialAccount(this.account, this.scope) && this.account.kind === 'cash' && !this.account.shared; }
  get canRecord(): boolean { return this.eligible && !!this.basis && this.basis.accountId === this.account.id && this.account.status === 'active' && this.basis.canRecord === true && this.context.allows('financial.cash_review_record'); }
  get canRetry(): boolean { return this.eligible && this.context.allows('financial.cash_review_record') && !!this.pendingCommand; }
  get validForm(): boolean { const amount = this.amount();return this.canRecord && !this.pendingCommand && amount !== null && this.reason.trim().length <= 1000 && (amount === this.basis.expectedAmount || this.reason.trim().length > 0) && this.confirmed === true; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  get detailPages(): number { return Math.max(1, Math.ceil(this.detailTotal / this.limit)); }
  movementLabel(kind: string): string { return accountMovementLabel(kind); }
  private amount(): string | null { const p = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(this.countedAmount).trim());return p ? `${p[1].replace(/^0+(?=\d)/, '')}.${(p[2] ?? '').padEnd(2, '0')}` : null; }
  private proof(r: any): boolean { return accountId(r?.id) && r.accountId === this.account.id && r.companyId === this.scope.companyId && r.agencyId === this.scope.agencyId && accountId(r.actorUserId) && index(r.sourceVersion) && r.reviewVersion === r.sourceVersion + 1 && (r.previousReviewId === null || accountId(r.previousReviewId)) && index(r.previousEntryId) && index(r.cutoffEntryId) && r.cutoffEntryId >= r.previousEntryId && index(r.entryCount) && accountSignedMoney(r.expectedAmount) && accountMoney(r.countedAmount) && difference(r.differenceAmount) && r.differenceAmount !== '-0.00' && (r.expectedAmount === r.countedAmount) === (r.differenceAmount === '0.00') && r.status === (r.differenceAmount === '0.00' ? 'matched' : 'difference_found') && (r.reason === null || typeof r.reason === 'string' && r.reason.trim().length > 0 && r.reason.length <= 1000) && (r.status === 'matched' || r.reason !== null) && accountInstant(r.recordedAt) && r.newCashMovement === '0.00'; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.basis = null;this.rows = [];this.detail = null;this.entries = [];this.countedAmount = '';this.reason = '';this.confirmed = false;this.busy = false;this.error = '';this.historyLoaded = false;this.page = 1;this.total = 0;this.detailPage = 1;this.detailTotal = 0;this.pendingCommand = null; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  preview(): void {
    if (!this.eligible || this.busy || this.pendingCommand) return;const state = this.context.snapshot;this.basis = null;this.countedAmount = '';this.confirmed = false;this.busy = true;this.error = '';
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-review-preview`, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (r?.accountId !== this.account.id || !index(r.reviewVersion) || !index(r.expectedEntryId) || !(r.previousReviewId === null || accountId(r.previousReviewId)) || !index(r.previousEntryId) || r.previousEntryId > r.expectedEntryId || !index(r.movementCount) || !accountSignedMoney(r.expectedAmount) || typeof r.canRecord !== 'boolean') { this.error = 'loadError';return; }this.basis = r;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  loadHistory(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.historyLoaded = false;this.rows = [];this.detail = null;this.entries = [];
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-reviews`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (r?.accountId !== this.account.id || !index(r.reviewVersion) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((p: any) => this.proof(p) && p.reviewVersion <= r.reviewVersion) || r.meta?.page !== page || r.meta?.limit !== this.limit || r.meta.total !== r.reviewVersion || r.meta.total < r.data.length) { this.error = 'loadError';return; }if (this.basis && r.reviewVersion !== this.basis.reviewVersion) { this.basis = null;this.confirmed = false; }this.rows = r.data;this.page = page;this.total = r.meta.total;this.historyLoaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  openReview(id: number, page = 1): void {
    if (!this.eligible || this.busy || !accountId(page) || !this.rows.some(r => r.id === id)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.detail = null;this.entries = [];
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-reviews/${id}`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;const p = r?.review;
        if (!this.proof(p) || p.id !== id || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((e: any) => accountId(e?.id) && e.id > p.previousEntryId && e.id <= p.cutoffEntryId && typeof e.kind === 'string' && e.kind.length > 0 && e.kind.length <= 30 && accountSignedMoney(e.amount) && typeof e.occurred_at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(e.occurred_at) && accountId(e.actor_user_id) && typeof e.reason === 'string' && e.reason.trim().length > 0 && e.reason.length <= 1000) || r.meta?.page !== page || r.meta?.limit !== this.limit || r.meta.total !== p.entryCount || r.meta.total < r.data.length) { this.error = 'loadError';return; }this.detail = p;this.entries = r.data;this.detailPage = page;this.detailTotal = r.meta.total;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.validForm || this.busy) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }
    this.pendingCommand = Object.freeze({ expectedAmount: this.basis.expectedAmount, previousReviewId: this.basis.previousReviewId, previousEntryId: this.basis.previousEntryId, movementCount: this.basis.movementCount, body: Object.freeze({ expectedReviewVersion: this.basis.reviewVersion, expectedEntryId: this.basis.expectedEntryId, countedAmount: this.amount(), requestKey: globalThis.crypto.randomUUID(), reason: this.reason.trim() || null }) });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private send(): void {
    const command = this.pendingCommand;const p = command.body;const state = this.context.snapshot;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-reviews`, p, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.proof(r) || r.sourceVersion !== p.expectedReviewVersion || r.cutoffEntryId !== p.expectedEntryId || r.countedAmount !== p.countedAmount || r.expectedAmount !== command.expectedAmount || r.previousReviewId !== command.previousReviewId || r.previousEntryId !== command.previousEntryId || r.entryCount !== command.movementCount || r.reason !== p.reason) { this.error = 'workspaceCashReviewUncertain';return; }this.pendingCommand = null;this.basis = null;this.changed.emit();
      }, error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.basis = null;this.confirmed = false;this.error = typeof e?.error?.message === 'string' ? e.error.message : 'workspaceCashReviewReload'; }else this.error = 'workspaceCashReviewUncertain'; },
    }));
  }
}
