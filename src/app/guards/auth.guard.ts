import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { WorkspaceEntryService } from '../services/workspace-entry.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const entry = inject(WorkspaceEntryService);
  if (!auth.isAuthenticated()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  const path = state.url.split(/[?#]/)[0];
  return entry.ensure().pipe(map(current => {
    if (current.status === 'guest') return router.createUrlTree(['/login']);
    if (current.status === 'password_required') return path === '/change-password' ? true : router.createUrlTree(['/change-password']);
    if (current.status === 'legacy') return path === '/workspace' ? router.createUrlTree(['/dashboard']) : true;
    if (path === '/workspace') return true;
    if ((current.status === 'tenant' || current.status === 'platform') && path === '/change-password') return true;
    // Unconverted V1 screens do not inherit V3 tenant/global roles implicitly.
    return router.createUrlTree(['/workspace']);
  }));
};
