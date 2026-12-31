import { Component, HostListener, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, Router, NavigationStart, NavigationEnd, NavigationCancel, NavigationError } from '@angular/router';
import { SidebarComponent } from './shared/sidebar/sidebar.component';
import { TopHeaderComponent } from './shared/top-header/top-header.component';
import { TranslationService } from './services/translation.service';
import { ToastComponent } from './shared/toast/toast.component';
import { BreadcrumbComponent } from './shared/breadcrumb/breadcrumb.component';
import { AuthService } from './services/auth.service';
import { ActivityTrackerService } from './services/activity-tracker.service';
import { CompanyService } from './services/company.service';
import { WorkspaceEntryService } from './services/workspace-entry.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, SidebarComponent, TopHeaderComponent, ToastComponent, BreadcrumbComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {
  private subscriptions = new Subscription();
  private resolved = false;
  private currentUrl = '';
  renderRoute = false;
  isSidebarOpen = false;
  sidebarCollapsed = false;
  dir = 'ltr';
  showShell = false;
  routerLoading = false;

  private authRoutes = ['/login', '/register'];

  constructor(
    private translationService: TranslationService,
    private router: Router,
    private authService: AuthService,
    private activityTracker: ActivityTrackerService,
    private companyService: CompanyService,
    private entry: WorkspaceEntryService,
  ) {
    this.subscriptions.add(this.translationService.direction$.subscribe(dir => {
      this.dir = dir;
      document.documentElement.setAttribute('dir', dir);
    }));
  }

  ngOnInit() {
    this.subscriptions.add(this.entry.state$.subscribe(state => {
      if (state.status === 'idle' || state.status === 'loading') this.companyService.clear();
      if (state.status === 'legacy') {
        this.companyService.setCurrentBureau(state.user?.bureau ?? null);
        this.companyService.refreshBureaux();
      }
      if (['legacy', 'tenant', 'platform', 'password_required'].includes(state.status)) this.activityTracker.start();
      else this.activityTracker.stop();
      this.updateVisibility();
    }));
    this.subscriptions.add(this.router.events.subscribe(e => {
      if (e instanceof NavigationStart) this.routerLoading = true;
      else if (e instanceof NavigationEnd) {
        this.routerLoading = false;this.resolved = true;this.currentUrl = e.urlAfterRedirects.split(/[?#]/)[0];this.updateVisibility();
      } else if (e instanceof NavigationCancel || e instanceof NavigationError) this.routerLoading = false;
    }));
  }
  ngOnDestroy(): void { this.subscriptions.unsubscribe();this.activityTracker.stop(); }

  private updateVisibility(): void {
    const status = this.entry.snapshot.status;
    const publicRoute = this.authRoutes.includes(this.currentUrl) || this.currentUrl === '/404';
    const password = this.currentUrl === '/change-password';
    this.renderRoute = this.resolved && (publicRoute || status === 'legacy' ||
      (this.currentUrl === '/workspace' && !['idle', 'loading', 'guest', 'password_required'].includes(status)) ||
      (password && ['password_required', 'tenant', 'platform'].includes(status)));
    this.showShell = this.renderRoute && status === 'legacy' && !publicRoute && !password && !this.currentUrl.endsWith('/print');
    if (!this.showShell) this.isSidebarOpen = false;
  }

  toggleSidebar() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  closeSidebar() {
    this.isSidebarOpen = false;
  }

  onSidebarCollapsedChange(collapsed: boolean) {
    this.sidebarCollapsed = collapsed;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.isSidebarOpen) this.closeSidebar();
  }
}
