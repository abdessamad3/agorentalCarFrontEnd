import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { accountId, accountInstant } from './workspace-account-data';
import { WorkspaceBankDocumentsComponent } from './workspace-bank-documents.component';
import { environment } from '../../environments/environment';
@Component({
  selector: 'app-workspace-bank-document-center', standalone: true,
  imports: [CommonModule, TranslatePipe, WorkspaceBankDocumentsComponent],
  template: `<details *ngIf="eligible" class="documents"><summary>{{ 'workspaceBankDocuments' | translate }}</summary><p>{{ 'workspaceBankDocumentChoicesHelp' | translate }}</p>
    <button type="button" [disabled]="busy || disabled || documentLocked" (click)="loadSources()">{{ 'workspaceLoadBankDocumentSources' | translate }}</button>
    <p *ngIf="busy" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
    <section *ngIf="sourcesLoaded"><p *ngIf="!sources.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let s of sources"><button type="button" [disabled]="busy || disabled || documentLocked" (click)="chooseSource(s.financingId)">{{ s.vehicleRegistration }} · {{ s.bankName }} · {{ s.contractReference || '—' }}</button></li></ol>
      <nav *ngIf="sourceTotal > limit"><button type="button" [disabled]="busy || disabled || documentLocked || sourcePage <= 1" (click)="loadSources(sourcePage-1)">{{ 'previous' | translate }}</button><span>{{ sourcePage }} / {{ sourcePages }}</span><button type="button" [disabled]="busy || disabled || documentLocked || sourcePage >= sourcePages" (click)="loadSources(sourcePage+1)">{{ 'next' | translate }}</button></nav>
    </section>
    <section *ngIf="source"><h4>{{ source.vehicleRegistration }} · {{ source.bankName }} · {{ source.contractReference || '—' }}</h4>
      <fieldset [disabled]="busy || disabled || documentLocked"><legend>{{ 'workspaceChooseBankDocumentTarget' | translate }}</legend><button *ngFor="let type of types" type="button" (click)="loadTargets(type)">{{ targetLabel(type) | translate }}</button><button type="button" *ngIf="canView" (click)="allDocuments()">{{ 'workspaceAllBankDocuments' | translate }}</button></fieldset>
      <section *ngIf="targetsLoaded"><p *ngIf="!targets.length">{{ 'noDataAvailable' | translate }}</p><ol><li *ngFor="let t of targets"><button type="button" [disabled]="busy || disabled || documentLocked" (click)="chooseTarget(t.targetId)">{{ targetLabel(t.targetType) | translate }} <span *ngIf="t.number !== null">#{{ t.number }}</span> · {{ t.eventAt }}</button></li></ol>
        <nav *ngIf="targetTotal > limit"><button type="button" [disabled]="busy || disabled || documentLocked || targetPage <= 1" (click)="loadTargets(targetType,targetPage-1)">{{ 'previous' | translate }}</button><span>{{ targetPage }} / {{ targetPages }}</span><button type="button" [disabled]="busy || disabled || documentLocked || targetPage >= targetPages" (click)="loadTargets(targetType,targetPage+1)">{{ 'next' | translate }}</button></nav>
      </section>
      <p *ngIf="target">{{ 'workspaceSelectedBankDocumentTarget' | translate }}: {{ targetLabel(target.targetType) | translate }} #{{ target.targetId }}</p>
      <app-workspace-bank-documents [financingId]="source.financingId" [scope]="scope" [target]="target" [disabled]="busy || disabled" (lockedChange)="documentLocked=$event; lockedChange.emit($event)"></app-workspace-bank-documents>
    </section>
  </details>`,
  styles: [`.documents{padding:14px;border:1px solid var(--clr-border);border-radius:10px;margin-block:16px}summary,button{cursor:pointer;min-height:44px}summary{align-content:center}button{font:inherit;padding:10px;border:1px solid var(--clr-border);border-radius:8px;color:var(--clr-text);background:var(--clr-white);max-width:100%;box-sizing:border-box}button:disabled{opacity:.5}button:focus-visible,summary:focus-visible{outline:3px solid var(--clr-primary)}fieldset,nav{display:flex;gap:12px;flex-wrap:wrap}fieldset{border:0;padding:0}li{margin-block:8px}p,h4,li{overflow-wrap:anywhere}[role=alert]{color:var(--clr-danger)}`],
})
export class WorkspaceBankDocumentCenterComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @Input() vehicleId: number | null = null;
  @Input() disabled = false;
  @Output() lockedChange = new EventEmitter<boolean>();
  readonly types = ['financing','schedule','payment','closure'];readonly limit = 20;
  sources: any[] = [];source: any = null;targets: any[] = [];target: { targetType: string; targetId: number } | null = null;
  sourcesLoaded=false;targetsLoaded=false;documentLocked=false;busy=false;error='';targetType='';sourcePage=1;sourceTotal=0;targetPage=1;targetTotal=0;
  private request=new Subscription();private readonly changes: Subscription;
  constructor(private http: HttpClient,private context: WorkspaceContextService) { this.changes=context.state$.pipe(skip(1)).subscribe(()=>this.clear()); }
  get eligible(): boolean { const s=this.context.snapshot;return !!this.scope && (this.vehicleId===null || accountId(this.vehicleId)) && s.status==='ready' && s.company?.id===this.scope.companyId && s.agency?.id===this.scope.agencyId && this.context.allows('vehicle.view') && (this.context.allows('financing.document_view') || this.context.allows('financing.document_upload')); }
  get canView(): boolean { return this.eligible && this.context.allows('financing.document_view'); }
  get sourcePages(): number { return Math.max(1,Math.ceil(this.sourceTotal/this.limit)); }
  get targetPages(): number { return Math.max(1,Math.ceil(this.targetTotal/this.limit)); }
  targetLabel(type: string): string { return 'workspaceBankDocumentTarget'+type[0].toUpperCase()+type.slice(1); }
  ngOnChanges(c: SimpleChanges): void { if(c['scope'] || c['vehicleId']) this.clear(); }
  ngOnDestroy(): void { this.changes.unsubscribe();this.clear(); }
  private clear(): void { this.request.unsubscribe();this.request=new Subscription();this.sources=[];this.source=null;this.targets=[];this.target=null;this.sourcesLoaded=false;this.targetsLoaded=false;this.documentLocked=false;this.busy=false;this.error='';this.targetType='';this.sourcePage=1;this.sourceTotal=0;this.targetPage=1;this.targetTotal=0;this.lockedChange.emit(false); }
  private validPage(r: any,page: number): boolean { return !!r && r.companyId===this.scope.companyId && r.agencyId===this.scope.agencyId && r.readOnly===true && r.paymentRecorded===false && r.newCashMovement==='0.00' && r.page===page && r.limit===this.limit && Array.isArray(r.items) && r.items.length<=this.limit && Number.isSafeInteger(r.total) && r.total>=r.items.length; }
  private validSource(r: any): boolean { return accountId(r?.financingId) && accountId(r.vehicleId) && (this.vehicleId===null || r.vehicleId===this.vehicleId) && r.companyId===this.scope.companyId && r.agencyId===this.scope.agencyId && typeof r.vehicleRegistration==='string' && !!r.vehicleRegistration.trim() && r.vehicleRegistration.length<=255 && typeof r.bankName==='string' && !!r.bankName.trim() && r.bankName.length<=150 && (r.contractReference===null || typeof r.contractReference==='string' && !!r.contractReference.trim() && r.contractReference.length<=100); }
  loadSources(page=1): void {
    if(!this.eligible || this.busy || this.disabled || this.documentLocked || !accountId(page) || page>999999) return;
    const state=this.context.snapshot;this.busy=true;this.error='';this.sources=[];this.sourcesLoaded=false;this.source=null;this.targets=[];this.target=null;this.targetsLoaded=false;let params=new HttpParams().set('page',page).set('limit',this.limit);if(this.vehicleId!==null) params=params.set('vehicleId',this.vehicleId);
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/document-sources`,{headers:this.context.headers(true),params}).subscribe({next:r=>{if(state!==this.context.snapshot || !this.eligible) return;this.busy=false;if(!this.validPage(r,page) || !r.items.every((x:any)=>this.validSource(x)) || new Set(r.items.map((x:any)=>x.financingId)).size!==r.items.length) {this.error='loadError';return;}this.sources=r.items.map((x:any)=>({financingId:x.financingId,vehicleId:x.vehicleId,companyId:x.companyId,agencyId:x.agencyId,vehicleRegistration:x.vehicleRegistration,bankName:x.bankName,contractReference:x.contractReference}));this.sourcePage=page;this.sourceTotal=r.total;this.sourcesLoaded=true;},error:()=>{this.busy=false;this.error='loadError';}}));
  }
  chooseSource(id: number): void { if(!this.eligible || !this.sourcesLoaded || this.busy || this.disabled || this.documentLocked) return;const r=this.sources.find(x=>x.financingId===id);if(!r) return;this.source={...r};this.targets=[];this.target=null;this.targetsLoaded=false;this.targetType='';this.targetPage=1;this.targetTotal=0;this.error=''; }
  allDocuments(): void { if(!this.canView || this.busy || this.disabled || this.documentLocked) return;this.target=null;this.targets=[];this.targetsLoaded=false;this.targetType=''; }
  loadTargets(type: string,page=1): void {
    if(!this.eligible || !this.source || this.busy || this.disabled || this.documentLocked || !this.types.includes(type) || !accountId(page) || page>999999) return;
    const state=this.context.snapshot;const id=this.source.financingId;this.busy=true;this.error='';this.targets=[];this.target=null;this.targetsLoaded=false;this.targetType=type;
    this.request.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicle-financing/${id}/document-targets`,{headers:this.context.headers(true),params:new HttpParams().set('targetType',type).set('page',page).set('limit',this.limit)}).subscribe({next:r=>{if(state!==this.context.snapshot || !this.eligible || this.source?.financingId!==id) return;this.busy=false;if(!this.validPage(r,page) || r.financingId!==id || r.targetType!==type || !r.items.every((x:any)=>x?.targetType===type && accountId(x.targetId) && (type!=='financing' || x.targetId===id) && (['financing','closure'].includes(type)?x.number===null:accountId(x.number)) && accountInstant(x.eventAt)) || new Set(r.items.map((x:any)=>x.targetId)).size!==r.items.length) {this.error='loadError';return;}this.targets=r.items.map((x:any)=>({targetType:x.targetType,targetId:x.targetId,number:x.number,eventAt:x.eventAt}));this.targetPage=page;this.targetTotal=r.total;this.targetsLoaded=true;},error:()=>{this.busy=false;this.error='loadError';}}));
  }
  chooseTarget(id: number): void { if(!this.eligible || !this.source || !this.targetsLoaded || this.busy || this.disabled || this.documentLocked) return;const r=this.targets.find(x=>x.targetId===id);if(r) this.target={targetType:r.targetType,targetId:r.targetId}; }
}
