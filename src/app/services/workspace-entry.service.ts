import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, Subscription, catchError, defer, finalize, map, of, shareReplay, takeUntil } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService, AuthSessionChangedError } from './auth.service';
import { WorkspaceContextService } from './workspace-context.service';

export interface WorkspaceSelf {
  readonly id: number;
  readonly bureau: number | null;
  readonly roles: readonly string[];
  readonly workspaceMode: boolean;
  readonly scopedAccessEnabled: boolean;
  readonly mustChangePassword: boolean;
}
export interface WorkspaceEntry {
  readonly status: 'idle' | 'loading' | 'guest' | 'legacy' | 'tenant' | 'platform' | 'password_required' | 'no_access' | 'error';
  readonly user: WorkspaceSelf | null;
}

/** Fresh self-only entry decision. Cached user/roles/company IDs never choose V3 authority. */
@Injectable({ providedIn: 'root' })
export class WorkspaceEntryService implements OnDestroy {
  private readonly subject = new BehaviorSubject<WorkspaceEntry>({ status: 'idle', user: null });
  readonly state$ = this.subject.asObservable();
  get snapshot(): WorkspaceEntry { return this.subject.value; }
  private readonly cancelled = new Subject<void>();
  private readonly identity: Subscription;
  private pending: Observable<WorkspaceEntry> | null = null;
  private generation = 0;

  constructor(private http: HttpClient, private auth: AuthService, private context: WorkspaceContextService) {
    this.identity = auth.sessionChanged$.subscribe(() => this.invalidate());
  }
  ngOnDestroy(): void { this.identity.unsubscribe(); this.invalidate(); this.cancelled.complete(); }

  invalidate(): void {
    this.generation++;
    this.pending = null;
    this.cancelled.next();
    this.context.clear();
    this.subject.next({ status: 'idle', user: null });
  }

  ensure(): Observable<WorkspaceEntry> {
    return defer(() => {
      if (!this.auth.getToken()) {
        const guest: WorkspaceEntry = { status: 'guest', user: null };
        this.context.clear();
        this.subject.next(guest);return of(guest);
      }
      if (this.pending) return this.pending;
      if (!['idle', 'loading', 'guest'].includes(this.snapshot.status)) return of(this.snapshot);
      const session = this.auth.sessionVersion;
      const generation = this.generation;
      this.context.clear();
      this.subject.next({ status: 'loading', user: null });
      let job: Observable<WorkspaceEntry>;
      job = this.http.get<unknown>(`${environment.apiUrl}/auth/me`).pipe(
        map(response => {
          if (session !== this.auth.sessionVersion || generation !== this.generation) throw new AuthSessionChangedError();
          const entry = this.parse(response);
          this.subject.next(entry);return entry;
        }),
        catchError(() => {
          const entry: WorkspaceEntry = { status: 'error', user: null };
          // A previous identity must never replace a new login's state, even on failure.
          if (session === this.auth.sessionVersion && generation === this.generation) this.subject.next(entry);
          return of(entry);
        }),
        takeUntil(this.cancelled),
        finalize(() => { if (this.pending === job) this.pending = null; }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.pending = job;return job;
    });
  }

  private parse(response: unknown): WorkspaceEntry {
    const data = (response as { data?: WorkspaceSelf } | null)?.data;
    if (!data || !Number.isSafeInteger(data.id) || data.id < 1 ||
        !Array.isArray(data.roles) || !data.roles.every(role => typeof role === 'string' && /^ROLE_[A-Z_]+$/.test(role)) ||
        !(data.bureau === null || (Number.isSafeInteger(data.bureau) && data.bureau! > 0)) ||
        typeof data.workspaceMode !== 'boolean' || typeof data.scopedAccessEnabled !== 'boolean' || typeof data.mustChangePassword !== 'boolean') {
      throw new Error('Invalid self response');
    }
    const user: WorkspaceSelf = { id: data.id, bureau: data.bureau, roles: [...data.roles], workspaceMode: data.workspaceMode, scopedAccessEnabled: data.scopedAccessEnabled, mustChangePassword: data.mustChangePassword };
    const status = !user.roles.includes('ROLE_USER') ? 'no_access'
      : user.mustChangePassword ? 'password_required'
      : user.roles.includes('ROLE_PLATFORM_ADMIN') ? 'platform'
      : user.workspaceMode || user.scopedAccessEnabled ? 'tenant' : 'legacy';
    return { status, user };
  }
}
