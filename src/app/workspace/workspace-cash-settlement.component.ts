import { WorkspaceLinkedCashCorrectionComponent } from './workspace-linked-cash-correction.component';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney, accountSignedMoney, validFinancialAccount } from './workspace-account-data';
import { cashIndex, validCashReview } from './workspace-cash-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-cash-settlement', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspaceLinkedCashCorrectionComponent],
  template: `<details *ngIf="eligible" class="settlements"><summary>{{ 'workspaceCashSettlement' | translate }}</summary><p>{{ 'workspaceCashSettlementHelp' | translate }}</p><nav><button type="button" [disabled]="busy" (click)="load()">{{ 'workspaceLoadSettlements' | translate }}</button><button *ngIf="canRequest" type="button" [disabled]="busy || !!pendingCommand" (click)="prepare()">{{ 'workspacePrepareSettlement' | translate }}</button></nav><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <form *ngIf="sourceReview && canRequest && !pendingCommand" (ngSubmit)="requestSettlement()"><p>{{ 'workspaceExpectedCash' | translate }}: {{ sourceReview.expectedAmount }} MAD · {{ 'workspaceCountedCash' | translate }}: {{ sourceReview.countedAmount }} MAD</p><p>{{ 'workspaceCashDifference' | translate }}: {{ sourceReview.differenceAmount }} MAD</p><label>{{ 'workspaceSettlementRequestReason' | translate }}<textarea name="settlementRequestReason" [(ngModel)]="requestReason" maxlength="1000" [disabled]="busy" required></textarea></label><label class="confirm"><input type="checkbox" name="settlementRecordsReviewed" [(ngModel)]="requestConfirmed" [disabled]="busy">{{ 'workspaceConfirmResidualRequest' | translate }}</label><button type="submit" [disabled]="busy || !canSubmitRequest">{{ 'workspaceRequestSettlement' | translate }}</button></form>
    <section *ngIf="pendingCommand"><p>{{ 'workspaceSettlementUncertain' | translate }}</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetrySettlement' | translate }}</button></section>
    <section *ngIf="loaded"><form (ngSubmit)="load()"><label>{{ 'workspaceStatus' | translate }}<select name="settlementStatus" [(ngModel)]="status" [disabled]="busy"><option value="all">{{ 'all' | translate }}</option><option value="pending_approval">{{ 'workspaceSettlementPending' | translate }}</option><option value="approved">{{ 'workspaceSettlementApproved' | translate }}</option><option value="rejected">{{ 'workspaceSettlementRejected' | translate }}</option></select></label><button type="submit" [disabled]="busy">{{ 'search' | translate }}</button></form><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows"><strong>{{ stateLabel(row.status) | translate }}</strong><p>#{{ row.request.id }} · {{ row.request.amount }} MAD · {{ row.request.recordedAt }}</p><p>{{ row.request.reason }}</p><button type="button" [disabled]="busy" (click)="open(row.request.id)">{{ 'viewDetails' | translate }}</button></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section>
    <section *ngIf="selected"><h5>{{ stateLabel(selected.status) | translate }} #{{ selected.request.id }}</h5><p>{{ 'workspaceOriginalSettlement' | translate }}: {{ selected.request.amount }} MAD</p><p>{{ selected.request.reason }}</p><p *ngIf="selected.requiresFreshReview">{{ 'workspaceSettlementFreshCount' | translate }}</p><ng-container *ngIf="selected.decision"><p>{{ selected.decision.reason }} · {{ selected.decision.recordedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ selected.decision.actorUserId }}</p><p *ngIf="selected.status === 'approved'">{{ 'workspaceBalanceAtApproval' | translate }}: {{ selected.decision.balanceBefore }} → {{ selected.decision.balanceAfter }} MAD</p><p *ngIf="selected.status === 'approved'">{{ 'workspaceRemainingSettlement' | translate }}: {{ selected.remainingAmount }} MAD</p></ng-container><form *ngIf="canDecide && !pendingCommand" (ngSubmit)="$event.preventDefault()"><label>{{ 'workspaceSettlementDecisionReason' | translate }}<textarea name="settlementDecisionReason" [(ngModel)]="decisionReason" maxlength="1000" [disabled]="busy" required></textarea></label><label class="confirm" *ngIf="selected.canApprove"><input type="checkbox" name="residualAdjustmentConfirmed" [(ngModel)]="decisionConfirmed" [disabled]="busy">{{ 'workspaceConfirmResidualApproval' | translate }}</label><nav><button *ngIf="selected.canApprove" type="button" [disabled]="busy || !decisionReason.trim() || !decisionConfirmed" (click)="decide('approve')">{{ 'workspaceApproveSettlement' | translate }}</button><button *ngIf="selected.canReject" type="button" [disabled]="busy || !decisionReason.trim()" (click)="decide('reject')">{{ 'workspaceRejectSettlement' | translate }}</button></nav></form></section>
  <app-workspace-linked-cash-correction *ngIf="selected?.status === 'approved'" [account]="account" [settlement]="selected" [scope]="scope" (changed)="changed.emit()"></app-workspace-linked-cash-correction></details>`,
  styles: [`.settlements{padding:16px;border:1px solid var(--clr-border);border-radius:10px;margin-block:18px;background:var(--clr-white)}summary{cursor:pointer;font-weight:600;padding-block:8px}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}.confirm{flex-direction:row;align-items:flex-start}input,select,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}ol{padding-inline-start:24px}li{padding-block:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceCashSettlementComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) account!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  rows: any[] = [];sourceReview: any = null;selected: any = null;status = 'all';loaded = false;busy = false;error = '';requestReason = '';requestConfirmed = false;decisionReason = '';decisionConfirmed = false;page = 1;total = 0;readonly limit = 20;pendingCommand: any = null;
  private request = new Subscription();private readonly changes: Subscription;private filter = 'all';
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view') && validFinancialAccount(this.account, this.scope) && this.account.kind === 'cash' && !this.account.shared; }
  get canRequest(): boolean { return this.eligible && this.account.status === 'active' && this.context.allows('financial.cash_settlement_request'); }
  get canSubmitRequest(): boolean { return this.canRequest && !!this.sourceReview && !this.pendingCommand && this.requestConfirmed === true && this.requestReason.trim().length > 0 && this.requestReason.trim().length <= 1000; }
  get canDecide(): boolean { return this.eligible && this.context.allows('financial.cash_settlement_decide') && this.selected?.status === 'pending_approval' && (this.selected.canApprove === true || this.selected.canReject === true); }
  get canRetry(): boolean { return this.eligible && !!this.pendingCommand && this.context.allows(this.pendingCommand.kind === 'request' ? 'financial.cash_settlement_request' : 'financial.cash_settlement_decide'); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  stateLabel(status: string): string { return status === 'pending_approval' ? 'workspaceSettlementPending' : status === 'approved' ? 'workspaceSettlementApproved' : 'workspaceSettlementRejected'; }
  private validState(s: any): boolean {
    const r = s?.request;const d = s?.decision;
    if (!accountId(r?.id) || r.accountId !== this.account.id || r.companyId !== this.scope.companyId || r.agencyId !== this.scope.agencyId || !accountId(r.reviewId) || !accountId(r.actorUserId) || !accountId(r.reviewVersion) || !accountId(r.cutoffEntryId) || !accountSignedMoney(r.amount) || ['0.00', '-0.00'].includes(r.amount) || typeof r.reason !== 'string' || !r.reason.trim() || r.reason.length > 1000 || !accountInstant(r.recordedAt) || !['pending_approval', 'approved', 'rejected'].includes(s.status) || typeof s.canApprove !== 'boolean' || typeof s.canReject !== 'boolean' || typeof s.requiresFreshReview !== 'boolean' || !cashIndex(s.correctionVersion) || !accountSignedMoney(s.remainingAmount) || !Array.isArray(s.linkedCorrections)) return false;
    if (s.status === 'pending_approval') return s.version === 1 && d === null && s.newCashMovement === '0.00' && s.remainingAmount === '0.00';
    if (s.version !== 2 || !accountId(d?.id) || d.settlementId !== r.id || !accountId(d.actorUserId) || d.sourceVersion !== 1 || d.requestVersion !== 2 || d.outcome !== (s.status === 'approved' ? 'approve' : 'reject') || typeof d.reason !== 'string' || !d.reason.trim() || d.reason.length > 1000 || !accountInstant(d.recordedAt)) return false;
    return s.status === 'approved' ? accountId(d.ledgerEntryId) && accountSignedMoney(d.balanceBefore) && accountMoney(d.balanceAfter) && s.newCashMovement === r.amount : d.ledgerEntryId == null && d.balanceBefore == null && d.balanceAfter == null && s.newCashMovement === '0.00' && s.remainingAmount === '0.00';
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.sourceReview = null;this.selected = null;this.status = 'all';this.loaded = false;this.busy = false;this.error = '';this.requestReason = '';this.requestConfirmed = false;this.decisionReason = '';this.decisionConfirmed = false;this.page = 1;this.total = 0;this.pendingCommand = null;this.filter = 'all'; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page) || !['all', 'pending_approval', 'approved', 'rejected'].includes(this.status)) return;if (this.status !== this.filter) page = 1;this.filter = this.status;const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.selected = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-settlements`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit).set('status', this.status) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (r?.accountId !== this.account.id || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((s: any) => this.validState(s)) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }this.rows = r.data;this.page = page;this.total = r.meta.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  prepare(): void {
    if (!this.canRequest || this.busy || this.pendingCommand) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.sourceReview = null;this.requestConfirmed = false;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-review-preview`, { headers: this.context.headers(true) }).subscribe({
      next: p => { if (state !== this.context.snapshot || !this.eligible) return;
        if (p?.accountId !== this.account.id || !accountId(p.reviewVersion) || !accountId(p.previousReviewId) || !accountId(p.expectedEntryId) || !accountSignedMoney(p.expectedAmount)) { this.busy = false;this.error = 'workspaceSettlementFreshCount';return; }
        this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-reviews/${p.previousReviewId}`, { headers: this.context.headers(true), params: new HttpParams().set('page', 1).set('limit', 1) }).subscribe({
          next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;const review = r?.review;
            if (!validCashReview(review, this.account.id, this.scope) || review.id !== p.previousReviewId || review.reviewVersion !== p.reviewVersion || review.cutoffEntryId !== p.expectedEntryId || review.expectedAmount !== p.expectedAmount || !accountSignedMoney(review.differenceAmount) || ['0.00', '-0.00'].includes(review.differenceAmount)) { this.error = 'workspaceSettlementFreshCount';return; }this.sourceReview = review;
          }, error: () => { this.busy = false;this.error = 'loadError'; },
        }));
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  open(id: number): void {
    if (!this.eligible || this.busy || this.pendingCommand || !this.rows.some(r => r.request.id === id)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.selected = null;this.decisionReason = '';this.decisionConfirmed = false;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-settlements/${id}`, { headers: this.context.headers(true) }).subscribe({
      next: s => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!this.validState(s) || s.request.id !== id) { this.error = 'loadError';return; }this.selected = s; },error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  requestSettlement(): void {
    if (!this.canSubmitRequest || this.busy) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericCreateFailed';return; }const r = this.sourceReview;
    this.pendingCommand = Object.freeze({ kind: 'request', amount: r.differenceAmount, body: Object.freeze({ reviewId: r.id, expectedReviewVersion: r.reviewVersion, expectedEntryId: r.cutoffEntryId, requestKey: globalThis.crypto.randomUUID(), reason: this.requestReason.trim() }) });this.send();
  }
  decide(kind: 'approve' | 'reject'): void {
    if (!this.canDecide || this.busy || this.pendingCommand || !this.decisionReason.trim() || this.decisionReason.trim().length > 1000 || !['approve', 'reject'].includes(kind)) return;
    if (kind === 'approve' && (!this.selected.canApprove || this.selected.requiresFreshReview || this.account.status !== 'active' || !this.decisionConfirmed) || kind === 'reject' && !this.selected.canReject) return;
    if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericUpdateFailed';return; }const s = this.selected;const body: any = { expectedVersion: s.version, requestKey: globalThis.crypto.randomUUID(), reason: this.decisionReason.trim() };
    if (kind === 'approve') Object.assign(body, { expectedReviewVersion: s.request.reviewVersion, expectedEntryId: s.request.cutoffEntryId, confirmedResidualAdjustment: true });
    this.pendingCommand = Object.freeze({ kind, original: Object.freeze({ ...s.request }), body: Object.freeze(body) });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private send(): void {
    const c = this.pendingCommand;const b = c.body;const suffix = c.kind === 'request' ? '' : `/${c.original.id}/${c.kind}`;const state = this.context.snapshot;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/cash-settlements${suffix}`, b, { headers: this.context.headers(true) }).subscribe({
      next: s => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        const matches = c.kind === 'request' ? s?.request?.reviewId === b.reviewId && s.request.reviewVersion === b.expectedReviewVersion && s.request.cutoffEntryId === b.expectedEntryId && s.request.reason === b.reason && s.request.amount === c.amount : s?.request && Object.keys(c.original).every(k => s.request[k] === c.original[k]) && s.status === (c.kind === 'approve' ? 'approved' : 'rejected') && s.decision?.reason === b.reason && s.decision?.sourceVersion === b.expectedVersion;
        if (!this.validState(s) || !matches) { this.error = 'workspaceSettlementUncertain';return; }this.pendingCommand = null;this.sourceReview = null;this.selected = null;this.changed.emit();
      },error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.sourceReview = null;this.selected = null;this.error = typeof e?.error?.message === 'string' ? e.error.message : 'workspaceSettlementReload'; }else this.error = 'workspaceSettlementUncertain'; },
    }));
  }
}
