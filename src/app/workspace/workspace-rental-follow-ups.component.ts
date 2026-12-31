import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { WorkspaceRentalConfirmationComponent } from './workspace-rental-confirmation.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

const positive = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
const outcomes = ['no_answer', 'callback_requested', 'information', 'customer_approved', 'customer_declined'];

@Component({
  selector: 'app-workspace-rental-follow-ups', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspaceRentalConfirmationComponent],
  template: `
    <section *ngIf="eligible" class="calls"><h3>{{ 'workspaceCallRecords' | translate }}</h3><p>{{ 'workspaceCallHelp' | translate }}</p>
      <button type="button" [disabled]="busy" (click)="load(1)">{{ (busy ? 'loading' : 'workspaceLoadCalls') | translate }}</button><p *ngIf="error" role="alert">{{ error | translate }}</p>
      <ng-container *ngIf="loaded">
        <p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p>
        <ol><li *ngFor="let row of rows"><strong>{{ outcomeLabel(row.outcome) | translate }}</strong><p>{{ row.occurredAt | date:'medium' }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p *ngIf="row.notes">{{ row.notes }}</p><p *ngIf="row.nextFollowUpAt">{{ 'workspaceNextCall' | translate }}: {{ row.nextFollowUpAt | date:'medium' }}</p></li></ol>
        <nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav>
        <p *ngIf="latestDecision">{{ 'workspaceLatestDecision' | translate }}: {{ outcomeLabel(latestDecision.outcome) | translate }}</p>
        <form *ngIf="canRecord" (ngSubmit)="record()"><h4>{{ 'workspaceRecordCall' | translate }}</h4>
          <fieldset [disabled]="busy"><label>{{ 'workspaceCallOutcome' | translate }}<select name="outcome" [(ngModel)]="outcome"><option value="no_answer">{{ outcomeLabel('no_answer') | translate }}</option><option value="callback_requested">{{ outcomeLabel('callback_requested') | translate }}</option><option value="information">{{ outcomeLabel('information') | translate }}</option><option *ngIf="canApprove" value="customer_approved">{{ outcomeLabel('customer_approved') | translate }}</option><option value="customer_declined">{{ outcomeLabel('customer_declined') | translate }}</option></select></label>
          <p *ngIf="(outcome === 'customer_approved' || outcome === 'customer_declined') && acceptedPrice">{{ 'workspaceAcceptedQuote' | translate }} #{{ acceptedPrice.id }}: {{ acceptedPrice.snapshot.quote.estimatedTotal }} {{ acceptedPrice.snapshot.quote.currency }}</p>
          <label>{{ 'notes' | translate }}<textarea name="notes" [(ngModel)]="notes" maxlength="2000"></textarea></label>
          <label>{{ 'workspaceNextCall' | translate }}<input type="datetime-local" name="nextCall" [(ngModel)]="nextCall" [required]="outcome === 'callback_requested'"></label><small>{{ 'workspaceDeviceTime' | translate }}: {{ deviceTimezone }}</small>
          <p>{{ 'workspaceCallNow' | translate }}</p><button type="submit" [disabled]="!validForm">{{ 'workspaceRecordCall' | translate }}</button></fieldset>
        </form>
        <app-workspace-rental-confirmation [rental]="rental" [scope]="scope" [decision]="latestDecision" [reviewedVersion]="version" (confirmed)="changed.emit()"></app-workspace-rental-confirmation>
      </ng-container>
    </section>`,
  styles: [`.calls{padding:16px;margin-block:20px;border:1px solid var(--clr-border);border-radius:12px;background:var(--clr-bg-alt)}fieldset{border:0;padding:0;margin:0}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}input,select,textarea,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text);max-width:100%;box-sizing:border-box}textarea{min-height:80px;resize:vertical}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid var(--clr-primary)}ol{padding-inline-start:24px}li{padding-block:12px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}small{color:var(--clr-text-4)}nav{display:flex;gap:12px;align-items:center;margin-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRentalFollowUpsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  rows: any[] = [];latestDecision: any = null;loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  outcome = 'no_answer';notes = '';nextCall = '';version: number | null = null;
  readonly deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean {
    const state = this.context.snapshot;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && this.rental?.bureau === this.scope.agencyId && positive(this.rental.id) && positive(this.rental.draftVersion) &&
      ['rental.view', 'customer.view', 'vehicle.view', 'rental.follow_up_view'].every(p => this.context.allows(p));
  }
  get acceptedPrice(): any {
    const p = this.rental?.acceptedPrice;const q = p?.snapshot?.quote;
    return this.eligible && ['pricing.view', 'policy.view'].every(key => this.context.allows(key)) && positive(p?.id) && p.status === 'accepted_pending_confirmation' && this.rental.pricingStatus === 'accepted_pending_confirmation' && p.companyId === this.scope.companyId && p.agencyId === this.scope.agencyId && p.snapshot?.reservationId === this.rental.id && typeof q?.estimatedTotal === 'string' && /^\d{1,8}\.\d{2}$/.test(q.estimatedTotal) && typeof q.currency === 'string' && /^[A-Z]{3}$/.test(q.currency) ? p : null;
  }
  get canRecord(): boolean { return this.eligible && this.loaded && this.context.allows('rental.follow_up_record') && this.rental.reservationStatus === 'pending' && positive(this.rental.draftVersion) && this.version === this.rental.draftVersion; }
  get canApprove(): boolean { return this.canRecord && !!this.acceptedPrice && this.context.allows('rental.customer_validate'); }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  get validForm(): boolean { return this.canRecord && outcomes.includes(this.outcome) && (this.outcome !== 'customer_approved' || this.canApprove) && this.notes.trim().length <= 2000 && (this.outcome !== 'callback_requested' || !!this.nextCall) && (!this.nextCall || !!this.nextInstant()); }
  outcomeLabel(value: string): string { return `workspaceCall_${value}`; }
  private nextInstant(): string | null {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(this.nextCall)) return null;
    const date = new Date(this.nextCall);if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return null;
    const pad = (v: number) => String(v).padStart(2, '0');
    if (`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}` !== this.nextCall) return null;
    return date.toISOString().replace('.000Z', 'Z');
  }
  private validRow(row: any): boolean { return positive(row?.id) && positive(row.actorUserId) && positive(row.requestVersion) && outcomes.includes(row.outcome) && (row.notes === null || typeof row.notes === 'string' && row.notes.length <= 2000) && instant(row.occurredAt) && instant(row.createdAt) && (row.nextFollowUpAt === null || instant(row.nextFollowUpAt)) && (row.acceptedPriceId === null || positive(row.acceptedPriceId)) && (row.outcome !== 'customer_approved' || positive(row.acceptedPriceId)); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.latestDecision = null;this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0;this.version = null;this.outcome = 'no_answer';this.notes = '';this.nextCall = ''; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(page = 1): void {
    if (!this.eligible || this.busy || !positive(page)) return;
    this.busy = true;this.error = '';this.version = null;const state = this.context.snapshot;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/reservation/${this.rental.id}/follow-ups`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.eligible) return;
        this.busy = false;
        if (!positive(response?.requestVersion) || !Array.isArray(response.data) || response.data.length > this.limit || !response.data.every((row: any) => this.validRow(row) && row.requestVersion <= response.requestVersion) || response.meta?.page !== page || response.meta?.limit !== this.limit || !Number.isSafeInteger(response.meta?.total) || response.meta.total < response.data.length || !(response.latestDecision === null || this.validRow(response.latestDecision) && ['customer_approved', 'customer_declined'].includes(response.latestDecision.outcome) && response.latestDecision.requestVersion <= response.requestVersion)) { this.loaded = false;this.rows = [];this.latestDecision = null;this.error = 'loadError';return; }
        if (response.requestVersion !== this.rental.draftVersion) { this.loaded = false;this.rows = [];this.latestDecision = null;this.changed.emit();return; }
        this.rows = response.data;this.latestDecision = response.latestDecision;this.total = response.meta.total;this.page = page;this.version = response.requestVersion;this.loaded = true;
      }, error: () => { this.busy = false;this.loaded = false;this.rows = [];this.latestDecision = null;this.error = 'loadError'; },
    }));
  }
  record(): void {
    if (!this.validForm || this.busy) return;
    const version = this.version!;const price = this.acceptedPrice;const payload: any = { expectedVersion: version, outcome: this.outcome };
    if (this.notes.trim()) payload.notes = this.notes.trim();if (this.nextCall) payload.nextFollowUpAt = this.nextInstant();
    if (['customer_approved', 'customer_declined'].includes(this.outcome) && price) payload.acceptedPriceId = price.id;
    const state = this.context.snapshot;this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${this.rental.id}/follow-ups`, payload, { headers: this.context.headers(true) }).subscribe({
      next: row => {
        if (state !== this.context.snapshot || !this.eligible) return;
        this.busy = false;this.version = null;
        if (!this.validRow(row) || row.requestVersion !== version + 1 || row.outcome !== payload.outcome || row.notes !== (payload.notes ?? null) || (payload.acceptedPriceId && row.acceptedPriceId !== payload.acceptedPriceId)) { this.error = 'workspaceCallReload';return; }
        this.changed.emit();
      }, error: () => { this.busy = false;this.version = null;this.error = 'workspaceCallReload'; },
    }));
  }
}
