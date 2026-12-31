import { Component, Input, OnChanges, SimpleChanges, Output, EventEmitter, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, Subscription, defer } from 'rxjs';
import { TranslationService } from '../../services/translation.service';
import { AuthService } from '../../services/auth.service';
import { PrivateDocumentService, PrivateDocumentScope } from '../../services/private-document.service';
import { environment } from '../../../environments/environment';
import { BtnComponent } from '../../shared/btn/btn.component';
import { UploadBtnComponent } from '../../shared/btn/upload-btn.component';
import { TranslatePipe } from '../../pipes/translate.pipe';

type DocType = 'cin' | 'passeport' | 'permis' | 'autre';

export interface CustomerDocumentCapabilities { readonly view: boolean; readonly upload: boolean; readonly archive: boolean; readonly updateExpiration: boolean; }

interface ClientDoc {
  id: number;
  documentType: DocType;
  originalName: string;
  url: string;
  uploadedAt: string;
  displayImage?: { url: string; mime: string; size: number; width: number; height: number };
}

const EXPIRATION_FIELD: Partial<Record<DocType, string>> = {
  cin:       'cinExpiration',
  passeport: 'passeportExpiration',
  permis:    'permisExpiration',
};

@Component({
  selector: 'app-client-documents',
  standalone: true,
  imports: [CommonModule, FormsModule, BtnComponent, UploadBtnComponent, TranslatePipe],
  templateUrl: './client-documents.component.html',
  styleUrls: ['./client-documents.component.css'],
})
export class ClientDocumentsComponent implements OnChanges, OnDestroy {
  @Input() clientId!: number;
  @Input() client: any = null;
  @Input() workspace?: PrivateDocumentScope;
  @Input() capabilities?: CustomerDocumentCapabilities;
  private allowed(action: keyof CustomerDocumentCapabilities): boolean {
    return this.capabilities ? this.capabilities[action] === true : this.workspace === undefined;
  }
  get canView(): boolean { return this.allowed('view'); }
  get canUpload(): boolean { return this.allowed('upload'); }
  get canArchive(): boolean { return this.canView && this.allowed('archive'); }
  get canUpdateExpiration(): boolean { return this.allowed('updateExpiration'); }
  @Output() clientUpdated = new EventEmitter<void>();

  docs: ClientDoc[] = [];
  loading = false;
  uploading: DocType | null = null;
  uploadQueue: number = 0;
  error = '';

  editingType: DocType | null = null;
  editExpiration = '';
  saving = false;
  saveError = '';

  readonly docTypes: { type: DocType; label: string }[] = [
    { type: 'cin',       label: 'CIN' },
    { type: 'passeport', label: 'passportDocLbl' },
    { type: 'permis',    label: 'drivingLicenceDocLbl' },
    { type: 'autre',     label: 'otherDocLbl' },
  ];

  get today(): string {
    return new Date().toISOString().substring(0, 10);
  }

  hasExpirationField(type: DocType): boolean {
    return type in EXPIRATION_FIELD;
  }

  get editingLabel(): string {
    return this.docTypes.find(d => d.type === this.editingType)?.label ?? '';
  }

  currentExpiration(type: DocType): string {
    if (!this.client) return '';
    const field = EXPIRATION_FIELD[type];
    return field ? (this.client[field] ?? '') : '';
  }

  previewUrls: Record<number, string> = {};
  private objectUrls = new Set<string>();
  private requests = new Subscription();
  private logout: Subscription;

  constructor(private http: HttpClient, private media: PrivateDocumentService, auth: AuthService, private translation: TranslationService) {
    this.logout = auth.sessionChanged$.subscribe(() => this.clearDocuments());
  }

  private scoped<T>(request: (headers: HttpHeaders) => Observable<T>): Observable<T> {
    const scope = this.workspace;
    return defer(() => request(this.media.headers(scope)));
  }

  private clearDocuments(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.objectUrls.forEach(url => URL.revokeObjectURL(url));
    this.objectUrls.clear();
    this.previewUrls = {};
    this.docs = [];
    this.loading = false;
    this.uploading = null;
    this.uploadQueue = 0;
    this.saving = false;
    this.closeModal();
  }

  ngOnDestroy(): void { this.clearDocuments(); this.logout.unsubscribe(); }

