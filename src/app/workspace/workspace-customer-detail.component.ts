import { WorkspaceCustomerCreditsComponent } from './workspace-customer-credits.component';
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { WorkspaceCustomerFormComponent } from './workspace-customer-form.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { ClientDocumentsComponent, CustomerDocumentCapabilities } from '../client/client-documents/client-documents.component';
import { PrivateDocumentScope, PrivateDocumentService } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-workspace-customer-detail', standalone: true, imports: [CommonModule, TranslatePipe, ClientDocumentsComponent, WorkspaceCustomerFormComponent, WorkspaceCustomerCreditsComponent],
  template: `
    <section class="customer-detail" [attr.aria-busy]="loading">
      <p *ngIf="loading" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
      <ng-container *ngIf="customer">
        <h2>{{ customer.nom }} {{ customer.prenom }}</h2>
        <button type="button" *ngIf="canEdit && !editing" (click)="editing = true">{{ 'edit' | translate }}</button>
        <app-workspace-customer-form *ngIf="editing && canEdit" [scope]="scope" [customer]="customer" (saved)="edited()" (cancelled)="editing = false"></app-workspace-customer-form>
        <dl><div><dt>{{ 'telephone' | translate }}</dt><dd>{{ customer.telephone || '—' }}</dd></div><div><dt>CIN</dt><dd>{{ customer.cin || '—' }}</dd></div><div><dt>{{ 'drivingLicenceDocLbl' | translate }}</dt><dd>{{ customer.permisConduite || '—' }}</dd></div><div *ngIf="canSeeMoney"><dt>{{ 'workspaceAmount' | translate }}</dt><dd>{{ debt === null ? '—' : (debt | number:'1.2-2') }}</dd></div></dl>
        <app-workspace-customer-credits *ngIf="!editing" [customerId]="customerId" [scope]="scope" [refundsEnabled]="true"></app-workspace-customer-credits>
        <app-client-documents *ngIf="documentActions && !editing" [clientId]="customerId" [client]="customer" [workspace]="scope" [capabilities]="capabilities" (clientUpdated)="loadCustomer()"></app-client-documents>
      </ng-container>
    </section>`,
  styles: [`:host{display:block}.customer-detail{padding:20px;margin-block:20px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}dl{display:flex;flex-wrap:wrap;gap:24px}dt{font-size:13px;color:var(--clr-text-4)}dd{margin:6px 0;overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceCustomerDetailComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) customerId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  customer: any = null;loading = false;error = '';editing = false;
  capabilities: CustomerDocumentCapabilities = { view: false, upload: false, archive: false, updateExpiration: false };
  private request = new Subscription();
  private readonly changes: Subscription;
  constructor(private http: HttpClient, private media: PrivateDocumentService, private context: WorkspaceContextService) {
    this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear());
  }
  get canEdit(): boolean { return !!this.customer && !!this.scope && this.context.snapshot.company?.id === this.scope.companyId && this.context.snapshot.agency?.id === this.scope.agencyId && this.context.allows('customer.update'); }
  edited(): void { this.editing = false;this.loadCustomer(); }
  get documentActions(): boolean { return this.capabilities.view || this.capabilities.upload || this.capabilities.updateExpiration; }
  get canSeeMoney(): boolean { return !!this.scope && this.context.allowsInAgency('report.financial_view', this.scope.agencyId); }
  get debt(): number | null {
    const raw = this.customer?.outstandingDebt;
    return this.canSeeMoney && (typeof raw === 'number' || typeof raw === 'string') && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.customer = null;this.editing = false;this.loading = false;this.error = '';this.capabilities = { view: false, upload: false, archive: false, updateExpiration: false }; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();const state = this.context.snapshot;
    if (!this.scope || state.company?.id !== this.scope.companyId || !this.context.allowsInAgency('customer.view', this.scope.agencyId)) { this.error = 'loadError';return; }
    const selected = state.agency?.id === this.scope.agencyId;
    this.capabilities = {
      view: this.context.allowsInAgency('customer.document_view', this.scope.agencyId),
      upload: selected && this.context.allows('customer.document_upload'),
      archive: selected && this.context.allows('customer.document_archive'),
      updateExpiration: selected && this.context.allows('customer.update'),
    };
    this.loadCustomer();
  }
  loadCustomer(): void {
    const state = this.context.snapshot;
    if (!this.scope || state.status !== 'ready' || state.company?.id !== this.scope.companyId || (state.agency && state.agency.id !== this.scope.agencyId) ||
        !Number.isSafeInteger(this.customerId) || this.customerId < 1 || !this.context.allowsInAgency('customer.view', this.scope.agencyId)) { this.error = 'loadError';return; }
    this.request.unsubscribe();this.request = new Subscription();this.loading = true;this.error = '';
    this.request.add(this.http.get<any>(`${environment.apiUrl}/client/${this.customerId}`, { headers: this.media.headers(this.scope) }).subscribe({
      next: customer => {
        this.loading = false;
        if (customer?.id !== this.customerId || customer?.bureauId !== this.scope.agencyId) { this.customer = null;this.error = 'loadError';return; }
        this.customer = customer;
      }, error: () => { this.customer = null;this.loading = false;this.error = 'loadError'; },
    }));
  }
}
