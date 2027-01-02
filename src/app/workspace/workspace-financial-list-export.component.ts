import { Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { expenseFilterDay } from './workspace-expense-data';
import { environment } from '../../environments/environment';

export interface FinancialExportFilters {
  search: string;
  status: string;
  category?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
}
@Component({
  selector: 'app-workspace-financial-list-export', standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `<section *ngIf="eligible" class="exports"><p>{{ 'workspaceFinancialListExportHelp' | translate }}</p><p *ngIf="!filters">{{ 'workspaceFinancialExportApply' | translate }}</p><nav><button type="button" [disabled]="!canExport" (click)="exportFile('pdf')">PDF</button><button type="button" [disabled]="!canExport" (click)="exportFile('excel')">Excel</button></nav><p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p></section>`,
  styles: [`.exports{margin-block:16px}nav{display:flex;gap:12px;flex-wrap:wrap}button{font:inherit;padding:10px;min-height:44px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);cursor:pointer}button:disabled{opacity:.5}button:focus-visible{outline:3px solid var(--clr-primary)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceFinancialListExportComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input({ required: true }) kind!: 'expenses' | 'suppliers';
  @Input() filters: Readonly<FinancialExportFilters> | null = null;
  @Input() disabled = false;
  busy = false;
  error = '';
  private request = new Subscription();
  private readonly changes: Subscription;
  private urls = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private http: HttpClient, private context: WorkspaceContextService) {
    this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear());
  }
  get eligible(): boolean {
    const s = this.context.snapshot;
    return !!this.scope && s.status === 'ready' && s.company?.id === this.scope.companyId &&
      s.agency?.id === this.scope.agencyId && ['expenses', 'suppliers'].includes(this.kind) &&
      this.context.allows('report.financial_view') && this.context.allows('list.export');
  }
  get canExport(): boolean { return this.eligible && !this.disabled && !this.busy && this.validFilters; }
  private get validFilters(): boolean {
    const f = this.filters;
    if (!f || typeof f.search !== 'string' || f.search.length > 255 || f.search !== f.search.trim()) return false;
    if (this.kind === 'suppliers') return ['all', 'active', 'archived'].includes(f.status) && Object.keys(f).every(k => ['search', 'status'].includes(k));
    return ['all', 'unpaid', 'partial', 'paid'].includes(f.status) &&
      Object.keys(f).every(k => ['search', 'status', 'category', 'dateFrom', 'dateTo'].includes(k)) &&
      (f.category === null || typeof f.category === 'string' && !!f.category.trim() && f.category === f.category.trim() && f.category.length <= 50) &&
      (f.dateFrom === null || expenseFilterDay(f.dateFrom)) && (f.dateTo === null || expenseFilterDay(f.dateTo)) &&
      !(f.dateFrom && f.dateTo && f.dateFrom > f.dateTo);
  }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['kind'] || c['filters']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void {
    this.request.unsubscribe();this.request = new Subscription();this.busy = false;this.error = '';
    for (const [url, timer] of this.urls) { clearTimeout(timer);URL.revokeObjectURL(url); }
    this.urls.clear();
  }
  exportFile(format: 'pdf' | 'excel'): void {
    if (!this.canExport || !['pdf', 'excel'].includes(format)) return;
    const state = this.context.snapshot;
    const kind = this.kind;
    const filters = this.filters!;
    let params = new HttpParams().set('status', filters.status);
    if (filters.search) params = params.set('search', filters.search);
    if (kind === 'expenses') for (const key of ['category', 'dateFrom', 'dateTo'] as const) if (filters[key]) params = params.set(key, filters[key]!);
    const path = kind === 'suppliers' ? `/expenses/suppliers/export/${format}` : `/expenses/export${format === 'excel' ? '/excel' : ''}`;
    this.busy = true;this.error = '';
    this.request.add(this.http.get(`${environment.apiUrl}${path}`, {
      headers: this.context.headers(true), params, responseType: 'blob', observe: 'response',
    }).subscribe({
      next: r => {
        if (state !== this.context.snapshot || !this.eligible || kind !== this.kind || filters !== this.filters) return;
        this.busy = false;
        const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.ms-excel';
        if (!r.body || r.body.size < 1 || r.body.size > 10 * 1024 * 1024 || r.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== mime || r.body.type.split(';')[0].trim().toLowerCase() !== mime) { this.error = 'loadError';return; }
        const url = URL.createObjectURL(r.body);
        const a = document.createElement('a');a.href = url;a.download = `${kind}.${format === 'pdf' ? 'pdf' : 'xml'}`;a.click();
        const timer = setTimeout(() => { URL.revokeObjectURL(url);this.urls.delete(url); }, 30000);
        this.urls.set(url, timer);
      },
      error: e => { this.busy = false;this.error = e.status === 413 ? 'workspaceFinancialExportNarrow' : 'loadError'; },
    }));
  }
}
