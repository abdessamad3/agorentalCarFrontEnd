import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, Subject, defer } from 'rxjs';
import { tap, map, finalize, shareReplay } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export class AuthSessionChangedError extends Error {
  constructor() { super('Authentication session changed'); this.name = 'AuthSessionChangedError'; }
}

export const INACTIVITY_LIMIT = 24 * 60 * 60 * 1000;
const LAST_ACTIVITY_KEY  = 'last_activity';
const REFRESH_TOKEN_KEY  = 'refresh_token';
const PROACTIVE_MARGIN   = 2 * 60 * 1000; // refresh 2 min before access token expires

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = environment.apiUrl;
  private sessionGeneration = 0;
  private pendingRefresh: Observable<string> | null = null;
  get sessionVersion(): number { return this.sessionGeneration; }
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  /** Emits true when a token refresh is in flight so interceptors can queue. */
  readonly refreshing$ = new BehaviorSubject<boolean>(false);

  /** Identity changes invalidate tenant data; token rotation keeps the same session. */
  private readonly sessionChangedSource = new Subject<void>();
  readonly sessionChanged$ = this.sessionChangedSource.asObservable();

  /** Fires on every logout so other services can react. */
  private readonly loggedOutSource = new Subject<void>();
  readonly loggedOut$ = this.loggedOutSource.asObservable();

  constructor(private http: HttpClient) {
    const storedToken = localStorage.getItem('auth_token');
    if (storedToken && this.isSessionExpired()) {
      this.logout();
    } else if (storedToken && this.getRefreshToken()) {
      // Restore proactive refresh timer on page reload
      this.scheduleProactiveRefresh();
    }
  }

  register(email: string, password: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/register`, { email, password });
  }

  login(email: string, password: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/auth/login`, { email, password }).pipe(
      tap((response: any) => {
        const data = response?.data ?? response;
        if (typeof data?.token !== 'string' || !data.token || (data.refreshToken !== undefined && (typeof data.refreshToken !== 'string' || !data.refreshToken))) throw new Error('Invalid login response');
        if (data.token) {
          this.sessionGeneration++; this.pendingRefresh = null;
          localStorage.setItem('auth_token', data.token);
          this.updateActivity();
          if (data.refreshToken) {
            localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
          } else localStorage.removeItem(REFRESH_TOKEN_KEY);
          if (data.user) {
            localStorage.setItem('autoloc_user', JSON.stringify(data.user));
          } else localStorage.removeItem('autoloc_user');
          this.refreshing$.next(false);
          this.scheduleProactiveRefresh();
          this.sessionChangedSource.next();
        }
      })
    );
  }

  /** Exchange the stored refresh token for a new access + refresh token pair. */
  refreshAccessToken(): Observable<string> {
    const refreshToken = this.getRefreshToken();
    const generation = this.sessionGeneration;
    const assertSession = () => {
      if (generation !== this.sessionGeneration || this.getRefreshToken() !== refreshToken) throw new AuthSessionChangedError();
    };
    return defer(() => {
      assertSession();
      if (!refreshToken) throw new Error('No refresh token is available');
      if (this.pendingRefresh) return this.pendingRefresh;
      let shared: Observable<string>;
      const release = () => {
        if (this.pendingRefresh === shared) { this.pendingRefresh = null; this.refreshing$.next(false); }
      };
      shared = defer(() => {
        this.refreshing$.next(true);
        return this.http.post<any>(`${this.apiUrl}/auth/refresh`, { refreshToken });
      }).pipe(
        map((response: any) => {
          assertSession();
          const data = response?.data ?? response;
          if (typeof data?.token !== 'string' || !data.token || typeof data.refreshToken !== 'string' || !data.refreshToken) throw new Error('Invalid refresh response');
          localStorage.setItem('auth_token', data.token);localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
          this.updateActivity();this.scheduleProactiveRefresh();return data.token as string;
        }),
        // Release before propagating errors, so a synchronous retry owns a new job.
        tap({ error: release, complete: release }), finalize(release),
        // A cancelled view does not abandon an already-started credential rotation.
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.pendingRefresh = shared;return shared;
    });
  }

  updateActivity(): void {
    localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
  }

  getLastActivity(): number | null {
    const last = localStorage.getItem(LAST_ACTIVITY_KEY);
    return last ? parseInt(last, 10) : null;
  }

  isSessionExpired(): boolean {
    const last = localStorage.getItem(LAST_ACTIVITY_KEY);
    if (!last) return false;
    return Date.now() - parseInt(last, 10) > INACTIVITY_LIMIT;
  }

  getToken(): string | null {
    return localStorage.getItem('auth_token');
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  /** Returns the access token's expiry timestamp in ms, or null if unavailable. */
  getTokenExpiry(): number | null {
    const token = this.getToken();
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.exp ? payload.exp * 1000 : null;
    } catch {
      return null;
    }
  }

  isAuthenticated(): boolean {
    const token = this.getToken();
    if (!token) return false;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.exp && Date.now() >= payload.exp * 1000) {
        // Access token expired — still authenticated as long as the refresh token exists.
        // The interceptor will silently refresh it on the next request.
        return !!this.getRefreshToken();
      }
    } catch {
      this.logout();
      return false;
    }
    return true;
  }

  /** Roles come from the JWT payload — never from localStorage (tamper-safe). */
  getRoles(): string[] {
    const token = this.getToken();
    if (!token) return [];
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return (payload.roles as string[]) ?? [];
    } catch {
      return [];
    }
  }

  hasRole(role: string): boolean {
    return this.getRoles().includes(role);
  }

  hasAnyRole(...roles: string[]): boolean {
    const userRoles = this.getRoles();
    return roles.some(r => userRoles.includes(r));
  }

  getStoredUser(): any {
    const raw = localStorage.getItem('autoloc_user');
    try {
      const user = raw ? JSON.parse(raw) : null;
      if (user) {
        // Always override roles with JWT payload — localStorage roles are cosmetic only
        user.roles = this.getRoles();
      }
      return user;
    } catch {
      return null;
    }
  }

  mustChangePassword(): boolean {
    return !!this.getStoredUser()?.mustChangePassword;
  }

  getMySignature(): Observable<string | null> {
    return this.http.get<any>(`${this.apiUrl}/auth/me`).pipe(
      map((r: any) => (r?.data ?? r)?.signatureBlob ?? null)
    );
  }

  clearMustChangePassword(): void {
    const user = localStorage.getItem('autoloc_user');
    if (user) {
      try {
        const parsed = JSON.parse(user);
        parsed.mustChangePassword = false;
        localStorage.setItem('autoloc_user', JSON.stringify(parsed));
      } catch { /* ignore */ }
    }
  }

  logout(): void {
    this.sessionGeneration++; this.pendingRefresh = null;
    this.cancelProactiveRefresh();
    const refreshToken = this.getRefreshToken();
    // Clear tokens FIRST so the fire-and-forget logout request doesn't carry stale credentials
    localStorage.removeItem('auth_token');
    localStorage.removeItem('autoloc_user');
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    this.refreshing$.next(false);
    this.sessionChangedSource.next();
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/auth/logout`, { refreshToken }).subscribe({ error: () => {} });
    }
    this.loggedOutSource.next();
  }

  // ── Proactive refresh ─────────────────────────────────────────────────────

  private scheduleProactiveRefresh(): void {
    this.cancelProactiveRefresh();
    const expiry = this.getTokenExpiry();
    if (!expiry) return;
    const delay = expiry - Date.now() - PROACTIVE_MARGIN;
    if (delay <= 0) return; // already expired or too close — reactive path handles it
    this.refreshTimer = setTimeout(() => {
      if (!this.getRefreshToken() || this.refreshing$.getValue()) return;
      this.refreshAccessToken().subscribe({
        error: () => {
          // Don't logout here — let the interceptor handle the 401 on the next real request
        }
      });
    }, delay);
  }

  private cancelProactiveRefresh(): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }
}
