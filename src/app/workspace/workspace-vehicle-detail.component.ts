import { WorkspaceVehicleBankFinancingComponent } from './workspace-vehicle-bank-financing.component';
import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Subscription, skip } from 'rxjs';
import { WorkspaceVehicleFormComponent } from './workspace-vehicle-form.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PrivateDocumentScope, PrivateDocumentService } from '../services/private-document.service';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { environment } from '../../environments/environment';

interface VehiclePhoto { id: number; vehicleId: number; companyId: number; originalName: string; mime: string; url: string; displayImage?: { url: string; mime: string }; }
const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
const extensionFor = (mime: unknown) => typeof mime === 'string' && Object.hasOwn(extensions, mime) ? extensions[mime] : null;

@Component({
  selector: 'app-workspace-vehicle-detail', standalone: true, imports: [CommonModule, FormsModule, TranslatePipe, WorkspaceVehicleFormComponent, WorkspaceVehicleBankFinancingComponent],
  template: `
    <section class="vehicle-detail" [attr.aria-busy]="loading">
      <h2>{{ vehicle ? vehicle.marque + ' ' + vehicle.modele : ('myCars' | translate) }}</h2>
      <p *ngIf="loading" role="status">{{ 'loading' | translate }}</p><p *ngIf="error" role="alert">{{ error | translate }}</p>
      <button type="button" *ngIf="canEdit && !editing" [disabled]="uploading" (click)="editing = true">{{ 'edit' | translate }}</button>
      <app-workspace-vehicle-form *ngIf="editing && canEdit" [scope]="scope" [vehicle]="vehicle" (saved)="edited()" (cancelled)="editing = false"></app-workspace-vehicle-form>
      <dl *ngIf="vehicle"><div><dt>{{ 'registration' | translate }}</dt><dd>{{ vehicle.immatriculation }}</dd></div><div><dt>{{ 'mileage' | translate }}</dt><dd>{{ vehicle.kilometrageActuel }}</dd></div><div><dt>{{ 'fuel' | translate }}</dt><dd>{{ vehicle.typeCarburant }}</dd></div><div><dt>{{ 'color' | translate }}</dt><dd>{{ vehicle.couleur || '—' }}</dd></div></dl>
      <app-workspace-vehicle-bank-financing *ngIf="vehicle" [vehicleId]="vehicleId" [scope]="scope" [disabled]="loading || editing || uploading" (lockedChange)="bankLocked = $event"></app-workspace-vehicle-bank-financing>
      <h3>{{ 'photos' | translate }}</h3>
      <p *ngIf="photoError" role="alert">{{ photoError | translate }}</p>
      <p *ngIf="!photosLoading && !photos.length && !photoError">{{ 'noData' | translate }}</p>
      <p *ngIf="photosLoading" role="status">{{ 'loading' | translate }}</p>
      <div class="photos"><article *ngFor="let photo of photos"><img *ngIf="previews[photo.id]" [src]="previews[photo.id]" [alt]="photo.originalName" /><p>{{ photo.originalName }}</p><button type="button" (click)="download(photo)">{{ 'download' | translate }}</button></article></div>
      <nav *ngIf="total > 20"><button type="button" [disabled]="page <= 1 || photosLoading" (click)="loadPhotos(page - 1)">{{ 'previous' | translate }}</button><span>{{ page }} / {{ pages }}</span><button type="button" [disabled]="page >= pages || photosLoading" (click)="loadPhotos(page + 1)">{{ 'next' | translate }}</button></nav>
      <form *ngIf="canUpload && !editing" (ngSubmit)="upload()">
        <label>{{ 'chooseFile' | translate }}<input #fileInput type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" [disabled]="uploading" (change)="chooseFile($event)" /></label>
        <label>{{ 'notes' | translate }}<input name="reason" maxlength="1000" [(ngModel)]="reason" [disabled]="uploading" /></label>
        <button type="submit" [disabled]="!file || uploading">{{ (uploading ? 'uploading' : 'upload') | translate }}</button><p *ngIf="uploadError" role="alert">{{ uploadError }}</p>
      </form>
    </section>`,
  styles: [`:host{display:block}.vehicle-detail{padding:20px;border:1px solid var(--clr-border);border-radius:14px;background:var(--clr-white);margin-block:20px}dl,.photos,form,nav{display:flex;gap:16px;flex-wrap:wrap}dl>div{min-width:140px}dt{color:var(--clr-text-4);font-size:13px}dd{margin:6px 0}.photos article{width:min(100%,240px);padding:12px;border:1px solid var(--clr-border);border-radius:10px;overflow-wrap:anywhere}.photos img{width:100%;height:160px;object-fit:contain}button,input{font:inherit;border:1px solid var(--clr-border);padding:10px;border-radius:8px;background:var(--clr-white);color:var(--clr-text)}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}form,nav{margin-block:20px;align-items:end}label{display:flex;flex-direction:column;gap:8px;max-width:100%}input{max-width:100%;min-width:0}button:focus-visible,input:focus-visible{outline:3px solid var(--clr-primary)}[role=alert]{color:var(--clr-danger)}@media(max-width:600px){form label,.photos article{width:100%}}`],
})
export class WorkspaceVehicleDetailComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) vehicleId!: number;
  @Input({ required: true }) scope!: PrivateDocumentScope;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;
  bankLocked = false;
  vehicle: any = null;editing = false;
  photos: VehiclePhoto[] = [];
  previews: Record<number, string> = {};
  loading = false;photosLoading = false;uploading = false;
  error = '';photoError = '';uploadError = '';
  page = 1;total = 0;
  get pages(): number { return Math.max(1, Math.ceil(this.total / 20)); }
  file: File | null = null;reason = '';
  private command: { file: File; reason: string; key: string } | null = null;
  private requests = new Subscription();
  private photoRequests = new Subscription();
  private readonly contextChanges: Subscription;
  private readonly urls = new Set<string>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(private http: HttpClient, private media: PrivateDocumentService, private context: WorkspaceContextService) {
    this.contextChanges = context.state$.pipe(skip(1)).subscribe(() => this.clear());
  }
  get canEdit(): boolean {
    const state = this.context.snapshot;
    return !this.bankLocked && !!this.vehicle && !!this.scope && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId && this.context.allows('vehicle.update') && !['vendu', 'archive', 'decommissioned'].includes(this.vehicle.voitureStatus);
  }
  edited(): void { if (this.bankLocked) return;this.editing = false;this.ngOnChanges(); }
  get canUpload(): boolean {
    const state = this.context.snapshot;
    return !this.bankLocked && !!this.scope && state.company?.id === this.scope.companyId && state.agency?.id === this.scope.agencyId &&
      this.context.allows('vehicle.view') && this.context.allows('vehicle.image_upload');
  }
  private headers(): HttpHeaders {
    const state = this.context.snapshot;
    if (!Number.isSafeInteger(this.vehicleId) || this.vehicleId < 1 || !this.scope || state.status !== 'ready' || state.company?.id !== this.scope.companyId ||
        (state.agency && state.agency.id !== this.scope.agencyId) || !this.context.allowsInAgency('vehicle.view', this.scope.agencyId)) throw new Error('Viewing permission is required');
    return this.media.headers(this.scope);
  }
  private clearPhotos(): void {
    this.photoRequests.unsubscribe();this.photoRequests = new Subscription();
    this.timers.forEach(timer => clearTimeout(timer));this.timers.clear();
    this.urls.forEach(url => URL.revokeObjectURL(url));this.urls.clear();this.previews = {};this.photos = [];
  }
  private clear(): void {
    this.requests.unsubscribe();this.requests = new Subscription();this.clearPhotos();
    this.bankLocked = false;this.vehicle = null;this.editing = false;this.file = null;this.reason = '';this.command = null;this.total = 0;this.page = 1;
    this.loading = false;this.photosLoading = false;this.uploading = false;this.error = '';this.photoError = '';this.uploadError = '';
  }
  ngOnDestroy(): void { this.contextChanges.unsubscribe();this.clear(); }
  ngOnChanges(): void {
    this.clear();let headers: HttpHeaders;
    try { headers = this.headers(); } catch { this.error = 'loadError';return; }
    this.loading = true;
    this.requests.add(this.http.get<any>(`${environment.apiUrl}/voiture/${this.vehicleId}`, { headers }).subscribe({
      next: vehicle => {
        if (vehicle?.id !== this.vehicleId || vehicle?.bureau !== this.scope.agencyId) { this.error = 'loadError';this.loading = false;return; }
        this.vehicle = vehicle;this.loading = false;
      }, error: () => { this.error = 'loadError';this.loading = false; },
    }));
    this.loadPhotos();
  }
  private path(id?: number): string { return `/api/workspaces/vehicles/${this.vehicleId}/images${id ? `/${id}/download` : ''}`; }
  loadPhotos(page = 1): void {
    this.clearPhotos();this.photoError = '';let headers: HttpHeaders;
    try { headers = this.headers(); } catch { this.photoError = 'loadError';return; }
    this.photosLoading = true;
    this.photoRequests.add(this.http.get<any>(`${environment.apiUrl}/workspaces/vehicles/${this.vehicleId}/images`, { headers, params: { page, limit: 20 } }).subscribe({
      next: response => {
        try {
          if (response?.vehicleId !== this.vehicleId || !Array.isArray(response.items) || response.items.length > 20 || response.page !== page || response.limit !== 20 || !Number.isSafeInteger(response.total) || response.total < 0) throw new Error('Invalid gallery');
          const seen = new Set<number>();
          const photos = response.items.map((row: VehiclePhoto) => {
            if (!Number.isSafeInteger(row?.id) || row.id < 1 || seen.has(row.id) || row.vehicleId !== this.vehicleId || row.companyId !== this.scope.companyId || typeof row.originalName !== 'string' || row.originalName.length > 255 || !extensionFor(row.mime) || row.url !== this.path(row.id) ||
                (row.displayImage && (row.displayImage.url !== this.path(row.id) + '?variant=display' || row.displayImage.mime !== 'image/webp'))) throw new Error('Invalid photo');
            seen.add(row.id);return row;
          });
          this.photos = photos;this.page = page;this.total = response.total;this.photosLoading = false;
          for (const photo of photos) if (photo.displayImage) this.preview(photo);
        } catch { this.photos = [];this.photoError = 'loadError';this.photosLoading = false; }
      }, error: () => { this.photoError = 'loadError';this.photosLoading = false; },
    }));
  }
  private preview(photo: VehiclePhoto): void {
    this.photoRequests.add(this.media.fetch(this.path(photo.id) + '?variant=display', this.scope).subscribe({
      next: blob => {
        if (blob.type !== 'image/webp' || !this.photos.includes(photo)) return;
        const url = URL.createObjectURL(blob);this.urls.add(url);this.previews[photo.id] = url;
      }, error: () => { /* Keep the original download available. */ },
    }));
  }
  download(photo: VehiclePhoto): void {
    if (!this.photos.includes(photo)) return;
    try { this.headers(); } catch { this.photoError = 'loadError';return; }
    this.photoRequests.add(this.media.fetch(this.path(photo.id), this.scope).subscribe({
      next: blob => {
        if (blob.type !== photo.mime || !extensionFor(blob.type)) { this.photoError = 'loadError';return; }
        const url = URL.createObjectURL(blob);this.urls.add(url);const link = document.createElement('a');link.href = url;
        const name = photo.originalName.replace(/[\\/\x00-\x1f\x7f]/g, '_').replace(/\.[^.]*$/, '') || 'vehicle-image';
        link.download = `${name}.${extensionFor(blob.type)}`;link.click();
        const timer = setTimeout(() => { this.timers.delete(timer);if (this.urls.delete(url)) URL.revokeObjectURL(url); }, 1000);this.timers.add(timer);
      }, error: () => { this.photoError = 'loadError'; },
    }));
  }
  chooseFile(event: Event): void { if (this.bankLocked || this.uploading) return;this.file = (event.target as HTMLInputElement).files?.[0] ?? null;this.command = null;this.uploadError = ''; }
  upload(): void {
    if (!this.file || this.uploading || !this.canUpload) return;
    let headers: HttpHeaders;
    try { this.headers();headers = this.context.headers(true); } catch { this.uploadError = 'Upload failed';return; }
    const reason = this.reason.trim();
    if (!this.command || this.command.file !== this.file || this.command.reason !== reason) this.command = { file: this.file, reason, key: crypto.randomUUID() };
    const form = new FormData();form.append('file', this.command.file);form.append('requestKey', this.command.key);if (reason) form.append('reason', reason);
    this.uploading = true;this.uploadError = '';
    this.requests.add(this.http.post(`${environment.apiUrl}/workspaces/vehicles/${this.vehicleId}/images`, form, { headers }).subscribe({
      next: () => { this.uploading = false;this.file = null;this.command = null;this.reason = '';if (this.fileInput) this.fileInput.nativeElement.value = '';this.loadPhotos(); },
      error: error => { this.uploading = false;this.uploadError = typeof error?.error?.message === 'string' ? error.error.message : 'Upload failed'; },
    }));
  }
}
