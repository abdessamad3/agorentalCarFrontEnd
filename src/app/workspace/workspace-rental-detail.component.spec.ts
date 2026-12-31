import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { By } from '@angular/platform-browser';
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
});
