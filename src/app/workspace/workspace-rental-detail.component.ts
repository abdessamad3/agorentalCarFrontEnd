import { WorkspaceRentalCreditUsesComponent } from './workspace-rental-credit-uses.component';
import { WorkspaceCreditFeeReviewComponent } from './workspace-credit-fee-review.component';
import { WorkspaceRentalRefundComponent } from './workspace-rental-refund.component';
import { WorkspaceCancellationSettlementComponent } from './workspace-cancellation-settlement.component';
import { WorkspaceRentalCancellationComponent } from './workspace-rental-cancellation.component';
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { WorkspaceRentalPaymentsComponent } from './workspace-rental-payments.component';
import { WorkspaceAgreementHistoryComponent } from './workspace-agreement-history.component';
import { WorkspaceRentalRequestFormComponent } from './workspace-rental-request-form.component';
import { WorkspaceRentalFollowUpsComponent } from './workspace-rental-follow-ups.component';
import { WorkspacePriceReviewComponent } from './workspace-price-review.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope, PrivateDocumentService } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

const text = (value: unknown) => typeof value === 'string' ? value : '';
const money = (value: unknown): number | null => (typeof value === 'number' || typeof value === 'string') && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;

@Component({
  selector: 'app-workspace-rental-detail', standalone: true, imports: [CommonModule, TranslatePipe, WorkspaceCreditFeeReviewComponent, WorkspaceRentalRefundComponent, WorkspaceCancellationSettlementComponent, WorkspaceRentalCancellationComponent, WorkspacePriceReviewComponent, WorkspaceRentalFollowUpsComponent, WorkspaceRentalRequestFormComponent, WorkspaceAgreementHistoryComponent, WorkspaceRentalPaymentsComponent, WorkspaceRentalCreditUsesComponent],
  template: `
    <section class="rental-detail" [attr.aria-busy]="loading">
      <h2>{{ 'reservations' | translate }} #{{ rentalId }}</h2><p *ngIf="loading" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
      <ng-container *ngIf="rental">
        <dl><div><dt>{{ 'workspaceRentalStatus' | translate }}</dt><dd>{{ status(rental.reservationStatus) | translate }}</dd></div><div><dt>{{ 'workspacePricingStatus' | translate }}</dt><dd>{{ status(rental.pricingStatus) | translate }}</dd></div><div><dt>{{ 'workspaceFrom' | translate }}</dt><dd>{{ rental.dateDebut }}</dd></div><div><dt>{{ 'workspaceTo' | translate }}</dt><dd>{{ rental.dateFin }}</dd></div>
          <div *ngIf="customerName"><dt>{{ 'clients' | translate }}</dt><dd>{{ customerName }}<small>{{ rental.client?.telephone }}</small></dd></div><div *ngIf="carName"><dt>{{ 'myCars' | translate }}</dt><dd>{{ carName }}<small>{{ rental.voiture?.immatriculation }}</small></dd></div>
        </dl>
        <button *ngIf="canEdit && !editing" type="button" (click)="editing = true">{{ 'workspaceEditRequest' | translate }}</button>
        <button *ngIf="canRevise && !editing" type="button" (click)="revising = true;editing = true">{{ 'workspaceReviseAgreement' | translate }}</button>
        <app-workspace-rental-request-form *ngIf="editing" [revision]="revising" [scope]="scope" [rental]="rental" (saved)="ngOnChanges()" (cancelled)="ngOnChanges()"></app-workspace-rental-request-form>
        <app-workspace-price-review *ngIf="!editing" [rental]="rental" [scope]="scope" (accepted)="ngOnChanges()"></app-workspace-price-review>
        <app-workspace-rental-follow-ups *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()"></app-workspace-rental-follow-ups>
        <app-workspace-agreement-history *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()"></app-workspace-agreement-history>
        <app-workspace-credit-fee-review *ngIf="!editing" [rental]="rental" [scope]="scope" (reload)="ngOnChanges()"></app-workspace-credit-fee-review>
        <app-workspace-rental-refund *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()"></app-workspace-rental-refund>
        <app-workspace-cancellation-settlement *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()" (reload)="ngOnChanges()"></app-workspace-cancellation-settlement>
        <app-workspace-rental-cancellation *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()" (reload)="ngOnChanges()"></app-workspace-rental-cancellation>
        <app-workspace-rental-credit-uses *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()"></app-workspace-rental-credit-uses>
        <app-workspace-rental-payments *ngIf="!editing" [rental]="rental" [scope]="scope" (changed)="ngOnChanges()"></app-workspace-rental-payments>
        <dl *ngIf="financial"><div><dt>{{ 'paymentStatus' | translate }}</dt><dd>{{ status(rental.paymentStatus) | translate }}</dd></div><div><dt>{{ 'totalAmount' | translate }}</dt><dd>{{ total === null ? '—' : (total | number:'1.2-2') }}</dd></div><div><dt>{{ 'amountPaid' | translate }}</dt><dd>{{ paid === null ? '—' : (paid | number:'1.2-2') }}</dd></div></dl>
        <section *ngIf="acceptedQuote" class="accepted"><h3>{{ 'workspaceAcceptedQuote' | translate }}</h3><p>{{ acceptedQuote.amount | number:'1.2-2' }} {{ acceptedQuote.currency }}</p><small>{{ acceptedQuote.at }}</small></section>
      </ng-container>
    </section>`,
  styles: [`:host{display:block}.rental-detail{padding:20px;margin-block:20px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}dl{display:flex;flex-wrap:wrap;gap:24px}dt,small{color:var(--clr-text-4);font-size:13px}dd{margin:6px 0;overflow-wrap:anywhere}small{display:block;margin-block-start:5px}.accepted{padding:16px;background:var(--clr-bg-alt);border-radius:10px}.rental-detail>button{font:inherit;padding:10px 14px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text);cursor:pointer}.rental-detail>button:focus-visible{outline:3px solid var(--clr-primary)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRentalDetailComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rentalId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  editing = false;revising = false;
  get canRevise(): boolean { const r = this.rental;const state = this.context.snapshot;return !!r && state.status === 'ready' && state.company?.id === this.scope?.companyId && state.agency?.id === this.scope?.agencyId && r.bureau === this.scope?.agencyId && Number.isSafeInteger(r.draftVersion) && r.draftVersion > 0 && r.customerDetailsVisible === true && Number.isSafeInteger(r.client?.id) && r.client.id > 0 && Number.isSafeInteger(r.voiture?.id) && r.voiture.id > 0 && r.reservationStatus === 'pending' && r.pricingStatus === 'accepted_pending_confirmation' && r.acceptedPrice?.status === 'accepted_pending_confirmation' && !!this.acceptedQuote && ['rental.view', 'rental.update', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view', 'rental.agreement_history_view', 'rental.agreement_revise'].every(p => this.context.allows(p)); }

  get canEdit(): boolean { const r = this.rental;const state = this.context.snapshot;return !!r && state.status === 'ready' && state.company?.id === this.scope?.companyId && state.agency?.id === this.scope?.agencyId && r.bureau === this.scope?.agencyId && Number.isSafeInteger(r.draftVersion) && r.draftVersion > 0 && r.customerDetailsVisible === true && Number.isSafeInteger(r.client?.id) && r.client.id > 0 && Number.isSafeInteger(r.voiture?.id) && r.voiture.id > 0 && r.reservationStatus === 'pending' && r.pricingStatus === 'review_required' && !r.acceptedPrice && ['rental.view', 'rental.update', 'customer.view', 'vehicle.view'].every(p => this.context.allows(p)); }
  rental: any = null;loading = false;error = '';
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private media: PrivateDocumentService, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  private permits(permission: string): boolean { return !!this.scope && this.context.allowsInAgency(permission, this.scope.agencyId); }
  get financial(): boolean { return this.rental?.amountsVisible === true && this.permits('report.financial_view'); }
  get total(): number | null { return this.financial ? money(this.rental?.total) : null; }
  get paid(): number | null { return this.financial ? money(this.rental?.montantPaye) : null; }
  get customerName(): string { return this.rental?.customerDetailsVisible === true && this.permits('customer.view') ? [text(this.rental?.client?.nom), text(this.rental?.client?.prenom)].filter(Boolean).join(' ') : ''; }
  get carName(): string { return this.permits('vehicle.view') ? [text(this.rental?.voiture?.marque), text(this.rental?.voiture?.modele)].filter(Boolean).join(' ') : ''; }
  get acceptedQuote(): { amount: number; currency: string; at: string } | null {
    const accepted = this.rental?.acceptedPrice;
    const quote = accepted?.snapshot?.quote;
    const canQuote = this.permits('report.financial_view') || (this.permits('customer.view') && this.permits('vehicle.view') && (this.permits('rental.create') || this.permits('rental.update')));
    if (!canQuote || !['customer.view', 'vehicle.view', 'pricing.view', 'policy.view'].every(permission => this.permits(permission)) ||
        !accepted || !this.scope || accepted.companyId !== this.scope.companyId || accepted.agencyId !== this.scope.agencyId || accepted.snapshot?.reservationId !== this.rentalId ||
        !Number.isSafeInteger(accepted.id) || accepted.id < 1 || typeof quote?.currency !== 'string' || !/^[A-Z]{3}$/.test(quote.currency) || typeof accepted.acceptedAt !== 'string') return null;
    const amount = money(quote.estimatedTotal);return amount === null ? null : { amount, currency: quote.currency, at: accepted.acceptedAt };
  }
  status(value: unknown): string {
    const raw = text(value);const labels: Record<string, string> = { in_progress: 'inProgress', review_required: 'workspaceReviewRequired', accepted_pending_confirmation: 'workspaceAcceptedPending', legacy_record: 'workspaceLegacyPrice' };
    return (Object.hasOwn(labels, raw) ? labels[raw] : raw) || '—';
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rental = null;this.loading = false;this.error = '';this.editing = false;this.revising = false; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();const state = this.context.snapshot;
    if (!this.scope || state.status !== 'ready' || state.company?.id !== this.scope.companyId || (state.agency && state.agency.id !== this.scope.agencyId) || !Number.isSafeInteger(this.rentalId) || this.rentalId < 1 || !this.permits('rental.view')) { this.error = 'loadError';return; }
    this.loading = true;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/reservation/${this.rentalId}`, { headers: this.media.headers(this.scope) }).subscribe({
      next: rental => { this.loading = false;if (rental?.id !== this.rentalId || rental?.bureau !== this.scope.agencyId) { this.error = 'loadError';return; }this.rental = rental; },
      error: () => { this.loading = false;this.error = 'loadError'; },
    }));
  }
}
