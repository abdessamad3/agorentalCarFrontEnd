import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot } from '@angular/router';
import { isObservable, Subject } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { authGuard } from './auth.guard';

describe('Verified entry routing', () => {
  let http: HttpTestingController;let router: Router;let authenticated: boolean;
  const self = (extra = {}) => ({ id: 8, bureau: null, roles: ['ROLE_USER'], workspaceMode: false, scopedAccessEnabled: false, mustChangePassword: false, ...extra });
  beforeEach(() => {
    authenticated = true;
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { isAuthenticated: () => authenticated, getToken: () => 'current', sessionVersion: 1, sessionChanged$: new Subject<void>() } },
      { provide: WorkspaceContextService, useValue: { clear: jasmine.createSpy() } }] });
    http = TestBed.inject(HttpTestingController);router = TestBed.inject(Router);
  });
  afterEach(() => http.verify({ ignoreCancelled: true }));
  function navigate(url: string, data?: unknown): boolean | string {
    let result: any;
    const decision = TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
    if (isObservable(decision)) decision.subscribe(value => result = value);else result = decision;
    if (data !== undefined) http.expectOne('/api/auth/me').flush({ data });
    return typeof result === 'boolean' ? result : router.serializeUrl(result);
  }
  it('sends a guest to login without self or company requests', () => { authenticated = false;expect(navigate('/voiture/list')).toContain('/login?returnUrl=');http.expectNone(() => true); });
  it('routes a tenant to the verified workspace without inheriting legacy global admin navigation', () => expect(navigate('/voiture/list', self({ scopedAccessEnabled: true }))).toBe('/workspace'));
  it('admits a tenant to the actual workspace route', () => expect(navigate('/workspace', self({ workspaceMode: true }))).toBeTrue());
  it('requires password completion before tenant company discovery', () => {
    expect(navigate('/workspace', self({ mustChangePassword: true, scopedAccessEnabled: true }))).toBe('/change-password');http.expectNone('/api/workspaces');
  });
  it('allows the personal mandatory-change page before selecting any company', () => expect(navigate('/change-password', self({ mustChangePassword: true }))).toBeTrue());
  it('allows a verified tenant to change a password without tenant authority', () => expect(navigate('/change-password', self({ scopedAccessEnabled: true }))).toBeTrue());
  it('keeps platform entry separate from rental company views', () => expect(navigate('/dashboard', self({ scopedAccessEnabled: true, roles: ['ROLE_USER', 'ROLE_PLATFORM_ADMIN'] }))).toBe('/workspace'));
  it('preserves legacy destinations only after explicit server confirmation', () => expect(navigate('/dashboard', self())).toBeTrue());
  it('does not redirect a legacy account into the tenant chooser', () => expect(navigate('/workspace', self())).toBe('/dashboard'));
  it('routes a customer portal account to an access message instead of staff data', () => expect(navigate('/client', self({ roles: ['ROLE_CLIENT'] }))).toBe('/workspace'));
});
