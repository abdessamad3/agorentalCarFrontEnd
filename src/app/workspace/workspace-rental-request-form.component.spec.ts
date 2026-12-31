import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspaceRentalRequestFormComponent } from './workspace-rental-request-form.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Scoped pending rental intake', () => {
  let fixture: ComponentFixture<WorkspaceRentalRequestFormComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const permissions = ['rental.create', 'customer.view', 'vehicle.view'];
  const meta = { page: 1, totalPages: 1, total: 1 };
  const from = '2027-01-02T10:00';const to = '2027-01-04T10:00';
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceRentalRequestFormComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(grants = permissions, aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['employee'], permissions: grants } });
    fixture = TestBed.createComponent(WorkspaceRentalRequestFormComponent);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.detectChanges();return fixture.componentInstance;
  }
  function customers() { const request = http.expectOne(req => req.url === '/api/client');request.flush({ data: [{ id: 1, bureauId: 11, nom: 'Customer', telephone: '0600000001' }], meta }); }
  function ready() {
    const component = start();customers();component.form.patchValue({ clientId: 1, dateDebut: from, dateFin: to });component.loadVehicles();http.expectOne(req => req.url === '/api/voiture').flush({ data: [{ id: 2, bureau: 11, marque: 'Car', modele: 'One', availabilityForPeriod: 'disponible' }], meta });component.form.patchValue({ voitureId: 2 });return component;
  }
  it('creates only a pending request using scoped looked-up IDs and company-local date strings', () => {
    const component = ready();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ lieuLivraison: ' Airport ' });component.submit();const request = http.expectOne('/api/reservation');expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');expect(request.request.body).toEqual({ clientId: 1, voitureId: 2, dateDebut: from, dateFin: to, lieuLivraison: 'Airport' });expect(component.form.disabled).toBeTrue();request.flush({ id: 42, draftVersion: 1, reservationStatus: 'pending', pricingStatus: 'review_required' });expect(saved).toHaveBeenCalledWith(42);http.expectNone(req => req.method === 'POST');
  });
  it('queries eligible cars for the full selected period without a legacy bureau cache', () => {
    localStorage.setItem('company_bureau_id', '999');const component = start();customers();http.expectNone(req => req.url === '/api/voiture');component.form.patchValue({ dateDebut: from, dateFin: to });component.loadVehicles();const request = http.expectOne(req => req.url === '/api/voiture');expect(request.request.params.get('dateDebut')).toBe(from);expect(request.request.params.get('dateFin')).toBe(to);expect(request.request.params.get('availability')).toBe('disponible');expect(request.request.params.has('bureauId')).toBeFalse();expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ data: [], meta: { ...meta, total: 0 } });
  });
  it('requires both relation-view permissions before any lookup or intake request', () => {
    const component = start(['rental.create', 'vehicle.view']);expect(component.authorized).toBeFalse();component.loadCustomers();component.submit();http.expectNone(req => req.url === '/api/client' || req.url === '/api/reservation');
  });
  it('does not combine aggregate agency rights into creation authority', () => {
    const component = start(permissions, true);expect(component.authorized).toBeFalse();component.submit();http.expectNone(req => req.url === '/api/client' || req.url === '/api/reservation');
  });
  it('cancels old-period availability and clears selected car when dates change', () => {
    const component = start();customers();component.form.patchValue({ dateDebut: from, dateFin: to });component.loadVehicles();const pending = http.expectOne(req => req.url === '/api/voiture');component.form.patchValue({ dateFin: '2027-01-05T10:00' });expect(pending.cancelled).toBeTrue();expect(component.vehiclePage).toBeNull();expect(component.form.get('voitureId')?.value).toBeNull();
  });
  it('rejects IDs outside the current scoped lookup results', () => {
    const component = ready();component.form.patchValue({ clientId: 999 });component.submit();expect(component.error).toBe('formInvalid');http.expectNone('/api/reservation');
  });
  it('requires a new availability check even if dates were changed without firing control events', () => {
    const component = ready();component.form.patchValue({ dateFin: '2027-01-05T10:00' }, { emitEvent: false });component.submit();expect(component.error).toBe('formInvalid');http.expectNone('/api/reservation');
  });
  it('restarts lookup pagination for a changed customer search and never retains a no-longer-listed selection', () => {
    const component = start();customers();component.form.patchValue({ clientId: 1, customerSearch: 'New name' });component.loadCustomers(2);const request = http.expectOne(req => req.url === '/api/client');expect(request.request.params.get('page')).toBe('1');expect(request.request.params.get('search')).toBe('New name');expect(component.form.get('clientId')?.value).toBeNull();request.flush({ data: [], meta: { ...meta, total: 0 } });
  });
  it('preserves the request on a real availability conflict without cancelling competitors or retrying', () => {
    const component = ready();component.submit();http.expectOne('/api/reservation').flush({ message: 'This vehicle is booked or needs preparation in that interval.' }, { status: 409, statusText: 'Conflict' });expect(component.error).toContain('booked');expect(component.form.enabled).toBeTrue();expect(component.form.get('clientId')?.value).toBe(1);expect(component.form.get('dateDebut')?.value).toBe(from);http.expectNone(req => req.method === 'POST');
  });
  it('does not treat an unexpected confirmed response as a safely created pending request', () => {
    const component = ready();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.submit();http.expectOne('/api/reservation').flush({ id: 42, draftVersion: 1, reservationStatus: 'confirmed', pricingStatus: 'confirmed' });expect(saved).not.toHaveBeenCalled();expect(component.error).toBe('genericCreateFailed');
  });
  it('cancels pending writes and erases lookups and typed searches when company context changes', () => {
    const component = ready();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ customerSearch: 'Private name' });component.submit();const request = http.expectOne('/api/reservation');context.clear();expect(request.cancelled).toBeTrue();expect(component.customerPage).toBeNull();expect(component.vehiclePage).toBeNull();expect(component.form.get('customerSearch')?.value).toBe('');expect(component.saving).toBeFalse();expect(saved).not.toHaveBeenCalled();
  });
  it('requires an actual increasing period without inventing dates or an initial price', () => {
    const component = start();customers();component.submit();expect(component.error).toBe('workspaceDateError');expect(component.form.get('dateDebut')?.value).toBe('');component.form.patchValue({ dateDebut: to, dateFin: from });component.loadVehicles();expect(component.vehicleError).toBe('workspaceDateError');http.expectNone(req => req.url === '/api/voiture' || req.url === '/api/reservation');
  });
});
