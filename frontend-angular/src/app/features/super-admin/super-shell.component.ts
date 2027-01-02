import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { LangSwitchComponent } from '../../shared/lang-switch.component';
import { LogoComponent } from '../../shared/logo.component';
import { ThemeToggleComponent } from '../../shared/theme-toggle.component';
import { SuperApi } from './super-api.service';
import { initials } from './super-ui';

/** Platform owner console layout: sidebar navigation + routed pages. */
@Component({
  selector: 'fc-super-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, LangSwitchComponent, LogoComponent, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-screen lg:grid lg:grid-cols-[16.5rem_1fr]">
      <header class="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-ink-200 bg-surface/90 px-3 backdrop-blur lg:hidden">
        <button class="btn-icon" (click)="drawer.set(true)" [attr.aria-label]="L('Fungua menyu', 'Open menu')"><fc-icon name="menu" /></button>
        <a routerLink="/super"><fc-logo [size]="26" /></a>
        <span class="w-10"></span>
      </header>

      @if (drawer()) { <div class="fixed inset-0 z-40 bg-night-950/40 backdrop-blur-sm lg:hidden" (click)="drawer.set(false)" aria-hidden="true"></div> }

      <aside class="fixed inset-y-0 left-0 z-50 flex w-[16.5rem] flex-col border-r border-ink-200 bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0"
        [class.-translate-x-full]="!drawer()" [class.translate-x-0]="drawer()" aria-label="Super admin">
        <div class="flex h-16 items-center justify-between px-5">
          <a routerLink="/super"><fc-logo /></a>
          <button class="btn-icon -mr-2 lg:hidden" (click)="drawer.set(false)" [attr.aria-label]="L('Funga', 'Close')"><fc-icon name="x" /></button>
        </div>

        <div class="mx-3 mb-2 overflow-hidden rounded-2xl bg-night-900 p-4 text-white">
          <div class="flex items-center gap-2 text-2xs font-semibold uppercase tracking-[0.14em] text-brand-300"><fc-icon name="shield" [size]="13" />Platform owner</div>
          <p class="mt-2 text-sm font-semibold">{{ L('Kituo cha udhibiti', 'Control centre') }}</p>
          <p class="text-2xs text-night-300">{{ L('Biashara, credit na mapato yote', 'All businesses, credits and revenue') }}</p>
        </div>

        <nav class="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          <p class="px-3 pb-1.5 pt-2 text-2xs font-semibold uppercase tracking-wider text-ink-400">{{ L('Jukwaa', 'Platform') }}</p>
          @for (n of nav(); track n.path) {
            <a [routerLink]="n.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: n.exact }" class="nav-link">
              <fc-icon [name]="n.icon" [size]="18" class="text-ink-400" />
              <span class="flex-1">{{ n.label }}</span>
              @if (n.badge) { <span class="rounded-full bg-violet-600 px-2 py-0.5 text-2xs font-bold text-white tabular">{{ n.badge }}</span> }
            </a>
          }
        </nav>

        <div class="space-y-3 border-t border-ink-100 p-3">
          <div class="flex items-center gap-2 px-1">
            <span class="flex h-9 w-9 items-center justify-center rounded-full bg-night-900 text-xs font-bold text-white">{{ ini() }}</span>
            <div class="min-w-0 flex-1"><p class="truncate text-sm font-medium">{{ auth.user()?.fullName }}</p><p class="truncate text-2xs text-ink-500">{{ auth.user()?.email }}</p></div>
            <button class="btn-icon h-8 w-8" (click)="auth.logout()" [attr.aria-label]="L('Toka', 'Log out')" [title]="L('Toka', 'Log out')"><fc-icon name="logout" [size]="17" /></button>
          </div>
          <div class="flex items-center gap-2 px-1"><fc-theme-toggle /><fc-lang-switch /></div>
        </div>
      </aside>

      <div class="min-w-0">
        <main class="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9"><router-outlet /></main>
      </div>
    </div>
  `
})
export class SuperShellComponent {
  private readonly router = inject(Router);
  private readonly api = inject(SuperApi);
  protected readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly drawer = signal(false);
  protected readonly ini = computed(() => initials(this.auth.user()?.fullName));

  protected readonly nav = computed(() => [
    { path: 'overview', icon: 'dashboard', label: this.L('Muhtasari', 'Overview'), exact: true, badge: 0 },
    { path: 'tenants', icon: 'building', label: this.L('Biashara', 'Businesses'), exact: false, badge: this.api.pendingCount() },
    { path: 'credits', icon: 'coins', label: this.L('Credit za ujumbe', 'Message credits'), exact: true, badge: 0 },
    { path: 'activity', icon: 'activity', label: this.L('Kumbukumbu', 'Activity log'), exact: true, badge: 0 }
  ]);

  constructor() {
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => this.drawer.set(false));
    this.api.tenants().subscribe({ error: () => void 0 }); // pending badge
  }
}
