import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { WorkspacePage, WorkspaceRecordsService } from '../services/workspace-records.service';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-workspace-rental-request-form', standalone: true, imports: [CommonModule, ReactiveFormsModule, TranslatePipe],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate><h3>{{ 'workspaceNewRequest' | translate }}</h3><p>{{ 'workspacePendingHelp' | translate }}</p>
      <fieldset><legend>{{ 'clients' | translate }}</legend><div class="search"><input type="search" formControlName="customerSearch" [attr.aria-label]="'search' | translate" (keydown.enter)="$event.preventDefault();loadCustomers()" /><button type="button" [disabled]="saving || !authorized || customerLoading" (click)="loadCustomers()">{{ 'search' | translate }}</button></div>
        <p *ngIf="customerLoading" role="status">{{ 'loading' | translate }}</p><p *ngIf="customerError" role="alert">{{ customerError | translate }}</p>
        <label>{{ 'selectClient' | translate }}<select formControlName="clientId" required><option [ngValue]="null" disabled>{{ 'selectClient' | translate }}</option><option *ngFor="let row of customerPage?.rows" [ngValue]="row.id">{{ row.title }} {{ row.subtitle }}</option></select></label>
        <p *ngIf="customerPage && !customerPage.rows.length">{{ 'noData' | translate }}</p><nav *ngIf="customerPage && customerPage.totalPages > 1"><button type="button" [disabled]="saving || customerPage.page <= 1" (click)="loadCustomers(customerPage.page - 1)">{{ 'previous' | translate }}</button><span>{{ customerPage.page }} / {{ customerPage.totalPages }}</span><button type="button" [disabled]="saving || customerPage.page >= customerPage.totalPages" (click)="loadCustomers(customerPage.page + 1)">{{ 'next' | translate }}</button></nav>
      </fieldset>
      <div class="fields"><label>{{ 'workspaceFrom' | translate }}<input type="datetime-local" formControlName="dateDebut" required /></label><label>{{ 'workspaceTo' | translate }}<input type="datetime-local" formControlName="dateFin" required /></label></div><small>{{ 'workspaceCompanyTime' | translate }}</small>
      <fieldset><legend>{{ 'myCars' | translate }}</legend><div class="search"><input type="search" formControlName="vehicleSearch" [attr.aria-label]="'search' | translate" (keydown.enter)="$event.preventDefault();loadVehicles()" /><button type="button" [disabled]="saving || !authorized || !validPeriod || vehicleLoading" (click)="loadVehicles()">{{ 'search' | translate }}</button></div>
        <p *ngIf="vehicleLoading" role="status">{{ 'loading' | translate }}</p><p *ngIf="vehicleError" role="alert">{{ vehicleError | translate }}</p>
        <label>{{ 'selectVehicle' | translate }}<select formControlName="voitureId" required><option [ngValue]="null" disabled>{{ 'selectVehicle' | translate }}</option><option *ngFor="let row of vehiclePage?.rows" [ngValue]="row.id">{{ row.title }} {{ row.subtitle }}</option></select></label>
        <p *ngIf="vehiclePage && !vehiclePage.rows.length">{{ 'noData' | translate }}</p><nav *ngIf="vehiclePage && vehiclePage.totalPages > 1"><button type="button" [disabled]="saving || vehiclePage.page <= 1" (click)="loadVehicles(vehiclePage.page - 1)">{{ 'previous' | translate }}</button><span>{{ vehiclePage.page }} / {{ vehiclePage.totalPages }}</span><button type="button" [disabled]="saving || vehiclePage.page >= vehiclePage.totalPages" (click)="loadVehicles(vehiclePage.page + 1)">{{ 'next' | translate }}</button></nav>
      </fieldset>
      <div class="fields"><label>{{ 'deliveryLocation' | translate }}<input formControlName="lieuLivraison" maxlength="255" /></label><label>{{ 'returnLocation' | translate }}<input formControlName="lieuRetour" maxlength="255" /></label></div>
      <p *ngIf="error" role="alert">{{ error | translate }}</p><div class="actions"><button type="button" (click)="cancelled.emit()">{{ 'cancel' | translate }}</button><button type="submit" [disabled]="saving || !authorized">{{ (saving ? 'saving' : 'save') | translate }}</button></div>
    </form>`,
  styles: [`form{padding:20px;margin-block:16px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}fieldset{padding:16px;border:1px solid var(--clr-border);border-radius:10px;margin-block:20px;min-width:0}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px;margin-block:16px}label{display:flex;flex-direction:column;gap:8px;font-size:14px}.search,.actions,nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-block:12px}.search input{flex:1}input,select,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;min-width:0;background:var(--clr-white);color:var(--clr-text)}input:focus-visible,select:focus-visible,button:focus-visible{outline:3px solid var(--clr-primary)}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}.actions{justify-content:flex-end}button[type=submit]{background:var(--clr-primary);color:var(--clr-white)}small{color:var(--clr-text-4)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRentalRequestFormComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Output() saved = new EventEmitter<number>();@Output() cancelled = new EventEmitter<void>();
  readonly form: FormGroup;
  customerPage: WorkspacePage | null = null;vehiclePage: WorkspacePage | null = null;
  customerLoading = false;vehicleLoading = false;saving = false;
  customerError = '';vehicleError = '';error = '';
  private customerQuery = '';private vehicleQuery = '';private checkedPeriod = '';
  private customers = new Subscription();private vehicles = new Subscription();private write = new Subscription();
  private readonly changes: Subscription;private readonly dates = new Subscription();
  constructor(builder: FormBuilder, private http: HttpClient, private records: WorkspaceRecordsService, private context: WorkspaceContextService) {
    this.form = builder.group({ clientId: [null, [Validators.required, Validators.min(1)]], voitureId: [null, [Validators.required, Validators.min(1)]], dateDebut: ['', Validators.required], dateFin: ['', Validators.required], lieuLivraison: ['', Validators.maxLength(255)], lieuRetour: ['', Validators.maxLength(255)], customerSearch: [''], vehicleSearch: [''] });
    this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear());
    for (const key of ['dateDebut', 'dateFin']) this.dates.add(this.form.get(key)!.valueChanges.subscribe(() => this.clearVehicles()));
  }
  get authorized(): boolean {
    const state = this.context.snapshot;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && ['rental.create', 'customer.view', 'vehicle.view'].every(permission => this.context.allows(permission));
  }
  get validPeriod(): boolean {
    const from = this.form.get('dateDebut')?.value;const to = this.form.get('dateFin')?.value;
    return typeof from === 'string' && typeof to === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(to) && to > from;
  }
  private clearVehicles(): void { this.vehicles.unsubscribe();this.vehicles = new Subscription();this.vehiclePage = null;this.checkedPeriod = '';this.vehicleLoading = false;this.vehicleError = '';this.form.get('voitureId')?.setValue(null, { emitEvent: false }); }
  private clear(): void {
    this.customers.unsubscribe();this.customers = new Subscription();this.write.unsubscribe();this.write = new Subscription();this.clearVehicles();
    this.form.enable({ emitEvent: false });this.form.reset({ clientId: null, voitureId: null, dateDebut: '', dateFin: '', lieuLivraison: '', lieuRetour: '', customerSearch: '', vehicleSearch: '' }, { emitEvent: false });this.customerPage = null;this.customerQuery = '';this.vehicleQuery = '';this.customerLoading = false;this.customerError = '';this.saving = false;this.error = '';
  }
  ngOnDestroy(): void { this.changes.unsubscribe();this.dates.unsubscribe();this.clear(); }
  ngOnChanges(): void { this.clear();if (this.authorized) this.loadCustomers(); }
  loadCustomers(page = 1): void {
    if (!this.authorized || this.saving) return;
    const search = String(this.form.get('customerSearch')?.value ?? '').trim();if (search !== this.customerQuery) page = 1;this.customerQuery = search;
    this.customers.unsubscribe();this.customers = new Subscription();this.customerPage = null;this.form.get('clientId')?.setValue(null, { emitEvent: false });this.customerLoading = true;this.customerError = '';
    this.customers.add(this.records.load('customers', { page, search, from: '', to: '', availability: 'all' }).subscribe({ next: result => { this.customerPage = result;this.customerLoading = false; }, error: () => { this.customerError = 'loadError';this.customerLoading = false; } }));
  }
  loadVehicles(page = 1): void {
    if (!this.authorized || this.saving) return;
    this.clearVehicles();if (!this.validPeriod) { this.vehicleError = 'workspaceDateError';return; }
    const search = String(this.form.get('vehicleSearch')?.value ?? '').trim();if (search !== this.vehicleQuery) page = 1;this.vehicleQuery = search;
    const from = this.form.get('dateDebut')!.value;const to = this.form.get('dateFin')!.value;this.vehicleLoading = true;
    this.vehicles.add(this.records.load('fleet', { page, search, from, to, availability: 'disponible' }).subscribe({ next: result => { this.vehiclePage = result;this.checkedPeriod = `${from}|${to}`;this.vehicleLoading = false; }, error: () => { this.vehicleError = 'loadError';this.vehicleLoading = false; } }));
  }
  submit(): void {
    if (!this.authorized || this.saving) return;
    if (!this.validPeriod) { this.error = 'workspaceDateError';this.form.markAllAsTouched();return; }
    const value = this.form.getRawValue();
    if (this.form.invalid || !Number.isSafeInteger(value.clientId) || !Number.isSafeInteger(value.voitureId) || !this.customerPage?.rows.some(row => row.id === value.clientId) || !this.vehiclePage?.rows.some(row => row.id === value.voitureId) || this.checkedPeriod !== `${value.dateDebut}|${value.dateFin}`) { this.error = 'formInvalid';this.form.markAllAsTouched();return; }
    const payload: Record<string, unknown> = { clientId: value.clientId, voitureId: value.voitureId, dateDebut: value.dateDebut, dateFin: value.dateFin };
    for (const key of ['lieuLivraison', 'lieuRetour']) { const text = String(value[key] ?? '').trim();if (text) payload[key] = text; }
    const state = this.context.snapshot;this.error = '';this.saving = true;this.form.disable({ emitEvent: false });
    this.write.add(this.http.post<any>(`${environment.apiUrl}/reservation`, payload, { headers: this.context.headers(true) }).subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.authorized) return;
        this.saving = false;this.form.enable({ emitEvent: false });
        if (!Number.isSafeInteger(response?.id) || response.id < 1 || !Number.isSafeInteger(response.draftVersion) || response.draftVersion < 1 || response.reservationStatus !== 'pending' || response.pricingStatus !== 'review_required') { this.error = 'genericCreateFailed';return; }
        this.saved.emit(response.id);
      }, error: error => { this.saving = false;this.form.enable({ emitEvent: false });this.error = typeof error?.error?.message === 'string' ? error.error.message : 'genericCreateFailed'; },
    }));
  }
}
