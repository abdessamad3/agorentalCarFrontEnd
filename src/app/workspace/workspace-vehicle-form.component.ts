import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

interface Field { key: string; label: string; kind: 'text' | 'integer' | 'money'; required?: boolean; length?: number; max?: number; }
const fields: Field[] = [
  { key: 'marque', label: 'brand', kind: 'text', required: true, length: 60 }, { key: 'modele', label: 'model', kind: 'text', required: true, length: 60 },
  { key: 'immatriculation', label: 'registration', kind: 'text', length: 30 }, { key: 'annee', label: 'year', kind: 'integer', required: true, max: 9999 },
  { key: 'kilometrageActuel', label: 'mileage', kind: 'integer', required: true, max: 2147483647 }, { key: 'typeCarburant', label: 'fuel', kind: 'text', required: true, length: 30 },
  { key: 'prixJour', label: 'prixJour', kind: 'money', required: true }, { key: 'version', label: 'version', kind: 'text', length: 60 },
  { key: 'vin', label: 'vin', kind: 'text', length: 50 }, { key: 'transmission', label: 'transmission', kind: 'text', length: 30 },
  { key: 'couleur', label: 'color', kind: 'text', length: 30 }, { key: 'places', label: 'places', kind: 'integer', max: 2147483647 },
  { key: 'portes', label: 'portes', kind: 'integer', max: 2147483647 }, { key: 'puissanceCv', label: 'puissanceCv', kind: 'integer', max: 2147483647 },
  { key: 'categorie', label: 'vehicleCategory', kind: 'text', length: 40 },
];
const price = (value: unknown): string | null => {
  const raw = String(value ?? '').trim().replace(',', '.');const match = /^([0-9]{1,8})(?:\.([0-9]{1,2}))?$/.exec(raw);
  return match ? `${String(Number(match[1]))}.${(match[2] ?? '').padEnd(2, '0')}` : null;
};
function normalized(field: Field, value: unknown): string | number | null {
  const raw = String(value ?? '').trim();if (!raw) return null;
  if (field.kind === 'money') return price(raw);
  if (field.kind === 'integer') return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
  return raw;
}

