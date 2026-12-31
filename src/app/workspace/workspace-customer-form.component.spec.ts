import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspaceCustomerFormComponent } from './workspace-customer-form.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Selected-agency customer form', () => {
  let fixture: ComponentFixture<WorkspaceCustomerFormComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const customer = { id: 42, bureauId: 11, nom: 'Existing', telephone: '0600000001', cin: 'RetainedID', outstandingDebt: 800 };
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceCustomerFormComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(permissions = ['customer.create'], existing: any = null, aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['staff'], permissions } });
    fixture = TestBed.createComponent(WorkspaceCustomerFormComponent);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.componentRef.setInput('customer', existing);fixture.detectChanges();return fixture.componentInstance;
  }
  it('creates with only a trimmed name and server-owned agency/creator instead of copying hidden metadata', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ nom: '  New customer  ' });component.submit();const request = http.expectOne('/api/client');expect(request.request.method).toBe('POST');expect(request.request.body).toEqual({ nom: 'New customer' });expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ id: 42 }, { status: 201, statusText: 'Created' });expect(saved).toHaveBeenCalledWith(42);
  });
  it('rejects whitespace-only names while leaving every other field optional', () => {
    const component = start();component.form.patchValue({ nom: '   ' });component.submit();expect(component.form.get('nom')?.hasError('required')).toBeTrue();http.expectNone(req => req.method === 'POST');
  });
  it('does not infer creation permission from the company owner label', () => {
    const component = start(['customer.view']);component.form.patchValue({ nom: 'New' });component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('requires an explicitly selected agency even when all aggregate agencies permit creation', () => {
    const component = start(['customer.create'], null, true);component.form.patchValue({ nom: 'New' });component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('sends only changed profile fields without clearing retained identity or sending financial data', () => {
    const component = start(['customer.update'], customer);component.form.patchValue({ telephone: '0600000002' });component.submit();const request = http.expectOne('/api/client/42');expect(request.request.method).toBe('PUT');expect(request.request.body).toEqual({ telephone: '0600000002' });request.flush({ message: 'Client mis à jour' });
  });
  it('clears an explicitly emptied optional field using null', () => {
    const component = start(['customer.update'], customer);component.form.patchValue({ telephone: '' });component.submit();const request = http.expectOne('/api/client/42');expect(request.request.body).toEqual({ telephone: null });request.flush({});
  });
  it('refuses to edit a customer supplied from another agency', () => {
    const component = start(['customer.update'], { ...customer, bureauId: 12 });component.form.patchValue({ nom: 'Edited' });component.submit();expect(component.authorized).toBeFalse();http.expectNone(req => req.method === 'PUT');
  });
  it('cancels a pending create and discards the previous identity form when context changes', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ nom: 'New' });component.submit();const request = http.expectOne('/api/client');context.clear();expect(request.cancelled).toBeTrue();expect(component.saving).toBeFalse();expect(component.form.get('nom')?.value).toBe('');expect(saved).not.toHaveBeenCalled();
  });
  it('keeps entered data on a duplicate response and never starts a merge or another create automatically', () => {
    const component = start();component.form.patchValue({ nom: 'New', cin: 'ExistingID' });component.submit();http.expectOne('/api/client').flush({ message: 'This identity is already used in the selected agency.' }, { status: 409, statusText: 'Conflict' });expect(component.form.get('cin')?.value).toBe('ExistingID');expect(component.error).toContain('already used');expect(component.saving).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('does not fabricate a new customer ID when a successful create response is malformed', () => {
    const component = start();const saved = jasmine.createSpy();component.saved.subscribe(saved);component.form.patchValue({ nom: 'New' });component.submit();http.expectOne('/api/client').flush({ message: 'Created' });expect(saved).not.toHaveBeenCalled();expect(component.error).toBe('genericCreateFailed');
  });
  it('does not send an unchanged customer profile again', () => {
    const component = start(['customer.update'], customer);const saved = jasmine.createSpy();component.saved.subscribe(saved);component.submit();expect(saved).toHaveBeenCalledWith(42);http.expectNone(req => req.method === 'PUT');
  });
  it('reveals an invalid optional email field rather than hiding the reason inside collapsed details', () => {
    const component = start();component.form.patchValue({ nom: 'Name', email: 'invalid email' });component.submit();fixture.detectChanges();expect(component.additionalErrors).toBeTrue();expect((fixture.nativeElement.querySelector('details') as HTMLDetailsElement).open).toBeTrue();expect(component.form.get('prenom')?.hasError('required')).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
});
