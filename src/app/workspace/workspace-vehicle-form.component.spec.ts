import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspaceVehicleFormComponent } from './workspace-vehicle-form.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Selected-agency vehicle form', () => {
  let fixture: ComponentFixture<WorkspaceVehicleFormComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const permissions = ['vehicle.create', 'vehicle.update', 'pricing.manage'];
  const car = { id: 42, bureau: 11, marque: 'Dacia', modele: 'Sandero', annee: 2024, kilometrageActuel: 15000, typeCarburant: 'essence', prixJour: '250.00', climatisation: true, voitureStatus: 'disponible', prixAchat: '50000.00', image: '/legacy.jpg' };
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceVehicleFormComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(grants = permissions, existing: any = null, aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['staff'], permissions: grants } });
    fixture = TestBed.createComponent(WorkspaceVehicleFormComponent);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.componentRef.setInput('vehicle', existing);fixture.detectChanges();return fixture.componentInstance;
  }
  function fill(component: WorkspaceVehicleFormComponent) { component.form.patchValue({ marque: ' Dacia ', modele: 'Sandero', annee: '2024', kilometrageActuel: 15000, typeCarburant: 'essence', prixJour: '250,5' }); }
  it('sends scoped typed profile fields and an exact decimal price without hidden lifecycle or purchase data', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);fill(component);component.submit();const request = http.expectOne('/api/workspaces/vehicles');expect(request.request.method).toBe('POST');expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');expect(request.request.body).toEqual({ marque: 'Dacia', modele: 'Sandero', annee: 2024, kilometrageActuel: 15000, typeCarburant: 'essence', prixJour: '250.50', climatisation: false });request.flush({ id: 42, companyId: 7, agencyId: 11 });expect(saved).toHaveBeenCalledWith(42);
  });
  it('does not infer creation authority from an owner label or a pricing grant alone', () => {
    const component = start(['vehicle.view', 'pricing.manage']);fill(component);component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('requires both creation and rate management for a new complete profile', () => {
    const component = start(['vehicle.create']);fill(component);component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('does not combine aggregate agency permissions into a write scope', () => {
    const component = start(permissions, null, true);fill(component);component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('keeps rate fields disabled for metadata-only editors and omits even a programmatically changed rate', () => {
    const component = start(['vehicle.update'], car);expect(component.form.get('prixJour')?.disabled).toBeTrue();component.form.patchValue({ couleur: 'red', prixJour: '999.00' });component.submit();const request = http.expectOne('/api/workspaces/vehicles/42');expect(request.request.method).toBe('PUT');expect(request.request.body).toEqual({ couleur: 'red' });request.flush({ id: 42 });
  });
  it('sends only an explicitly changed rate and never copies old purchase/image/status fields', () => {
    const component = start(permissions, car);component.form.patchValue({ prixJour: '999,9' });component.submit();const request = http.expectOne('/api/workspaces/vehicles/42');expect(request.request.body).toEqual({ prixJour: '999.90' });request.flush({ id: 42 });
  });
  it('leaves unknown actual year, mileage and price empty rather than fabricating defaults', () => {
    const component = start();component.submit();expect(component.form.invalid).toBeTrue();expect(component.form.get('annee')?.value).toBe('');expect(component.form.get('kilometrageActuel')?.value).toBe('');expect(component.form.get('prixJour')?.value).toBe('');http.expectNone(req => req.method === 'POST');
  });
  it('rejects fractional integer fields and sub-cent prices before a request', () => {
    const component = start();fill(component);component.form.patchValue({ annee: 2024.5, prixJour: '0.005' });component.submit();expect(component.form.invalid).toBeTrue();http.expectNone(req => req.method === 'POST');
  });
  it('rejects a create response for a different company instead of opening a foreign profile', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);fill(component);component.submit();http.expectOne('/api/workspaces/vehicles').flush({ id: 42, companyId: 8, agencyId: 11 });expect(saved).not.toHaveBeenCalled();expect(component.error).toBe('genericCreateFailed');
  });
  it('cancels a pending write and clears the previous identity form on scope change', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);fill(component);component.submit();const pending = http.expectOne('/api/workspaces/vehicles');context.clear();expect(pending.cancelled).toBeTrue();expect(component.form.get('marque')?.value).toBe('');expect(component.saving).toBeFalse();expect(saved).not.toHaveBeenCalled();
  });
  it('refuses editing a foreign-agency or retired source', () => {
    const component = start(permissions, { ...car, bureau: 12 });component.form.patchValue({ couleur: 'red' });component.submit();expect(component.authorized).toBeFalse();fixture.componentRef.setInput('vehicle', { ...car, voitureStatus: 'vendu' });fixture.detectChanges();component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'PUT');
  });
  it('clears an explicitly emptied optional integer as null rather than replacing it with zero', () => {
    const component = start(permissions, { ...car, places: 5 });component.form.patchValue({ places: '' });component.submit();const request = http.expectOne('/api/workspaces/vehicles/42');expect(request.request.body).toEqual({ places: null });request.flush({ id: 42 });
  });
  it('recognizes the same canonical price as a no-op without sending another write', () => {
    const component = start(permissions, car);const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ prixJour: '250,0' });component.submit();expect(saved).toHaveBeenCalledWith(42);http.expectNone(req => req.method === 'PUT');
  });
  it('preserves entered profile data after a server conflict without retrying or changing vehicle state', () => {
    const component = start(permissions, car);component.form.patchValue({ couleur: 'red' });component.submit();http.expectOne('/api/workspaces/vehicles/42').flush({ message: 'Reload this vehicle.' }, { status: 409, statusText: 'Conflict' });expect(component.error).toBe('Reload this vehicle.');expect(component.form.get('couleur')?.value).toBe('red');expect(component.saving).toBeFalse();http.expectNone(req => req.method === 'PUT');
  });
});
