import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const money = (v: unknown): v is string => typeof v === 'string' && /^\d{1,8}\.\d{2}$/.test(v);
const currency = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
type HistoryMode = 'prices' | 'revisions';
@Component({
  selector: 'app-workspace-agreement-history', standalone: true, imports: [CommonModule, TranslatePipe],
  template: `<section *ngIf="eligible" class="history"><h3>{{ 'workspaceAgreementHistory' | translate }}</h3><p>{{ 'workspaceHistoryHelp' | translate }}</p><nav><button type="button" [disabled]="busy" (click)="load('prices')">{{ 'workspaceSavedPrices' | translate }}</button><button type="button" [disabled]="busy" (click)="load('revisions')">{{ 'workspaceAgreementChanges' | translate }}</button></nav><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <ng-container *ngIf="loaded"><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let row of rows">
      <ng-container *ngIf="mode === 'prices'"><strong>{{ row.estimatedTotal }} {{ row.currency }}</strong><p>{{ (row.active ? 'workspaceActiveAgreement' : 'workspacePreviousAgreement') | translate }} #{{ row.id }} · {{ row.acceptedAt | date:'medium' }}</p><p>{{ row.reason }}</p><button type="button" [disabled]="busy" (click)="openPrice(row.id)">{{ 'viewDetails' | translate }}</button></ng-container>
      <ng-container *ngIf="mode === 'revisions'"><strong>{{ 'workspaceAgreementChange' | translate }} #{{ row.id }}</strong><p>{{ row.createdAt | date:'medium' }} · {{ 'workspaceRecordedBy' | translate }} #{{ row.actorUserId }}</p><p>{{ row.reason }}</p><p>{{ 'workspacePreviousAgreement' | translate }} #{{ row.previousAcceptedPriceId }}</p><p>{{ 'myCars' | translate }}: #{{ row.before.vehicleId }} → #{{ row.after.vehicleId }}</p><p>{{ 'deliveryLocation' | translate }}: {{ row.before.lieuLivraison || '—' }} → {{ row.after.lieuLivraison || '—' }}</p><p>{{ 'returnLocation' | translate }}: {{ row.before.lieuRetour || '—' }} → {{ row.after.lieuRetour || '—' }}</p><p>{{ 'workspaceFrom' | translate }}: {{ row.before.dateDebut }} → {{ row.after.dateDebut }}</p><p>{{ 'workspaceTo' | translate }}: {{ row.before.dateFin }} → {{ row.after.dateFin }}</p></ng-container>
    </li></ol><nav *ngIf="total > limit"><button type="button" [disabled]="busy || page <= 1" (click)="load(mode, page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(mode, page + 1)">{{ 'next' | translate }}</button></nav></ng-container>
    <section *ngIf="price" class="saved"><h4>{{ (price.active ? 'workspaceActiveAgreement' : 'workspacePreviousAgreement') | translate }} #{{ price.id }}</h4><strong>{{ price.snapshot.quote.estimatedTotal }} {{ price.snapshot.quote.currency }}</strong><p>{{ price.acceptedAt | date:'medium' }} · {{ 'workspaceRecordedBy' | translate }} #{{ price.acceptedBy }}</p><p>{{ price.reason }}</p><p>{{ price.snapshot.policySnapshot.effective.timezone }}</p><p>{{ 'workspaceFrom' | translate }}: {{ price.snapshot.request.dateDebut }}</p><p>{{ 'workspaceTo' | translate }}: {{ price.snapshot.request.dateFin }}</p><p>{{ 'deliveryLocation' | translate }}: {{ price.snapshot.request.lieuLivraison || '—' }}</p><p>{{ 'returnLocation' | translate }}: {{ price.snapshot.request.lieuRetour || '—' }}</p></section>
  </section>`,
  styles: [`.history{padding:16px;margin-block:20px;border:1px solid var(--clr-border);border-radius:12px}button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text);cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible{outline:3px solid var(--clr-primary)}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-block:12px}ol{padding-inline-start:24px}li{padding-block:12px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}.saved{padding:14px;background:var(--clr-bg-alt);border-radius:10px;overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceAgreementHistoryComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() changed = new EventEmitter<void>();
  rows: any[] = [];price: any = null;mode: HistoryMode = 'prices';loaded = false;busy = false;error = '';page = 1;total = 0;readonly limit = 20;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean {
    const state = this.context.snapshot;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && this.rental?.bureau === this.scope.agencyId && positive(this.rental.id) && positive(this.rental.draftVersion) &&
      ['rental.agreement_history_view', 'rental.view', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view'].every(p => this.context.allows(p)) && (this.context.allows('rental.update') || this.context.allows('report.financial_view'));
  }
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.limit)); }
  private validRow(row: any, mode: HistoryMode): boolean {
    if (!positive(row?.id) || typeof row.reason !== 'string' || !row.reason.trim() || row.reason.length > 1000) return false;
    if (mode === 'prices') return typeof row.active === 'boolean' && positive(row.acceptedBy) && instant(row.acceptedAt) && money(row.estimatedTotal) && currency(row.currency);
    const geometry = (value: any) => positive(value?.clientId) && positive(value.vehicleId) && typeof value.dateDebut === 'string' && typeof value.dateFin === 'string';
    return row.reservationId === this.rental.id && row.status === 'review_required' && positive(row.actorUserId) && instant(row.createdAt) && positive(row.sourceVersion) && row.requestVersion === row.sourceVersion + 1 && positive(row.previousAcceptedPriceId) && geometry(row.before) && geometry(row.after);
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.price = null;this.mode = 'prices';this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.total = 0; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  load(mode: HistoryMode = 'prices', page = 1): void {
    if (!this.eligible || this.busy || !['prices', 'revisions'].includes(mode) || !positive(page)) return;
    this.rows = [];this.price = null;this.loaded = false;this.busy = true;this.error = '';const state = this.context.snapshot;const path = mode === 'prices' ? 'price-history' : 'agreement-revisions';
    this.request.add(this.http.get<any>(`${environment.apiUrl}/reservation/${this.rental.id}/${path}`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('limit', this.limit) }).subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.eligible) return;
        this.busy = false;
        if (!positive(response?.requestVersion) || !(response.activeAcceptedPriceId === null || positive(response.activeAcceptedPriceId)) || !Array.isArray(response.data) || response.data.length > this.limit || !response.data.every((row: any) => this.validRow(row, mode) && (mode === 'prices' ? row.active === (row.id === response.activeAcceptedPriceId) : row.requestVersion <= response.requestVersion)) || response.meta?.page !== page || response.meta?.limit !== this.limit || !Number.isSafeInteger(response.meta.total) || response.meta.total < response.data.length) { this.error = 'loadError';return; }
        if (response.requestVersion !== this.rental.draftVersion) { this.changed.emit();return; }
        this.rows = response.data;this.mode = mode;this.page = page;this.total = response.meta.total;this.loaded = true;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
  openPrice(id: number): void {
    if (!this.eligible || this.busy || !this.loaded || this.mode !== 'prices' || !this.rows.some(row => row.id === id)) return;
    this.busy = true;this.price = null;this.error = '';const state = this.context.snapshot;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/reservation/${this.rental.id}/price-history/${id}`, { headers: this.context.headers(true) }).subscribe({
      next: price => {
        if (state !== this.context.snapshot || !this.eligible) return;
        this.busy = false;const q = price?.snapshot?.quote;const source = price?.snapshot?.request;
        if (price?.id !== id || price.companyId !== this.scope.companyId || price.agencyId !== this.scope.agencyId || price.snapshot?.reservationId !== this.rental.id || typeof price.active !== 'boolean' || !positive(price.acceptedBy) || !instant(price.acceptedAt) || typeof price.reason !== 'string' || price.reason.length > 1000 || !money(q?.estimatedTotal) || !currency(q.currency) || !instant(source?.dateDebut) || !instant(source?.dateFin) || typeof price.snapshot?.policySnapshot?.effective?.timezone !== 'string') { this.error = 'loadError';return; }
        this.price = price;
      }, error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
}
