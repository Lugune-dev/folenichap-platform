import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { dateTime } from '../../core/format';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { CreditDialogComponent } from './credit-dialog.component';
import { SuperApi } from './super-api.service';
import { TenantRow, TenantStatus } from './super.models';
import { PlanDialogComponent, StatusDialogComponent, TrialDialogComponent } from './tenant-dialogs.component';
import { LOW_CREDIT_THRESHOLD, STATUS_ORDER, avatarCls, initials, num, planBadge, relative, statusBadge, statusLabel } from './super-ui';

type Sort = 'newest' | 'tickets' | 'credits' | 'name' | 'ending';

@Component({
  selector: 'fc-super-tenants',
  imports: [FormsModule, RouterLink, IconComponent, CreditDialogComponent, StatusDialogComponent, TrialDialogComponent, PlanDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'menu.set(null)', '(window:scroll)': 'menu.set(null)', '(window:resize)': 'menu.set(null)' },
  template: `
    <div class="page-header">
      <div>
        <p class="eyebrow">{{ L('Biashara', 'Businesses') }}</p>
        <h1 class="page-title">{{ L('Biashara zote', 'All businesses') }}</h1>
        <p class="page-subtitle">{{ L('Idhinisha, simamia mipango, muda wa majaribio na credit.', 'Approve, and manage plans, trials and credits.') }}</p>
      </div>
      <button class="btn-secondary" (click)="exportCsv()" [disabled]="filtered().length === 0"><fc-icon name="download" [size]="16" />{{ L('Pakua CSV', 'Export CSV') }}</button>
    </div>

    <!-- status tabs -->
    <div class="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div class="inline-flex gap-1 rounded-2xl bg-ink-100 p-1">
        @for (tab of tabs(); track tab.key) {
          <button type="button" (click)="status.set(tab.key)"
            class="flex h-9 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold transition"
            [class]="status() === tab.key ? 'bg-surface text-ink shadow-sm' : 'text-ink-600 hover:text-ink'">
            {{ tab.label }}<span class="rounded-full px-1.5 text-2xs tabular" [class]="status() === tab.key ? 'bg-ink-100' : 'bg-ink-200/60'">{{ tab.count }}</span>
          </button>
        }
      </div>
    </div>

    <section class="card overflow-visible">
      <div class="flex flex-wrap items-center gap-2 border-b border-ink-100 p-3 sm:px-5">
        <div class="relative min-w-[14rem] flex-1">
          <fc-icon name="search" [size]="16" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input class="input h-10 pl-9 text-sm" [ngModel]="q()" (ngModelChange)="q.set($event)" [placeholder]="L('Tafuta jina, kiungo, barua pepe au simu…', 'Search name, link, email or phone…')">
        </div>
        <select class="input h-10 w-36 text-sm" [ngModel]="plan()" (ngModelChange)="plan.set($event)" aria-label="Plan">
          <option value="">{{ L('Mipango yote', 'All plans') }}</option><option value="STARTER">Starter</option><option value="PRO">Pro</option>
        </select>
        <select class="input h-10 w-48 text-sm" [ngModel]="sort()" (ngModelChange)="sort.set($event)" aria-label="Sort">
          <option value="newest">{{ L('Mpya kwanza', 'Newest first') }}</option>
          <option value="tickets">{{ L('Tiketi nyingi', 'Most tickets') }}</option>
          <option value="credits">{{ L('Credit chache', 'Lowest credits') }}</option>
          <option value="ending">{{ L('Inaisha karibuni', 'Ending soonest') }}</option>
          <option value="name">{{ L('Jina (A–Z)', 'Name (A–Z)') }}</option>
        </select>
      </div>

      @if (loading() && rows().length === 0) {
        <div class="space-y-2 p-5">@for (i of [1,2,3,4,5]; track i) { <div class="skeleton h-14"></div> }</div>
      } @else if (filtered().length === 0) {
        <div class="flex flex-col items-center gap-2 p-12 text-center">
          <span class="flex h-12 w-12 items-center justify-center rounded-full bg-ink-100 text-ink-500"><fc-icon name="inbox" [size]="22" /></span>
          <p class="font-medium">{{ L('Hakuna biashara inayolingana', 'No matching businesses') }}</p>
          <button class="btn-ghost btn-sm" (click)="reset()">{{ L('Ondoa vichujio', 'Clear filters') }}</button>
        </div>
      } @else {
        <div class="overflow-x-auto">
          <table class="w-full">
            <thead><tr>
              <th class="table-th">{{ L('Biashara', 'Business') }}</th>
              <th class="table-th">{{ L('Mpango', 'Plan') }}</th>
              <th class="table-th">{{ L('Hali', 'Status') }}</th>
              <th class="table-th">{{ L('Muda', 'Period') }}</th>
              <th class="table-th text-right">{{ L('Tiketi 30s', 'Tickets 30d') }}</th>
              <th class="table-th text-right">Credit</th>
              <th class="table-th w-px"></th>
            </tr></thead>
            <tbody>
              @for (t of filtered(); track t.id) {
                <tr class="group cursor-pointer transition hover:bg-ink-50/60" (click)="open(t)">
                  <td class="table-td">
                    <div class="flex items-center gap-3">
                      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" [class]="avatar(t.slug)">{{ ini(t.businessName) }}</span>
                      <div class="min-w-0">
                        <p class="truncate font-semibold text-ink">{{ t.businessName }}</p>
                        <p class="truncate text-2xs text-ink-500">{{ t.ownerName ?? t.email }} · <span class="font-mono">/b/{{ t.slug }}</span></p>
                      </div>
                    </div>
                  </td>
                  <td class="table-td"><span [class]="planCls(t.plan)">@if (t.plan === 'PRO') {<fc-icon name="crown" [size]="11" />}{{ t.plan }}</span></td>
                  <td class="table-td"><span [class]="stCls(t.status)"><span class="dot"></span>{{ stLabel(t.status) }}</span></td>
                  <td class="table-td whitespace-nowrap">
                    <p class="text-sm tabular">{{ periodDate(t) }}</p>
                    <p class="text-2xs" [class]="periodSoon(t) ? 'font-semibold text-accent-700' : 'text-ink-500'">{{ periodRel(t) }}</p>
                  </td>
                  <td class="table-td text-right">
                    <p class="font-semibold tabular">{{ n(t.ticketsLast30d) }}</p>
                    <p class="text-2xs text-ink-500">{{ L('mwisho', 'last') }} {{ rel(t.lastActivityAt) }}</p>
                  </td>
                  <td class="table-td text-right">
                    <span class="inline-flex items-center gap-1 font-semibold tabular" [class.text-rose-700]="low(t)">
                      @if (low(t)) { <fc-icon name="alert" [size]="13" /> }{{ n(t.smsCredits) }}</span>
                  </td>
                  <td class="table-td" (click)="$event.stopPropagation()">
                    <div class="relative flex items-center justify-end gap-1">
                      <button class="btn-subtle btn-sm hidden sm:inline-flex" (click)="creditFor.set(t)"><fc-icon name="coins" [size]="14" />Credit</button>
                      <button class="btn-icon h-8 w-8" (click)="toggleMenu(t.id, $event)" [attr.aria-label]="L('Vitendo zaidi', 'More actions')" [attr.aria-expanded]="menu() === t.id"><fc-icon name="more" [size]="18" /></button>
                      @if (menu() === t.id) {
                        <div class="fixed z-[60] w-56 overflow-hidden rounded-2xl border border-ink-200 bg-surface p-1.5 text-sm shadow-lift animate-fade-up" role="menu"
                          [style.top.px]="menuPos().top" [style.left.px]="menuPos().left">
                          <a [routerLink]="[t.id]" class="menu-item" role="menuitem"><fc-icon name="eye" [size]="16" />{{ L('Fungua maelezo', 'Open details') }}</a>
                          @if (t.status === 'PENDING_APPROVAL') { <button class="menu-item text-brand-700" (click)="askStatus(t, 'TRIAL')" role="menuitem"><fc-icon name="check-circle" [size]="16" />{{ L('Idhinisha', 'Approve') }}</button> }
                          @if (t.status !== 'ACTIVE') { <button class="menu-item" (click)="askStatus(t, 'ACTIVE')" role="menuitem"><fc-icon name="zap" [size]="16" />{{ L('Washa usajili', 'Activate') }}</button> }
                          <button class="menu-item" (click)="planFor.set(t); menu.set(null)" role="menuitem"><fc-icon name="crown" [size]="16" />{{ L('Badili mpango', 'Change plan') }}</button>
                          <button class="menu-item" (click)="trialFor.set(t); menu.set(null)" role="menuitem"><fc-icon name="hourglass" [size]="16" />{{ L('Ongeza majaribio', 'Extend trial') }}</button>
                          <button class="menu-item" (click)="creditFor.set(t); menu.set(null)" role="menuitem"><fc-icon name="coins" [size]="16" />{{ L('Ongeza / punguza credit', 'Add / remove credits') }}</button>
                          <a [href]="'/b/' + t.slug" target="_blank" rel="noopener" class="menu-item" role="menuitem"><fc-icon name="external" [size]="16" />{{ L('Ukurasa wa wateja', 'Customer page') }}</a>
                          @if (t.status !== 'SUSPENDED') {
                            <div class="my-1 border-t border-ink-100"></div>
                            <button class="menu-item text-rose-700" (click)="askStatus(t, 'SUSPENDED')" role="menuitem"><fc-icon name="power" [size]="16" />{{ L('Simamisha', 'Suspend') }}</button>
                          }
                        </div>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="flex items-center justify-between border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
          <span>{{ L('Inaonyesha', 'Showing') }} <b class="text-ink">{{ filtered().length }}</b> {{ L('kati ya', 'of') }} {{ rows().length }}</span>
          <span>{{ L('Bofya safu kufungua maelezo', 'Click a row to open details') }}</span>
        </div>
      }
    </section>

    @if (creditFor(); as c) { <fc-credit-dialog [target]="c" (closed)="creditFor.set(null)" /> }
    @if (statusFor(); as s) { <fc-status-dialog [tenant]="s.tenant" [target]="s.target" (closed)="statusFor.set(null)" /> }
    @if (trialFor(); as t) { <fc-trial-dialog [tenant]="t" (closed)="trialFor.set(null)" /> }
    @if (planFor(); as t) { <fc-plan-dialog [tenant]="t" (closed)="planFor.set(null)" /> }
  `,
  styles: [`.menu-item { display: flex; width: 100%; align-items: center; gap: .625rem; border-radius: .75rem; padding: .5rem .75rem; text-align: left; font-weight: 500; }
            .menu-item:hover { background: rgb(var(--ink-100)); }`]
})
export class SuperTenantsComponent {
  private readonly api = inject(SuperApi);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly n = num;