  private setDocuments(docs: ClientDoc[]): void {
    this.docs = docs;
    for (const [id, url] of Object.entries(this.previewUrls)) {
      if (!docs.some(doc => doc.id === Number(id))) {
        URL.revokeObjectURL(url); this.objectUrls.delete(url); delete this.previewUrls[Number(id)];
      }
    }
    docs.forEach(doc => {
      if (!doc.displayImage || this.previewUrls[doc.id]) return;
      const expected = `/api/client/${this.clientId}/documents/${doc.id}/download?variant=display`;
      if (doc.displayImage.url !== expected || doc.displayImage.mime !== 'image/webp') return;
      this.requests.add(this.media.fetch(expected, this.workspace).subscribe({
        next: blob => {
          if (!this.docs.includes(doc) || blob.type !== 'image/webp') return;
          const previous = this.previewUrls[doc.id];
          if (previous) { URL.revokeObjectURL(previous); this.objectUrls.delete(previous); }
          const url = URL.createObjectURL(blob); this.objectUrls.add(url); this.previewUrls[doc.id] = url;
        },
        error: () => { /* Keep filename and original download available; never fall back to a public path. */ },
      }));
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['clientId'] || changes['workspace'] || changes['capabilities']) {
      this.load();
    }
  }

  load() {
    this.clearDocuments();
    this.error = '';
    if (!this.canView || !Number.isSafeInteger(this.clientId) || this.clientId < 1) return;
    this.loading = true;
    this.requests.add(this.scoped(headers => this.http.get<ClientDoc[]>(`${environment.apiUrl}/client/${this.clientId}/documents`, { headers })).subscribe({
      next: docs => { this.setDocuments(docs); this.loading = false; },
      error: () => { this.error = 'Failed to load documents'; this.loading = false; },
    }));
  }

  onFilesSelected(files: File[], type: DocType) {
    files.forEach(file => this.upload(file, type));
  }

  upload(file: File, type: DocType) {
    if (!this.canUpload) return;
    this.uploading = type;
    this.uploadQueue++;
    this.error = '';
    const fd = new FormData();
    fd.append('file', file);
    fd.append('documentType', type);
    this.requests.add(this.scoped(headers => this.http.post<ClientDoc>(`${environment.apiUrl}/client/${this.clientId}/documents`, fd, { headers })).subscribe({
      next: (doc) => {
        if (this.canView) this.setDocuments([doc, ...this.docs.filter(old => type === 'autre' || old.documentType !== type)]);
        this.uploadQueue--;
        if (this.uploadQueue === 0) this.uploading = null;
      },
      error: (err) => {
        this.error = err?.error?.error || err?.error?.message || 'Upload failed';
        this.uploadQueue--;
        if (this.uploadQueue === 0) this.uploading = null;
      },
    }));
  }

  delete(doc: ClientDoc) {
    if (!this.canArchive) return;
    if (!confirm(this.workspace ? this.translation.translate('archiveDocumentConfirm') : `Delete "${doc.originalName}"?`)) return;
    this.requests.add(this.scoped(headers => this.http.delete(`${environment.apiUrl}/client/${this.clientId}/documents/${doc.id}`, { headers })).subscribe({
      next: () => { this.setDocuments(this.docs.filter(d => d.id !== doc.id)); },
      error: () => { this.error = 'Delete failed'; },
    }));
  }

  openModal(type: DocType) {
    if (!this.canUpload && !this.canUpdateExpiration) return;
    this.editingType = type;
    this.editExpiration = this.currentExpiration(type);
    this.saveError = '';
  }

  closeModal() {
    this.editingType = null;
    this.editExpiration = '';
    this.saveError = '';
  }

  onFilesSelectedInModal(files: File[]) {
    if (this.editingType) this.onFilesSelected(files, this.editingType);
  }

  saveExpiration() {
    if (!this.canUpdateExpiration || !this.editingType || !this.editExpiration) return;
    const field = EXPIRATION_FIELD[this.editingType];
    if (!field) return;
    this.saving = true;
    this.saveError = '';
    this.requests.add(this.scoped(headers => this.http.put(`${environment.apiUrl}/client/${this.clientId}`, { [field]: this.editExpiration }, { headers })).subscribe({
      next: () => {
        this.saving = false;
        this.clientUpdated.emit();
        this.closeModal();
      },
      error: (err) => {
        this.saving = false;
        this.saveError = err?.error?.message || 'Save failed';
      },
    }));
  }

  docsOf(type: DocType): ClientDoc[] {
    return this.docs.filter(d => d.documentType === type);
  }

  openFile(doc: ClientDoc): void {
    if (!this.canView) return;
    const path = `/api/client/${this.clientId}/documents/${doc.id}/download`;
    if (doc.url !== path) { this.error = 'Invalid document'; return; }
    this.requests.add(this.media.fetch(path, this.workspace).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob); this.objectUrls.add(url);
        const link = document.createElement('a'); link.href = url;
        // Derive the extension from the verified response type, not a misleading original extension.
        const extension: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
        const name = doc.originalName.replace(/[\\/\x00-\x1f\x7f]/g, '_').replace(/\.[^.]*$/, '') || 'document';
        link.download = `${name}.${extension[blob.type] ?? 'bin'}`;
        link.click();
        // Leave the browser time to consume the URL; also revoke on scope change/logout/destruction.
        setTimeout(() => { if (this.objectUrls.delete(url)) URL.revokeObjectURL(url); }, 1000);
      },
      error: () => { this.error = 'Download failed'; },
    }));
  }
}
