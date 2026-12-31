import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { ClientDocumentsComponent } from './client-documents.component';
import { AuthService } from '../../services/auth.service';
import { jwtInterceptor } from '../../interceptors/jwt.interceptor';
import { PrivateDocumentService } from '../../services/private-document.service';

describe('Private customer document rendering', () => {
  let fixture: ComponentFixture<ClientDocumentsComponent>;
  let component: ClientDocumentsComponent;
  let http: HttpTestingController;
  let loggedOut: Subject<void>;
  let createUrl: jasmine.Spy;
  let revokeUrl: jasmine.Spy;
  const scope = { companyId: 7, agencyId: 11 };
  const list = '/api/client/42/documents';
  const original = list + '/9/download';
  const doc = { id: 9, documentType: 'cin', originalName: 'customer.heic', uploadedAt: '2026-12-01', url: original,
    displayImage: { url: original + '?variant=display', mime: 'image/webp', size: 12, width: 24, height: 16 } };

  beforeEach(async () => {
    loggedOut = new Subject<void>();
    await TestBed.configureTestingModule({
      imports: [ClientDocumentsComponent],
      providers: [provideHttpClient(withInterceptors([jwtInterceptor])), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { sessionChanged$: loggedOut.asObservable(), getToken: () => 'private-test-token',
          isSessionExpired: () => false, updateActivity: () => undefined, getRefreshToken: () => null } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    createUrl = spyOn(URL, 'createObjectURL').and.returnValue('blob:private-document-test');
    revokeUrl = spyOn(URL, 'revokeObjectURL');
    fixture = TestBed.createComponent(ClientDocumentsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('clientId', 42);
    fixture.componentRef.setInput('workspace', scope);
    fixture.componentRef.setInput('capabilities', { view: true, upload: true, archive: true, updateExpiration: true });
    fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });

  it('fetches HEIC display bytes with JWT/workspace headers and renders only a local Blob URL', () => {
    const request = http.expectOne(list);expect(request.request.headers.get('Authorization')).toBe('Bearer private-test-token');
    expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');
    request.flush([doc]);
    const image = http.expectOne(doc.displayImage.url);expect(image.request.responseType).toBe('blob');
    expect(image.request.headers.get('Authorization')).toBe('Bearer private-test-token');expect(image.request.headers.get('X-Agency-ID')).toBe('11');
    image.flush(new Blob(['private image'], { type: 'image/webp' }));fixture.detectChanges();
    const img = (fixture.nativeElement as HTMLElement).querySelector('img')!;
    expect(img.getAttribute('src')).toBe('blob:private-document-test');expect(img.alt).toBe('customer.heic');
    expect((fixture.nativeElement as HTMLElement).querySelector('img[src*="/api/"]')).toBeNull();
  });

  it('cancels previous scope requests and releases displayed bytes before loading another agency', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));
    component.openFile(component.docs[0]);const pendingDownload = http.expectOne(original);
    fixture.componentRef.setInput('workspace', { companyId: 7, agencyId: 12 });fixture.detectChanges();
    expect(pendingDownload.cancelled).toBeTrue();expect(component.docs).toEqual([]);expect(component.previewUrls).toEqual({});
    expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');const next = http.expectOne(list);expect(next.request.headers.get('X-Agency-ID')).toBe('12');next.flush([]);
  });

  it('clears previews on logout and cancels in-flight private reads', () => {
    http.expectOne(list).flush([doc]);const pending = http.expectOne(doc.displayImage.url);loggedOut.next();
    expect(pending.cancelled).toBeTrue();expect(component.docs).toEqual([]);expect(createUrl).not.toHaveBeenCalled();
  });

  it('keeps originals downloadable if the display is denied and never uses an unprotected fallback', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(), { status: 403, statusText: 'Forbidden' });fixture.detectChanges();
    expect(component.docs.length).toBe(1);expect(component.previewUrls).toEqual({});expect((fixture.nativeElement as HTMLElement).querySelector('img')).toBeNull();expect(createUrl).not.toHaveBeenCalled();
  });

  it('downloads originals with authentication and a MIME-derived extension, then releases the Blob', fakeAsync(() => {
    http.expectOne(list).flush([{ ...doc, originalName: 'misleading.html', displayImage: undefined }]);
    let downloaded = '';spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function(this: HTMLAnchorElement) { downloaded = this.download; });
    component.openFile(component.docs[0]);const request = http.expectOne(original);expect(request.request.headers.get('Authorization')).toBe('Bearer private-test-token');
    request.flush(new Blob(['%PDF-private'], { type: 'application/pdf' }));expect(downloaded).toBe('misleading.pdf');expect(revokeUrl).not.toHaveBeenCalled();tick(1001);expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');
  }));

  it('rejects mismatched display/original metadata without requesting another customer or external URL', () => {
    http.expectOne(list).flush([{ ...doc, url: 'https://external.test/private', displayImage: { ...doc.displayImage, url: '/api/client/99/documents/9/download?variant=display' } }]);
    component.openFile(component.docs[0]);expect(component.error).toBe('Invalid document');http.expectNone(r => r.url !== list);
  });

  it('cancels stale list requests when the customer changes', () => {
    const old = http.expectOne(list);fixture.componentRef.setInput('clientId', 43);fixture.detectChanges();expect(old.cancelled).toBeTrue();http.expectOne('/api/client/43/documents').flush([]);expect(component.docs).toEqual([]);
  });

  it('revokes an archived card preview after a successful replacement and allows HEIC selection', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));
    component.upload(new File(['image'], 'new.heic'), 'cin');const upload = http.expectOne(list);expect(upload.request.method).toBe('POST');expect(upload.request.headers.get('X-Company-ID')).toBe('7');
    upload.flush({ ...doc, id: 10, url: list + '/10/download', displayImage: undefined });expect(component.docs.map(d => d.id)).toEqual([10]);expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');
    component.openModal('cin');fixture.detectChanges();expect((fixture.nativeElement as HTMLElement).querySelector('input[type="file"]')?.getAttribute('accept')).toContain('.heic');
  });

  it('refuses arbitrary URLs or incomplete workspace values before any HTTP request', () => {
    http.expectOne(list).flush([]);const service = TestBed.inject(PrivateDocumentService);
    for (const url of ['https://external.test/api/client/42/documents/9/download', '//external.test/api/client/42/documents/9/download', '/api/client/42/documents/9/download?path=private', '/api/client/42/../documents/9/download', '/uploads/customer.jpg']) {
      let failed = false;service.fetch(url, scope).subscribe({ error: () => { failed = true; } });expect(failed).toBeTrue();
    }
    let failed = false;service.fetch(original, { companyId: 7, agencyId: 0 }).subscribe({ error: () => { failed = true; } });expect(failed).toBeTrue();http.expectNone(() => true);
  });

  it('supports the same protected byte contract for expense and bank document endpoints', () => {
    http.expectOne(list).flush([]);const service = TestBed.inject(PrivateDocumentService);
    for (const path of ['/api/expenses/3/attachments/4/download', '/api/workspaces/vehicle-financing/5/documents/6/download?variant=display']) {
      let result: Blob | undefined;service.fetch(path, scope).subscribe(blob => result = blob);const req = http.expectOne(path);expect(req.request.headers.get('X-Agency-ID')).toBe('11');req.flush(new Blob(['bytes'], { type: 'image/webp' }));expect(result?.type).toBe('image/webp');
    }
  });
  it('refuses non-image display bytes and releases an existing preview when destroyed', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['unexpected'], { type: 'text/html' }));
    expect(createUrl).not.toHaveBeenCalled();expect(component.previewUrls).toEqual({});
    component.load();http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));
    fixture.destroy();expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');expect(component.docs).toEqual([]);
  });

  it('fails closed for an invalid selected workspace without sending an unscoped list request', () => {
    const pending = http.expectOne(list);fixture.componentRef.setInput('workspace', { companyId: 7, agencyId: 0 });fixture.detectChanges();
    expect(pending.cancelled).toBeTrue();expect(component.error).toBe('Failed to load documents');expect(component.docs).toEqual([]);http.expectNone(() => true);
  });
  it('keeps a document viewer read-only and refuses direct mutation method calls', () => {
    http.expectOne(list).flush([]);fixture.componentRef.setInput('capabilities', { view: true, upload: false, archive: false, updateExpiration: false });fixture.detectChanges();http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));fixture.detectChanges();
    const confirmation = spyOn(window, 'confirm');component.upload(new File(['image'], 'new.png'), 'cin');component.delete(component.docs[0]);component.openModal('cin');component.editingType = 'cin';component.editExpiration = '2029-01-01';component.saveExpiration();expect(confirmation).not.toHaveBeenCalled();http.expectNone(req => req.method !== 'GET');expect(fixture.nativeElement.querySelector('.cd-manage-btn')).toBeNull();expect(fixture.nativeElement.querySelector('app-btn[variant="icon-delete"]')).toBeNull();
  });
  it('fails closed when a scoped parent supplies no capabilities', () => {
    const pending = http.expectOne(list);fixture.componentRef.setInput('capabilities', undefined);fixture.detectChanges();expect(pending.cancelled).toBeTrue();expect(component.canView).toBeFalse();expect(component.canUpload).toBeFalse();expect(component.docs).toEqual([]);http.expectNone(() => true);
  });
  it('allows an upload-only grant without requesting or displaying private document bytes', () => {
    const pending = http.expectOne(list);fixture.componentRef.setInput('capabilities', { view: false, upload: true, archive: false, updateExpiration: false });fixture.detectChanges();expect(pending.cancelled).toBeTrue();http.expectNone(req => req.method === 'GET');
    component.upload(new File(['image'], 'new.heic'), 'cin');http.expectOne(list).flush(doc);expect(component.docs).toEqual([]);expect(component.previewUrls).toEqual({});http.expectNone(req => req.responseType === 'blob');
  });
  it('revokes bytes and cancels pending downloads when document viewing permission is removed', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));component.openFile(component.docs[0]);const pending = http.expectOne(original);
    fixture.componentRef.setInput('capabilities', { view: false, upload: false, archive: false, updateExpiration: false });fixture.detectChanges();expect(pending.cancelled).toBeTrue();expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');expect(component.docs).toEqual([]);http.expectNone(() => true);
  });
  it('keeps the existing legacy document flow only when no workspace or explicit policy is supplied', () => {
    const pending = http.expectOne(list);fixture.componentRef.setInput('workspace', undefined);fixture.componentRef.setInput('capabilities', undefined);fixture.detectChanges();expect(pending.cancelled).toBeTrue();const legacy = http.expectOne(list);expect(legacy.request.headers.has('X-Company-ID')).toBeFalse();legacy.flush([]);expect(component.canView).toBeTrue();expect(component.canUpload).toBeTrue();
  });
  it('archives an explicitly permitted document with the current scope and releases its displayed bytes', () => {
    http.expectOne(list).flush([doc]);http.expectOne(doc.displayImage.url).flush(new Blob(['image'], { type: 'image/webp' }));spyOn(window, 'confirm').and.returnValue(true);
    component.delete(component.docs[0]);const request = http.expectOne(`${list}/9`);expect(request.request.method).toBe('DELETE');expect(request.request.headers.get('X-Company-ID')).toBe('7');expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush({});expect(component.docs).toEqual([]);expect(revokeUrl).toHaveBeenCalledWith('blob:private-document-test');
  });

});
