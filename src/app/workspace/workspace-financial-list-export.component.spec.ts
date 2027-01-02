import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { WorkspaceFinancialListExportComponent } from './workspace-financial-list-export.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';

describe('Scoped native expense and supplier list exports', () => {
  let fixture: ComponentFixture<WorkspaceFinancialListExportComponent>;
  let context: WorkspaceContextService;
  let http: HttpTestingController;
  const expenseFilters = () => ({ search: '', status: 'all', category: null, dateFrom: null, dateTo: null });
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [WorkspaceFinancialListExportComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { sessionChanged$: new Subject<void>() } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(kind: 'expenses' | 'suppliers' = 'expenses', permissions = ['report.financial_view', 'list.export'], aggregate = false) {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });
    const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];
    http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const a of agencies) http.expectOne(`/api/workspaces/7/agencies/${a.id}/access`).flush({ data: { companyId: 7, bureauId: a.id, roles: ['owner'], permissions } });
    fixture = TestBed.createComponent(WorkspaceFinancialListExportComponent);
    fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('filters', kind === 'expenses' ? expenseFilters() : { search: '', status: 'all' });fixture.detectChanges();
    return fixture.componentInstance;
  }
  function urls() {
    const create = spyOn(URL, 'createObjectURL').and.returnValue('blob:financial-export');
    const revoke = spyOn(URL, 'revokeObjectURL');const names: string[] = [];
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) { names.push(this.download); });
    return { create, revoke, names };
  }
  for (const kind of ['expenses', 'suppliers'] as const) for (const format of ['pdf', 'excel'] as const) it(`downloads native ${kind} ${format} across all matching pages with scoped authentication`, () => {
    const c = start(kind);const u = urls();c.exportFile(format);
    const path = kind === 'suppliers' ? `/api/expenses/suppliers/export/${format}` : `/api/expenses/export${format === 'excel' ? '/excel' : ''}`;
    const req = http.expectOne(r => r.url === path);
    expect(req.request.headers.get('X-Company-ID')).toBe('7');expect(req.request.headers.get('X-Agency-ID')).toBe('11');
    expect(req.request.params.get('status')).toBe('all');expect(req.request.params.has('page')).toBeFalse();expect(req.request.params.has('limit')).toBeFalse();
    const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.ms-excel';
    req.flush(new Blob(['native report'], { type: mime }), { headers: { 'Content-Type': mime + '; charset=UTF-8', 'Content-Disposition': 'attachment; filename="unsafe.exe"' } });
    expect(u.names).toEqual([`${kind}.${format === 'pdf' ? 'pdf' : 'xml'}`]);expect(c.error).toBe('');expect(c.busy).toBeFalse();
    context.clear();expect(u.revoke).toHaveBeenCalledWith('blob:financial-export');http.expectNone(r => r.method !== 'GET');
  });
  for (const p of ['report.financial_view', 'list.export']) it(`does not infer ${p} authority from ownership or the other grant`, () => {
    const c = start('expenses', ['report.financial_view', 'list.export'].filter(x => x !== p));c.exportFile('pdf');expect(c.eligible).toBeFalse();http.expectNone(r => r.url.includes('/export'));
  });
  it('does not combine aggregate agency permissions', () => { const c = start('expenses', undefined, true);c.exportFile('pdf');expect(c.eligible).toBeFalse();http.expectNone(r => r.url.includes('/export')); });
  it('requires explicit loaded/applied filters and does not export a dirty draft', () => { const c = start();fixture.componentRef.setInput('filters', null);fixture.detectChanges();c.exportFile('pdf');expect(c.canExport).toBeFalse();http.expectNone(r => r.url.includes('/export')); });
  it('sends literal expense search/category/status/calendar filters without client totals', () => {
    const c = start();fixture.componentRef.setInput('filters', { search: '100%_!', status: 'partial', category: 'reparation', dateFrom: '2026-01-01', dateTo: '2026-01-31' });fixture.detectChanges();
    c.exportFile('excel');const req = http.expectOne(r => r.url === '/api/expenses/export/excel');
    expect(req.request.params.keys().sort()).toEqual(['category', 'dateFrom', 'dateTo', 'search', 'status']);expect(req.request.params.get('search')).toBe('100%_!');expect(req.request.params.get('dateTo')).toBe('2026-01-31');
    req.flush(null, { status: 413, statusText: 'Narrow filters' });expect(c.error).toBe('workspaceFinancialExportNarrow');
  });
  it('keeps supplier export filters separate from expense category/period options', () => {
    const c = start('suppliers');fixture.componentRef.setInput('filters', { search: 'Garage', status: 'archived' });fixture.detectChanges();c.exportFile('pdf');const req = http.expectOne(r => r.url === '/api/expenses/suppliers/export/pdf');expect(req.request.params.keys().sort()).toEqual(['search', 'status']);expect(req.request.params.get('status')).toBe('archived');req.flush(null, { status: 403, statusText: 'Permission changed' });expect(c.error).toBe('loadError');
  });
  for (const patch of [{ status: 'archived' }, { search: ' untrimmed' }, { search: 'x'.repeat(256) }, { dateFrom: '2026-02-30' }, { dateFrom: '2026-02-02', dateTo: '2026-02-01' }, { category: 'x'.repeat(51) }, { page: 1 }]) it(`rejects malformed/unsupported expense export filters ${JSON.stringify(patch)}`, () => {
    const c = start();fixture.componentRef.setInput('filters', { ...expenseFilters(), ...patch });fixture.detectChanges();c.exportFile('pdf');expect(c.canExport).toBeFalse();http.expectNone(r => r.url.includes('/export'));
  });
  it('rejects unsupported supplier filter keys rather than widening the native request', () => { const c = start('suppliers');fixture.componentRef.setInput('filters', { search: '', status: 'all', category: 'hidden' });fixture.detectChanges();c.exportFile('pdf');http.expectNone(r => r.url.includes('/export')); });
  for (const body of [new Blob(['HTML'], { type: 'text/html' }), new Blob([], { type: 'application/pdf' }), new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'application/pdf' })]) it(`rejects a mismatched/empty/oversized native document ${body.type}/${body.size}`, () => {
    const c = start();const u = urls();c.exportFile('pdf');http.expectOne(r => r.url === '/api/expenses/export').flush(body, { headers: { 'Content-Type': 'application/pdf' } });expect(u.create).not.toHaveBeenCalled();expect(c.error).toBe('loadError');
  });
  it('rejects an unexpected response content type even if the blob looks like PDF', () => { const c = start();const u = urls();c.exportFile('pdf');http.expectOne(r => r.url === '/api/expenses/export').flush(new Blob(['PDF'], { type: 'application/pdf' }), { headers: { 'Content-Type': 'text/html' } });expect(u.create).not.toHaveBeenCalled(); });
  it('does not duplicate a busy export or perform automatic retries after refusal', () => { const c = start();c.exportFile('pdf');c.exportFile('excel');const req = http.expectOne(r => r.url === '/api/expenses/export');req.flush(null, { status: 503, statusText: 'Unavailable' });expect(c.busy).toBeFalse();http.expectNone(r => r.url.includes('/export')); });
  it('cancels pending private documents when the applied filters change', () => { const c = start();c.exportFile('pdf');const req = http.expectOne(r => r.url === '/api/expenses/export');fixture.componentRef.setInput('filters', { ...expenseFilters(), status: 'paid' });fixture.detectChanges();expect(req.cancelled).toBeTrue();expect(c.busy).toBeFalse(); });
  it('cancels private responses on workspace change and does not export with an old scope', () => { const c = start();c.exportFile('pdf');const req = http.expectOne(r => r.url === '/api/expenses/export');context.clear();expect(req.cancelled).toBeTrue();c.exportFile('excel');http.expectNone(r => r.url.includes('/export')); });
  it('respects pending financial work and runtime format validation', () => { const c = start();fixture.componentRef.setInput('disabled', true);fixture.detectChanges();c.exportFile('pdf');http.expectNone(r => r.url.includes('/export'));fixture.componentRef.setInput('disabled', false);fixture.detectChanges();c.exportFile('csv' as any);http.expectNone(r => r.url.includes('/export')); });
});
