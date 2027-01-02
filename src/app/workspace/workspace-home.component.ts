import { WorkspaceBankFinanceComponent } from './workspace-bank-finance.component';
import { WorkspaceExpensesComponent } from './workspace-expenses.component';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { WorkspaceRentalRequestFormComponent } from './workspace-rental-request-form.component';
import { WorkspaceVehicleFormComponent } from './workspace-vehicle-form.component';
import { WorkspaceFinancialAccountsComponent } from './workspace-financial-accounts.component';
import { WorkspaceCustomerFormComponent } from './workspace-customer-form.component';
import { WorkspaceRentalDetailComponent } from './workspace-rental-detail.component';
import { WorkspaceCustomerDetailComponent } from './workspace-customer-detail.component';
import { WorkspaceVehicleDetailComponent } from './workspace-vehicle-detail.component';
import { PrivateDocumentScope } from '../services/private-document.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthService } from '../services/auth.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { WorkspaceEntryService } from '../services/workspace-entry.service';
import { WorkspacePage, WorkspaceRecordsService, WorkspaceView, WorkspaceRow, workspaceViews } from '../services/workspace-records.service';

@Component({
  selector: 'app-workspace-home', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, WorkspaceVehicleDetailComponent, WorkspaceCustomerDetailComponent, WorkspaceRentalDetailComponent, WorkspaceCustomerFormComponent, WorkspaceVehicleFormComponent, WorkspaceRentalRequestFormComponent, WorkspaceFinancialAccountsComponent, WorkspaceExpensesComponent, WorkspaceBankFinanceComponent],
  templateUrl: './workspace-home.component.html', styleUrl: './workspace-home.component.css',
})
export class WorkspaceHomeComponent implements OnInit, OnDestroy {
  private readonly subscriptions = new Subscription();
  private request: Subscription | null = null;
  readonly views = Object.entries(workspaceViews).map(([id, value]) => ({ id: id as WorkspaceView, ...value }));
  view: WorkspaceView | null = null;
  result: WorkspacePage | null = null;
  loading = false;
  error = '';
  bankFinancialLocked = false;
  financialDestination: 'accounts' | 'expenses' | 'financing' = 'accounts';
  financialOpen = false;financialScope: PrivateDocumentScope | null = null;
  creatingRental = false;
  rentalCreateScope: PrivateDocumentScope | null = null;
  creatingVehicle = false;
  vehicleCreateScope: PrivateDocumentScope | null = null;
  fleetState: 'all' | 'vendu' = 'all';
  creatingCustomer = false;
  createScope: PrivateDocumentScope | null = null;
  notice = '';
  selectedVehicle: WorkspaceRow | null = null;
  selectedCustomer: WorkspaceRow | null = null;
  selectedRental: WorkspaceRow | null = null;
  detailScope: PrivateDocumentScope | null = null;
  search = '';
  from = '';
  to = '';
  availability: 'all' | 'disponible' | 'reservee' = 'all';
  constructor(public entry: WorkspaceEntryService, public context: WorkspaceContextService, private records: WorkspaceRecordsService, private auth: AuthService, private router: Router) {}
  ngOnInit(): void {
    if (this.entry.snapshot.status === 'tenant') this.context.discover();
    this.subscriptions.add(this.context.state$.subscribe(state => {
      this.request?.unsubscribe();this.result = null;this.selectedVehicle = null;this.selectedCustomer = null;this.selectedRental = null;this.detailScope = null;this.error = '';this.loading = false;
      this.creatingCustomer = false;this.createScope = null;this.creatingVehicle = false;this.vehicleCreateScope = null;this.creatingRental = false;this.rentalCreateScope = null;this.fleetState = 'all';this.notice = '';this.financialOpen = false;this.financialScope = null;this.financialDestination = 'accounts';this.bankFinancialLocked = false;
      this.search = '';this.from = '';this.to = '';this.availability = 'all';
      if (state.status !== 'ready') { this.view = null;return; }
      this.view = this.views.find(view => this.context.canRead(view.permission))?.id ?? null;
      if (this.view) this.load();else if (this.canReadAccounts) this.openAccounts();
    }));
  }
  ngOnDestroy(): void { this.subscriptions.unsubscribe();this.request?.unsubscribe();this.result = null;this.context.clear(); }
  company(id: string): void { if (id) this.context.selectCompany(Number(id)); }
  agency(id: string): void { this.context.selectAgency(id ? Number(id) : null); }
  choose(view: WorkspaceView): void {
    if (this.bankFinancialLocked || !this.context.canRead(workspaceViews[view].permission)) return;
    this.closeAccounts();this.view = view;this.fleetState = 'all';this.search = '';this.from = '';this.to = '';this.availability = 'all';this.load();
  }
  get canReadAccounts(): boolean { const s = this.context.snapshot;return s.status === 'ready' && !!s.company && !!s.agency && this.context.allows('report.financial_view'); }
  get canReadFinancing(): boolean { const state = this.context.snapshot;return state.status === 'ready' && !!state.company && !!state.agency && this.context.allows('vehicle.view') && ['report.financial_view', 'financing.schedule_manage', 'financing.payment_record', 'financing.document_view', 'financing.document_upload'].some(p => this.context.allows(p)); }
  get financialAgencyRequired(): boolean { const s = this.context.snapshot;return s.status === 'ready' && !s.agency && s.agencies.some(a => this.context.allowsInAgency('report.financial_view', a.id) || this.context.allowsInAgency('vehicle.view', a.id) && ['financing.schedule_manage', 'financing.payment_record', 'financing.document_view', 'financing.document_upload'].some(p => this.context.allowsInAgency(p, a.id))); }
  openAccounts(): void {
    const { company, agency } = this.context.snapshot;if (this.bankFinancialLocked || !this.canReadAccounts || !company || !agency) return;
    this.request?.unsubscribe();this.result = null;this.loading = false;this.error = '';this.closeDetail();this.notice = '';
    this.creatingCustomer = false;this.createScope = null;this.creatingVehicle = false;this.vehicleCreateScope = null;this.creatingRental = false;this.rentalCreateScope = null;
    this.financialScope = { companyId: company.id, agencyId: agency.id };this.financialOpen = true;this.financialDestination = 'accounts';
  }
  openExpenses(): void { if (this.bankFinancialLocked || !this.canReadAccounts) return;this.openAccounts();this.financialDestination = 'expenses'; }
  openFinancing(): void {
    const { company, agency } = this.context.snapshot;if (this.bankFinancialLocked || !this.canReadFinancing || !company || !agency) return;
    this.request?.unsubscribe();this.result = null;this.loading = false;this.error = '';this.closeDetail();this.notice = '';
    this.creatingCustomer = false;this.createScope = null;this.creatingVehicle = false;this.vehicleCreateScope = null;this.creatingRental = false;this.rentalCreateScope = null;
    this.financialScope = { companyId: company.id, agencyId: agency.id };this.financialOpen = true;this.financialDestination = 'financing';
  }
  private closeAccounts(): void { this.financialOpen = false;this.financialScope = null;this.financialDestination = 'accounts'; }
  get canCreateRental(): boolean { return !!this.context.snapshot.agency && ['rental.create', 'customer.view', 'vehicle.view'].every(permission => this.context.allows(permission)); }
  openCreateRental(): void {
    if (this.bankFinancialLocked) return;
    const { company, agency } = this.context.snapshot;
    if (!this.canCreateRental || !company || !agency) return;
    this.closeAccounts();this.closeDetail();this.creatingCustomer = false;this.createScope = null;this.creatingVehicle = false;this.vehicleCreateScope = null;this.notice = '';this.creatingRental = true;this.rentalCreateScope = { companyId: company.id, agencyId: agency.id };
  }
  rentalCreated(id: number): void {
    const { company, agency } = this.context.snapshot;
    if (!Number.isSafeInteger(id) || id < 1 || !this.canCreateRental || !company || !agency) return;
    this.creatingRental = false;this.rentalCreateScope = null;
    if (this.context.canRead('rental.view')) {
      this.choose('rentals');this.selectedRental = { id, agencyId: agency.id, title: `#${id}`, subtitle: '', status: 'pending', from: '', to: '', amount: null };
      this.detailScope = { companyId: company.id, agencyId: agency.id };
    }
    this.notice = 'workspaceRequestSaved';
  }
  get canCreateVehicle(): boolean { return !!this.context.snapshot.agency && this.context.allows('vehicle.create') && this.context.allows('pricing.manage'); }
  openCreateVehicle(): void {
    if (this.bankFinancialLocked) return;
    const { company, agency } = this.context.snapshot;
    if (!this.canCreateVehicle || !company || !agency) return;
    this.closeAccounts();this.closeDetail();this.creatingCustomer = false;this.createScope = null;this.creatingRental = false;this.rentalCreateScope = null;this.notice = '';this.creatingVehicle = true;this.vehicleCreateScope = { companyId: company.id, agencyId: agency.id };
  }
  vehicleCreated(id: number): void {
    const { company, agency } = this.context.snapshot;
    if (!Number.isSafeInteger(id) || id < 1 || !this.canCreateVehicle || !company || !agency) return;
    this.creatingVehicle = false;this.vehicleCreateScope = null;
    if (this.context.canRead('vehicle.view')) {
      this.choose('fleet');this.selectedVehicle = { id, agencyId: agency.id, title: `#${id}`, subtitle: '', status: '', from: '', to: '', amount: null };
      this.detailScope = { companyId: company.id, agencyId: agency.id };
    }
    this.notice = 'genericCreated';
  }
  get fleetFilter(): 'all' | 'disponible' | 'reservee' | 'vendu' { return this.fleetState === 'vendu' ? 'vendu' : this.availability; }
  fleetFilterChanged(value: 'all' | 'disponible' | 'reservee' | 'vendu'): void {
    this.fleetState = value === 'vendu' ? 'vendu' : 'all';this.availability = value === 'vendu' ? 'all' : value;
    if (value === 'vendu') { this.from = '';this.to = ''; }
  }
  get canCreateCustomer(): boolean { return this.context.allows('customer.create') && !!this.context.snapshot.agency; }
  openCreateCustomer(): void {
    if (this.bankFinancialLocked) return;
    const { company, agency } = this.context.snapshot;
    if (!this.canCreateCustomer || !company || !agency) return;
    this.closeAccounts();this.closeDetail();this.creatingVehicle = false;this.vehicleCreateScope = null;this.creatingRental = false;this.rentalCreateScope = null;this.notice = '';this.creatingCustomer = true;this.createScope = { companyId: company.id, agencyId: agency.id };
  }
  customerCreated(id: number): void {
    const { company, agency } = this.context.snapshot;
    if (!Number.isSafeInteger(id) || id < 1 || !this.canCreateCustomer || !company || !agency) return;
    this.creatingCustomer = false;this.createScope = null;
    if (this.context.canRead('customer.view')) {
      this.choose('customers');
      this.selectedCustomer = { id, agencyId: agency.id, title: `#${id}`, subtitle: '', status: '', from: '', to: '', amount: null };
      this.detailScope = { companyId: company.id, agencyId: agency.id };
    }
    this.notice = 'genericCreated';
  }
  openVehicle(row: WorkspaceRow): void {
    const company = this.context.snapshot.company;
    if (this.view !== 'fleet' || !company || !this.result?.rows.includes(row)) return;
    this.selectedRental = null;this.selectedCustomer = null;this.selectedVehicle = row;this.detailScope = { companyId: company.id, agencyId: row.agencyId };
  }
  openCustomer(row: WorkspaceRow): void {
    const company = this.context.snapshot.company;
    if (this.view !== 'customers' || !company || !this.result?.rows.includes(row)) return;
    this.selectedRental = null;this.selectedVehicle = null;this.selectedCustomer = row;this.detailScope = { companyId: company.id, agencyId: row.agencyId };
  }
  openRental(row: WorkspaceRow): void {
    const company = this.context.snapshot.company;
    if (this.view !== 'rentals' || !company || !this.result?.rows.includes(row)) return;
    this.selectedVehicle = null;this.selectedCustomer = null;this.selectedRental = row;this.detailScope = { companyId: company.id, agencyId: row.agencyId };
  }
  closeDetail(): void { this.selectedVehicle = null;this.selectedCustomer = null;this.selectedRental = null;this.detailScope = null; }
  agencyName(id: number): string { return this.context.snapshot.agencies.find(agency => agency.id === id)?.nom ?? ''; }
  load(page = 1): void {
    if (this.financialOpen) return;
    this.request?.unsubscribe();this.result = null;this.selectedVehicle = null;this.selectedCustomer = null;this.selectedRental = null;this.detailScope = null;this.error = '';this.loading = false;
    if (!this.view) return;
    if (this.view !== 'customers' && !(this.view === 'fleet' && this.fleetState === 'vendu') && ((!!this.from !== !!this.to) || (this.from && this.to <= this.from) || (this.view === 'fleet' && this.availability !== 'all' && !this.from))) {
      this.error = 'workspaceDateError';return;
    }
    this.loading = true;
    this.request = this.records.load(this.view, { page, search: this.search, from: this.from, to: this.to, availability: this.availability, voitureStatus: this.fleetState }).subscribe({
      next: result => { this.result = result;this.loading = false; },
      error: () => { this.error = 'loadError';this.loading = false; },
    });
  }
  retry(): void {
    if (this.entry.snapshot.status === 'tenant') this.context.discover();
    else { this.entry.invalidate();void this.router.navigateByUrl('/workspace', { onSameUrlNavigation: 'reload' }); }
  }
  logout(): void { this.auth.logout();void this.router.navigate(['/login']); }
}
