import {
  HttpInterceptorFn, HttpErrorResponse,
  HttpContextToken, HttpContext,
  HttpRequest, HttpHandlerFn
} from '@angular/common/http';
import { inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { environment } from '../../environments/environment';
import { Router } from '@angular/router';
import { catchError, switchMap, tap, throwError } from 'rxjs';
import { AuthService, AuthSessionChangedError } from '../services/auth.service';

export const SKIP_AUTH_REDIRECT = new HttpContextToken<boolean>(() => false);

/** Match the configured API origin and path before touching the app session. */
function apiRoute(raw: string, base: string): string | null {
  try {
    const api = new URL(environment.apiUrl, base);
    const target = new URL(raw, base);
    const prefix = api.pathname.replace(/\/$/, '');
    if (target.origin !== api.origin || target.username || target.password ||
        (target.pathname !== prefix && !target.pathname.startsWith(prefix + '/'))) return null;
    return target.pathname.slice(prefix.length);
  } catch { return null; }
}

const isAuthRoute = (path: string) => /^\/auth\/(?:login|register|refresh|logout)\/?$/.test(path);

/** Returns true if the JWT access token is expired (or unparseable). */
function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp ? Date.now() >= payload.exp * 1000 : false;
  } catch {
    return true;
  }
}

function cloneWithToken(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const jwtInterceptor: HttpInterceptorFn = (request, next) => {
  const route = apiRoute(request.url, inject(DOCUMENT).baseURI);
  if (route === null) return next(request);

  const authService = inject(AuthService);
  const router      = inject(Router);

  const isAuth = isAuthRoute(route);
  const sessionVersion = authService.sessionVersion;

  if (!isAuth && authService.getToken() && authService.isSessionExpired()) {
    authService.logout();
    router.navigate(['/login']);
    return throwError(() => new Error('Session expired due to inactivity'));
  }

  const token = authService.getToken();
  if (token && !isAuth) {
    // Never send the access token on auth routes (/auth/refresh, /auth/login …).
    // Lexik JWT authenticates every request in the api firewall; sending an expired
    // token to /auth/refresh would cause Symfony to reject it with 401 before the
    // route logic even runs, breaking the entire refresh flow.
    request = cloneWithToken(request, token);
  }

  return next(request).pipe(
    tap(() => {
      if (!isAuth && authService.getToken()) {
        authService.updateActivity();
      }
    }),
    catchError((error: HttpErrorResponse) => {
      if (!isAuth && authService.sessionVersion !== sessionVersion) return throwError(() => new AuthSessionChangedError());
      if (error.status === 401 && !isAuth && !request.context.get(SKIP_AUTH_REDIRECT)) {
        const refreshToken = authService.getRefreshToken();

        if (refreshToken) {
          // A proactive rotation may have finished while the original request was in flight.
          const freshToken = authService.getToken();
          if (!authService.refreshing$.getValue() && freshToken && !isTokenExpired(freshToken)) {
            return next(cloneWithToken(request, freshToken));
          }
          // The service shares the actual rotation result, including failures, with every waiter.
          return authService.refreshAccessToken().pipe(
            catchError(refreshError => {
              if (refreshError instanceof AuthSessionChangedError || authService.sessionVersion !== sessionVersion) return throwError(() => new AuthSessionChangedError());
              authService.logout();router.navigate(['/login']);return throwError(() => refreshError);
            }),
            // A denied business retry is not an authentication failure.
            switchMap(newToken => next(cloneWithToken(request, newToken))),
          );
        }

        authService.logout();
        router.navigate(['/login']);
      }
      return throwError(() => error);
    })
  );
};
