import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { WorkspaceContextService } from './workspace-context.service';
import { WorkspaceEntry, WorkspaceEntryService } from './workspace-entry.service';

describe('Fresh workspace entry', () => {
  let service: WorkspaceEntryService;
  let http: HttpTestingController;
  let changed: Subject<void>;
  let token: string | null;
  let auth: { sessionVersion: number; getToken: () => string | null; sessionChanged$: Subject<void> };
  let context: { clear: jasmine.Spy };
  const self = (extra = {}) => ({ id: 8, bureau: null, roles: ['ROLE_USER'], workspaceMode: false, scopedAccessEnabled: false, mustChangePassword: false, ...extra });
  beforeEach(() => {
    changed = new Subject();token = 'current-token';
    auth = { sessionVersion: 1, getToken: () => token, sessionChanged$: changed };
    context = { clear: jasmine.createSpy() };
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth }, { provide: WorkspaceContextService, useValue: context }] });
    service = TestBed.inject(WorkspaceEntryService);http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { service.ngOnDestroy();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function decide(data: unknown): WorkspaceEntry {
    let result!: WorkspaceEntry;service.ensure().subscribe(value => result = value);
    http.expectOne('/api/auth/me').flush({ data });return result;
  }
  it('does not perform discovery or rely on cached admin/company data before fresh self verification', () => {
    localStorage.setItem('autoloc_user', JSON.stringify({ roles: ['ROLE_PLATFORM_ADMIN'], workspaceMode: false }));
    localStorage.setItem('company_bureau_id', '999');
    expect(service.snapshot.status).toBe('idle');http.expectNone(() => true);
    expect(decide(self({ scopedAccessEnabled: true })).status).toBe('tenant');expect(context.clear).toHaveBeenCalled();http.expectNone('/api/workspaces');
  });
  it('coalesces simultaneous callers and reuses the verified decision within an identity', () => {
    const values: string[] = [];service.ensure().subscribe(value => values.push(value.status));service.ensure().subscribe(value => values.push(value.status));
    expect(service.snapshot.status).toBe('loading');http.expectOne('/api/auth/me').flush({ data: self() });
    service.ensure().subscribe(value => values.push(value.status));expect(values).toEqual(['legacy', 'legacy', 'legacy']);http.expectNone(() => true);
  });
  it('enters legacy mode only on explicit false flags from the server', () => expect(decide(self()).status).toBe('legacy'));
  it('honors server-wide workspace activation even before an individual assignment', () => expect(decide(self({ workspaceMode: true })).status).toBe('tenant'));
  it('requires password completion before platform or tenant discovery', () => {
    expect(decide(self({ scopedAccessEnabled: true, roles: ['ROLE_USER', 'ROLE_PLATFORM_ADMIN'], mustChangePassword: true })).status).toBe('password_required');http.expectNone('/api/workspaces');
  });
  it('recognizes platform administration without selecting a rental company', () => {
    expect(decide(self({ scopedAccessEnabled: true, roles: ['ROLE_USER', 'ROLE_PLATFORM_ADMIN'] })).status).toBe('platform');http.expectNone('/api/workspaces');
  });
  it('does not let a customer portal role enter staff workspaces', () => expect(decide(self({ roles: ['ROLE_CLIENT'], mustChangePassword: true })).status).toBe('no_access'));
  for (const [label, invalid] of [
    ['missing mode', { workspaceMode: undefined }], ['text mode', { workspaceMode: 'false' }], ['missing force flag', { mustChangePassword: undefined }],
    ['invalid user', { id: 0 }], ['invalid role', { roles: ['*'] }],
  ] as const) {
    it(`fails closed for ${label} instead of falling back to legacy authority`, () => {
      expect(decide(self(invalid)).status).toBe('error');expect(service.snapshot.user).toBeNull();
    });
  }
  it('fails closed on an unavailable self API and retries only after explicit invalidation', () => {
    service.ensure().subscribe();http.expectOne('/api/auth/me').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(service.snapshot.status).toBe('error');service.invalidate();expect(decide(self({ scopedAccessEnabled: true })).status).toBe('tenant');
  });
  it('cancels the old identity request on a new login and requires a new self check', () => {
    const stale = jasmine.createSpy();service.ensure().subscribe(stale);const old = http.expectOne('/api/auth/me');
    auth.sessionVersion++;changed.next();expect(old.cancelled).toBeTrue();expect(stale).not.toHaveBeenCalled();expect(service.snapshot.status).toBe('idle');
    expect(decide(self({ id: 9, scopedAccessEnabled: true })).user?.id).toBe(9);
  });
  it('clears a verified tenant on logout without requesting self or company data as a guest', () => {
    decide(self({ scopedAccessEnabled: true }));token = null;auth.sessionVersion++;changed.next();
    service.ensure().subscribe(value => expect(value.status).toBe('guest'));expect(service.snapshot.user).toBeNull();http.expectNone(() => true);
  });
  it('revalidates force-change completion without reusing the old entry decision', () => {
    decide(self({ mustChangePassword: true }));service.invalidate();expect(decide(self({ scopedAccessEnabled: true })).status).toBe('tenant');
  });
});
