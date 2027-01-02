import { WorkspaceBankPayoutComponent } from './workspace-bank-payout.component';
import { WorkspaceVehicleBankFinancingComponent } from './workspace-vehicle-bank-financing.component';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { WorkspaceVehicleDetailComponent } from './workspace-vehicle-detail.component';
import { WorkspaceContextService } from '../services/workspace-context.service';
import { AuthService } from '../services/auth.service';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { By } from '@angular/platform-browser';
import { WorkspaceVehicleFormComponent } from './workspace-vehicle-form.component';

describe('Scoped vehicle detail and private gallery', () => {
  let fixture: ComponentFixture<WorkspaceVehicleDetailComponent>;let context: WorkspaceContextService;let http: HttpTestingController;
  let created: jasmine.Spy;let revoked: jasmine.Spy;let clicked: Array<{ url: string; name: string }>;
  const original = '/api/workspaces/vehicles/42/images/9/download';
  const vehicleData = { id: 42, bureau: 11, marque: 'Car', modele: 'One', immatriculation: 'Test', annee: 2024, kilometrageActuel: 15000, typeCarburant: 'essence', prixJour: '250.00', voitureStatus: 'disponible', climatisation: true };
  const photo = { id: 9, vehicleId: 42, companyId: 7, agencyId: 3, originalName: 'car.heic', mime: 'image/heic', url: original, displayImage: { url: original + '?variant=display', mime: 'image/webp' } };
  beforeEach(async () => {
    localStorage.clear();clicked = [];
    await TestBed.configureTestingModule({ imports: [WorkspaceVehicleDetailComponent], providers: [provideRouter([]), provideHttpClient(withInterceptors([jwtInterceptor])), provideHttpClientTesting(),
      { provide: AuthService, useValue: { sessionChanged$: new Subject<void>(), getToken: () => 'private-test-token', sessionVersion: 1, isSessionExpired: () => false, updateActivity: () => undefined, getRefreshToken: () => null } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);context = TestBed.inject(WorkspaceContextService);
    let count = 0;created = spyOn(URL, 'createObjectURL').and.callFake(() => `blob:vehicle-test-${++count}`);revoked = spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function(this: HTMLAnchorElement) { clicked.push({ url: this.href, name: this.download }); });
  });
  afterEach(() => { fixture?.destroy();context.clear();http.verify({ ignoreCancelled: true });localStorage.clear(); });
  function start(permissions = ['vehicle.view'], aggregate = false): TestRequest {
    context.discover();http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Company', owner: true }] });
    const agencies = aggregate ? [{ id: 11, nom: 'One' }, { id: 12, nom: 'Two' }] : [{ id: 11, nom: 'One' }];
    http.expectOne('/api/workspaces/7/agencies').flush({ data: agencies });
    for (const agency of agencies) http.expectOne(`/api/workspaces/7/agencies/${agency.id}/access`).flush({ data: { companyId: 7, bureauId: agency.id, roles: ['staff'], permissions } });
    fixture = TestBed.createComponent(WorkspaceVehicleDetailComponent);fixture.componentRef.setInput('vehicleId', 42);fixture.componentRef.setInput('scope', { companyId: 7, agencyId: 11 });fixture.detectChanges();
    const vehicle = http.expectOne('/api/voiture/42');expect(vehicle.request.headers.get('X-Agency-ID')).toBe('11');vehicle.flush(vehicleData);
    return http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images');
  }
  function gallery(request: TestRequest, items: unknown[] = [], page = 1, total = items.length) { request.flush({ vehicleId: 42, items, page, total, limit: 20 }); }
  it('renders only private Blob previews with JWT and explicit record-agency headers, including retained images from an old agency', () => {
    gallery(start(), [photo]);const image = http.expectOne(photo.displayImage.url);expect(image.request.headers.get('Authorization')).toBe('Bearer private-test-token');expect(image.request.headers.get('X-Company-ID')).toBe('7');expect(image.request.headers.get('X-Agency-ID')).toBe('11');
    image.flush(new Blob(['display'], { type: 'image/webp' }));fixture.detectChanges();const element = fixture.nativeElement.querySelector('img') as HTMLImageElement;expect(element.getAttribute('src')).toBe('blob:vehicle-test-1');expect(element.alt).toBe('car.heic');expect(fixture.nativeElement.querySelector('img[src*="/api/"]')).toBeNull();expect(fixture.nativeElement.querySelector('input[type=file]')).toBeNull();
  });
  it('revokes old previews and cancels pending original downloads before clearing a company scope', () => {
    gallery(start(), [photo]);http.expectOne(photo.displayImage.url).flush(new Blob(['display'], { type: 'image/webp' }));fixture.componentInstance.download(fixture.componentInstance.photos[0]);const pending = http.expectOne(original);context.clear();expect(pending.cancelled).toBeTrue();expect(revoked).toHaveBeenCalledWith('blob:vehicle-test-1');expect(fixture.componentInstance.photos).toEqual([]);expect(fixture.componentInstance.vehicle).toBeNull();
  });
  it('rejects a foreign company or external display URL before fetching any bytes', () => {
    gallery(start(), [{ ...photo, companyId: 8, displayImage: { ...photo.displayImage, url: 'https://other.invalid/private' } }]);expect(fixture.componentInstance.photoError).toBe('loadError');expect(fixture.componentInstance.photos).toEqual([]);http.expectNone(req => req.responseType === 'blob');
  });
  it('allows aggregate record reading but does not permit uploads without an explicitly selected agency', () => {
    gallery(start(['vehicle.view', 'vehicle.image_upload'], true));fixture.componentInstance.file = new File(['image'], 'car.png', { type: 'image/png' });fixture.componentInstance.upload();expect(fixture.componentInstance.canUpload).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('does not infer upload permission from the company owner label', () => {
    gallery(start());fixture.componentInstance.file = new File(['image'], 'car.png', { type: 'image/png' });fixture.componentInstance.upload();expect(fixture.componentInstance.canUpload).toBeFalse();http.expectNone(req => req.method === 'POST');
  });
  it('reuses the exact request key when retrying a failed upload and reloads authoritative gallery data after success', () => {
    gallery(start(['vehicle.view', 'vehicle.image_upload']));const component = fixture.componentInstance;component.file = new File(['image'], 'car.png', { type: 'image/png' });component.reason = ' New vehicle ';component.upload();
    const first = http.expectOne(req => req.method === 'POST');const body = first.request.body as FormData;const key = body.get('requestKey');expect(typeof key).toBe('string');expect(body.get('reason')).toBe('New vehicle');expect(first.request.headers.get('X-Agency-ID')).toBe('11');
    first.flush({ message: 'Temporary failure' }, { status: 503, statusText: 'Unavailable' });expect(component.uploadError).toBe('Temporary failure');component.upload();const retry = http.expectOne(req => req.method === 'POST');expect((retry.request.body as FormData).get('requestKey')).toBe(key);retry.flush({ id: 9 });gallery(http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images'));expect(component.file).toBeNull();expect(component.uploading).toBeFalse();
  });
  it('cancels a pending upload and discards its form when authority changes', () => {
    gallery(start(['vehicle.view', 'vehicle.image_upload']));const component = fixture.componentInstance;component.file = new File(['image'], 'car.png', { type: 'image/png' });component.upload();const upload = http.expectOne(req => req.method === 'POST');context.clear();expect(upload.cancelled).toBeTrue();expect(component.file).toBeNull();expect(component.uploading).toBeFalse();
  });
  it('downloads the untouched HEIC original with its MIME-derived extension and releases its Blob URL', fakeAsync(() => {
    gallery(start(), [photo]);http.expectOne(photo.displayImage.url).flush(new Blob(['display'], { type: 'image/webp' }));fixture.componentInstance.download(fixture.componentInstance.photos[0]);const request = http.expectOne(original);expect(request.request.headers.get('X-Agency-ID')).toBe('11');request.flush(new Blob(['original'], { type: 'image/heic' }));expect(clicked).toEqual([{ url: 'blob:vehicle-test-2', name: 'car.heic' }]);tick(1000);expect(revoked).toHaveBeenCalledWith('blob:vehicle-test-2');
  }));
  it('does not download bytes whose type differs from the original metadata', () => {
    gallery(start(), [photo]);http.expectOne(photo.displayImage.url).flush(new Blob(['display'], { type: 'image/webp' }));fixture.componentInstance.download(fixture.componentInstance.photos[0]);http.expectOne(original).flush(new Blob(['wrong'], { type: 'text/html' }));expect(clicked).toEqual([]);expect(fixture.componentInstance.photoError).toBe('loadError');
  });
  it('cancels old-page previews and requests bounded server pagination', () => {
    gallery(start(), [photo], 1, 21);const old = http.expectOne(photo.displayImage.url);fixture.componentInstance.loadPhotos(2);expect(old.cancelled).toBeTrue();const next = http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images');expect(next.request.params.get('page')).toBe('2');expect(next.request.params.get('limit')).toBe('20');gallery(next, [], 2, 21);expect(fixture.componentInstance.page).toBe(2);expect(fixture.componentInstance.pages).toBe(2);expect(created).not.toHaveBeenCalled();
  });
  it('edits basic metadata without pricing permission and reloads the verified detail/gallery after success', () => {
    gallery(start(['vehicle.view', 'vehicle.update']));fixture.detectChanges();(fixture.nativeElement.querySelector('.vehicle-detail > button') as HTMLButtonElement).click();fixture.detectChanges();const form = fixture.debugElement.query(By.directive(WorkspaceVehicleFormComponent)).componentInstance as WorkspaceVehicleFormComponent;expect(form.form.get('prixJour')?.disabled).toBeTrue();form.form.patchValue({ couleur: 'red' });form.submit();const update = http.expectOne('/api/workspaces/vehicles/42');expect(update.request.body).toEqual({ couleur: 'red' });expect(update.request.headers.get('X-Agency-ID')).toBe('11');update.flush({ id: 42 });http.expectOne('/api/voiture/42').flush({ ...vehicleData, couleur: 'red' });gallery(http.expectOne(req => req.url === '/api/workspaces/vehicles/42/images'));fixture.detectChanges();expect(fixture.componentInstance.editing).toBeFalse();expect(fixture.componentInstance.vehicle.couleur).toBe('red');expect(fixture.componentInstance.vehicle.prixJour).toBe('250.00');
  });
  it('mounts per-vehicle bank financing in actual vehicle detail with independent authority and no automatic financial reads', () => {
    gallery(start(['vehicle.view', 'report.financial_view']));fixture.detectChanges();
    const child = fixture.debugElement.query(By.directive(WorkspaceVehicleBankFinancingComponent)).componentInstance as WorkspaceVehicleBankFinancingComponent;
    expect(child.vehicleId).toBe(42);expect(child.scope).toEqual({ companyId: 7, agencyId: 11 });expect(child.eligible).toBeTrue();http.expectNone(r => r.url.includes('vehicle-financing'));
    child.load();const req = http.expectOne(r => r.url === '/api/workspaces/vehicle-financing');expect(req.request.params.get('vehicleId')).toBe('42');expect(req.request.headers.get('Authorization')).toBe('Bearer private-test-token');req.flush({ items: [], page: 1, limit: 20, total: 0 });expect(child.loaded).toBeTrue();
    fixture.componentInstance.editing = true;fixture.detectChanges();expect(child.disabled).toBeTrue();expect(child.loaded).toBeTrue();http.expectNone(r => r.method !== 'GET');
  });

  it('protects actual vehicle editing and uploads while its bank definition is pending and unlocks afterward', () => {
    gallery(start(['vehicle.view', 'vehicle.update', 'vehicle.image_upload', 'financing.schedule_manage']));fixture.detectChanges();
    const c = fixture.componentInstance;const child = fixture.debugElement.query(By.directive(WorkspaceVehicleBankFinancingComponent)).componentInstance as WorkspaceVehicleBankFinancingComponent;
    expect(c.canEdit).toBeTrue();expect(c.canUpload).toBeTrue();child.lockedChange.emit(true);fixture.detectChanges();expect(c.bankLocked).toBeTrue();expect(c.canEdit).toBeFalse();expect(c.canUpload).toBeFalse();expect(child.disabled).toBeFalse();
    c.edited();c.chooseFile({ target: { files: [new File(['IMG'], 'car.jpg', { type: 'image/jpeg' })] } } as unknown as Event);c.upload();expect(c.file).toBeNull();http.expectNone(r => r.url === '/api/voiture/42' || r.method !== 'GET');
    child.lockedChange.emit(false);fixture.detectChanges();expect(c.canEdit).toBeTrue();expect(c.canUpload).toBeTrue();
  });

  it('mounts the narrow actual bank payout workflow inside real vehicle detail and preserves its own retry while protecting vehicle writes', () => {
    gallery(start(['vehicle.view', 'vehicle.update', 'vehicle.image_upload', 'financing.payment_record']));fixture.detectChanges();const c = fixture.componentInstance;
    const payout = fixture.debugElement.query(By.directive(WorkspaceBankPayoutComponent)).componentInstance as WorkspaceBankPayoutComponent;const read = fixture.debugElement.query(By.directive(WorkspaceVehicleBankFinancingComponent)).componentInstance as WorkspaceVehicleBankFinancingComponent;
    expect(payout.vehicleId).toBe(42);expect(payout.eligible).toBeTrue();expect(read.eligible).toBeFalse();payout.lockedChange.emit(true);fixture.detectChanges();expect(c.bankLocked).toBeTrue();expect(c.canEdit).toBeFalse();expect(c.canUpload).toBeFalse();expect(payout.disabled).toBeFalse();expect(read.disabled).toBeTrue();payout.lockedChange.emit(false);fixture.detectChanges();expect(c.canEdit).toBeTrue();http.expectNone(r => r.url.includes('vehicle-financing') || r.method !== 'GET');
  });

});
