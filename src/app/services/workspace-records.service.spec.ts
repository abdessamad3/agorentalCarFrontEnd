import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { WorkspaceContextService } from './workspace-context.service';
import { WorkspaceRecordsService } from './workspace-records.service';

describe('Converted workspace list transport', () => {
  let context: WorkspaceContextService;let service: WorkspaceRecordsService;let http: HttpTestingController;
  const query = { page: 1, search: '', from: '', to: '', availability: 'all' as const };
  const meta = { page: 1, totalPages: 1, total: 1 };
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] });
    context = TestBed.inject(WorkspaceContextService);service = TestBed.inject(WorkspaceRecordsService);http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { context.clear();http.verify({ ignoreCancelled: true }); });
  function ready() {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });
    http.expectOne('/api/workspaces/7/agencies').flush({ data: [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] });
    http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 7, bureauId: 11, roles: ['staff'], permissions: ['vehicle.view', 'customer.view', 'rental.view'] } });
    http.expectOne('/api/workspaces/7/agencies/12/access').flush({ data: { companyId: 7, bureauId: 12, roles: ['accountant'], permissions: ['vehicle.view', 'customer.view', 'rental.view', 'report.financial_view'] } });
  }
  it('sends explicit company scope for aggregate reads and ignores the legacy bureau cache', () => {
    localStorage.setItem('company_bureau_id', '999');ready();let rows: any;service.load('fleet', { ...query, search: 'Car' }).subscribe(value => rows = value.rows);
    const request = http.expectOne(req => req.url === '/api/voiture');expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.has('X-Agency-ID')).toBeFalse();expect(request.request.params.has('bureauId')).toBeFalse();expect(request.request.params.get('search')).toBe('Car');
    request.flush({ data: [{ id: 1, bureau: 11, marque: 'Car', modele: 'One', voitureStatus: 'available' }], meta });expect(rows[0].title).toBe('Car One');localStorage.removeItem('company_bureau_id');
  });
  it('does not send a request before verified workspace selection', () => {
    let failed = false;service.load('fleet', query).subscribe({ error: () => failed = true });expect(failed).toBeTrue();http.expectNone(() => true);
  });
  it('cancels a business response immediately when the workspace changes', () => {
    ready();const next = jasmine.createSpy();service.load('fleet', query).subscribe(next);const request = http.expectOne(req => req.url === '/api/voiture');context.selectAgency(11);expect(request.cancelled).toBeTrue();expect(next).not.toHaveBeenCalled();
    http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 7, bureauId: 11, roles: ['staff'], permissions: ['vehicle.view'] } });
    service.load('fleet', query).subscribe();const selected = http.expectOne(req => req.url === '/api/voiture');expect(selected.request.headers.get('X-Agency-ID')).toBe('11');selected.flush({ data: [], meta: { ...meta, total: 0 } });
  });
  it('hides money per row agency instead of borrowing another agency financial permission', () => {
    ready();let rows: any;service.load('customers', query).subscribe(value => rows = value.rows);http.expectOne(req => req.url === '/api/client').flush({ data: [
      { id: 1, bureauId: 11, nom: 'First', telephone: '0600000001', outstandingDebt: 800 }, { id: 2, bureauId: 12, nom: 'Second', outstandingDebt: 0 },
    ], meta: { ...meta, total: 2 } });expect(rows[0].amount).toBeNull();expect(rows[1].amount).toBe(0);expect(rows[0].subtitle).toBe('0600000001');
  });
  it('honors backend amount visibility even when the agency has financial permission', () => {
    ready();let rows: any;service.load('rentals', query).subscribe(value => rows = value.rows);http.expectOne(req => req.url === '/api/reservation').flush({ data: [
      { id: 1, bureau: 12, total: 800, amountsVisible: false, customerDetailsVisible: false, client: { nom: 'Hidden client' } },
    ], meta });expect(rows[0].amount).toBeNull();expect(rows[0].subtitle).toBe('');
  });
  it('rejects records from another company or an unselected agency rather than displaying them', () => {
    ready();let failed = false;service.load('fleet', query).subscribe({ error: () => failed = true });http.expectOne(req => req.url === '/api/voiture').flush({ data: [{ id: 1, bureau: 999, marque: 'Foreign' }], meta });expect(failed).toBeTrue();
  });
  it('passes the full requested period to the fleet availability filter', () => {
    ready();service.load('fleet', { ...query, from: '2027-01-02T10:00', to: '2027-01-04T10:00', availability: 'disponible' }).subscribe();
    const request = http.expectOne(req => req.url === '/api/voiture');expect(request.request.params.get('dateDebut')).toBe('2027-01-02T10:00');expect(request.request.params.get('dateFin')).toBe('2027-01-04T10:00');expect(request.request.params.get('availability')).toBe('disponible');request.flush({ data: [], meta: { ...meta, total: 0 } });
  });
  it('uses the explicit sold filter without sending a rentable period or borrowing availability labels', () => {
    ready();let rows: any;service.load('fleet', { ...query, from: '2027-01-02T10:00', to: '2027-01-04T10:00', availability: 'disponible', voitureStatus: 'vendu' }).subscribe(value => rows = value.rows);const request = http.expectOne(req => req.url === '/api/voiture');expect(request.request.params.get('voitureStatus')).toBe('vendu');expect(request.request.params.get('availability')).toBe('all');expect(request.request.params.has('dateDebut')).toBeFalse();request.flush({ data: [{ id: 1, bureau: 11, marque: 'Sold car', voitureStatus: 'vendu', availabilityForPeriod: 'disponible' }], meta });expect(rows[0].status).toBe('vendu');
  });
});
