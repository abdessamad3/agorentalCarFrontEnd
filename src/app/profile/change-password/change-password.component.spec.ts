import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { ChangePasswordComponent } from './change-password.component';
import { WorkspaceEntryService } from '../../services/workspace-entry.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';

describe('Personal password change flow', () => {
  let fixture: ComponentFixture<ChangePasswordComponent>;
  let component: ChangePasswordComponent;
  let http: HttpTestingController;
  let auth: { sessionVersion: number; mustChangePassword: () => boolean; clearMustChangePassword: jasmine.Spy };
  let navigate: jasmine.Spy;
  beforeEach(async () => {
    auth = { sessionVersion: 1, mustChangePassword: () => true, clearMustChangePassword: jasmine.createSpy() };
    await TestBed.configureTestingModule({ imports: [ChangePasswordComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: AuthService, useValue: auth }, { provide: WorkspaceEntryService, useValue: { snapshot: { user: { mustChangePassword: true } }, invalidate: jasmine.createSpy() } }, { provide: ToastService, useValue: { show: jasmine.createSpy() } }, { provide: TranslationService, useValue: { direction$: of('ltr') } }] }).compileComponents();
    http = TestBed.inject(HttpTestingController);navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);fixture = TestBed.createComponent(ChangePasswordComponent);component = fixture.componentInstance;fixture.detectChanges();
    component.form.setValue({ currentPassword: 'previous-password', newPassword: 'DifferentPass8!', confirmPassword: 'DifferentPass8!' });
  });
  afterEach(() => { fixture.destroy();http.verify({ ignoreCancelled: true }); });
  it('clears the forced-change flag only after the backend confirms the same session request', () => {
    component.onSubmit();const request = http.expectOne('/api/password/change');expect(request.request.body).toEqual({ currentPassword: 'previous-password', newPassword: 'DifferentPass8!' });expect(auth.clearMustChangePassword).not.toHaveBeenCalled();request.flush({ message: 'Password changed successfully' });expect(auth.clearMustChangePassword).toHaveBeenCalledTimes(1);expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });
  it('shows scoped API validation messages while preserving the forced-change flag', () => {
    component.onSubmit();http.expectOne('/api/password/change').flush({ message: 'Current password is incorrect.' }, { status: 400, statusText: 'Bad Request' });expect(component.error).toBe('Current password is incorrect.');expect(auth.clearMustChangePassword).not.toHaveBeenCalled();expect(component.loading).toBeFalse();expect(navigate).not.toHaveBeenCalled();
  });
  it('cancels the pending callback when the view is destroyed', () => {
    component.onSubmit();const request = http.expectOne('/api/password/change');fixture.destroy();expect(request.cancelled).toBeTrue();expect(auth.clearMustChangePassword).not.toHaveBeenCalled();
  });
  it('cannot clear another login flag or navigate it after a late password response', () => {
    component.onSubmit();const request = http.expectOne('/api/password/change');auth.sessionVersion++;request.flush({ message: 'Password changed successfully' });expect(auth.clearMustChangePassword).not.toHaveBeenCalled();expect(navigate).not.toHaveBeenCalled();expect(component.form.value.currentPassword).toBeNull();
  });
});