@Component({
  selector: 'app-workspace-vehicle-form', standalone: true, imports: [CommonModule, ReactiveFormsModule, TranslatePipe],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate><h3>{{ (vehicle ? 'edit' : 'workspaceAddVehicle') | translate }}</h3>
      <div class="fields"><ng-container *ngFor="let field of basic"><ng-container *ngTemplateOutlet="input; context: { $implicit: field }"></ng-container></ng-container></div>
      <details [open]="additionalErrors"><summary>{{ 'additionalInfo' | translate }}</summary><div class="fields"><ng-container *ngFor="let field of additional"><ng-container *ngTemplateOutlet="input; context: { $implicit: field }"></ng-container></ng-container><label>{{ 'ac' | translate }}<input type="checkbox" formControlName="climatisation" /></label></div></details>
      <ng-template #input let-field><label>{{ field.label | translate }}<span *ngIf="field.required">*</span><input [type]="field.kind === 'integer' ? 'number' : 'text'" [attr.inputmode]="field.kind === 'money' ? 'decimal' : null" [formControlName]="field.key" [attr.maxlength]="field.length ?? null" [attr.min]="field.kind === 'integer' ? (field.key === 'annee' ? 1 : 0) : null" [attr.max]="field.max ?? null" [attr.aria-invalid]="form.get(field.key)?.invalid && form.get(field.key)?.touched" /><small *ngIf="form.get(field.key)?.invalid && form.get(field.key)?.touched">{{ 'formInvalid' | translate }}</small></label></ng-template>
      <p *ngIf="error" role="alert">{{ error | translate }}</p><div class="actions"><button type="button" (click)="cancelled.emit()">{{ 'cancel' | translate }}</button><button type="submit" [disabled]="saving || !authorized">{{ (saving ? 'saving' : 'save') | translate }}</button></div>
    </form>`,
  styles: [`form{padding:20px;margin-block:16px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;margin-block:16px}label{display:flex;flex-direction:column;gap:8px;font-size:14px}input,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;min-width:0;background:var(--clr-white);color:var(--clr-text)}input:disabled{background:var(--clr-bg-alt)}input:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}summary{cursor:pointer;padding-block:12px}.actions{display:flex;justify-content:flex-end;gap:12px;margin-block-start:20px}button{cursor:pointer}button[type=submit]{background:var(--clr-primary);color:var(--clr-white)}button:disabled{opacity:.5;cursor:default}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceVehicleFormComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() vehicle: any = null;
  @Output() saved = new EventEmitter<number>();@Output() cancelled = new EventEmitter<void>();
  readonly basic = fields.slice(0, 7);readonly additional = fields.slice(7);
  readonly form: FormGroup;saving = false;error = '';
  private baseline: Record<string, string | number | boolean | null> = {};
  private request = new Subscription();private readonly changes: Subscription;
  constructor(builder: FormBuilder, private http: HttpClient, private context: WorkspaceContextService) {
    const controls = Object.fromEntries(fields.map(field => [field.key, ['', [ ...(field.required ? [Validators.required] : []), ...(field.length ? [Validators.maxLength(field.length)] : []),
      ...(field.kind === 'integer' ? [Validators.min(field.key === 'annee' ? 1 : 0), Validators.max(field.max!), Validators.pattern(/^\d+$/)] : []),
      ...(field.kind === 'money' ? [(control: any) => !control.value || price(control.value) !== null ? null : { money: true }] : []),
    ]]]));
    this.form = builder.nonNullable.group({ ...controls, climatisation: [false] });this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear());
  }
  get authorized(): boolean {
    const state = this.context.snapshot;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId &&
      (this.vehicle ? Number.isSafeInteger(this.vehicle.id) && this.vehicle.id > 0 && this.vehicle.bureau === this.scope.agencyId && !['vendu', 'archive', 'decommissioned'].includes(this.vehicle.voitureStatus) && this.context.allows('vehicle.update')
        : this.context.allows('vehicle.create') && this.context.allows('pricing.manage'));
  }
  get additionalErrors(): boolean { return this.additional.some(field => this.form.get(field.key)?.invalid && this.form.get(field.key)?.touched); }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.form.reset();this.baseline = {};this.error = '';this.saving = false; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();this.form.enable({ emitEvent: false });const values: Record<string, unknown> = {};
    for (const field of fields) { const value = normalized(field, this.vehicle?.[field.key]);this.baseline[field.key] = value;values[field.key] = value ?? ''; }
    this.baseline['climatisation'] = this.vehicle?.climatisation === true;values['climatisation'] = this.baseline['climatisation'];this.form.reset(values);
    if (!this.context.allows('pricing.manage')) this.form.get('prixJour')?.disable({ emitEvent: false });
  }
  submit(): void {
    if (this.saving || !this.authorized) return;
    for (const field of fields) if (field.kind !== 'integer') this.form.get(field.key)?.setValue(String(this.form.get(field.key)?.value ?? '').trim(), { emitEvent: false });
    if (this.form.invalid) { this.form.markAllAsTouched();this.error = 'formInvalid';return; }
    const payload: Record<string, string | number | boolean | null> = {};
    for (const field of fields) {
      if (field.kind === 'money' && !this.context.allows('pricing.manage')) continue;
      const value = normalized(field, this.form.get(field.key)?.value);
      if ((field.required && value === null) || (field.kind === 'integer' && this.form.get(field.key)?.value !== '' && this.form.get(field.key)?.value !== null && value === null)) { this.error = 'formInvalid';return; }
      if (this.vehicle ? value !== this.baseline[field.key] : value !== null) payload[field.key] = value;
    }
    const air = this.form.get('climatisation')?.value === true;if (!this.vehicle || air !== this.baseline['climatisation']) payload['climatisation'] = air;
    if (this.vehicle && !Object.keys(payload).length) { this.saved.emit(this.vehicle.id);return; }
    const state = this.context.snapshot;const id = this.vehicle?.id;this.saving = true;this.error = '';
    const request = id ? this.http.put<any>(`${environment.apiUrl}/workspaces/vehicles/${id}`, payload, { headers: this.context.headers(true) }) : this.http.post<any>(`${environment.apiUrl}/workspaces/vehicles`, payload, { headers: this.context.headers(true) });
    this.request.add(request.subscribe({
      next: response => {
        if (state !== this.context.snapshot || !this.authorized) return;
        this.saving = false;const returned = response?.id;
        if (!Number.isSafeInteger(returned) || returned < 1 || (id && returned !== id) || (!id && (response.companyId !== this.scope.companyId || response.agencyId !== this.scope.agencyId))) { this.error = id ? 'genericUpdateFailed' : 'genericCreateFailed';return; }
        this.saved.emit(returned);
      }, error: error => { this.saving = false;this.error = typeof error?.error?.message === 'string' ? error.error.message : id ? 'genericUpdateFailed' : 'genericCreateFailed'; },
    }));
  }
}
