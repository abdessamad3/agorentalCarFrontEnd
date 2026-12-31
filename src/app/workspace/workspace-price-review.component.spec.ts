import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspacePriceReviewComponent } from './workspace-price-review.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Scoped server quote review and acceptance', () => {
  let fixture: ComponentFixture<WorkspacePriceReviewComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const permissions = ['rental.view', 'rental.update', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view', 'rental.price_accept'];
  const rental = { id: 42, bureau: 11, draftVersion: 1, reservationStatus: 'pending', pricingStatus: 'review_required', customerDetailsVisible: true, client: { id: 1 }, voiture: { id: 2 }, dateDebut: '2030-01-02T10:00', dateFin: '2030-01-04T11:00', lieuLivraison: 'Airport', lieuRetour: null };
  function candidate() { return { reservationId: 42, draftVersion: 1, request: { clientId: 1, vehicleId: 2, dateDebut: '2030-01-02T10:00:00+01:00', dateFin: '2030-01-04T11:00:00+01:00', lieuLivraison: 'Airport', lieuRetour: null }, policySnapshot: { companyVersion: 0, agencyVersion: 0, effective: { timezone: 'Africa/Casablanca' }, sources: { minimumRentalDays: 'default' } }, quote: { status: 'review_required', basis: 'policy_and_seasonal_booking', currency: 'MAD', baseDailyPrice: '250.00', estimatedTotal: '600.00', fullDays: 2, dailyUnits: [ { start: '2030-01-02T10:00:00+01:00', end: '2030-01-03T10:00:00+01:00', dailyPrice: '250.00', rule: null }, { start: '2030-01-03T10:00:00+01:00', end: '2030-01-04T10:00:00+01:00', dailyPrice: '300.00', rule: { id: 4, version: 2, type: 'fixed', value: '50.00' } } ], extraHours: { enabled: true, chargedHours: 1, hourlyPrice: '50.00', amount: '50.00', dailyCap: '250.00' }, policyChecksPassed: true, policyViolations: [], uncheckedRequirements: ['employee_call_and_customer_validation'] } }; }
  function proof(snapshot: any, reason = 'Reviewed price') { return { id: 9, companyId: 7, agencyId: 11, status: 'accepted_pending_confirmation', acceptedAt: '2026-12-31T10:00:00Z', acceptedBy: 10, reason, snapshot }; }
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspacePriceReviewComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(grants = permissions, aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['employee'], permissions: grants } });
    fixture = TestBed.createComponent(WorkspacePriceReviewComponent);fixture.componentRef.setInput('rental', { ...rental });fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.detectChanges();return fixture.componentInstance;
  }
  function preview(component: WorkspacePriceReviewComponent, data: any = candidate()) { component.preview();const request = http.expectOne('/api/reservation/42/pricing-preview');expect(request.request.body).toEqual({ expectedVersion: 1 });expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush(data);return data; }
  it('does not preview automatically and renders only the validated server total and breakdown', () => {
    const component = start();http.expectNone('/api/reservation/42/pricing-preview');preview(component);fixture.detectChanges();expect(component.review.quote.estimatedTotal).toBe('600.00');expect(component.dailyRows[1].dailyPrice).toBe('300.00');expect(fixture.nativeElement.textContent).toContain('600.00 MAD');http.expectNone(req => req.method === 'POST');
  });
  it('submits the complete reviewed snapshot unchanged with a reason, version and explicit scope', () => {
    const component = start();const reviewed = preview(component);const accepted = jasmine.createSpy();component.accepted.subscribe(accepted);component.reason = ' Reviewed price ';component.accept();const request = http.expectOne('/api/reservation/42/accept-price');expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.body).toEqual({ expectedVersion: 1, reviewedQuote: reviewed, reason: 'Reviewed price' });request.flush(proof(reviewed));expect(accepted).toHaveBeenCalledWith(9);http.expectNone(req => req.method === 'POST');
  });
  it('requires the separate price-accept grant even when the owner label is true', () => {
    const component = start(permissions.filter(permission => permission !== 'rental.price_accept'));preview(component);component.reason = 'Reviewed price';component.accept();expect(component.canAccept).toBeFalse();http.expectNone('/api/reservation/42/accept-price');
  });
  it('does not combine aggregate agency rights into preview or acceptance authority', () => {
    const component = start(permissions, true);component.preview();component.accept();expect(component.eligible).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('blocks acceptance for server policy violations instead of modifying the policy or price', () => {
    const component = start();const data: any = candidate();data.quote.policyChecksPassed = false;data.quote.policyViolations = ['minimum_rental_days'];preview(component, data);component.reason = 'Reviewed price';component.accept();expect(component.canAccept).toBeFalse();expect(component.review.quote.policyViolations).toEqual(['minimum_rental_days']);http.expectNone('/api/reservation/42/accept-price');
  });
  it('requires a nonempty reason after reviewing the price', () => {
    const component = start();preview(component);component.reason = '   ';component.accept();http.expectNone('/api/reservation/42/accept-price');
  });
  it('rejects a quote for a different reservation instead of displaying or accepting it', () => {
    const component = start();preview(component, { ...candidate(), reservationId: 99 });expect(component.review).toBeNull();expect(component.error).toBe('workspaceInvalidQuote');component.reason = 'Reviewed price';component.accept();http.expectNone('/api/reservation/42/accept-price');
  });
  it('rejects an echoed acceptance whose retained quote differs from the reviewed snapshot', () => {
    const component = start();preview(component);const accepted = jasmine.createSpy();component.accepted.subscribe(accepted);component.reason = 'Reviewed price';component.accept();const changed = candidate();changed.quote.estimatedTotal = '999.00';http.expectOne('/api/reservation/42/accept-price').flush(proof(changed));expect(accepted).not.toHaveBeenCalled();expect(component.error).toBe('workspaceInvalidQuote');
  });
  it('ignores object key order while preserving list order and scalar types in acceptance evidence', () => {
    const component = start();const reviewed = preview(component);const accepted = jasmine.createSpy();component.accepted.subscribe(accepted);component.reason = 'Reviewed price';component.accept();const reordered = Object.fromEntries(Object.entries(reviewed).reverse());http.expectOne('/api/reservation/42/accept-price').flush(proof(reordered));expect(accepted).toHaveBeenCalledWith(9);
  });
  it('does not accept an echoed snapshot with reordered daily units', () => {
    const component = start();preview(component);const accepted = jasmine.createSpy();component.accepted.subscribe(accepted);component.reason = 'Reviewed price';component.accept();const changed = candidate();changed.quote.dailyUnits.reverse();http.expectOne('/api/reservation/42/accept-price').flush(proof(changed));expect(accepted).not.toHaveBeenCalled();expect(component.error).toBe('workspaceInvalidQuote');
  });
  it('invalidates a stale quote on version conflict without automatic repricing or retry', () => {
    const component = start();preview(component);component.reason = 'Reviewed price';component.accept();http.expectOne('/api/reservation/42/accept-price').flush({ message: 'The request changed.' }, { status: 409, statusText: 'Conflict' });expect(component.review).toBeNull();expect(component.error).toBe('The request changed.');http.expectNone(req => req.method === 'POST');
  });
  it('retains an identical command for an explicit retry after a temporary failure', () => {
    const component = start();const reviewed = preview(component);component.reason = 'Reviewed price';component.accept();const first = http.expectOne('/api/reservation/42/accept-price');const body = first.request.body;first.flush({}, { status: 503, statusText: 'Unavailable' });component.accept();const retry = http.expectOne('/api/reservation/42/accept-price');expect(retry.request.body).toEqual(body);retry.flush(proof(reviewed));
  });
  it('cancels a previous agency acceptance and clears private quote/reason state on context change', () => {
    const component = start();preview(component);const accepted = jasmine.createSpy();component.accepted.subscribe(accepted);component.reason = 'Private reason';component.accept();const pending = http.expectOne('/api/reservation/42/accept-price');context.clear();expect(pending.cancelled).toBeTrue();expect(component.review).toBeNull();expect(component.reason).toBe('');expect(component.busy).toBeFalse();expect(accepted).not.toHaveBeenCalled();
  });
  it('cannot accept a cached quote after the input version changes', () => {
    const component = start();preview(component);component.rental.draftVersion = 2;component.reason = 'Reviewed price';component.accept();expect(component.canAccept).toBeFalse();http.expectNone('/api/reservation/42/accept-price');
  });
});
