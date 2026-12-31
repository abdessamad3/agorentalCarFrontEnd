import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
@Component({
  selector: 'app-workspace-rental-confirmation', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe],
  template: `<section *ngIf="eligible" class="confirm"><h4>{{ 'workspaceConfirmRental' | translate }}</h4><p>{{ 'workspaceConfirmHelp' | translate }}</p><p>{{ rental.acceptedPrice.snapshot.quote.estimatedTotal }} {{ rental.acceptedPrice.snapshot.quote.currency }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p><form (ngSubmit)="confirm()"><label>{{ 'workspaceConfirmReason' | translate }}<textarea name="confirmationReason" [(ngModel)]="reason" maxlength="1000" required [disabled]="busy || needsReload"></textarea></label><button type="submit" [disabled]="busy || needsReload || !reason.trim()">{{ (busy ? 'loading' : 'workspaceConfirmRental') | translate }}</button></form></section>`,
  styles: [`.confirm{border:1px solid var(--clr-border);border-radius:10px;padding:16px;margin-block-start:20px;background:var(--clr-white)}label{display:flex;flex-direction:column;gap:8px;margin-block:14px}button,textarea{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;background:var(--clr-white);color:var(--clr-text)}textarea{min-height:80px;resize:vertical}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,textarea:focus-visible{outline:3px solid var(--clr-primary)}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceRentalConfirmationComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) rental!: any;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input({ required: true }) decision!: any;
  @Input({ required: true }) reviewedVersion!: number | null;
  @Output() confirmed = new EventEmitter<void>();
  reason = '';busy = false;needsReload = false;error = '';
  private request = new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient, private context: WorkspaceContextService) { this.changes = context.state$.pipe(skip(1)).subscribe(() => this.clear()); }
  get eligible(): boolean {
    const state = this.context.snapshot;const r = this.rental;const p = r?.acceptedPrice;const q = p?.snapshot?.quote;const d = this.decision;
    return !!this.scope && state.status === 'ready' && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && r?.bureau === this.scope.agencyId && positive(r.id) && positive(r.draftVersion) && this.reviewedVersion === r.draftVersion && r.reservationStatus === 'pending' && r.pricingStatus === 'accepted_pending_confirmation' &&
      ['rental.confirm', 'rental.view', 'customer.view', 'vehicle.view', 'pricing.view', 'policy.view', 'rental.follow_up_view'].every(key => this.context.allows(key)) &&
      positive(p?.id) && p.status === 'accepted_pending_confirmation' && p.companyId === this.scope.companyId && p.agencyId === this.scope.agencyId && p.snapshot?.reservationId === r.id && typeof q?.estimatedTotal === 'string' && /^\d{1,8}\.\d{2}$/.test(q.estimatedTotal) && typeof q.currency === 'string' && /^[A-Z]{3}$/.test(q.currency) &&
      positive(d?.id) && d.outcome === 'customer_approved' && d.acceptedPriceId === p.id && positive(d.requestVersion) && d.requestVersion <= r.draftVersion;
  }
  private clear(): void { this.request.unsubscribe();this.request = new Subscription();this.reason = '';this.busy = false;this.needsReload = false;this.error = ''; }
  ngOnChanges(): void { this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  confirm(): void {
    if (!this.eligible || this.busy || this.needsReload || !this.reason.trim() || this.reason.trim().length > 1000) return;
    const payload = { expectedVersion: this.rental.draftVersion, acceptedPriceId: this.rental.acceptedPrice.id, customerDecisionId: this.decision.id, reason: this.reason.trim() };
    const id = this.rental.id;const total = this.rental.acceptedPrice.snapshot.quote.estimatedTotal;const state = this.context.snapshot;
    this.busy = true;this.error = '';
    this.request.add(this.http.post<any>(`${environment.apiUrl}/reservation/${id}/confirm`, payload, { headers: this.context.headers(true) }).subscribe({
      next: proof => {
        if (state !== this.context.snapshot || !this.eligible) return;
        this.busy = false;this.needsReload = true;
        if (!positive(proof?.id) || proof.reservationId !== id || proof.status !== 'confirmed' || proof.sourceVersion !== payload.expectedVersion || proof.requestVersion !== payload.expectedVersion + 1 || proof.acceptedPriceId !== payload.acceptedPriceId || proof.customerDecisionId !== payload.customerDecisionId || proof.reason !== payload.reason || proof.agreedTotal !== total) { this.error = 'workspaceCallReload';return; }
        this.confirmed.emit();
      }, error: () => { this.busy = false;this.needsReload = true;this.error = 'workspaceCallReload'; },
    }));
  }
}
