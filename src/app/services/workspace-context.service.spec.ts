import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { WorkspaceContextService } from './workspace-context.service';

describe('Verified workspace context', () => {
  let service: WorkspaceContextService;
  let http: HttpTestingController;
  let logout: Subject<void>;
  const company = { id: 7, nom: 'Rental company', owner: true };
  const second = { id: 8, nom: 'Second company', owner: false };
  const agency = { id: 11, nom: 'Local' };
  const other = { id: 12, nom: 'Other' };
  beforeEach(() => {
    logout = new Subject();TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: logout.asObservable() } }] });
    service = TestBed.inject(WorkspaceContextService);http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify({ ignoreCancelled: true }));
  function discover(companies: unknown[]) { service.discover();http.expectOne('/api/workspaces').flush({ data: companies }); }
  function agencies(rows: { id: number }[]) {
    http.expectOne('/api/workspaces/7/agencies').flush({ data: rows });
    if (rows.length > 1) for (const row of rows) authority(row.id);
  }
  function authority(id: number, permissions = ['vehicle.view']) { http.expectOne(`/api/workspaces/7/agencies/${id}/access`).flush({ data: { companyId: 7, bureauId: id, roles: ['staff'], permissions } }); }
  function access(permissions = ['vehicle.view']) { http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 7, bureauId: 11, roles: ['owner'], permissions } }); }

  it('enters a single company/agency only after fresh server authority is verified', () => {
    discover([company]);expect(service.snapshot.status).toBe('loading');agencies([agency]);expect(() => service.headers(true)).toThrow();access();
    expect(service.snapshot.status).toBe('ready');expect(service.headers(true).get('X-Company-ID')).toBe('7');expect(service.headers(true).get('X-Agency-ID')).toBe('11');expect(service.allows('vehicle.view')).toBeTrue();expect(service.allows('vehicle.image_upload')).toBeFalse();
  });
  it('requires a choice for multiple companies and rejects forged company/agency choices before HTTP', () => {
    discover([company, second]);expect(service.snapshot.status).toBe('choose_company');expect(service.snapshot.company).toBeNull();expect(() => service.headers()).toThrow();expect(() => service.selectCompany(999)).toThrow();service.selectCompany(7);agencies([agency, other]);expect(() => service.selectAgency(999)).toThrow();http.expectNone(() => true);
  });
  it('supports all permitted agencies for reads while requiring an explicit verified agency for writes', () => {
    discover([company]);agencies([agency, other]);expect(service.snapshot.agency).toBeNull();expect(service.headers().get('X-Company-ID')).toBe('7');expect(service.headers().has('X-Agency-ID')).toBeFalse();expect(() => service.headers(true)).toThrow();expect(service.allows('vehicle.view')).toBeFalse();expect(service.canRead('vehicle.view')).toBeTrue();
    service.selectAgency(11);access(['vehicle.view', 'vehicle.image_upload']);expect(service.allows('vehicle.image_upload')).toBeTrue();service.selectAgency(null);authority(11);authority(12);expect(service.snapshot.authority).toBeNull();expect(() => service.headers(true)).toThrow();
  });
  it('cancels old-company discovery work and clears authority before changing companies', () => {
    discover([company, second]);service.selectCompany(7);const old = http.expectOne('/api/workspaces/7/agencies');service.selectCompany(8);expect(old.cancelled).toBeTrue();expect(service.snapshot.agencies).toEqual([]);expect(service.snapshot.authority).toBeNull();http.expectOne('/api/workspaces/8/agencies').flush({ data: [other] });const pending = http.expectOne('/api/workspaces/8/agencies/12/access');logout.next();expect(pending.cancelled).toBeTrue();expect(service.snapshot.status).toBe('idle');expect(service.snapshot.company).toBeNull();expect(() => service.headers()).toThrow();
  });
  it('does not trust mismatched authority, wildcard permissions or an ambiguous company list', () => {
    discover([company]);agencies([agency]);http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 8, bureauId: 11, roles: ['owner'], permissions: ['*'] } });expect(service.snapshot.status).toBe('error');expect(service.allows('vehicle.view')).toBeFalse();expect(() => service.headers()).toThrow();
    discover([company, company]);expect(service.snapshot.status).toBe('error');expect(service.snapshot.error).toBe('workspace_response_invalid');
  });
  it('does not fall back to a legacy bureau or previous selection on denial or empty membership', () => {
    localStorage.setItem('company_bureau_id', '999');discover([]);expect(service.snapshot.status).toBe('no_access');expect(() => service.headers()).toThrow();discover([company]);http.expectOne('/api/workspaces/7/agencies').flush({}, { status: 403, statusText: 'Forbidden' });expect(service.snapshot.status).toBe('error');expect(service.snapshot.company).toBeNull();localStorage.removeItem('company_bureau_id');
  });
  it('cancels a stale authority request when switching to aggregate agency scope', () => {
    discover([company]);agencies([agency, other]);service.selectAgency(11);const pending = http.expectOne('/api/workspaces/7/agencies/11/access');service.selectAgency(null);expect(pending.cancelled).toBeTrue();authority(11);authority(12);expect(service.snapshot.status).toBe('ready');expect(service.snapshot.authority).toBeNull();expect(service.headers().has('X-Agency-ID')).toBeFalse();
  });
  it('keeps per-agency read authority separate and never combines it into a write grant', () => {
    discover([company]);http.expectOne('/api/workspaces/7/agencies').flush({ data: [agency, other] });
    authority(11, ['vehicle.view', 'rental.update']);expect(service.snapshot.status).toBe('loading');expect(() => service.headers()).toThrow();
    authority(12, ['customer.view', 'report.financial_view']);expect(service.canRead('vehicle.view')).toBeTrue();expect(service.canRead('customer.view')).toBeTrue();
    expect(service.allowsInAgency('report.financial_view', 11)).toBeFalse();expect(service.allowsInAgency('report.financial_view', 12)).toBeTrue();expect(service.allows('rental.update')).toBeFalse();expect(() => service.headers(true)).toThrow();
  });
  it('fails closed when any aggregate authority is denied and cancels outstanding access checks', () => {
    discover([company]);http.expectOne('/api/workspaces/7/agencies').flush({ data: [agency, other] });
    const first = http.expectOne('/api/workspaces/7/agencies/11/access');const second = http.expectOne('/api/workspaces/7/agencies/12/access');
    first.flush({}, { status: 403, statusText: 'Forbidden' });expect(second.cancelled).toBeTrue();expect(service.snapshot.status).toBe('error');expect(service.canRead('vehicle.view')).toBeFalse();expect(service.snapshot.authorities).toEqual([]);
  });
});
