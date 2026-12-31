import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService, AuthSessionChangedError } from './auth.service';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';

describe('Refresh rotation across view/session changes', () => {
  let auth: AuthService;
  let client: HttpClient;
  let mock: HttpTestingController;
  const fresh = 'fixture.' + btoa('{"roles":["ROLE_USER"]}') + '.fixture';
  const expired = 'fixture.' + btoa('{"exp":1,"roles":["ROLE_USER"]}') + '.fixture';
  beforeEach(() => {
    localStorage.clear();TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([jwtInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);client = TestBed.inject(HttpClient);mock = TestBed.inject(HttpTestingController);
    localStorage.setItem('auth_token', expired);localStorage.setItem('refresh_token', 'previous-refresh');
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });
  afterEach(() => { mock.verify();localStorage.clear(); });

  it('shares one rotation across concurrent consumers', () => {
    let a: string | undefined;let b: string | undefined;auth.refreshAccessToken().subscribe(value => a = value);auth.refreshAccessToken().subscribe(value => b = value);
    const request = mock.expectOne('/api/auth/refresh');expect(request.request.headers.has('Authorization')).toBeFalse();expect(auth.refreshing$.value).toBeTrue();request.flush({ token: fresh, refreshToken: 'rotated-refresh' });
    expect(a).toBe(fresh);expect(b).toBe(fresh);expect(auth.getRefreshToken()).toBe('rotated-refresh');expect(auth.refreshing$.value).toBeFalse();
  });
  it('finishes rotation after a view cancels without retrying its old operation', () => {
    const subscription = client.get('/api/client').subscribe();mock.expectOne('/api/client').flush({}, { status: 401, statusText: 'Unauthorized' });const refresh = mock.expectOne('/api/auth/refresh');subscription.unsubscribe();
    expect(refresh.cancelled).toBeFalse();refresh.flush({ token: fresh, refreshToken: 'rotated-refresh' });expect(auth.getToken()).toBe(fresh);expect(auth.refreshing$.value).toBeFalse();mock.expectNone('/api/client');
  });
  it('cannot resurrect credentials after logout while rotation is in flight', () => {
    let error: unknown;auth.refreshAccessToken().subscribe({ error: value => error = value });const refresh = mock.expectOne('/api/auth/refresh');auth.logout();mock.expectOne('/api/auth/logout').flush({});refresh.flush({ token: fresh, refreshToken: 'late-refresh' });
    expect(error instanceof AuthSessionChangedError).toBeTrue();expect(auth.getToken()).toBeNull();expect(auth.getRefreshToken()).toBeNull();expect(auth.refreshing$.value).toBeFalse();
  });
  it('cannot overwrite or log out a newer login when the old refresh completes late', () => {
    let error: unknown;client.get('/api/client').subscribe({ error: value => error = value });mock.expectOne('/api/client').flush({}, { status: 401, statusText: 'Unauthorized' });const refresh = mock.expectOne('/api/auth/refresh');
    auth.login('new-user@test.local', 'test-password').subscribe();mock.expectOne('/api/auth/login').flush({ data: { token: fresh, refreshToken: 'new-user-refresh', user: { id: 2 } } });
    refresh.flush({ token: 'late-previous-user-token', refreshToken: 'late-previous-refresh' });expect(error instanceof AuthSessionChangedError).toBeTrue();expect(auth.getToken()).toBe(fresh);expect(auth.getRefreshToken()).toBe('new-user-refresh');mock.expectNone('/api/auth/logout');mock.expectNone('/api/client');
  });
  it('releases failed shared rotations so a later attempt can start', () => {
    auth.refreshAccessToken().subscribe({ error: () => undefined });mock.expectOne('/api/auth/refresh').flush({}, { status: 503, statusText: 'Unavailable' });expect(auth.refreshing$.value).toBeFalse();
    auth.refreshAccessToken().subscribe();mock.expectOne('/api/auth/refresh').flush({ token: fresh, refreshToken: 'retried-refresh' });expect(auth.getRefreshToken()).toBe('retried-refresh');
  });
  it('does not perform an unsubscribed refresh or send credentials captured before logout', () => {
    const pending = auth.refreshAccessToken();mock.expectNone('/api/auth/refresh');expect(auth.refreshing$.value).toBeFalse();auth.logout();mock.expectOne('/api/auth/logout').flush({});
    let error: unknown;pending.subscribe({ error: value => error = value });expect(error instanceof AuthSessionChangedError).toBeTrue();mock.expectNone('/api/auth/refresh');
  });
  it('does not retry a queued request under another authentication session', () => {
    const errors: unknown[] = [];client.get('/api/client').subscribe({ error: value => errors.push(value) });mock.expectOne('/api/client').flush({}, { status: 401, statusText: 'Unauthorized' });const refresh = mock.expectOne('/api/auth/refresh');
    client.get('/api/voiture').subscribe({ error: value => errors.push(value) });mock.expectOne('/api/voiture').flush({}, { status: 401, statusText: 'Unauthorized' });
    auth.login('new-user@test.local', 'test-password').subscribe();mock.expectOne('/api/auth/login').flush({ token: fresh, refreshToken: 'new-user-refresh', user: { id: 2 } });refresh.flush({ token: 'old-token', refreshToken: 'old-refresh' });
    expect(errors.length).toBe(2);expect(errors.every(value => value instanceof AuthSessionChangedError)).toBeTrue();expect(auth.getToken()).toBe(fresh);mock.expectNone('/api/client');mock.expectNone('/api/voiture');mock.expectNone('/api/auth/logout');
  });
  it('does not log out after a successful refresh followed by a business permission denial', () => {
    let status: number | undefined;client.get('/api/client').subscribe({ error: error => status = error.status });mock.expectOne('/api/client').flush({}, { status: 401, statusText: 'Unauthorized' });mock.expectOne('/api/auth/refresh').flush({ token: fresh, refreshToken: 'rotated-refresh' });
    mock.expectOne('/api/client').flush({}, { status: 403, statusText: 'Forbidden' });expect(status).toBe(403);expect(auth.getToken()).toBe(fresh);mock.expectNone('/api/auth/logout');
  });
  it('shares a failed rotation with queued callers without retrying either business request', () => {
    const errors: unknown[] = [];client.get('/api/client').subscribe({ error: error => errors.push(error) });mock.expectOne('/api/client').flush({}, { status: 401, statusText: 'Unauthorized' });const refresh = mock.expectOne('/api/auth/refresh');
    client.get('/api/voiture').subscribe({ error: error => errors.push(error) });mock.expectOne('/api/voiture').flush({}, { status: 401, statusText: 'Unauthorized' });refresh.flush({}, { status: 401, statusText: 'Unauthorized' });mock.expectOne('/api/auth/logout').flush({});
    expect(errors.length).toBe(2);mock.expectNone('/api/client');mock.expectNone('/api/voiture');expect(auth.refreshing$.value).toBeFalse();
  });
  it('handles synchronous resubscription after failure without clearing the new active refresh', () => {
    const attempt = auth.refreshAccessToken();let result: string | undefined;attempt.subscribe({ error: () => attempt.subscribe(token => result = token) });mock.expectOne('/api/auth/refresh').flush({}, { status: 503, statusText: 'Unavailable' });
    const retry = mock.expectOne('/api/auth/refresh');expect(auth.refreshing$.value).toBeTrue();auth.refreshAccessToken().subscribe();mock.expectNone('/api/auth/refresh');retry.flush({ token: fresh, refreshToken: 'retried-refresh' });expect(result).toBe(fresh);expect(auth.refreshing$.value).toBeFalse();
  });
  it('rejects a retained completed observable instead of replaying credentials from an older rotation', () => {
    const old = auth.refreshAccessToken();old.subscribe();mock.expectOne('/api/auth/refresh').flush({ token: fresh, refreshToken: 'rotated-refresh' });let error: unknown;old.subscribe({ error: value => error = value });expect(error instanceof AuthSessionChangedError).toBeTrue();mock.expectNone('/api/auth/refresh');expect(auth.getRefreshToken()).toBe('rotated-refresh');
  });
  it('never mixes a new access token with another login or a malformed rotation response', () => {
    localStorage.setItem('autoloc_user', '{"id":1}');auth.login('new-user@test.local', 'test-password').subscribe();mock.expectOne('/api/auth/login').flush({ token: fresh });expect(auth.getRefreshToken()).toBeNull();expect(auth.getStoredUser()).toBeNull();
    localStorage.setItem('refresh_token', 'previous-refresh');auth.refreshAccessToken().subscribe({ error: () => undefined });mock.expectOne('/api/auth/refresh').flush({ token: 'incomplete-access' });expect(auth.getToken()).toBe(fresh);expect(auth.getRefreshToken()).toBe('previous-refresh');expect(auth.refreshing$.value).toBeFalse();
  });

  it('announces new identity only after credentials are stored and leaves workspace identity unchanged on rotation', () => {
    const observed: Array<{ session: number; token: string | null }> = [];
    auth.sessionChanged$.subscribe(() => observed.push({ session: auth.sessionVersion, token: auth.getToken() }));
    auth.login('staff@test.local', 'test-password').subscribe();
    mock.expectOne('/api/auth/login').flush({ token: fresh, refreshToken: 'login-refresh' });
    expect(observed).toEqual([{ session: 1, token: fresh }]);
    auth.refreshAccessToken().subscribe();mock.expectOne('/api/auth/refresh').flush({ token: fresh, refreshToken: 'rotated-refresh' });
    expect(observed.length).toBe(1);
    auth.logout();mock.expectOne('/api/auth/logout').flush({});
    expect(observed).toEqual([{ session: 1, token: fresh }, { session: 2, token: null }]);
  });

});