  protected readonly rows = signal<TenantRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly q = signal('');
  protected readonly status = signal<'' | TenantStatus>('');
  protected readonly plan = signal('');
  protected readonly sort = signal<Sort>('newest');
  protected readonly menu = signal<string | null>(null);
  protected readonly menuPos = signal({ top: 0, left: 0 });

  protected readonly creditFor = signal<TenantRow | null>(null);
  protected readonly statusFor = signal<{ tenant: TenantRow; target: TenantStatus } | null>(null);
  protected readonly trialFor = signal<TenantRow | null>(null);
  protected readonly planFor = signal<TenantRow | null>(null);

  protected readonly tabs = computed(() => {
    const all = this.rows();
    const count = (s: TenantStatus) => all.filter(t => t.status === s).length;
    return [{ key: '' as const, label: this.L('Zote', 'All'), count: all.length },
      ...STATUS_ORDER.map(s => ({ key: s, label: statusLabel(s, this.L), count: count(s) }))];
  });

  protected readonly filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const s = this.status();
    const p = this.plan();
    const list = this.rows().filter(t => (!s || t.status === s) && (!p || t.plan === p)
      && (!q || `${t.businessName} ${t.slug} ${t.email} ${t.phone} ${t.ownerName ?? ''}`.toLowerCase().includes(q)));
    const end = (t: TenantRow) => new Date(this.periodEnd(t) ?? '2999-01-01').getTime();
    switch (this.sort()) {
      case 'tickets': return [...list].sort((a, b) => b.ticketsLast30d - a.ticketsLast30d);
      case 'credits': return [...list].sort((a, b) => a.smsCredits - b.smsCredits);
      case 'name': return [...list].sort((a, b) => a.businessName.localeCompare(b.businessName));
      case 'ending': return [...list].sort((a, b) => end(a) - end(b));
      default: return list;
    }
  });

  constructor() {
    this.load();
    effect(() => { if (this.api.changed() > 0) untracked(() => this.load()); });
  }

  load(): void {
    this.api.tenants().subscribe({ next: r => { this.rows.set(r); this.loading.set(false); }, error: () => this.loading.set(false) });
  }

  protected open(t: TenantRow): void { this.router.navigate(['/super/tenants', t.id]); }
  protected toggleMenu(id: string, e: Event): void {
    e.stopPropagation();
    if (this.menu() === id) { this.menu.set(null); return; }
    // fixed position so the menu is never clipped by the scrolling table
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const height = 330;
    const top = r.bottom + height > window.innerHeight ? Math.max(8, r.top - height) : r.bottom + 6;
    this.menuPos.set({ top, left: Math.max(8, r.right - 224) });
    this.menu.set(id);
  }
  protected askStatus(t: TenantRow, target: TenantStatus): void { this.menu.set(null); this.statusFor.set({ tenant: t, target }); }
  protected reset(): void { this.q.set(''); this.status.set(''); this.plan.set(''); }

  protected low(t: TenantRow): boolean {
    return t.smsCredits < LOW_CREDIT_THRESHOLD && (t.status === 'TRIAL' || (t.plan === 'PRO' && (t.status === 'ACTIVE' || t.status === 'PAST_DUE')));
  }
  protected periodEnd(t: TenantRow): string | undefined {
    return t.status === 'TRIAL' || t.status === 'PENDING_APPROVAL' ? t.trialEndsAt : t.currentPeriodEndsAt;
  }
  protected periodDate(t: TenantRow): string {
    const e = this.periodEnd(t);
    return e ? new Date(e).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  }
  protected periodRel(t: TenantRow): string {
    const label = t.status === 'TRIAL' ? this.L('majaribio', 'trial') : this.L('kipindi', 'period');
    const e = this.periodEnd(t);
    return e ? `${label} · ${relative(e, this.L)}` : label;
  }
  protected periodSoon(t: TenantRow): boolean {
    const e = this.periodEnd(t);
    if (!e) return false;
    const days = (new Date(e).getTime() - Date.now()) / 86_400_000;
    return days < 3;
  }

  protected rel(iso?: string | null): string { return iso ? relative(iso, this.L) : this.L('hakuna', 'never'); }
  protected avatar(seed: string): string { return avatarCls(seed); }
  protected ini(name: string): string { return initials(name); }
  protected planCls(p: string): string { return planBadge(p); }
  protected stCls(s: string): string { return statusBadge(s); }
  protected stLabel(s: string): string { return statusLabel(s, this.L); }

  protected exportCsv(): void {
    const head = ['Business', 'Slug', 'Owner', 'Email', 'Phone', 'Plan', 'Status', 'Trial ends', 'Period ends', 'Tickets 30d', 'Staff', 'Branches', 'Messages 30d', 'Credits', 'Created'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = this.filtered().map(t => [t.businessName, t.slug, t.ownerName, t.email, t.phone, t.plan, t.status, dateTime(t.trialEndsAt),
      dateTime(t.currentPeriodEndsAt), t.ticketsLast30d, t.staffCount, t.branchCount, t.messagesSent30d, t.smsCredits, dateTime(t.createdAt)].map(esc).join(','));
    const blob = new Blob(['\ufeff' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `folenichap-businesses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
