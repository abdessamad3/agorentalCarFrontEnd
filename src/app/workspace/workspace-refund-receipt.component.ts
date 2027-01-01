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
  selector: 'app-workspace-refund-receipt', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<details *ngIf="eligible" class="receipt"><summary>{{ 'workspaceRefundReceiptCopies' | translate }}</summary><p>{{ 'workspaceRefundReceiptCopiesHelp' | translate }}</p><button type="button" [disabled]="busy" (click)="load()">{{ 'workspaceLoadReceiptHistory' | translate }}</button><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><p *ngIf="message" role="status">{{ message | translate }}</p><p *ngIf="needsRefresh">{{ 'workspaceReceiptRefreshBeforeCopy' | translate }}</p>
    <section *ngIf="loaded"><p>{{ 'workspaceReceiptRequestCount' | translate }}: {{ total }}</p><p *ngIf="!rows.length">{{ 'workspaceNoReceiptRequests' | translate }}</p><ol><li *ngFor="let r of rows">#{{ r.id }} · {{ r.requestedAt }} · {{ 'workspaceRecordedBy' | translate }} #{{ r.actorUserId }}<p>{{ (r.extraCopy ? 'workspaceAdditionalReceiptCopy' : 'workspaceStandardReceiptCopy') | translate }} · {{ 'workspaceCopyLimitAtRequest' | translate }}: {{ r.printLimit === -1 ? ('workspaceUnlimitedCopies' | translate) : r.printLimit }}</p><p *ngIf="r.reason">{{ r.reason }}</p></li></ol><nav *ngIf="total !== null && total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section>
    <form *ngIf="loaded && !needsRefresh" (ngSubmit)="issue()"><label *ngIf="canExtra">{{ 'workspaceExtraCopyReason' | translate }}<textarea name="refundExtraCopyReason" [(ngModel)]="reason" maxlength="1000" [disabled]="busy"></textarea><small>{{ 'workspaceExtraCopyReasonHelp' | translate }}</small></label><button type="submit" [disabled]="!canIssue">{{ 'workspaceIssueReceiptPdf' | translate }}</button></form>
  </details>`,
  styles: [`.receipt{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary{font-weight:600;cursor:pointer}label{display:flex;flex-direction:column;gap:8px;margin-block:12px}textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5}button:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}li,p{overflow-wrap:anywhere}nav{display:flex;gap:10px;align-items:center}small{color:var(--clr-text-4)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRefundReceiptComponent implements OnChanges, OnDestroy {
  @Input() rentalId: number | null = null;
  @Input() creditSource: { customerId: number; creditId: number } | null = null;
  @Input({ required: true }) refund: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  rows: any[] = [];loaded = false;busy = false;error = '';message = '';reason = '';needsRefresh = false;page = 1;total: number | null = null;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;private urls = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;const credit = this.creditSource;const source = credit !== null ? this.rentalId === null && accountId(credit?.customerId) && accountId(credit?.creditId) && this.refund?.clientId === credit.customerId && this.refund?.creditId === credit.creditId : accountId(this.rentalId) && this.refund?.reservationId === this.rentalId && accountId(this.refund?.cancellationId);return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && source && accountId(this.refund?.id) && accountMoney(this.refund.amount) && this.refund.amount !== '0.00' && this.refund.currency === 'MAD' && this.refund.cashRefundRecorded === true && this.refund.receiptReady === true && typeof this.refund.receiptNumber === 'string' && !!this.refund.receiptNumber.trim() && this.refund.receiptNumber.length <= 100 && ['rental.view', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view'].every(p => this.context.allows(p)) && (this.context.allows('payment.refund') || this.context.allows('report.financial_view')); }
  private get historyUrl(): string { const c = this.creditSource;return c !== null ? `${environment.apiUrl}/client/${c.customerId}/credits/${c.creditId}/refunds/${this.refund.id}/receipt-history` : `${environment.apiUrl}/reservation/${this.rentalId}/refund-receipt-history`; }
  private get issueUrl(): string { const c = this.creditSource;return c !== null ? `${environment.apiUrl}/client/${c.customerId}/credits/${c.creditId}/refunds/${this.refund.id}/receipt` : `${environment.apiUrl}/reservation/${this.rentalId}/refund-receipt`; }

  get canExtra(): boolean { return this.eligible && this.context.allows('receipt.extra_copy'); }
  get canIssue(): boolean { return this.eligible && this.loaded && !this.busy && !this.needsRefresh && this.reason.trim().length <= 1000; }
  get pages(): number { return Math.max(1, Math.ceil((this.total ?? 0) / this.limit)); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();for (const [url, timer] of this.urls) { clearTimeout(timer);URL.revokeObjectURL(url); }this.urls.clear();this.rows = [];this.loaded = false;this.busy = false;this.error = '';this.message = '';this.reason = '';this.needsRefresh = false;this.page = 1;this.total = null; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page)) return;const state = this.context.snapshot;this.busy = true;this.error = '';this.message = '';this.loaded = false;this.rows = [];this.total = null;this.reason = '';
    this.request.add(this.http.get<any>(this.historyUrl, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({ next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;
      if ((this.creditSource === null ? r?.refundId !== this.refund.id : r?.refundId !== undefined && r.refundId !== this.refund.id) || !Array.isArray(r.data) || r.data.length > this.limit || !r.data.every((x: any) => accountId(x?.id) && x.refundId === this.refund.id && accountId(x.actorUserId) && Number.isSafeInteger(x.printLimit) && x.printLimit >= -1 && typeof x.extraCopy === 'boolean' && (x.reason === null || typeof x.reason === 'string' && x.reason.length <= 1000) && (!x.extraCopy || typeof x.reason === 'string' && !!x.reason.trim()) && accountInstant(x.requestedAt)) || r.meta?.page !== page || r.meta?.limit !== this.limit || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length) { this.error = 'loadError';return; }
      this.rows = r.data;this.page = page;this.total = r.meta.total;this.loaded = true;this.needsRefresh = false;
    },error: () => { this.busy = false;this.error = 'loadError'; } }));
  }
  issue(): void {
    if (!this.canIssue) return;const state = this.context.snapshot;const id = this.refund.id;const body = { ...(this.creditSource === null ? { refundId: id } : {}), ...(this.canExtra && this.reason.trim() ? { reason: this.reason.trim() } : {}) };this.busy = true;this.error = '';this.message = '';this.loaded = false;this.rows = [];this.total = null;this.needsRefresh = true;
    this.request.add(this.http.post(this.issueUrl, body, { headers: this.context.headers(true), responseType: 'blob', observe: 'response' }).subscribe({ next: r => { if (state !== this.context.snapshot || !this.eligible || this.refund.id !== id) return;this.busy = false;
      if (!r.body || r.body.size < 1 || r.body.size > 10 * 1024 * 1024 || r.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/pdf') { this.error = 'workspaceReceiptOutcomeUncertain';return; }
      const url = URL.createObjectURL(r.body);const a = document.createElement('a');a.href = url;a.download = `${this.creditSource === null ? 'refund' : 'credit-refund'}-${id}-receipt.pdf`;a.click();const timer = setTimeout(() => { URL.revokeObjectURL(url);this.urls.delete(url); }, 30000);this.urls.set(url, timer);this.message = 'workspaceReceiptCopyIssued';
    },error: e => { this.busy = false;this.error = e.status >= 400 && e.status < 500 ? 'workspaceReceiptCopyBlocked' : 'workspaceReceiptOutcomeUncertain'; } }));
  }
}
