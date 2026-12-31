import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspaceRentalConfirmationComponent } from './workspace-rental-confirmation.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Explicit confirmation of the current customer-approved quote', () => {
  let fixture: ComponentFixture<WorkspaceRentalConfirmationComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const grants = ['rental.confirm', 'rental.view', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view', 'rental.follow_up_view'];
  const acceptedPrice = { id: 9, companyId: 7, agencyId: 11, status: 'accepted_pending_confirmation', snapshot: { reservationId: 42, quote: { estimatedTotal: '500.00', currency: 'MAD' } } };
  const rental = { id: 42, bureau: 11, draftVersion: 3, reservationStatus: 'pending', pricingStatus: 'accepted_pending_confirmation', acceptedPrice };
  const decision = { id: 5, outcome: 'customer_approved', acceptedPriceId: 9, requestVersion: 3 };
  function proof(extra: any = {}) { return { id: 8, reservationId: 42, status: 'confirmed', actorUserId: 10, confirmedAt: '2026-12-31T10:00:00Z', sourceVersion: 3, requestVersion: 4, acceptedPriceId: 9, customerDecisionId: 5, reason: 'Customer called and approved', agreedTotal: '500.00', ...extra }; }
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceRentalConfirmationComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(permissions = grants, aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['manager'], permissions } });
    fixture = TestBed.createComponent(WorkspaceRentalConfirmationComponent);fixture.componentRef.setInput('rental', { ...rental });fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.componentRef.setInput('decision', { ...decision });fixture.componentRef.setInput('reviewedVersion', 3);fixture.detectChanges();const c = fixture.componentInstance;c.reason = ' Customer called and approved ';return c;
  }
  it('requires an explicit action and submits only current evidence, version and reason', () => { const c = start();const confirmed = jasmine.createSpy();c.confirmed.subscribe(confirmed);http.expectNone(r => r.method === 'POST');c.confirm();const req = http.expectOne('/api/reservation/42/confirm');expect(req.request.headers.get('X-Company-ID')).toBe('7');expect(req.request.headers.get('X-Agency-ID')).toBe('11');expect(req.request.body).toEqual({ expectedVersion: 3, acceptedPriceId: 9, customerDecisionId: 5, reason: 'Customer called and approved' });req.flush(proof());expect(confirmed).toHaveBeenCalledTimes(1);c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('requires the separate confirmation grant despite a manager label', () => { const c = start(grants.filter(p => p !== 'rental.confirm'));expect(c.eligible).toBeFalse();c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('rejects aggregate scope even if each agency grants confirmation', () => { const c = start(grants, true);expect(c.eligible).toBeFalse();c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('requires a fresh reviewed history version', () => { const c = start();c.reviewedVersion = 2;c.confirm();expect(c.eligible).toBeFalse();http.expectNone(r => r.method === 'POST'); });
  it('does not treat no answer or a decline as approval', () => { const c = start();for (const outcome of ['no_answer', 'customer_declined']) { c.decision = { ...decision, outcome };c.confirm();expect(c.eligible).toBeFalse(); }http.expectNone(r => r.method === 'POST'); });
  it('does not confirm an approval belonging to another accepted price', () => { const c = start();c.decision = { ...decision, acceptedPriceId: 99 };c.confirm();expect(c.eligible).toBeFalse();http.expectNone(r => r.method === 'POST'); });
  it('rejects a quote from another company or rental', () => { const c = start();c.rental = { ...rental, acceptedPrice: { ...acceptedPrice, companyId: 99 } };expect(c.eligible).toBeFalse();c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('requires a reason rather than inventing call evidence', () => { const c = start();c.reason = ' ';c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('requires refresh after a conflict and never automatically retries or cancels competitors', () => { const c = start();c.confirm();http.expectOne('/api/reservation/42/confirm').flush({}, { status: 409, statusText: 'Conflict' });expect(c.needsReload).toBeTrue();expect(c.error).toBe('workspaceCallReload');c.confirm();http.expectNone(r => r.method === 'POST'); });
  it('requires refresh after an uncertain response instead of claiming success', () => { const c = start();const confirmed = jasmine.createSpy();c.confirmed.subscribe(confirmed);c.confirm();http.expectOne('/api/reservation/42/confirm').flush({}, { status: 503, statusText: 'Unavailable' });expect(c.needsReload).toBeTrue();expect(confirmed).not.toHaveBeenCalled(); });
  it('checks retained amount and evidence IDs in the confirmation proof', () => { const c = start();const confirmed = jasmine.createSpy();c.confirmed.subscribe(confirmed);c.confirm();http.expectOne('/api/reservation/42/confirm').flush(proof({ agreedTotal: '999.00' }));expect(confirmed).not.toHaveBeenCalled();expect(c.needsReload).toBeTrue(); });
  it('cancels a pending write and clears the private reason on context change', () => { const c = start();c.confirm();const req = http.expectOne('/api/reservation/42/confirm');context.clear();expect(req.cancelled).toBeTrue();expect(c.reason).toBe('');expect(c.busy).toBeFalse(); });
  it('does not permit another confirmation on an already confirmed rental', () => { const c = start();c.rental.reservationStatus = 'confirmed';c.confirm();expect(c.eligible).toBeFalse();http.expectNone(r => r.method === 'POST'); });
});
