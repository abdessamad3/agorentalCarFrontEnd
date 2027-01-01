import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant, accountMoney, accountSignedMoney, validFinancialAccount } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-opening-correction', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="correction"><summary>{{ 'workspaceOpeningCorrection' | translate }}</summary><p>{{ 'workspaceOpeningCorrectionHelp' | translate }}</p><button type="button" [disabled]="busy" (click)="loadHistory()">{{ 'workspaceLoadOpeningHistory' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <ng-container *ngIf="review"><dl><div><dt>{{ 'workspaceOriginalOpening' | translate }}</dt><dd>{{ review.openingAmount }} MAD</dd></div><div><dt>{{ 'workspaceEffectiveOpening' | translate }}</dt><dd>{{ review.currentOpeningAmount }} MAD</dd></div><div><dt>{{ 'workspaceReviewedBalance' | translate }}</dt><dd>{{ review.recordedBalance }} MAD</dd></div></dl><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows"><p>{{ row.oldAmount }} → {{ row.newAmount }} MAD · {{ 'workspaceOpeningAdjustment' | translate }}: {{ row.adjustmentAmount }} MAD</p><p>{{ row.correctedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p>{{ row.reason }}</p></li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="loadHistory(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="loadHistory(page + 1)">{{ 'next' | translate }}</button></nav></ng-container>
    <section *ngIf="pendingCommand"><p>{{ 'workspaceCorrectionUncertain' | translate }}</p><p>{{ pendingCommand.oldAmount }} → {{ pendingCommand.body.newAmount }} MAD</p><button type="button" [disabled]="busy || !canRetry" (click)="retry()">{{ 'workspaceRetryCorrection' | translate }}</button></section>
    <form *ngIf="canCorrect && !pendingCommand" (ngSubmit)="record()"><fieldset [disabled]="busy"><label>{{ 'workspaceNewOpening' | translate }} (MAD)<input type="text" inputmode="decimal" name="correctedOpening" [(ngModel)]="newAmount" maxlength="12" required></label><label>{{ 'workspaceCorrectionTime' | translate }}<input type="datetime-local" name="openingCorrectedAt" [(ngModel)]="correctedAt" required></label><button type="button" (click)="useNow()">{{ 'workspaceUseNow' | translate }}</button><small>{{ 'workspaceDeviceTime' | translate }}: {{ deviceTimezone }}</small><label>{{ 'workspaceCorrectionReason' | translate }}<textarea name="openingCorrectionReason" [(ngModel)]="reason" maxlength="1000" required></textarea></label><label class="confirm"><input type="checkbox" name="openingCorrectionConfirmed" [(ngModel)]="confirmed">{{ 'workspaceConfirmOpeningCorrection' | translate }}</label><button type="submit" [disabled]="!validForm">{{ 'workspaceRecordOpeningCorrection' | translate }}</button></fieldset></form>
  </details>`,
  styles: [`.correction{padding:16px;border:1px solid var(--clr-border);border-radius:10px;margin-block:18px;background:var(--clr-white)}summary{cursor:pointer;font-weight:600;padding-block:8px}fieldset{border:0;padding:0;margin:0}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}.confirm{flex-direction:row;align-items:flex-start}input,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}small{display:block;color:var(--clr-text-4);margin-block:8px}dl{display:flex;flex-wrap:wrap;gap:20px}dd{margin:6px 0}ol{padding-inline-start:24px}li{padding-block:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}nav{display:flex;gap:12px;align-items:center;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceOpeningCorrectionComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) account!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  review: any = null;rows: any[] = [];newAmount = '';correctedAt = '';reason = '';confirmed = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;pendingCommand: any = null;
  readonly deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && this.context.allows('report.financial_view') && validFinancialAccount(this.account, this.scope) && !this.account.shared; }
  get canCorrect(): boolean { return this.eligible && this.context.allows('financial.account_correct_opening') && !!this.review && this.review.id === this.account.id && this.review.status === 'active' && this.review.version === this.account.version && this.account.status === 'active'; }
  get canRetry(): boolean { return this.eligible && this.context.allows('financial.account_correct_opening') && !!this.pendingCommand; }
  get validForm(): boolean { const amount = this.amount();return this.canCorrect && !this.pendingCommand && amount !== null && amount !== this.review.currentOpeningAmount && !!this.correctionInstant() && this.reason.trim().length > 0 && this.reason.trim().length <= 1000 && this.confirmed === true; }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private amount(): string | null { const p = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(String(this.newAmount).trim());return p ? `${p[1].replace(/^0+(?=\d)/, '')}.${(p[2] ?? '').padEnd(2, '0')}` : null; }
  private correctionInstant(): string | null { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(this.correctedAt)) return null;const d = new Date(this.correctedAt);if (!Number.isFinite(d.getTime()) || d.getTime() > Date.now() || d.getTime() < Date.parse(this.review?.openedAt)) return null;const pad = (v: number) => String(v).padStart(2, '0');if (`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` !== this.correctedAt) return null;return d.toISOString().replace('.000Z', 'Z'); }
  useNow(): void { if (!this.canCorrect || this.busy || this.pendingCommand) return;const d = new Date();const pad = (v: number) => String(v).padStart(2, '0');this.correctedAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  private proof(r: any): boolean { return accountId(r?.id) && r.accountId === this.account.id && r.companyId === this.scope.companyId && r.agencyId === this.scope.agencyId && accountId(r.ledgerEntryId) && accountId(r.actorUserId) && accountId(r.sourceVersion) && r.requestVersion === r.sourceVersion + 1 && accountMoney(r.oldAmount) && accountMoney(r.newAmount) && r.oldAmount !== r.newAmount && accountSignedMoney(r.adjustmentAmount) && !['0.00', '-0.00'].includes(r.adjustmentAmount) && accountInstant(r.correctedAt) && accountInstant(r.recordedAt) && typeof r.reason === 'string' && r.reason.trim().length > 0 && r.reason.length <= 1000 && r.newOperatingExpense === '0.00' && r.newRentalRevenue === '0.00'; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.review = null;this.rows = [];this.newAmount = '';this.correctedAt = '';this.reason = '';this.confirmed = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.pendingCommand = null; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  loadHistory(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.review = null;this.rows = [];
    this.request.add(this.http.get<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/opening-corrections`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;const a = r?.account;
        if (!validFinancialAccount(a, this.scope) || a.id !== this.account.id || a.shared || !accountId(a.openingVersion) || !accountMoney(a.currentOpeningAmount) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((p: any) => this.proof(p) && p.requestVersion <= a.openingVersion) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }
        if (a.version !== this.account.version || a.status !== this.account.status) { this.changed.emit();return; }
        this.review = a;this.rows = r.data;this.page = page;this.total = r.meta.total;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.validForm || this.busy) return;if (typeof globalThis.crypto?.randomUUID !== 'function') { this.error = 'genericUpdateFailed';return; }
    this.pendingCommand = Object.freeze({ oldAmount: this.review.currentOpeningAmount, body: Object.freeze({ expectedVersion: this.review.openingVersion, requestKey: globalThis.crypto.randomUUID(), newAmount: this.amount(), correctedAt: this.correctionInstant(), reason: this.reason.trim() }) });this.send();
  }
  retry(): void { if (!this.canRetry || this.busy) return;this.send(); }
  private send(): void {
    const command = this.pendingCommand;const p = command.body;const state = this.context.snapshot;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/financial-accounts/${this.account.id}/opening-corrections`, p, { headers: this.context.headers(true) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
        if (!this.proof(r) || r.sourceVersion !== p.expectedVersion || r.oldAmount !== command.oldAmount || r.newAmount !== p.newAmount || Date.parse(r.correctedAt) !== Date.parse(p.correctedAt) || r.reason !== p.reason) { this.error = 'workspaceCorrectionUncertain';return; }
        this.pendingCommand = null;this.review = null;this.changed.emit();
      }, error: e => { this.busy = false;if (e.status >= 400 && e.status < 500) { this.pendingCommand = null;this.review = null;this.error = typeof e?.error?.message === 'string' ? e.error.message : 'workspaceCorrectionReload'; }else this.error = 'workspaceCorrectionUncertain'; },
    }));
  }
}
