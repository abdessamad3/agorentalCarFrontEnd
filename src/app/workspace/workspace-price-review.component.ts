import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

function sameJson(a: any, b: any): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => sameJson(value, b[i]));
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a).sort();const other = Object.keys(b).sort();
  return keys.length === other.length && keys.every((key, i) => key === other[i] && sameJson(a[key], b[key]));
}
const money = (value: unknown) => typeof value === 'string' && /^\d{1,8}\.\d{2}$/.test(value);
const iso = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(value);

@Component({
  selector: 'app-workspace-price-review', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `
    <section *ngIf="eligible" class="review"><h3>{{ 'workspaceReviewPrice' | translate }}</h3><p>{{ 'workspacePriceReviewHelp' | translate }}</p>
      <button type="button" [disabled]="busy" (click)="preview()">{{ (busy ? 'loading' : 'workspacePreviewPrice') | translate }}</button><p *ngIf="error" role="alert">{{ error | translate }}</p>
      <ng-container *ngIf="review">
        <p class="total">{{ review.quote.estimatedTotal }} {{ review.quote.currency }}</p>
        <p>{{ 'workspaceFullDays' | translate }}: {{ review.quote.fullDays }}</p>
        <p *ngIf="review.quote.extraHours.enabled">{{ 'workspaceExtraHours' | translate }}: {{ review.quote.extraHours.chargedHours }} × {{ review.quote.extraHours.hourlyPrice }} · {{ review.quote.extraHours.amount }} {{ review.quote.currency }}</p>
        <small *ngIf="review.quote.extraHours.enabled && review.quote.extraHours.dailyCap !== null">{{ 'workspaceDailyCap' | translate }}: {{ review.quote.extraHours.dailyCap }} {{ review.quote.currency }}</small>
        <p *ngIf="!review.quote.extraHours.enabled">{{ 'workspaceHoursDisabled' | translate }}</p>
        <p *ngFor="let violation of review.quote.policyViolations" role="alert">{{ violationLabel(violation) | translate }}</p>
        <details><summary>{{ 'workspaceDailyBreakdown' | translate }}</summary><p>{{ review.policySnapshot.effective.timezone }}</p><div class="table"><table><thead><tr><th>{{ 'workspaceFrom' | translate }}</th><th>{{ 'workspaceTo' | translate }}</th><th>{{ 'prixJour' | translate }}</th></tr></thead><tbody><tr *ngFor="let day of dailyRows"><td>{{ localDate(day.start) }}</td><td>{{ localDate(day.end) }}</td><td>{{ day.dailyPrice }} {{ review.quote.currency }}<small *ngIf="day.rule">{{ 'workspaceSeasonalApplied' | translate }}</small></td></tr></tbody></table></div><nav *ngIf="dailyPages > 1"><button type="button" [disabled]="dailyPage <= 1" (click)="dailyPage = dailyPage - 1">{{ 'previous' | translate }}</button><span>{{ dailyPage }} / {{ dailyPages }}</span><button type="button" [disabled]="dailyPage >= dailyPages" (click)="dailyPage = dailyPage + 1">{{ 'next' | translate }}</button></nav></details>
        <form *ngIf="canAccept" (ngSubmit)="accept()"><label>{{ 'workspaceReviewReason' | translate }}<textarea name="reason" [(ngModel)]="reason" maxlength="1000" required [disabled]="busy"></textarea></label><button type="submit" [disabled]="busy || !reason.trim()">{{ 'workspaceAcceptPrice' | translate }}</button></form>
      </ng-container>
    </section>`,
  styles: [`.review{padding:16px;margin-block:20px;border:1px solid var(--clr-border);border-radius:12px;background:var(--clr-bg-alt)}button,textarea{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white)}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}label{display:flex;flex-direction:column;gap:8px;margin-block:16px}textarea{min-height:80px;resize:vertical}.total{font-size:24px;font-weight:700}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:10px;border-block-end:1px solid var(--clr-border)}nav{display:flex;align-items:center;gap:12px;margin-block:12px}summary{cursor:pointer;padding-block:12px}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspacePriceReviewComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() accepted = new EventEmitter<number>();
  review: any = null;reason = '';busy = false;error = '';dailyPage = 1;
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean {
    const state = this.context.snapshot;const r = this.rental;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && r?.bureau === this.scope.agencyId &&
      Number.isSafeInteger(r.id) && r.id > 0 && Number.isSafeInteger(r.draftVersion) && r.draftVersion > 0 && r.reservationStatus === 'pending' && r.pricingStatus === 'review_required' && !r.acceptedPrice && r.customerDetailsVisible === true && Number.isSafeInteger(r.client?.id) && r.client.id > 0 && Number.isSafeInteger(r.voiture?.id) && r.voiture.id > 0 &&
      ['rental.view', 'rental.update', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view'].every(permission => this.context.allows(permission));
  }
  get canAccept(): boolean { return this.eligible && this.context.allows('rental.price_accept') && this.review?.reservationId === this.rental.id && this.review?.draftVersion === this.rental.draftVersion && this.review?.quote?.policyChecksPassed === true; }
  get dailyRows(): any[] { return this.review?.quote?.dailyUnits.slice((this.dailyPage - 1) * 20, this.dailyPage * 20) ?? []; }
  get dailyPages(): number { return Math.max(1, Math.ceil((this.review?.quote?.dailyUnits.length ?? 0) / 20)); }
  localDate(value: string): string { return value.slice(0, 16).replace('T', ' '); }
  violationLabel(value: string): string { return value === 'minimum_rental_days' ? 'workspaceMinimumDaysViolation' : value === 'minimum_advance_hours' ? 'workspaceAdvanceViolation' : 'workspacePolicyViolation'; }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.review = null;this.reason = '';this.busy = false;this.error = '';this.dailyPage = 1; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void { this.clear(); }
  private valid(value: any): boolean {
    const q = value?.quote;const source = value?.request;const policy = value?.policySnapshot;
    return value?.reservationId === this.rental.id && value.draftVersion === this.rental.draftVersion && source?.clientId === this.rental.client.id && source?.vehicleId === this.rental.voiture.id &&
      iso(source.dateDebut) && iso(source.dateFin) && source.dateDebut.slice(0, 16) === this.rental.dateDebut?.slice(0, 16) && source.dateFin.slice(0, 16) === this.rental.dateFin?.slice(0, 16) &&
      (source.lieuLivraison ?? null) === (this.rental.lieuLivraison ?? null) && (source.lieuRetour ?? null) === (this.rental.lieuRetour ?? null) &&
      q?.status === 'review_required' && q.basis === 'policy_and_seasonal_booking' && typeof q.currency === 'string' && /^[A-Z]{3}$/.test(q.currency) && money(q.estimatedTotal) && money(q.baseDailyPrice) &&
      Number.isSafeInteger(q.fullDays) && q.fullDays >= 0 && q.fullDays <= 10000 && Array.isArray(q.dailyUnits) && q.dailyUnits.length === q.fullDays && q.dailyUnits.every((day: any) => iso(day?.start) && iso(day?.end) && money(day?.dailyPrice)) &&
      typeof q.policyChecksPassed === 'boolean' && Array.isArray(q.policyViolations) && q.policyViolations.every((code: unknown) => typeof code === 'string') && q.policyChecksPassed === (q.policyViolations.length === 0) &&
      typeof q.extraHours?.enabled === 'boolean' && Number.isSafeInteger(q.extraHours.chargedHours) && q.extraHours.chargedHours >= 0 && money(q.extraHours.hourlyPrice) && money(q.extraHours.amount) && (q.extraHours.dailyCap === null || money(q.extraHours.dailyCap)) &&
      typeof policy?.effective?.timezone === 'string' && Number.isSafeInteger(policy.companyVersion) && policy.companyVersion >= 0 && Number.isSafeInteger(policy.agencyVersion) && policy.agencyVersion >= 0;
  }
  preview(): void {
    if (!this.eligible || this.busy) return;
    this.request.unsubscribe();this.request = new Subscription();this.review = null;this.error = '';this.dailyPage = 1;this.busy = true;const state = this.context.snapshot;
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${this.rental.id}/pricing-preview`, { expectedVersion: this.rental.draftVersion }, { headers: this.context.headers(true) }).subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.eligible) { this.busy = false;this.review = null;return; }
        this.busy = false;if (!this.valid(response)) { this.error = 'workspaceInvalidQuote';return; }this.review = response;
      }, error: error => { this.busy = false;this.error = typeof error?.error?.message === 'string' ? error.error.message : 'loadError'; },
    }));
  }
  accept(): void {
    if (!this.canAccept || this.busy || !this.reason.trim() || this.reason.trim().length > 1000) return;
    const candidate = this.review;const reason = this.reason.trim();const state = this.context.snapshot;this.error = '';this.busy = true;
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${this.rental.id}/accept-price`, { expectedVersion: candidate.draftVersion, reviewedQuote: candidate, reason }, { headers: this.context.headers(true) }).subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.eligible) { this.busy = false;this.review = null;return; }
        this.busy = false;
        if (!Number.isSafeInteger(response?.id) || response.id < 1 || response.companyId !== this.scope.companyId || response.agencyId !== this.scope.agencyId || response.status !== 'accepted_pending_confirmation' || response.reason !== reason || !sameJson(response.snapshot, candidate)) { this.error = 'workspaceInvalidQuote';return; }
        this.accepted.emit(response.id);
      }, error: error => {
        this.busy = false;this.error = typeof error?.error?.message === 'string' ? error.error.message : 'genericUpdateFailed';
        if ([400, 403, 404, 409, 422, 428].includes(error?.status)) this.review = null;
      },
    }));
  }
}
