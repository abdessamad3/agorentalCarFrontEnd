import { WorkspaceBankDocumentCenterComponent } from './workspace-bank-document-center.component';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { WorkspaceVehicleBankFinancingComponent } from './workspace-vehicle-bank-financing.component';
import { WorkspaceBankPayoutComponent } from './workspace-bank-payout.component';
import { accountId } from './workspace-account-data';
@Component({
  selector: 'app-workspace-bank-finance', standalone: true,
  imports: [WorkspaceBankDocumentCenterComponent, WorkspaceVehicleBankFinancingComponent, WorkspaceBankPayoutComponent],
  template: `<app-workspace-vehicle-bank-financing [vehicleId]="vehicleId" [scope]="scope" [disabled]="disabled || payoutLocked || documentLocked" (lockedChange)="definitionLocked = $event; emitLock()"></app-workspace-vehicle-bank-financing><app-workspace-bank-payout [vehicleId]="vehicleId" [scope]="scope" [disabled]="disabled || definitionLocked || documentLocked" (lockedChange)="payoutLocked = $event; emitLock()" (paid)="paymentSaved($event)"></app-workspace-bank-payout><app-workspace-bank-document-center [vehicleId]="vehicleId" [scope]="scope" [disabled]="disabled || definitionLocked || payoutLocked" (lockedChange)="documentLocked = $event; emitLock()"></app-workspace-bank-document-center>`,
})
export class WorkspaceBankFinanceComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() vehicleId: number | null = null;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  @ViewChild(WorkspaceVehicleBankFinancingComponent) directory?: WorkspaceVehicleBankFinancingComponent;
  definitionLocked = false;payoutLocked = false;documentLocked = false;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  constructor(private context: WorkspaceContextService) {}
  emitLock(): void { this.lockedChange.emit(this.definitionLocked || this.payoutLocked || this.documentLocked); }
  ngOnChanges(c: SimpleChanges): void { if (c['scope'] || c['vehicleId']) this.clear(); }
  ngOnDestroy(): void { this.clear(); }
  private clear(): void { if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);this.refreshTimer = null;this.definitionLocked = false;this.payoutLocked = false;this.documentLocked = false;this.emitLock(); }
  paymentSaved(r: any): void {
    const state = this.context.snapshot;
    if (r?.companyId !== this.scope.companyId || r.agencyId !== this.scope.agencyId || !accountId(r.financingId) || state.company?.id !== this.scope.companyId || state.agency?.id !== this.scope.agencyId) return;
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => { this.refreshTimer = null;if (state === this.context.snapshot && !this.definitionLocked && !this.payoutLocked && !this.documentLocked && !this.disabled) this.directory?.refreshKnown(r.financingId); }, 0);
  }
}
