import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

const fields = [
  { key: 'nom', label: 'workspaceCustomerName', max: 100 }, { key: 'prenom', label: 'prenom', max: 100 }, { key: 'telephone', label: 'telephone', max: 20 },
  { key: 'email', label: 'email', max: 180, type: 'email' }, { key: 'telephoneEtranger', label: 'foreignPhone', max: 30 },
  { key: 'nationalite', label: 'nationalite', max: 50 }, { key: 'dateNaissance', label: 'dateOfBirth', type: 'date' }, { key: 'lieuNaissance', label: 'placeOfBirth', max: 100 },
  { key: 'adresseMaroc', label: 'addressMorocco', max: 255 }, { key: 'adresseEtranger', label: 'addressAbroad', max: 255 },
  { key: 'cin', label: 'cin', max: 20 }, { key: 'cinDelivreLe', label: 'cinIssueDate', type: 'date' }, { key: 'cinDelivreA', label: 'cinIssuedAt', max: 100 }, { key: 'cinExpiration', label: 'cinExpiration', type: 'date' },
  { key: 'passeport', label: 'passeport', max: 30 }, { key: 'passeportDelivreLe', label: 'passportIssueDate', type: 'date' }, { key: 'passeportDelivreA', label: 'passportIssuedAt', max: 100 }, { key: 'passeportExpiration', label: 'passeportExpiration', type: 'date' },
  { key: 'permisConduite', label: 'permisConduire', max: 50 }, { key: 'permisDelivreLe', label: 'licenseIssueDate', type: 'date' }, { key: 'permisDelivreA', label: 'licenseIssuedAt', max: 100 }, { key: 'permisExpiration', label: 'permisExpiration', type: 'date' },
] satisfies Array<{ key: string; label: string; max?: number; type?: string }>;
const normalized = (value: unknown) => typeof value === 'string' ? value.trim() : '';

@Component({
  selector: 'app-workspace-customer-form', standalone: true, imports: [CommonModule, ReactiveFormsModule, TranslatePipe],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <h3>{{ (customer ? 'edit' : 'newClient') | translate }}</h3>
      <div class="fields"><label *ngFor="let field of basic">{{ field.label | translate }}<span *ngIf="field.key === 'nom'">*</span><input [formControlName]="field.key" [attr.maxlength]="field.max ?? null" [required]="field.key === 'nom'" [attr.aria-invalid]="form.get(field.key)?.invalid && form.get(field.key)?.touched" /><small *ngIf="form.get(field.key)?.invalid && form.get(field.key)?.touched">{{ 'formInvalid' | translate }}</small></label></div>
      <details [open]="additionalErrors"><summary>{{ 'additionalInfo' | translate }}</summary><div class="fields"><label *ngFor="let field of additional">{{ field.label | translate }}<input [type]="field.type ?? 'text'" [formControlName]="field.key" [attr.maxlength]="field.max ?? null" [attr.aria-invalid]="form.get(field.key)?.invalid && form.get(field.key)?.touched" /><small *ngIf="form.get(field.key)?.invalid && form.get(field.key)?.touched">{{ 'formInvalid' | translate }}</small></label></div></details>
      <p *ngIf="error" role="alert">{{ error | translate }}</p>
      <div class="actions"><button type="button" (click)="cancelled.emit()">{{ 'cancel' | translate }}</button><button type="submit" [disabled]="saving || !authorized">{{ (saving ? 'saving' : 'save') | translate }}</button></div>
    </form>`,
  styles: [`form{padding:20px;margin-block:16px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white)}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;margin-block:16px}label{display:flex;flex-direction:column;gap:8px;font-size:14px}input,button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;min-width:0;background:var(--clr-white);color:var(--clr-text)}input:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}summary{cursor:pointer;padding-block:12px}.actions{display:flex;justify-content:flex-end;gap:12px;margin-block-start:20px}button{cursor:pointer}button[type=submit]{background:var(--clr-primary);color:var(--clr-white)}button:disabled{opacity:.5;cursor:default}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceCustomerFormComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() customer: any = null;
  @Output() saved = new EventEmitter<number>();
  @Output() cancelled = new EventEmitter<void>();
  readonly basic = fields.slice(0, 3);readonly additional = fields.slice(3);
  readonly form: FormGroup;
  saving = false;error = '';
  private baseline: Record<string, string> = {};
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private builder: FormBuilder, private http: HttpClient, private context: WorkspaceContextService) {
    this.form = builder.nonNullable.group(Object.fromEntries(fields.map(field => [field.key, ['', [ ...(field.key === 'nom' ? [Validators.required] : []), ...(field.max ? [Validators.maxLength(field.max)] : []), ...(field.type === 'email' ? [Validators.email] : []) ]]])));
    this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear());
  }
  get additionalErrors(): boolean { return this.additional.some(field => this.form.get(field.key)?.invalid && this.form.get(field.key)?.touched); }
  get authorized(): boolean {
    const state = this.context.snapshot;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId &&
      (!this.customer || (Number.isSafeInteger(this.customer.id) && this.customer.id > 0 && this.customer.bureauId === this.scope.agencyId)) &&
      this.context.allows(this.customer ? 'customer.update' : 'customer.create');
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.form.reset();this.baseline = {};this.saving = false;this.error = ''; }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();this.baseline = Object.fromEntries(fields.map(field => [field.key, normalized(this.customer?.[field.key])]));this.form.reset(this.baseline);
  }
  submit(): void {
    if (this.saving || !this.authorized) return;
    for (const field of fields) this.form.get(field.key)?.setValue(normalized(this.form.get(field.key)?.value), { emitEvent: false });
    if (!normalized(this.form.get('nom')?.value)) this.form.get('nom')?.setErrors({ required: true });
    if (this.form.invalid) { this.form.markAllAsTouched();this.error = 'formInvalid';return; }
    const payload: Record<string, string | null> = {};
    for (const field of fields) {
      const value = normalized(this.form.get(field.key)?.value);
      if (this.customer ? value !== this.baseline[field.key] : value !== '') payload[field.key] = value || null;
    }
    if (this.customer && !Object.keys(payload).length) { this.saved.emit(this.customer.id);return; }
    const state = this.context.snapshot;const customerId = this.customer?.id;
    this.saving = true;this.error = '';
    const headers = this.context.headers(true);
    const operation = customerId ? this.http.put(`${environment.apiUrl}/client/${customerId}`, payload, { headers }) : this.http.post<any>(`${environment.apiUrl}/client`, payload, { headers });
    this.request.add(operation.subscribe({
      next: (response: any) => {
        if (state !== this.context.snapshot || !this.authorized) return;
        const id = customerId ?? response?.id;
        this.saving = false;
        if (!Number.isSafeInteger(id) || id < 1) { this.error = 'genericCreateFailed';return; }
        this.saved.emit(id);
      }, error: error => { this.saving = false;this.error = typeof error?.error?.message === 'string' ? error.error.message : this.customer ? 'genericUpdateFailed' : 'genericCreateFailed'; },
    }));
  }
}
