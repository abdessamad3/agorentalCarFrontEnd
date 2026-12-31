import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, defer, map, skip, takeUntil } from 'rxjs';
import { environment } from '../../environments/environment';
import { WorkspaceContextService } from './workspace-context.service';

export type WorkspaceView = 'fleet' | 'customers' | 'rentals';
export const workspaceViews = {
  fleet: { path: '/voiture', permission: 'vehicle.view', label: 'myCars' },
  customers: { path: '/client', permission: 'customer.view', label: 'clients' },
  rentals: { path: '/reservation', permission: 'rental.view', label: 'reservations' },
} as const;
export interface WorkspaceRow {
  readonly id: number; readonly agencyId: number; readonly title: string; readonly subtitle: string;
  readonly status: string; readonly from: string; readonly to: string; readonly amount: number | null;
}
export interface WorkspacePage { readonly rows: readonly WorkspaceRow[]; readonly page: number; readonly totalPages: number; readonly total: number; }
export interface WorkspaceQuery { page: number; search: string; from: string; to: string; availability: 'all' | 'disponible' | 'reservee'; voitureStatus?: 'all' | 'vendu'; }
const text = (value: unknown) => typeof value === 'string' ? value : '';
const name = (row: any) => [text(row?.nom), text(row?.prenom)].filter(Boolean).join(' ');
const car = (row: any) => [text(row?.marque), text(row?.modele)].filter(Boolean).join(' ');

/** Only converted read endpoints. No legacy bureau cache or guessed write scope. */
@Injectable({ providedIn: 'root' })
export class WorkspaceRecordsService {
  constructor(private http: HttpClient, private context: WorkspaceContextService) {}
  load(view: WorkspaceView, query: WorkspaceQuery): Observable<WorkspacePage> {
    return defer(() => {
      if (!this.context.canRead(workspaceViews[view].permission)) throw new Error('Viewing permission is required');
      const state = this.context.snapshot;
      const sold = view === 'fleet' && query.voitureStatus === 'vendu';
      const headers = this.context.headers();
      let params = new HttpParams().set('page', query.page).set('search', query.search);
      if (view !== 'customers') {
        params = params.set('limit', 20);
        if (!sold && (query.from || query.to)) params = params.set('dateDebut', query.from).set('dateFin', query.to);
      }
      if (view === 'fleet') params = params.set('availability', sold ? 'all' : query.availability);
      if (sold) params = params.set('voitureStatus', 'vendu');
      return this.http.get<any>(`${environment.apiUrl}${workspaceViews[view].path}`, { headers, params }).pipe(
        map(response => {
          const meta = response?.meta;
          if (!Array.isArray(response?.data) || !meta || !Number.isSafeInteger(meta.page) || meta.page < 1 ||
              !Number.isSafeInteger(meta.totalPages) || meta.totalPages < 1 || !Number.isSafeInteger(meta.total) || meta.total < 0) throw new Error('Invalid list response');
          const rows = response.data.map((row: any): WorkspaceRow => {
            const agencyId = view === 'customers' ? row?.bureauId : row?.bureau;
            if (!Number.isSafeInteger(row?.id) || row.id < 1 || !state.agencies.some(agency => agency.id === agencyId) ||
                (state.agency && agencyId !== state.agency.id) || !this.context.allowsInAgency(workspaceViews[view].permission, agencyId)) throw new Error('Invalid record scope');
            const financial = this.context.allowsInAgency('report.financial_view', agencyId);
            const identity = this.context.allowsInAgency('customer.view', agencyId);
            const vehicle = this.context.allowsInAgency('vehicle.view', agencyId);
            const rawAmount = view === 'customers' && financial ? row.outstandingDebt : view === 'rentals' && financial && row.amountsVisible === true ? row.total : null;
            const amount = (typeof rawAmount === 'number' || typeof rawAmount === 'string') && rawAmount !== '' && Number.isFinite(Number(rawAmount)) ? Number(rawAmount) : null;
            return { id: row.id, agencyId,
              title: (view === 'fleet' ? car(row) : view === 'customers' ? name(row) : vehicle ? car(row.voiture) : '') || `#${row.id}`,
              subtitle: view === 'fleet' ? text(row.immatriculation) : view === 'customers' ? text(row.telephone) : identity && row.customerDetailsVisible === true ? name(row.client) : '',
              status: text(view === 'fleet' ? row.voitureStatus === 'vendu' ? 'vendu' : row.availabilityForPeriod ?? row.voitureStatus : view === 'rentals' ? row.reservationStatus : ''),
              from: view === 'rentals' ? text(row.dateDebut) : '', to: view === 'rentals' ? text(row.dateFin) : '', amount };
          });
          return { rows, page: meta.page, totalPages: meta.totalPages, total: meta.total };
        }),
        // Includes a pending JWT refresh/retry: old-company operations never resume.
        takeUntil(this.context.state$.pipe(skip(1))),
      );
    });
  }
}
