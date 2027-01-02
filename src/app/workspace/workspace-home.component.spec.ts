import { WorkspaceBankFinanceComponent } from './workspace-bank-finance.component';
import { WorkspaceBankPayoutComponent } from './workspace-bank-payout.component';
import { WorkspaceVehicleBankFinancingComponent } from './workspace-vehicle-bank-financing.component';
import { WorkspaceExpensesComponent } from './workspace-expenses.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { By } from '@angular/platform-browser';
import { WorkspaceFinancialAccountsComponent } from './workspace-financial-accounts.component';
import { WorkspaceCustomerFormComponent } from './workspace-customer-form.component';
import { WorkspaceVehicleFormComponent } from './workspace-vehicle-form.component';
import { WorkspaceRentalRequestFormComponent } from './workspace-rental-request-form.component';
import { WorkspaceHomeComponent } from './workspace-home.component';
import { AuthService } from '../services/auth.service';
import { WorkspaceEntryService } from '../services/workspace-entry.service';

describe('Live company and agency chooser', () => {
  let fixture: ComponentFixture<WorkspaceHomeComponent>;let http: HttpTestingController;
  let entry: { snapshot: { status: string }; invalidate: jasmine.Spy };
  const companies = [{ id: 7, nom: 'First company', owner: true }, { id: 8, nom: 'Second company', owner: false }];
  const meta = { page: 1, totalPages: 1, total: 0 };
  beforeEach(async () => {
    localStorage.clear();entry = { snapshot: { status: 'tenant' }, invalidate: jasmine.createSpy() };
    await TestBed.configureTestingModule({ imports: [WorkspaceHomeComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: WorkspaceEntryService, useValue: entry }, { provide: AuthService, useValue: { sessionChanged$: new Subject<void>(), logout: jasmine.createSpy() } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { fixture?.destroy();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(rows = companies) { fixture = TestBed.createComponent(WorkspaceHomeComponent);fixture.detectChanges();http.expectOne('/api/workspaces').flush({ data: rows });fixture.detectChanges(); }
  function agency(companyId = 7, permissions = ['vehicle.view']) {
    http.expectOne(`/api/workspaces/${companyId}/agencies`).flush({ data: [{ id: companyId + 4, nom: 'Agency' }] });
    http.expectOne(`/api/workspaces/${companyId}/agencies/${companyId + 4}/access`).flush({ data: { companyId, bureauId: companyId + 4, roles: ['staff'], permissions } });
  }
  it('asks which company to enter and never loads data from a cached bureau first', () => {
    localStorage.setItem('company_bureau_id', '999');start();expect(fixture.nativeElement.textContent).toContain('First company');expect(fixture.componentInstance.result).toBeNull();http.expectNone(req => req.url === '/api/voiture');
    fixture.componentInstance.company('7');agency();const request = http.expectOne(req => req.url === '/api/voiture');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ data: [], meta });fixture.detectChanges();expect(fixture.componentInstance.result?.total).toBe(0);
  });
  it('cancels the previous company list before loading the newly verified agency', () => {
    start();fixture.componentInstance.company('7');agency();const previous = http.expectOne(req => req.url === '/api/voiture');fixture.componentInstance.company('8');expect(previous.cancelled).toBeTrue();expect(fixture.componentInstance.result).toBeNull();expect(fixture.componentInstance.context.snapshot.authority).toBeNull();
    agency(8);const current = http.expectOne(req => req.url === '/api/voiture');expect(current.request.headers.get('X-Company-ID')).toBe('8');current.flush({ data: [], meta });
  });
  it('shows only server-permitted list navigation even when the company owner label is true', () => {
    start([companies[0]]);agency(7, ['customer.view']);http.expectOne(req => req.url === '/api/client').flush({ data: [{ id: 1, bureauId: 11, nom: 'Customer', outstandingDebt: 800 }], meta: { ...meta, total: 1 } });fixture.detectChanges();
    const tabs = fixture.nativeElement.querySelector('.views') as HTMLElement;expect(tabs.querySelectorAll('button').length).toBe(1);expect(fixture.componentInstance.view).toBe('customers');expect(fixture.componentInstance.result?.rows[0].amount).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('800.00');
  });
  it('requires both dates for the full-period availability filter and preserves the default unfiltered list', () => {
    start([companies[0]]);agency();const initial = http.expectOne(req => req.url === '/api/voiture');expect(initial.request.params.get('availability')).toBe('all');expect(initial.request.params.has('dateDebut')).toBeFalse();initial.flush({ data: [], meta });
    fixture.componentInstance.availability = 'disponible';fixture.componentInstance.load();expect(fixture.componentInstance.error).toBe('workspaceDateError');http.expectNone(req => req.url === '/api/voiture');
  });
  it('shows a real request failure without manufacturing an empty zero-balance result', () => {
    start([companies[0]]);agency();http.expectOne(req => req.url === '/api/voiture').flush({}, { status: 403, statusText: 'Forbidden' });fixture.detectChanges();expect(fixture.componentInstance.error).toBe('loadError');expect(fixture.componentInstance.result).toBeNull();expect(fixture.nativeElement.querySelector('[role=alert]')).toBeTruthy();
  });
  it('does not discover tenant companies for a platform administrator', () => {
    entry.snapshot.status = 'platform';fixture = TestBed.createComponent(WorkspaceHomeComponent);fixture.detectChanges();http.expectNone('/api/workspaces');expect(fixture.nativeElement.querySelector('.selectors')).toBeNull();
  });
  it('opens the actual vehicle detail/gallery with the row agency and removes it when switching companies', () => {
    start();fixture.componentInstance.company('7');agency();
    http.expectOne(req => req.url === '/api/voiture').flush({ data: [{ id: 42, bureau: 11, marque: 'Car', modele: 'One' }], meta: { ...meta, total: 1 } });fixture.detectChanges();
    (fixture.nativeElement.querySelector('.results tbody button') as HTMLButtonElement).click();fixture.detectChanges();
    const vehicle = http.expectOne('/api/voiture/42');expect(vehicle.request.headers.get('X-Agency-ID')).toBe('11');
    const photos = http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images');expect(photos.request.headers.get('X-Company-ID')).toBe('7');
    fixture.componentInstance.company('8');fixture.detectChanges();expect(vehicle.cancelled).toBeTrue();expect(photos.cancelled).toBeTrue();expect(fixture.nativeElement.querySelector('app-workspace-vehicle-detail')).toBeNull();
    agency(8);http.expectOne(req => req.url === '/api/voiture').flush({ data: [], meta });
  });
  it('opens customer details and protected documents from the permitted live list', () => {
    start([companies[0]]);agency(7, ['customer.view', 'customer.document_view']);http.expectOne(req => req.url === '/api/client').flush({ data: [{ id: 42, bureauId: 11, nom: 'Customer' }], meta: { ...meta, total: 1 } });fixture.detectChanges();
    (fixture.nativeElement.querySelector('.results tbody button') as HTMLButtonElement).click();fixture.detectChanges();
    const request = http.expectOne('/api/client/42');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ id: 42, bureauId: 11, nom: 'Customer' });fixture.detectChanges();
    const documents = http.expectOne('/api/client/42/documents');expect(documents.request.headers.get('X-Company-ID')).toBe('7');documents.flush([]);fixture.detectChanges();expect(fixture.nativeElement.querySelector('app-workspace-customer-detail')).toBeTruthy();expect(fixture.nativeElement.querySelector('.cd-manage-btn')).toBeNull();
  });
  it('opens a rental detail with its actual agency while keeping unauthorized amounts hidden', () => {
    start([companies[0]]);agency(7, ['rental.view']);http.expectOne(req => req.url === '/api/reservation').flush({ data: [{ id: 42, bureau: 11, reservationStatus: 'confirmed' }], meta: { ...meta, total: 1 } });fixture.detectChanges();
    (fixture.nativeElement.querySelector('.results tbody button') as HTMLButtonElement).click();fixture.detectChanges();const request = http.expectOne('/api/reservation/42');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({ id: 42, bureau: 11, reservationStatus: 'confirmed', amountsVisible: false });fixture.detectChanges();expect(fixture.nativeElement.querySelector('app-workspace-rental-detail')).toBeTruthy();expect(fixture.componentInstance.selectedRental?.id).toBe(42);
  });
  it('creates a customer through the live form and opens the returned scoped profile', () => {
    start([companies[0]]);agency(7, ['customer.view', 'customer.create']);http.expectOne(req => req.url === '/api/client').flush({ data: [], meta });fixture.componentInstance.openCreateCustomer();fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(WorkspaceCustomerFormComponent)).componentInstance as WorkspaceCustomerFormComponent;form.form.patchValue({ nom: 'New customer' });form.submit();http.expectOne(req => req.url === '/api/client' && req.method === 'POST').flush({ id: 42 });
    http.expectOne(req => req.url === '/api/client' && req.method === 'GET').flush({ data: [{ id: 42, bureauId: 11, nom: 'New customer' }], meta: { ...meta, total: 1 } });fixture.detectChanges();http.expectOne('/api/client/42').flush({ id: 42, bureauId: 11, nom: 'New customer' });fixture.detectChanges();
    expect(fixture.componentInstance.creatingCustomer).toBeFalse();expect(fixture.componentInstance.selectedCustomer?.id).toBe(42);expect(fixture.nativeElement.querySelector('app-workspace-customer-detail')).toBeTruthy();expect(fixture.componentInstance.notice).toBe('genericCreated');
  });
  it('supports an explicit create-only grant without requesting a denied customer list or detail', () => {
    start([companies[0]]);agency(7, ['customer.create']);fixture.componentInstance.openCreateCustomer();fixture.detectChanges();const form = fixture.debugElement.query(By.directive(WorkspaceCustomerFormComponent)).componentInstance as WorkspaceCustomerFormComponent;form.form.patchValue({ nom: 'New customer' });form.submit();http.expectOne(req => req.url === '/api/client' && req.method === 'POST').flush({ id: 42 });fixture.detectChanges();expect(fixture.componentInstance.selectedCustomer).toBeNull();expect(fixture.componentInstance.notice).toBe('genericCreated');http.expectNone(req => req.method === 'GET' && req.url.startsWith('/api/client'));
  });
  it('creates a scoped vehicle through the live form and opens its checked detail and private gallery', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'vehicle.create', 'pricing.manage']);http.expectOne(req => req.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openCreateVehicle();fixture.detectChanges();const form = fixture.debugElement.query(By.directive(WorkspaceVehicleFormComponent)).componentInstance as WorkspaceVehicleFormComponent;
    form.form.patchValue({ marque: 'Dacia', modele: 'Sandero', annee: 2024, kilometrageActuel: 15000, typeCarburant: 'essence', prixJour: '250.00' });form.submit();const create = http.expectOne('/api/workspaces/vehicles');expect(create.request.headers.get('X-Agency-ID')).toBe('11');create.flush({ id: 42, companyId: 7, agencyId: 11 });
    http.expectOne(req => req.url === '/api/voiture').flush({ data: [{ id: 42, bureau: 11, marque: 'Dacia', modele: 'Sandero', voitureStatus: 'brouillon' }], meta: { ...meta, total: 1 } });fixture.detectChanges();http.expectOne('/api/voiture/42').flush({ id: 42, bureau: 11, marque: 'Dacia', modele: 'Sandero', voitureStatus: 'brouillon' });const gallery = http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images');expect(gallery.request.headers.get('X-Agency-ID')).toBe('11');gallery.flush({ vehicleId: 42, items: [], page: 1, limit: 20, total: 0 });fixture.detectChanges();expect(fixture.componentInstance.creatingVehicle).toBeFalse();expect(fixture.componentInstance.selectedVehicle?.id).toBe(42);expect(fixture.nativeElement.querySelector('app-workspace-vehicle-detail')).toBeTruthy();
  });
  it('uses one explicit sold status filter, hides rental date inputs and returns to the ordinary default', () => {
    start([companies[0]]);agency();http.expectOne(req => req.url === '/api/voiture').flush({ data: [], meta });const component = fixture.componentInstance;component.from = '2027-01-02T10:00';component.to = '2027-01-04T10:00';component.fleetFilterChanged('vendu');component.load();const sold = http.expectOne(req => req.url === '/api/voiture');expect(sold.request.params.get('voitureStatus')).toBe('vendu');expect(sold.request.params.has('dateDebut')).toBeFalse();sold.flush({ data: [{ id: 42, bureau: 11, marque: 'Sold', voitureStatus: 'vendu' }], meta: { ...meta, total: 1 } });fixture.detectChanges();expect(fixture.nativeElement.querySelectorAll('.filters select').length).toBe(1);expect(fixture.nativeElement.querySelector('input[type=datetime-local]')).toBeNull();expect(component.result?.rows[0].status).toBe('vendu');
    component.fleetFilterChanged('all');component.load();const ordinary = http.expectOne(req => req.url === '/api/voiture');expect(ordinary.request.params.has('voitureStatus')).toBeFalse();ordinary.flush({ data: [], meta });
  });
  it('creates a pending request through scoped customer/availability lookup without confirmation or payment', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'customer.view', 'rental.view', 'rental.create']);http.expectOne(req => req.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openCreateRental();fixture.detectChanges();const form = fixture.debugElement.query(By.directive(WorkspaceRentalRequestFormComponent)).componentInstance as WorkspaceRentalRequestFormComponent;
    http.expectOne(req => req.url === '/api/client').flush({ data: [{ id: 1, bureauId: 11, nom: 'Customer' }], meta: { ...meta, total: 1 } });form.form.patchValue({ clientId: 1, dateDebut: '2027-01-02T10:00', dateFin: '2027-01-04T10:00' });form.loadVehicles();const available = http.expectOne(req => req.url === '/api/voiture');expect(available.request.params.get('availability')).toBe('disponible');available.flush({ data: [{ id: 2, bureau: 11, marque: 'Car' }], meta: { ...meta, total: 1 } });form.form.patchValue({ voitureId: 2 });form.submit();http.expectOne('/api/reservation').flush({ id: 42, draftVersion: 1, reservationStatus: 'pending', pricingStatus: 'review_required' });
    http.expectOne(req => req.url === '/api/reservation').flush({ data: [{ id: 42, bureau: 11, reservationStatus: 'pending', pricingStatus: 'review_required', amountsVisible: false }], meta: { ...meta, total: 1 } });fixture.detectChanges();http.expectOne('/api/reservation/42').flush({ id: 42, bureau: 11, reservationStatus: 'pending', pricingStatus: 'review_required', amountsVisible: false });fixture.detectChanges();expect(fixture.componentInstance.creatingRental).toBeFalse();expect(fixture.componentInstance.notice).toBe('workspaceRequestSaved');expect(fixture.componentInstance.selectedRental?.id).toBe(42);http.expectNone(req => req.method === 'POST');
  });
  it('opens the financial directory for an account-only viewer without fabricating operational list access', () => {
    start([companies[0]]);agency(7, ['report.financial_view']);fixture.detectChanges();const req = http.expectOne(r => r.url === '/api/financial-accounts');expect(req.request.headers.get('X-Agency-ID')).toBe('11');req.flush({ data: [], meta: { total: 0, page: 1, limit: 20 } });fixture.detectChanges();expect(fixture.componentInstance.financialOpen).toBeTrue();expect(fixture.componentInstance.view).toBeNull();const accounts = fixture.debugElement.query(By.directive(WorkspaceFinancialAccountsComponent)).componentInstance as WorkspaceFinancialAccountsComponent;expect(accounts.canOpen).toBeFalse();http.expectNone(r => r.url === '/api/voiture' || r.url === '/api/client' || r.url === '/api/reservation');
  });
  it('cancels an old operational load when opening finance and clears its private directory when switching company', () => {
    start();fixture.componentInstance.company('7');agency(7, ['vehicle.view', 'report.financial_view']);const oldFleet = http.expectOne(r => r.url === '/api/voiture');fixture.componentInstance.openAccounts();expect(oldFleet.cancelled).toBeTrue();fixture.detectChanges();const accountRequest = http.expectOne(r => r.url === '/api/financial-accounts');fixture.componentInstance.company('8');expect(accountRequest.cancelled).toBeTrue();fixture.detectChanges();expect(fixture.componentInstance.financialOpen).toBeFalse();expect(fixture.nativeElement.querySelector('app-workspace-financial-accounts')).toBeNull();agency(8);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });
  });
  it('returns from the financial directory to the chosen permitted list without retaining its private component', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'report.financial_view']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openAccounts();fixture.detectChanges();http.expectOne(r => r.url === '/api/financial-accounts').flush({ data: [], meta: { total: 0, page: 1, limit: 20 } });fixture.componentInstance.choose('fleet');fixture.detectChanges();http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });expect(fixture.componentInstance.financialOpen).toBeFalse();expect(fixture.nativeElement.querySelector('app-workspace-financial-accounts')).toBeNull();
  });
  it('requires selecting an agency for financial-only aggregate access before requesting any balances', () => {
    start([companies[0]]);http.expectOne('/api/workspaces/7/agencies').flush({ data: [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] });for (const id of [11, 12]) http.expectOne(`/api/workspaces/7/agencies/${id}/access`).flush({ data: { companyId: 7, bureauId: id, roles: ['accountant'], permissions: ['report.financial_view'] } });fixture.detectChanges();expect(fixture.componentInstance.financialAgencyRequired).toBeTrue();expect(fixture.componentInstance.financialOpen).toBeFalse();http.expectNone(r => r.url === '/api/financial-accounts');fixture.componentInstance.agency('11');http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 7, bureauId: 11, roles: ['accountant'], permissions: ['report.financial_view'] } });fixture.detectChanges();const req = http.expectOne(r => r.url === '/api/financial-accounts');expect(req.request.headers.get('X-Agency-ID')).toBe('11');req.flush({ data: [], meta: { total: 0, page: 1, limit: 20 } });
  });

  it('opens the actual selected-agency expense destination without fetching an account directory or legacy expense data', () => { start([companies[0]]);agency(7, ['vehicle.view', 'report.financial_view']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openExpenses();fixture.detectChanges();const child = fixture.debugElement.query(By.directive(WorkspaceExpensesComponent)).componentInstance as WorkspaceExpensesComponent;expect(child.scope).toEqual({ companyId: 7, agencyId: 11 });const req = http.expectOne(r => r.url === '/api/expenses');expect(req.request.headers.get('X-Agency-ID')).toBe('11');req.flush({ data: [], meta: { total: 0, page: 1, limit: 20 }, totals: { expenseAmount: '0.00', paidAmount: '0.00', outstandingAmount: '0.00', operatingCost: '0.00' }, liabilityType: 'supplier_expense', filters: { supplierId: null, vehicleId: null, paymentStatus: 'all', category: null, search: '', dateFrom: null, dateTo: null, timezone: 'Africa/Casablanca' } });fixture.detectChanges();expect(child.loaded).toBeTrue();expect(fixture.componentInstance.financialDestination).toBe('expenses');expect(fixture.nativeElement.querySelector('app-workspace-financial-accounts')).toBeNull();http.expectNone(r => r.url === '/api/financial-accounts' || r.url === '/api/depense');fixture.componentInstance.choose('fleet');fixture.detectChanges();http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });expect(fixture.nativeElement.querySelector('app-workspace-expenses')).toBeNull(); });
  it('cancels the expense destination on company change and resets its selection before entering the next company', () => { start();fixture.componentInstance.company('7');agency(7, ['vehicle.view', 'report.financial_view']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openExpenses();fixture.detectChanges();const req = http.expectOne(r => r.url === '/api/expenses');fixture.componentInstance.company('8');fixture.detectChanges();expect(req.cancelled).toBeTrue();expect(fixture.componentInstance.financialOpen).toBeFalse();expect(fixture.componentInstance.financialDestination).toBe('accounts');agency(8);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta }); });

  it('opens the global bank payment destination for narrow payout delegates without granting full finance or original financing reports', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'financing.payment_record']);const fleet = http.expectOne(r => r.url === '/api/voiture');fixture.componentInstance.openFinancing();expect(fleet.cancelled).toBeTrue();fixture.detectChanges();
    const payout = fixture.debugElement.query(By.directive(WorkspaceBankPayoutComponent)).componentInstance as WorkspaceBankPayoutComponent;const read = fixture.debugElement.query(By.directive(WorkspaceVehicleBankFinancingComponent)).componentInstance as WorkspaceVehicleBankFinancingComponent;
    expect(payout.scope).toEqual({ companyId: 7, agencyId: 11 });expect(payout.vehicleId).toBeNull();expect(payout.eligible).toBeTrue();expect(read.eligible).toBeFalse();payout.loadSources();const req = http.expectOne(r => r.url === '/api/workspaces/vehicle-financing/payment-sources');expect(req.request.params.has('vehicleId')).toBeFalse();req.flush({ items: [], page: 1, limit: 20, total: 0, readOnly: true, paymentRecorded: false, newCashMovement: '0.00' });expect(fixture.componentInstance.financialDestination).toBe('financing');http.expectNone(r => r.url === '/api/financial-accounts' || r.url === '/api/workspaces/vehicle-financing');
  });
  it('shows the owned global financing directory to financial readers while keeping actual payout controls separately gated', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'report.financial_view']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openFinancing();fixture.detectChanges();
    const read = fixture.debugElement.query(By.directive(WorkspaceVehicleBankFinancingComponent)).componentInstance as WorkspaceVehicleBankFinancingComponent;const payout = fixture.debugElement.query(By.directive(WorkspaceBankPayoutComponent)).componentInstance as WorkspaceBankPayoutComponent;expect(read.vehicleId).toBeNull();expect(payout.eligible).toBeFalse();read.load();const req = http.expectOne(r => r.url === '/api/workspaces/vehicle-financing');expect(req.request.params.has('vehicleId')).toBeFalse();req.flush({ items: [], page: 1, limit: 20, total: 0 });http.expectNone(r => r.url.includes('/payment-sources'));
  });
  it('never combines vehicle and payout grants held only in different aggregate agencies', () => {
    start([companies[0]]);http.expectOne('/api/workspaces/7/agencies').flush({ data: [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] });for (const id of [11, 12]) http.expectOne(`/api/workspaces/7/agencies/${id}/access`).flush({ data: { companyId: 7, bureauId: id, roles: ['staff'], permissions: id === 11 ? ['vehicle.view'] : ['financing.payment_record'] } });http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.detectChanges();expect(fixture.componentInstance.canReadFinancing).toBeFalse();expect(fixture.componentInstance.financialAgencyRequired).toBeFalse();fixture.componentInstance.openFinancing();fixture.detectChanges();expect(fixture.nativeElement.querySelector('app-workspace-bank-finance')).toBeNull();http.expectNone(r => r.url.includes('vehicle-financing'));
  });
  it('asks for an agency before entering a properly combined aggregate payout grant', () => {
    start([companies[0]]);http.expectOne('/api/workspaces/7/agencies').flush({ data: [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] });for (const id of [11, 12]) http.expectOne(`/api/workspaces/7/agencies/${id}/access`).flush({ data: { companyId: 7, bureauId: id, roles: ['staff'], permissions: id === 11 ? ['vehicle.view', 'financing.payment_record'] : [] } });http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.detectChanges();expect(fixture.componentInstance.financialAgencyRequired).toBeTrue();expect(fixture.componentInstance.canReadFinancing).toBeFalse();http.expectNone(r => r.url.includes('vehicle-financing'));
  });
  it('blocks same-context navigation during an unresolved bank command without disabling that command retry', () => {
    start([companies[0]]);agency(7, ['vehicle.view', 'report.financial_view', 'financing.payment_record', 'customer.create']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });const c = fixture.componentInstance;c.openFinancing();fixture.detectChanges();const wrapper = fixture.debugElement.query(By.directive(WorkspaceBankFinanceComponent)).componentInstance as WorkspaceBankFinanceComponent;wrapper.lockedChange.emit(true);fixture.detectChanges();expect(c.bankFinancialLocked).toBeTrue();c.choose('fleet');c.openAccounts();c.openExpenses();c.openCreateCustomer();expect(c.financialDestination).toBe('financing');expect(c.creatingCustomer).toBeFalse();expect(Array.from(fixture.nativeElement.querySelectorAll('.views button') as NodeListOf<HTMLButtonElement>).every(b => b.disabled)).toBeTrue();http.expectNone(r => r.url === '/api/financial-accounts' || r.url === '/api/voiture');wrapper.lockedChange.emit(false);fixture.detectChanges();c.choose('fleet');http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });
  });
  it('cancels private payout-source metadata and removes the destination when changing companies', () => {
    start();fixture.componentInstance.company('7');agency(7, ['vehicle.view', 'financing.payment_record']);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });fixture.componentInstance.openFinancing();fixture.detectChanges();const payout = fixture.debugElement.query(By.directive(WorkspaceBankPayoutComponent)).componentInstance as WorkspaceBankPayoutComponent;payout.loadSources();const req = http.expectOne(r => r.url === '/api/workspaces/vehicle-financing/payment-sources');fixture.componentInstance.company('8');fixture.detectChanges();expect(req.cancelled).toBeTrue();expect(fixture.componentInstance.financialOpen).toBeFalse();expect(fixture.componentInstance.bankFinancialLocked).toBeFalse();expect(fixture.nativeElement.querySelector('app-workspace-bank-finance')).toBeNull();agency(8);http.expectOne(r => r.url === '/api/voiture').flush({ data: [], meta });
  });

});
