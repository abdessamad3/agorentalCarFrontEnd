import { WorkspaceRentalCancellationComponent } from './workspace-rental-cancellation.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { By } from '@angular/platform-browser';
import { WorkspaceRentalPaymentsComponent } from './workspace-rental-payments.component';
import { WorkspaceRentalRequestFormComponent } from './workspace-rental-request-form.component';
import { WorkspaceRentalFollowUpsComponent } from './workspace-rental-follow-ups.component';
import { WorkspaceRentalConfirmationComponent } from './workspace-rental-confirmation.component';
import { WorkspacePriceReviewComponent } from './workspace-price-review.component';
import { WorkspaceRentalDetailComponent } from './workspace-rental-detail.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Scoped rental detail and retained quote visibility', () => {
  let fixture: ComponentFixture<WorkspaceRentalDetailComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const all = ['rental.view', 'customer.view', 'vehicle.view', 'report.financial_view', 'pricing.view', 'policy.view'];
  const accepted = { id: 9, companyId: 7, agencyId: 11, acceptedAt: '2026-12-01T10:00:00+00:00', snapshot: { reservationId: 42, quote: { estimatedTotal: '500.00', currency: 'MAD' } } };
  const rental = { id: 42, bureau: 11, reservationStatus: 'confirmed', pricingStatus: 'confirmed', dateDebut: '2027-01-02T10:00', dateFin: '2027-01-04T10:00', amountsVisible: true, customerDetailsVisible: true, paymentStatus: 'partial', total: '700.00', montantPaye: '200.00', client: { nom: 'Customer', telephone: '0600000001' }, voiture: { marque: 'Car', modele: 'One', prixJour: '999.00' }, acceptedPrice: accepted };
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceRentalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(permissions = ['rental.view'], aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });
    const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['staff'], permissions: agency.id === 12 ? all : permissions } });
    fixture = TestBed.createComponent(WorkspaceRentalDetailComponent);fixture.componentRef.setInput('rentalId', 42);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.detectChanges();return http.expectOne('/api/reservation/42');
  }
  it('uses explicit record headers and keeps operational state independent of denied money and identity fields', () => {
    const request = start();expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush(rental);fixture.detectChanges();expect(fixture.componentInstance.financial).toBeFalse();expect(fixture.componentInstance.customerName).toBe('');expect(fixture.componentInstance.carName).toBe('');expect(fixture.componentInstance.acceptedQuote).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('Customer');expect(fixture.nativeElement.textContent).not.toContain('700.00');expect(fixture.componentInstance.rental.reservationStatus).toBe('confirmed');
  });
  it('honors backend visibility even for an agency financial viewer', () => {
    start(all).flush({ ...rental, amountsVisible: false, customerDetailsVisible: false });expect(fixture.componentInstance.financial).toBeFalse();expect(fixture.componentInstance.total).toBeNull();expect(fixture.componentInstance.customerName).toBe('');
  });
  it('uses the accepted snapshot amount instead of a current car rate or current posted total', () => {
    start(all).flush(rental);fixture.detectChanges();expect(fixture.componentInstance.acceptedQuote).toEqual({ amount: 500, currency: 'MAD', at: accepted.acceptedAt });expect(fixture.componentInstance.total).toBe(700);expect(fixture.componentInstance.paid).toBe(200);expect(fixture.nativeElement.textContent).not.toContain('999.00');http.expectNone('/api/voiture');http.expectNone(req => req.method === 'POST');
  });
  it('does not borrow another agency financial or pricing permissions in aggregate view', () => {
    start(['rental.view'], true).flush(rental);expect(fixture.componentInstance.financial).toBeFalse();expect(fixture.componentInstance.total).toBeNull();expect(fixture.componentInstance.acceptedQuote).toBeNull();expect(fixture.componentInstance.customerName).toBe('');
  });
  it('requires the accepted evidence to identify this reservation and company', () => {
    start(all).flush({ ...rental, acceptedPrice: { ...accepted, snapshot: { ...accepted.snapshot, reservationId: 99 } } });expect(fixture.componentInstance.acceptedQuote).toBeNull();
  });
  it('rejects a foreign rental agency before setting any detail state', () => {
    start(all).flush({ ...rental, bureau: 999 });expect(fixture.componentInstance.rental).toBeNull();expect(fixture.componentInstance.error).toBe('loadError');
  });
  it('cancels a pending response before a company context is cleared', () => {
    const request = start();context.clear();expect(request.cancelled).toBeTrue();expect(fixture.componentInstance.rental).toBeNull();expect(fixture.componentInstance.acceptedQuote).toBeNull();
  });
  it('distinguishes actual zero and absent monetary fields without computing a replacement balance', () => {
    start(all).flush({ id: 42, bureau: 11, amountsVisible: true, total: '0.00' });expect(fixture.componentInstance.total).toBe(0);expect(fixture.componentInstance.paid).toBeNull();
  });
  it('allows an authorized rental agent to see an accepted quote without exposing collected payments', () => {
    start(['rental.view', 'customer.view', 'vehicle.view', 'rental.update', 'pricing.view', 'policy.view']).flush({ ...rental, amountsVisible: false });expect(fixture.componentInstance.acceptedQuote?.amount).toBe(500);expect(fixture.componentInstance.paid).toBeNull();expect(fixture.componentInstance.financial).toBeFalse();
  });
  it('ignores malformed quote currency or amount instead of inventing a default', () => {
    start(all).flush({ ...rental, acceptedPrice: { ...accepted, snapshot: { ...accepted.snapshot, quote: { estimatedTotal: null, currency: 'unknown' } } } });expect(fixture.componentInstance.acceptedQuote).toBeNull();
  });
  it('accepts a reviewed price through the real child component and reloads the current pending agreement', () => {
    const pending = { ...rental, draftVersion: 1, reservationStatus: 'pending', pricingStatus: 'review_required', amountsVisible: false, acceptedPrice: undefined, client: { ...rental.client, id: 1 }, voiture: { ...rental.voiture, id: 2 } };
    start([...all, 'rental.update', 'rental.price_accept']).flush(pending);fixture.detectChanges();const widget = fixture.debugElement.query(By.directive(WorkspacePriceReviewComponent)).componentInstance as WorkspacePriceReviewComponent;widget.preview();
    const review = { reservationId: 42, draftVersion: 1, request: { clientId: 1, vehicleId: 2, dateDebut: '2027-01-02T10:00:00+01:00', dateFin: '2027-01-04T10:00:00+01:00', lieuLivraison: null, lieuRetour: null }, policySnapshot: { companyVersion: 0, agencyVersion: 0, effective: { timezone: 'Africa/Casablanca' } }, quote: { status: 'review_required', basis: 'policy_and_seasonal_booking', currency: 'MAD', baseDailyPrice: '250.00', estimatedTotal: '500.00', fullDays: 2, dailyUnits: [ { start: '2027-01-02T10:00:00+01:00', end: '2027-01-03T10:00:00+01:00', dailyPrice: '250.00', rule: null }, { start: '2027-01-03T10:00:00+01:00', end: '2027-01-04T10:00:00+01:00', dailyPrice: '250.00', rule: null } ], extraHours: { enabled: false, chargedHours: 0, hourlyPrice: '0.00', amount: '0.00', dailyCap: null }, policyChecksPassed: true, policyViolations: [] } };
    http.expectOne('/api/reservation/42/pricing-preview').flush(review);widget.reason = 'Reviewed price';widget.accept();const proof = { id: 9, companyId: 7, agencyId: 11, status: 'accepted_pending_confirmation', acceptedAt: accepted.acceptedAt, reason: 'Reviewed price', snapshot: review };http.expectOne('/api/reservation/42/accept-price').flush(proof);http.expectOne('/api/reservation/42').flush({ ...pending, draftVersion: 2, pricingStatus: 'accepted_pending_confirmation', acceptedPrice: proof });fixture.detectChanges();expect(fixture.componentInstance.acceptedQuote?.amount).toBe(500);expect(fixture.componentInstance.rental.reservationStatus).toBe('pending');expect(fixture.componentInstance.financial).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('records actual customer approval, reloads its version, then explicitly confirms and refreshes without payment', () => {
    const pending = { ...rental, draftVersion: 2, reservationStatus: 'pending', pricingStatus: 'accepted_pending_confirmation', amountsVisible: false, acceptedPrice: { ...accepted, status: 'accepted_pending_confirmation' } };
    start([...all, 'rental.follow_up_view', 'rental.follow_up_record', 'rental.customer_validate', 'rental.confirm']).flush(pending);fixture.detectChanges();
    let calls = fixture.debugElement.query(By.directive(WorkspaceRentalFollowUpsComponent)).componentInstance as WorkspaceRentalFollowUpsComponent;
    calls.load();http.expectOne(r => r.url === '/api/reservation/42/follow-ups' && r.method === 'GET').flush({ data: [], latestDecision: null, requestVersion: 2, meta: { total: 0, page: 1, limit: 20 } });
    calls.outcome = 'customer_approved';calls.record();const decision = { id: 5, actorUserId: 10, requestVersion: 3, outcome: 'customer_approved', notes: null, acceptedPriceId: 9, occurredAt: '2026-12-31T09:00:00+00:00', nextFollowUpAt: null, createdAt: '2026-12-31T09:00:00+00:00' };
    http.expectOne(r => r.url === '/api/reservation/42/follow-ups' && r.method === 'POST').flush(decision);http.expectOne('/api/reservation/42').flush({ ...pending, draftVersion: 3 });fixture.detectChanges();
    calls = fixture.debugElement.query(By.directive(WorkspaceRentalFollowUpsComponent)).componentInstance;calls.load();http.expectOne(r => r.url === '/api/reservation/42/follow-ups' && r.method === 'GET').flush({ data: [decision], latestDecision: decision, requestVersion: 3, meta: { total: 1, page: 1, limit: 20 } });fixture.detectChanges();
    const confirmation = fixture.debugElement.query(By.directive(WorkspaceRentalConfirmationComponent)).componentInstance as WorkspaceRentalConfirmationComponent;expect(confirmation.eligible).toBeTrue();http.expectNone('/api/reservation/42/confirm');confirmation.reason = 'Customer approved';confirmation.confirm();
    const req = http.expectOne('/api/reservation/42/confirm');expect(req.request.body).toEqual({ expectedVersion: 3, acceptedPriceId: 9, customerDecisionId: 5, reason: 'Customer approved' });req.flush({ id: 8, reservationId: 42, status: 'confirmed', sourceVersion: 3, requestVersion: 4, reason: 'Customer approved', agreedTotal: '500.00', acceptedPriceId: 9, customerDecisionId: 5 });
    http.expectOne('/api/reservation/42').flush({ ...pending, draftVersion: 4, reservationStatus: 'confirmed', pricingStatus: 'confirmed' });fixture.detectChanges();expect(fixture.componentInstance.rental.reservationStatus).toBe('confirmed');expect(fixture.componentInstance.financial).toBeFalse();http.expectNone(r => r.method === 'POST');
  });

  it('edits an unaccepted pending request in the shared form then reloads its actual version', () => {
    const pending = { ...rental, draftVersion: 1, reservationStatus: 'pending', pricingStatus: 'review_required', acceptedPrice: undefined, amountsVisible: false, client: { ...rental.client, id: 1 }, voiture: { ...rental.voiture, id: 2 } };
    start([...all, 'rental.update']).flush(pending);fixture.detectChanges();expect(fixture.componentInstance.canEdit).toBeTrue();fixture.componentInstance.editing = true;fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(WorkspaceRentalRequestFormComponent)).componentInstance as WorkspaceRentalRequestFormComponent;form.form.patchValue({ lieuRetour: 'Office' });form.submit();const req = http.expectOne('/api/reservation/42');expect(req.request.method).toBe('PUT');expect(req.request.body).toEqual({ expectedVersion: 1, lieuRetour: 'Office' });req.flush({ id: 42, draftVersion: 2, reservationStatus: 'pending', pricingStatus: 'review_required' });http.expectOne('/api/reservation/42').flush({ ...pending, draftVersion: 2, lieuRetour: 'Office' });fixture.detectChanges();expect(fixture.componentInstance.editing).toBeFalse();expect(fixture.componentInstance.rental.draftVersion).toBe(2);expect(fixture.componentInstance.rental.lieuRetour).toBe('Office');http.expectNone(r => r.method === 'POST');
  });

  it('uses the dedicated accepted-agreement revision action and reloads the request for fresh price review', () => {
    const pending = { ...rental, draftVersion: 2, reservationStatus: 'pending', pricingStatus: 'accepted_pending_confirmation', acceptedPrice: { ...accepted, status: 'accepted_pending_confirmation' }, amountsVisible: false, client: { ...rental.client, id: 1 }, voiture: { ...rental.voiture, id: 2 }, lieuLivraison: 'Airport', lieuRetour: null };
    start([...all, 'rental.update', 'rental.agreement_revise', 'rental.agreement_history_view']).flush(pending);fixture.detectChanges();expect(fixture.componentInstance.canEdit).toBeFalse();expect(fixture.componentInstance.canRevise).toBeTrue();fixture.componentInstance.revising = true;fixture.componentInstance.editing = true;fixture.detectChanges();const form = fixture.debugElement.query(By.directive(WorkspaceRentalRequestFormComponent)).componentInstance as WorkspaceRentalRequestFormComponent;form.form.patchValue({ lieuLivraison: 'Office', revisionReason: 'New delivery location' });form.submit();
    const req = http.expectOne('/api/reservation/42/revise-agreement');expect(req.request.body).toEqual({ expectedVersion: 2, acceptedPriceId: 9, reason: 'New delivery location', changes: { lieuLivraison: 'Office' } });req.flush({ id: 8, reservationId: 42, status: 'review_required', sourceVersion: 2, requestVersion: 3, previousAcceptedPriceId: 9, reason: 'New delivery location', after: { clientId: 1, vehicleId: 2, dateDebut: pending.dateDebut + ':00', dateFin: pending.dateFin + ':00', lieuLivraison: 'Office', lieuRetour: null } });
    http.expectOne('/api/reservation/42').flush({ ...pending, draftVersion: 3, pricingStatus: 'review_required', acceptedPrice: undefined, lieuLivraison: 'Office' });fixture.detectChanges();expect(fixture.componentInstance.rental.reservationStatus).toBe('pending');expect(fixture.componentInstance.rental.pricingStatus).toBe('review_required');expect(fixture.componentInstance.revising).toBeFalse();expect(fixture.componentInstance.acceptedQuote).toBeNull();http.expectNone(r => r.method === 'POST' || r.method === 'PUT');
  });

  it('records an actual scoped payment and reloads the confirmed rental without granting account balance access', () => {
    const confirmed = { ...rental, draftVersion: 4, total: '500.00', montantPaye: '0.00', amountsVisible: false };
    start([...all.filter(p => p !== 'report.financial_view'), 'payment.record']).flush(confirmed);fixture.detectChanges();const payments = fixture.debugElement.query(By.directive(WorkspaceRentalPaymentsComponent)).componentInstance as WorkspaceRentalPaymentsComponent;
    payments.loadHistory();http.expectOne(r => r.url === '/api/reservation/42/payments' && r.method === 'GET').flush({ data: [], requestVersion: 4, meta: { total: 0, page: 1, limit: 20 } });payments.loadAccounts();http.expectOne(r => r.url === '/api/financial-accounts/receiving-options').flush({ data: [{ id: 3, name: 'Agency cash', kind: 'cash' }], meta: { total: 1, page: 1, limit: 20 } });payments.accountId = 3;payments.amount = '300';payments.receivedAt = '2026-01-02T10:00';payments.reason = 'Received advance';payments.record();
    const req = http.expectOne(r => r.url === '/api/reservation/42/payments' && r.method === 'POST');expect(req.request.body.amount).toBe('300.00');req.flush({ id: 8, reservationId: 42, paymentId: 10, accountId: 3, ledgerEntryId: 11, paymentStatus: 'payee', amount: '300.00', rentalAllocatedAmount: '300.00', customerCreditAmount: '0.00', retainExcessAsCredit: false, outstandingAfterPayment: '200.00', currency: 'MAD', receivedAt: req.request.body.receivedAt, recordedAt: '2026-12-31T10:00:00Z', actorUserId: 10, sourceVersion: 4, requestVersion: 5, acceptedPriceId: 9, confirmationId: 6, reason: 'Received advance' });
    http.expectOne('/api/reservation/42').flush({ ...confirmed, draftVersion: 5, paymentStatus: 'partial' });fixture.detectChanges();expect(fixture.componentInstance.rental.draftVersion).toBe(5);expect(fixture.componentInstance.rental.reservationStatus).toBe('confirmed');expect(fixture.componentInstance.financial).toBeFalse();expect(fixture.componentInstance.paid).toBeNull();http.expectNone(r => r.url === '/api/financial-accounts' || r.url === '/api/financial-accounts/3' || r.method === 'POST');
  });

  it('uses the real pending cancellation child and reloads authoritative rental state after proof', () => { start([...all, 'rental.update', 'rental.cancel']).flush({ ...rental, draftVersion: 5, reservationStatus: 'pending', pricingStatus: 'unpriced', total: '0.00', montantPaye: '0.00', acceptedPrice: null });fixture.detectChanges();const child = fixture.debugElement.query(By.directive(WorkspaceRentalCancellationComponent)).componentInstance as WorkspaceRentalCancellationComponent;expect(child.eligible).toBeTrue();child.initiator = 'customer';child.reason = 'Customer requested cancellation';child.confirmed = true;child.cancel();http.expectOne('/api/reservation/42/cancel').flush({ id: 12, reservationId: 42, status: 'cancelled', actorUserId: 10, sourceVersion: 5, requestVersion: 6, initiator: 'customer', reason: 'Customer requested cancellation', cancelledAt: '2026-01-03T10:00:00Z', originalStatus: 'pending', originalPostedTotal: '0.00', acceptedPriceId: null, confirmationId: null, calculatedFee: '0.00', feePendingReview: '0.00', financialReviewRequired: false, feeDebtPosted: false, outstandingFeeDebt: '0.00', collectedFeeAmount: '0.00', amountToRefund: '0.00', cashRefundRecorded: false });http.expectOne('/api/reservation/42').flush({ ...rental, draftVersion: 6, reservationStatus: 'annulee', total: '0.00' });fixture.detectChanges();expect(fixture.componentInstance.rental.reservationStatus).toBe('annulee'); });

});
