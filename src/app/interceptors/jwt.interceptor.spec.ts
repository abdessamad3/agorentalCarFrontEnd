import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { jwtInterceptor } from './jwt.interceptor';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

describe('JWT API boundary', () => {
  let http: HttpClient;
  let mock: HttpTestingController;
  let auth: any;
  let originalApi: string;
  let navigate: jasmine.Spy;
  beforeEach(() => {
    originalApi = environment.apiUrl;
    auth = { getToken: () => 'application-private-token', isSessionExpired: jasmine.createSpy().and.returnValue(false),
      updateActivity: jasmine.createSpy(), logout: jasmine.createSpy(), getRefreshToken: () => null, refreshing$: new BehaviorSubject(false) };
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([jwtInterceptor])), provideHttpClientTesting(), provideRouter([]), { provide: AuthService, useValue: auth }] });
    http = TestBed.inject(HttpClient);mock = TestBed.inject(HttpTestingController);navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });
  afterEach(() => { environment.apiUrl = originalApi;mock.verify(); });

  it('authenticates relative and absolute requests inside the configured API', () => {
    for (const url of ['/api/client', new URL('/api/client', document.baseURI).href]) {
      http.get(url).subscribe();const req = mock.expectOne(url);expect(req.request.headers.get('Authorization')).toBe('Bearer application-private-token');req.flush({});
    }
    expect(auth.updateActivity).toHaveBeenCalled();
  });

  it('never sends the app token to external media, another port, or a similarly named API path', () => {
    for (const url of ['https://outside.invalid/api/client', '//outside.invalid/api/client', '/api-other/client', '/uploads/cars/image.jpg', 'http://localhost:45678/api/client']) {
      http.get(url).subscribe();const req = mock.expectOne(url);expect(req.request.headers.has('Authorization')).toBeFalse();req.flush({});
    }
    expect(auth.isSessionExpired).not.toHaveBeenCalled();expect(auth.updateActivity).not.toHaveBeenCalled();
  });

  it('keeps external failures from logging out or refreshing the application session', () => {
    let status: number | undefined;http.get('https://outside.invalid/file').subscribe({ error: error => status = error.status });
    mock.expectOne('https://outside.invalid/file').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(status).toBe(401);expect(auth.logout).not.toHaveBeenCalled();expect(navigate).not.toHaveBeenCalled();
  });

  it('supports a configured separate API origin while excluding the page origin API lookalike', () => {
    environment.apiUrl = 'https://company-api.invalid/api';
    for (const [url, allowed] of [['https://company-api.invalid/api/client', true], ['/api/client', false], ['https://company-api.invalid/api-similar/client', false]] as const) {
      http.get(url).subscribe();const req = mock.expectOne(url);expect(req.request.headers.has('Authorization')).toBe(allowed);req.flush({});
    }
  });

  it('never sends an access token on actual auth routes but authenticates a query mentioning them', () => {
    for (const path of ['login', 'register', 'refresh', 'logout']) {
      http.post('/api/auth/' + path, {}).subscribe();const req = mock.expectOne('/api/auth/' + path);expect(req.request.headers.has('Authorization')).toBeFalse();req.flush({});
    }
    const url = '/api/client?next=/auth/login';http.get(url).subscribe();const req = mock.expectOne(url);expect(req.request.headers.get('Authorization')).toBe('Bearer application-private-token');req.flush({});
  });

  it('retains the established session-expiry behavior for actual API calls', () => {
    auth.isSessionExpired.and.returnValue(true);let failed = false;http.get('/api/client').subscribe({ error: () => failed = true });
    mock.expectNone('/api/client');expect(failed).toBeTrue();expect(auth.logout).toHaveBeenCalledTimes(1);expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
