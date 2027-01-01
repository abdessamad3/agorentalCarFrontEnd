import { WorkspaceCustomerCreditsComponent } from './workspace-customer-credits.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { WorkspaceCustomerDetailComponent } from './workspace-customer-detail.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';
import { ClientDocumentsComponent } from '../client/client-documents/client-documents.component';
import { WorkspaceCustomerFormComponent } from './workspace-customer-form.component';

describe('Scoped customer detail and document capabilities', () => {
  let fixture: ComponentFixture<WorkspaceCustomerDetailComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  const customer = { id: 42, bureauId: 11, nom: 'Customer', prenom: null, telephone: '0600000001', permisConduite: 'Permit123', outstandingDebt: 800 };
  beforeEach(async () => {
    localStorage.clear();await TestBed.configureTestingModule({ imports: [WorkspaceCustomerDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(permissions = ['customer.view'], aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });
    const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['staff'], permissions } });
    fixture = TestBed.createComponent(WorkspaceCustomerDetailComponent);fixture.componentRef.setInput('customerId', 42);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.detectChanges();return http.expectOne('/api/client/42');
  }
  function documents(): ClientDocumentsComponent { return fixture.debugElement.query(By.directive(ClientDocumentsComponent)).componentInstance; }
  it('shows the scoped customer with the real permit field but does not infer document or financial grants', () => {
    const request = start();expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush(customer);fixture.detectChanges();expect(fixture.nativeElement.textContent).toContain('Permit123');expect(fixture.componentInstance.debt).toBeNull();expect(fixture.nativeElement.querySelector('app-client-documents')).toBeNull();http.expectNone('/api/client/42/documents');
  });
  it('supplies a viewer grant without upload, archive or customer-update controls', () => {
    start(['customer.view', 'customer.document_view']).flush(customer);fixture.detectChanges();const request = http.expectOne('/api/client/42/documents');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush([]);expect(documents().canView).toBeTrue();expect(documents().canUpload).toBeFalse();expect(documents().canArchive).toBeFalse();expect(documents().canUpdateExpiration).toBeFalse();
  });
  it('permits upload-only work in an explicitly selected agency without reading document metadata', () => {
    start(['customer.view', 'customer.document_upload']).flush(customer);fixture.detectChanges();expect(documents().canUpload).toBeTrue();expect(documents().canView).toBeFalse();http.expectNone('/api/client/42/documents');
    documents().upload(new File(['image'], 'client.png'), 'cin');const request = http.expectOne('/api/client/42/documents');expect(request.request.method).toBe('POST');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ id: 1 });expect(documents().docs).toEqual([]);
  });
  it('keeps aggregate document reading explicit while withholding mutation grants until an agency is selected', () => {
    start(['customer.view', 'customer.document_view', 'customer.document_upload', 'customer.document_archive', 'customer.update'], true).flush(customer);fixture.detectChanges();const request = http.expectOne('/api/client/42/documents');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush([]);expect(documents().canView).toBeTrue();expect(documents().canUpload).toBeFalse();expect(documents().canArchive).toBeFalse();expect(documents().canUpdateExpiration).toBeFalse();
  });
  it('rejects a mismatched customer agency before rendering identity or document controls', () => {
    start(['customer.view', 'customer.document_view']).flush({ ...customer, bureauId: 999 });fixture.detectChanges();expect(fixture.componentInstance.customer).toBeNull();expect(fixture.componentInstance.error).toBe('loadError');expect(fixture.nativeElement.textContent).not.toContain('Permit123');http.expectNone('/api/client/42/documents');
  });
  it('cancels the pending customer response when scope is cleared', () => {
    const request = start();context.clear();expect(request.cancelled).toBeTrue();expect(fixture.componentInstance.customer).toBeNull();expect(fixture.componentInstance.documentActions).toBeFalse();
  });
  it('refreshes updated identity fields without downloading the document list again', () => {
    start(['customer.view', 'customer.document_view', 'customer.update']).flush(customer);fixture.detectChanges();http.expectOne('/api/client/42/documents').flush([]);expect(documents().canUpdateExpiration).toBeTrue();documents().clientUpdated.emit();http.expectOne('/api/client/42').flush({ ...customer, nom: 'Updated' });fixture.detectChanges();expect(fixture.componentInstance.customer.nom).toBe('Updated');http.expectNone('/api/client/42/documents');
  });
  it('distinguishes a visible real zero balance from an absent financial value', () => {
    start(['customer.view', 'report.financial_view']).flush({ ...customer, outstandingDebt: 0 });fixture.detectChanges();expect(fixture.componentInstance.debt).toBe(0);fixture.componentInstance.loadCustomer();http.expectOne('/api/client/42').flush({ id: 42, bureauId: 11, nom: 'Customer' });expect(fixture.componentInstance.debt).toBeNull();
  });
  it('edits through the real selected-agency form and reloads the updated profile', () => {
    start(['customer.view', 'customer.update']).flush(customer);fixture.detectChanges();(fixture.nativeElement.querySelector('.customer-detail > button') as HTMLButtonElement).click();fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(WorkspaceCustomerFormComponent)).componentInstance as WorkspaceCustomerFormComponent;form.form.patchValue({ telephone: '0600000002' });form.submit();const request = http.expectOne('/api/client/42');expect(request.request.method).toBe('PUT');expect(request.request.body).toEqual({ telephone: '0600000002' });request.flush({});http.expectOne('/api/client/42').flush({ ...customer, telephone: '0600000002' });fixture.detectChanges();expect(fixture.componentInstance.editing).toBeFalse();expect(fixture.componentInstance.customer.telephone).toBe('0600000002');expect(fixture.nativeElement.querySelector('app-workspace-customer-form')).toBeNull();
  });
  it('mounts the real customer credit directory for delegated receipt staff without exposing customer debt or bank balances', () => { start(['customer.view', 'rental.view', 'vehicle.view', 'pricing.view', 'payment.record']).flush(customer);fixture.detectChanges();const child = fixture.debugElement.query(By.directive(WorkspaceCustomerCreditsComponent)).componentInstance as WorkspaceCustomerCreditsComponent;expect(child.customerId).toBe(42);expect(child.eligible).toBeTrue();expect(fixture.componentInstance.debt).toBeNull();http.expectNone('/api/client/42/credits');child.load();const req = http.expectOne(r => r.url === '/api/client/42/credits');expect(req.request.headers.get('X-Agency-ID')).toBe('11');req.flush({ clientId: 42, availableCredit: '200.00', currency: 'MAD', data: [{ id: 8, sourceReceiptId: 9, reservationId: 15, amount: '200.00', availableAmount: '200.00', usedAmount: '0.00', refundedAmount: '0.00', creditVersion: 1, recordedAt: '2027-01-01T10:00:00Z', expiresAt: null, newCashMovement: '0.00', newRentalIncome: '0.00' }], meta: { total: 1, page: 1, limit: 20 } });fixture.detectChanges();expect(child.availableCredit).toBe('200.00');expect(fixture.nativeElement.textContent).toContain('200.00 MAD');expect(fixture.nativeElement.textContent).not.toContain('800');http.expectNone(r => r.url.includes('financial-accounts') || r.method !== 'GET'); });
  it('withholds the real credit directory without its independent related monetary/source views', () => { start(['customer.view', 'report.financial_view']).flush(customer);fixture.detectChanges();const child = fixture.debugElement.query(By.directive(WorkspaceCustomerCreditsComponent)).componentInstance as WorkspaceCustomerCreditsComponent;expect(child.eligible).toBeFalse();child.load();http.expectNone('/api/client/42/credits'); });

});
