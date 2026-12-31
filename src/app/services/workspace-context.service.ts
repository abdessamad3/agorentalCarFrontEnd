import { Injectable, OnDestroy } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { BehaviorSubject, Subscription, forkJoin, map } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface WorkspaceCompany { readonly id: number; readonly nom: string; readonly owner: boolean; }
export interface WorkspaceAgency { readonly id: number; readonly nom: string; }
export interface WorkspaceAuthority { readonly companyId: number; readonly bureauId: number; readonly roles: readonly string[]; readonly permissions: readonly string[]; }
export interface WorkspaceState {
  readonly status: 'idle' | 'loading' | 'choose_company' | 'ready' | 'no_access' | 'error';
  readonly companies: readonly WorkspaceCompany[];
  readonly agencies: readonly WorkspaceAgency[];
  readonly company: WorkspaceCompany | null;
  readonly agency: WorkspaceAgency | null;
  readonly authority: WorkspaceAuthority | null;
  readonly authorities: readonly WorkspaceAuthority[];
  readonly error: 'workspace_load_failed' | 'workspace_response_invalid' | null;
}
const emptyState = (): WorkspaceState => ({ status: 'idle', companies: [], agencies: [], company: null, agency: null, authority: null, authorities: [], error: null });

/** Self-only discovery. Local selection never grants authority; every API enforces its own scope. */
@Injectable({ providedIn: 'root' })
export class WorkspaceContextService implements OnDestroy {
  private subject = new BehaviorSubject<WorkspaceState>(emptyState());
  readonly state$ = this.subject.asObservable();
  private pending = new Subscription();
  private logout: Subscription;
  get snapshot(): WorkspaceState { return this.subject.value; }
  constructor(private http: HttpClient, auth: AuthService) { this.logout = auth.sessionChanged$.subscribe(() => this.clear()); }
  ngOnDestroy(): void { this.clear(); this.logout.unsubscribe(); }
  clear(): void { this.pending.unsubscribe(); this.pending = new Subscription(); this.subject.next(emptyState()); }
  private publish(change: Partial<WorkspaceState>): void { this.subject.next({ ...this.snapshot, ...change }); }
  private begin(change: Partial<WorkspaceState>): void {
    this.pending.unsubscribe(); this.pending = new Subscription();
    this.publish({ status: 'loading', agency: null, authority: null, authorities: [], error: null, ...change });
  }
  private fail(invalid = false): void { this.publish({ status: 'error', company: null, agency: null, authority: null, authorities: [], error: invalid ? 'workspace_response_invalid' : 'workspace_load_failed' }); }
  private options(value: unknown, companies: boolean): (WorkspaceCompany | WorkspaceAgency)[] {
    if (!Array.isArray(value)) throw new Error('Invalid workspace list');
    const seen = new Set<number>();
    return value.map(row => {
      if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || typeof row.nom !== 'string' || !row.nom.trim() || row.nom.length > 255 || seen.has(row.id) || (companies && typeof row.owner !== 'boolean')) throw new Error('Invalid workspace option');
      seen.add(row.id);return companies ? { id: row.id, nom: row.nom, owner: row.owner } : { id: row.id, nom: row.nom };
    });
  }
  discover(): void {
    this.clear(); this.begin({ companies: [], agencies: [], company: null });
    this.pending.add(this.http.get<{ data: unknown }>(`${environment.apiUrl}/workspaces`).subscribe({
      next: response => {
        try {
          const companies = this.options(response?.data, true) as WorkspaceCompany[];
          this.publish({ companies, status: companies.length ? 'choose_company' : 'no_access' });
          if (companies.length === 1) this.selectCompany(companies[0].id);
        } catch { this.fail(true); }
      }, error: () => this.fail(),
    }));
  }
  selectCompany(id: number): void {
    const company = this.snapshot.companies.find(row => row.id === id);
    if (!company) throw new Error('Choose a listed company');
    this.begin({ company, agencies: [] });
    this.pending.add(this.http.get<{ data: unknown }>(`${environment.apiUrl}/workspaces/${id}/agencies`).subscribe({
      next: response => {
        try {
          const agencies = this.options(response?.data, false) as WorkspaceAgency[];
          this.publish({ agencies, status: agencies.length ? 'loading' : 'no_access' });
          if (agencies.length) this.selectAgency(agencies.length === 1 ? agencies[0].id : null);
        } catch { this.fail(true); }
      }, error: () => this.fail(),
    }));
  }
  selectAgency(id: number | null): void {
    const { company, agencies } = this.snapshot;
    if (!company || !agencies.length) throw new Error('Choose a company with permitted agencies');
    const agency = id === null ? null : agencies.find(row => row.id === id);
    if (agency === undefined) throw new Error('Choose a listed agency');
    this.begin({ agency });
    if (!agency) {
      // Each agency retains its own authority; this is never a union for writes.
      this.pending.add(forkJoin(agencies.map(row => this.http.get<{ data: unknown }>(`${environment.apiUrl}/workspaces/${company.id}/agencies/${row.id}/access`).pipe(
        map(response => this.authority(response?.data, company.id, row.id)),
      ))).subscribe({
        next: authorities => this.publish({ status: 'ready', authorities }),
        error: () => this.fail(),
      }));
      return;
    }
    this.pending.add(this.http.get<{ data: unknown }>(`${environment.apiUrl}/workspaces/${company.id}/agencies/${agency.id}/access`).subscribe({
      next: response => {
        try {
          const authority = this.authority(response?.data, company.id, agency.id);
          this.publish({ status: 'ready', authority, authorities: [authority] });
        } catch { this.fail(true); }
      }, error: () => this.fail(),
    }));
  }
  private authority(value: unknown, companyId: number, agencyId: number): WorkspaceAuthority {
    const data = value as WorkspaceAuthority | null;
    if (!data || data.companyId !== companyId || data.bureauId !== agencyId || !Array.isArray(data.roles) || !Array.isArray(data.permissions) ||
        !data.roles.every(role => typeof role === 'string' && /^[a-z_]+$/.test(role)) ||
        !data.permissions.every(permission => typeof permission === 'string' && /^[a-z][a-z_.]*$/.test(permission))) throw new Error('Invalid workspace authority');
    return { companyId, bureauId: agencyId, roles: [...data.roles], permissions: [...data.permissions] };
  }
  /** Read navigation only; selected-agency writes still use allows()/headers(true). */
  canRead(permission: 'vehicle.view' | 'customer.view' | 'rental.view'): boolean {
    return this.snapshot.status === 'ready' && this.snapshot.authorities.some(authority => authority.permissions.includes(permission));
  }
  allowsInAgency(permission: string, agencyId: number): boolean {
    return this.snapshot.status === 'ready' && this.snapshot.authorities.some(authority => authority.bureauId === agencyId && authority.permissions.includes(permission));
  }

  /** Aggregate reads carry company scope. Mutations must explicitly requireAgency. */
  headers(requireAgency = false): HttpHeaders {
    const state = this.snapshot;
    if (state.status !== 'ready' || !state.company || (requireAgency && (!state.agency || !state.authority))) throw new Error('Choose the required workspace');
    let headers = new HttpHeaders({ 'X-Company-ID': String(state.company.id) });
    if (state.agency) headers = headers.set('X-Agency-ID', String(state.agency.id));
    return headers;
  }
  allows(permission: string): boolean { return this.snapshot.status === 'ready' && !!this.snapshot.authority?.permissions.includes(permission); }
}
