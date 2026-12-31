import { Component } from '@angular/core';
import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AppComponent } from '../app.component';
import { authGuard } from '../guards/auth.guard';
import { WorkspaceHomeComponent } from './workspace-home.component';
import { AuthService } from '../services/auth.service';
import { CompanyService } from '../services/company.service';

@Component({ standalone: true, template: '<p>Legacy data screen</p>' })
class LegacyFixtureComponent {}

describe('Live entry and root shell integration', () => {
  const token = 'fixture.' + btoa('{"roles":["ROLE_USER"]}') + '.fixture';
  beforeEach(async () => {
    localStorage.clear();localStorage.setItem('auth_token', token);localStorage.setItem('company_name', 'Previous identity');localStorage.setItem('company_bureau_id', '999');
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([
      { path: 'dashboard', component: LegacyFixtureComponent, canActivate: [authGuard] },
      { path: 'workspace', component: WorkspaceHomeComponent, canActivate: [authGuard] },
    ])] }).compileComponents();
  });
  afterEach(() => localStorage.clear());
  function enter() {
    const fixture = TestBed.createComponent(AppComponent);const http = TestBed.inject(HttpTestingController);const router = TestBed.inject(Router);
    fixture.detectChanges();void router.navigateByUrl('/dashboard');flushMicrotasks();
    http.expectOne('/api/auth/me').flush({ data: { id: 8, bureau: null, roles: ['ROLE_USER'], workspaceMode: true, scopedAccessEnabled: true, mustChangePassword: false } });
    flushMicrotasks();fixture.detectChanges();
    http.expectOne('/api/workspaces').flush({ data: [{ id: 7, nom: 'Verified company', owner: true }] });
    http.expectOne('/api/workspaces/7/agencies').flush({ data: [{ id: 11, nom: 'Verified agency' }] });
    http.expectOne('/api/workspaces/7/agencies/11/access').flush({ data: { companyId: 7, bureauId: 11, roles: ['staff'], permissions: ['vehicle.view'] } });
    return { fixture, http, router };
  }
  it('mounts the verified tenant workspace without a legacy sidebar, header or bureau API request', fakeAsync(() => {
    const { fixture, http, router } = enter();
    http.expectOne(req => req.url === '/api/voiture').flush({ data: [], meta: { page: 1, totalPages: 1, total: 0 } });fixture.detectChanges();
    expect(router.url).toBe('/workspace');expect(fixture.nativeElement.querySelector('app-workspace-home')).toBeTruthy();expect(fixture.nativeElement.querySelector('app-sidebar')).toBeNull();expect(fixture.nativeElement.querySelector('app-top-header')).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('Legacy data screen');expect(fixture.nativeElement.textContent).not.toContain('Previous identity');
    http.expectNone('/api/bureau');fixture.destroy();http.verify({ ignoreCancelled: true });
  }));
  it('unmounts previous-company content and cancels pending business reads on a new login', fakeAsync(() => {
    const { fixture, http } = enter();const previous = http.expectOne(req => req.url === '/api/voiture');
    TestBed.inject(AuthService).login('next@test.local', 'test-password').subscribe();http.expectOne('/api/auth/login').flush({ token, user: { id: 9 } });fixture.detectChanges();
    expect(previous.cancelled).toBeTrue();expect(fixture.nativeElement.querySelector('app-workspace-home')).toBeNull();expect(TestBed.inject(CompanyService).getCurrentBureauId()).toBeNull();expect(localStorage.getItem('company_name')).toBeNull();
    fixture.destroy();http.verify({ ignoreCancelled: true });
  }));
});
