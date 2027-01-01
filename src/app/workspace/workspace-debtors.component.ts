import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { WorkspaceCustomerDetailComponent } from './workspace-customer-detail.component';
import { accountId } from './workspace-account-data';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-debtors', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspaceCustomerDetailComponent],
  template: `<details *ngIf="eligible" class="debtors"><summary>{{ 'workspaceCustomerDebtors' | translate }}</summary><p>{{ 'workspaceDebtorsHelp' | translate }}</p><form (ngSubmit)="load()"><label>{{ 'search' | translate }}<input type="search" name="debtorSearch" [(ngModel)]="search" maxlength="200" [disabled]="busy"></label><button type="submit" [disabled]="busy">{{ 'workspaceLoadDebtors' | translate }}</button></form><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><section *ngIf="loaded"><p>{{ 'workspaceFilteredDebtTotal' | translate }}: {{ grandTotal | number:'1.2-2' }} MAD · {{ total }} {{ 'clients' | translate }}</p><p *ngIf="!rows.length">{{ 'noDataAvailable' | translate }}</p><div class="table"><table *ngIf="rows.length"><thead><tr><th>{{ 'name' | translate }}</th><th>{{ 'phone' | translate }}</th><th>{{ 'workspaceReportedDebt' | translate }}</th><th>{{ 'workspaceCancellationFeeDebt' | translate }}</th></tr></thead><tbody><tr *ngFor="let r of rows"><td><button type="button" (click)="openCustomer(r.id)" [disabled]="busy">{{ r.name }}</button></td><td><p><a *ngIf="phoneLink(r.phone) as link; else phoneText" [href]="link">{{ r.phone }}</a><ng-template #phoneText>{{ r.phone || '—' }}</ng-template></p><p *ngIf="r.foreignPhone"><a *ngIf="phoneLink(r.foreignPhone) as link; else foreignText" [href]="link">{{ r.foreignPhone }}</a><ng-template #foreignText>{{ r.foreignPhone }}</ng-template></p></td><td>{{ r.debt | number:'1.2-2' }} MAD</td><td>{{ r.feeDebt | number:'1.2-2' }} MAD</td></tr></tbody></table></div><nav *ngIf="pages > 1"><button type="button" [disabled]="busy || page <= 1" (click)="load(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="busy || page >= pages" (click)="load(page + 1)">{{ 'next' | translate }}</button></nav></section><section *ngIf="selectedCustomerId"><button type="button" (click)="selectedCustomerId = null">{{ 'close' | translate }}</button><app-workspace-customer-detail [customerId]="selectedCustomerId" [scope]="scope"></app-workspace-customer-detail></section></details>`,
  styles: [`.debtors{padding:16px;border:1px solid var(--clr-border);border-radius:12px;margin-block:18px;background:var(--clr-bg-alt)}summary{font-weight:600;cursor:pointer}form,nav{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;margin-block:16px}label{display:flex;flex-direction:column;gap:8px}input,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button{cursor:pointer;min-height:44px}button:disabled{opacity:.5}a{color:var(--clr-primary);overflow-wrap:anywhere}button:focus-visible,input:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--clr-primary)}.table{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{text-align:start;padding:10px;border-block-end:1px solid var(--clr-border);overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceDebtorsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  rows: any[] = [];search = '';loaded = false;busy = false;error = '';page = 1;pages = 1;total = 0;grandTotal: string | number | null = null;selectedCustomerId: number | null = null;
  private applied = '';private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean { const s = this.context.snapshot;return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId && s.agency?.id === this.scope.agencyId && ['customer.view', 'report.financial_view'].every(p => this.context.allows(p)); }
  phoneLink(value: unknown): string | null { if (typeof value !== 'string' || !/^[+\d\s().-]+$/.test(value)) return null;const v = value.replace(/[\s().-]/g, '');return /^\+?\d{6,20}$/.test(v) ? `tel:${v}` : null; }
  private amount(v: any): boolean { return typeof v === 'number' ? Number.isFinite(v) && v >= 0 : typeof v === 'string' && /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(v) && Number.isFinite(Number(v)); }
  private validRow(r: any): boolean { return accountId(r?.id) && r.bureauId === this.scope.agencyId && typeof r.nom === 'string' && !!r.nom.trim() && (r.prenom === null || typeof r.prenom === 'string') && [r.telephone, r.telephoneEtranger].every(p => p === null || typeof p === 'string') && this.amount(r.outstandingDebt) && Number(r.outstandingDebt) > 0 && this.amount(r.cancellationFeeDebt); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.rows = [];this.search = '';this.loaded = false;this.busy = false;this.error = '';this.page = 1;this.pages = 1;this.total = 0;this.grandTotal = null;this.selectedCustomerId = null;this.applied = ''; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  openCustomer(id: number): void { if (this.eligible && this.loaded && !this.busy && this.rows.some(r => r.id === id)) this.selectedCustomerId = id; }
  load(page = 1): void {
    if (!this.eligible || this.busy || !accountId(page) || page > 999999 || this.search.length > 200) return;const search = this.search.trim();if (search !== this.applied) page = 1;const state = this.context.snapshot;this.busy = true;this.error = '';this.loaded = false;this.rows = [];this.grandTotal = null;this.selectedCustomerId = null;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/client/debtors`, { headers: this.context.headers(true), params: new HttpParams().set('page', page).set('search', search) }).subscribe({
      next: r => { if (state !== this.context.snapshot || !this.eligible) return;this.busy = false;if (!Array.isArray(r?.data) || r.data.length > 100 || !r.data.every((v: any) => this.validRow(v)) || r.meta?.page !== page || !Number.isSafeInteger(r.meta.total) || r.meta.total < r.data.length || !accountId(r.meta.totalPages) || !this.amount(r.meta.grandTotal)) { this.error = 'loadError';return; }
        this.rows = r.data.map((v: any) => ({ id: v.id, name: [v.nom, v.prenom].filter(Boolean).join(' '), phone: v.telephone, foreignPhone: v.telephoneEtranger, debt: v.outstandingDebt, feeDebt: v.cancellationFeeDebt }));this.page = page;this.pages = r.meta.totalPages;this.total = r.meta.total;this.grandTotal = r.meta.grandTotal;this.applied = search;this.loaded = true;
      },error: () => { this.busy = false;this.error = 'loadError'; },
    }));
  }
}
