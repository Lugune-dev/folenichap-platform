import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { dateTime, money } from '../../core/format';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { CreditDialogComponent } from './credit-dialog.component';
import { AreaChartComponent, ChartPoint } from './super-charts';
import { SuperApi } from './super-api.service';
import { TenantDetail, TenantStatus } from './super.models';
import { PlanDialogComponent, StatusDialogComponent, TrialDialogComponent } from './tenant-dialogs.component';
import { LOW_CREDIT_THRESHOLD, actionIcon, actionLabel, avatarCls, initials, kindBadge, kindLabel, num, planBadge, relative, statusBadge, statusLabel } from './super-ui';

type Tab = 'overview' | 'staff' | 'branches' | 'payments' | 'credits' | 'activity';

@Component({
  selector: 'fc-super-tenant-detail',
  imports: [RouterLink, IconComponent, AreaChartComponent, CreditDialogComponent, StatusDialogComponent, TrialDialogComponent, PlanDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/super/tenants" class="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink"><fc-icon name="arrow-left" [size]="16" />{{ L('Biashara zote', 'All businesses') }}</a>

    @if (d(); as d) {
      <!-- header -->
      <section class="card overflow-hidden">
        <div class="h-20 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-400 dark:from-brand-900 dark:via-brand-800 dark:to-brand-600"></div>
        <div class="flex flex-wrap items-end gap-4 px-5 pb-5 sm:px-6">
          <span class="-mt-10 flex h-20 w-20 items-center justify-center rounded-2xl text-2xl font-bold text-white ring-4 ring-surface" [class]="avatar()">{{ ini() }}</span>
          <div class="min-w-0 flex-1 pt-3">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="truncate text-2xl font-bold tracking-tight">{{ d.summary.businessName }}</h1>
              <span [class]="planCls()">@if (d.summary.plan === 'PRO') {<fc-icon name="crown" [size]="11" />}{{ d.summary.plan }}</span>
              <span [class]="stCls()"><span class="dot"></span>{{ stLabel(d.summary.status) }}</span>
            </div>
            <p class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-500">
              <a [href]="'/b/' + d.summary.slug" target="_blank" rel="noopener" class="inline-flex items-center gap-1 font-mono text-brand-700 hover:underline">/b/{{ d.summary.slug }}<fc-icon name="external" [size]="12" /></a>
              <span class="inline-flex items-center gap-1"><fc-icon name="mail" [size]="14" />{{ d.summary.email }}</span>
              <span class="inline-flex items-center gap-1"><fc-icon name="phone" [size]="14" />+{{ d.summary.phone }}</span>
              <span class="inline-flex items-center gap-1"><fc-icon name="calendar" [size]="14" />{{ L('Alijiunga', 'Joined') }} {{ date(d.summary.createdAt) }}</span>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            @if (d.summary.status === 'PENDING_APPROVAL') { <button class="btn-primary" (click)="askStatus('TRIAL')"><fc-icon name="check-circle" [size]="16" />{{ L('Idhinisha', 'Approve') }}</button> }
            <button [class]="d.summary.status === 'PENDING_APPROVAL' ? 'btn-secondary' : 'btn-primary'" (click)="creditOpen.set(true)"><fc-icon name="coins" [size]="16" />{{ L('Simamia credit', 'Manage credits') }}</button>
            <button class="btn-secondary" (click)="planOpen.set(true)"><fc-icon name="crown" [size]="16" />{{ L('Mpango', 'Plan') }}</button>
            <button class="btn-secondary" (click)="trialOpen.set(true)"><fc-icon name="hourglass" [size]="16" />{{ L('Majaribio', 'Trial') }}</button>
            @if (d.summary.status === 'SUSPENDED') {
              <button class="btn-secondary" (click)="askStatus('ACTIVE')"><fc-icon name="zap" [size]="16" />{{ L('Washa', 'Reactivate') }}</button>
            } @else if (d.summary.status !== 'ACTIVE') {
              <button class="btn-secondary" (click)="askStatus('ACTIVE')"><fc-icon name="zap" [size]="16" />{{ L('Washa usajili', 'Activate') }}</button>
            }
            @if (d.summary.status !== 'SUSPENDED') { <button class="btn-danger-ghost" (click)="askStatus('SUSPENDED')"><fc-icon name="power" [size]="16" />{{ L('Simamisha', 'Suspend') }}</button> }
          </div>
        </div>
      </section>

      <!-- stat tiles -->
      <div class="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        @for (s of stats(); track s.label) {
          <div class="stat p-4" [class.ring-2]="s.alert" [class.ring-rose-300]="s.alert">
            <p class="stat-label flex items-center gap-1.5"><fc-icon [name]="s.icon" [size]="13" />{{ s.label }}</p>
            <p class="stat-value text-xl" [class.text-rose-700]="s.alert">{{ s.value }}</p>
          </div>
        }
      </div>

      <!-- tabs -->
      <div class="mt-6 border-b border-ink-200">
        <nav class="-mb-px flex gap-1 overflow-x-auto" role="tablist">
          @for (t of tabs(); track t.key) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t.key" (click)="tab.set(t.key)"
              class="flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition"
              [class]="tab() === t.key ? 'border-brand-600 text-ink' : 'border-transparent text-ink-500 hover:text-ink'">
              {{ t.label }}@if (t.count != null) { <span class="rounded-full bg-ink-100 px-1.5 text-2xs tabular">{{ t.count }}</span> }
            </button>
          }
        </nav>
      </div>

      <div class="mt-5">
        @switch (tab()) {
          @case ('overview') {
            <div class="grid gap-6 xl:grid-cols-3">
              <section class="card xl:col-span-2">
                <div class="card-header"><div><h2 class="card-title">{{ L('Tiketi kwa siku', 'Tickets per day') }}</h2><p class="text-xs text-ink-500">{{ L('Siku 30', '30 days') }}</p></div></div>
                <div class="h-56 px-5 pb-4 pt-5"><fc-area-chart [points]="series()" class="h-44" ariaLabel="Tickets per day" /></div>
              </section>
              <div class="space-y-6">
                <section class="card card-pad">
                  <h2 class="card-title">{{ L('Mmiliki', 'Owner') }}</h2>
                  @if (d.owner; as o) {
                    <div class="mt-3 flex items-center gap-3">
                      <span class="flex h-10 w-10 items-center justify-center rounded-full bg-ink-100 text-sm font-bold">{{ initialsOf(o.fullName) }}</span>
                      <div class="min-w-0"><p class="truncate font-semibold">{{ o.fullName }}</p><p class="truncate text-xs text-ink-500">{{ o.email }}</p></div>
                    </div>
                    <p class="mt-3 text-xs text-ink-500">{{ L('Aliingia mara ya mwisho', 'Last sign-in') }}: <b class="text-ink">{{ rel(o.lastLoginAt) }}</b></p>
                  } @else { <p class="mt-2 text-sm text-ink-500">—</p> }
                </section>
                <section class="card card-pad">
                  <h2 class="card-title">{{ L('Usajili', 'Subscription') }}</h2>
                  <dl class="mt-3 space-y-2 text-sm">
                    <div class="flex justify-between"><dt class="text-ink-500">{{ L('Majaribio yanaisha', 'Trial ends') }}</dt><dd class="font-medium">{{ fmt(d.summary.trialEndsAt) }}</dd></div>
                    <div class="flex justify-between"><dt class="text-ink-500">{{ L('Kipindi kinaisha', 'Period ends') }}</dt><dd class="font-medium">{{ fmt(d.summary.currentPeriodEndsAt) }}</dd></div>
                    <div class="flex justify-between"><dt class="text-ink-500">{{ L('Aina', 'Category') }}</dt><dd class="font-medium">{{ d.businessCategory ?? '—' }}</dd></div>
                    <div class="flex justify-between"><dt class="text-ink-500">{{ L('Lugha', 'Language') }}</dt><dd class="font-medium uppercase">{{ d.defaultLanguage }}</dd></div>
                    <div class="flex justify-between"><dt class="text-ink-500">{{ L('Huduma', 'Services') }}</dt><dd class="font-medium">{{ d.usage.servicesCount }}</dd></div>
                  </dl>
                </section>
              </div>
            </div>
          }
          @case ('staff') {
            <section class="card overflow-hidden"><div class="overflow-x-auto"><table class="w-full">
              <thead><tr><th class="table-th">{{ L('Jina', 'Name') }}</th><th class="table-th">Role</th><th class="table-th">{{ L('Dirisha', 'Counter') }}</th><th class="table-th">{{ L('Aliingia', 'Last sign-in') }}</th><th class="table-th">{{ L('Hali', 'Status') }}</th></tr></thead>
              <tbody>@for (u of d.staff; track u.id) {
                <tr><td class="table-td"><p class="font-semibold">{{ u.fullName }}</p><p class="text-2xs text-ink-500">{{ u.email }}</p></td>
                  <td class="table-td"><span [class]="u.role === 'TENANT_ADMIN' ? 'badge-info' : 'badge-neutral'">{{ u.role === 'TENANT_ADMIN' ? L('Mmiliki', 'Owner') : L('Mhudumu', 'Staff') }}</span></td>
                  <td class="table-td">{{ u.counterLabel ?? '—' }}</td><td class="table-td text-xs">{{ rel(u.lastLoginAt) }}</td>
                  <td class="table-td"><span [class]="u.active ? 'badge-success' : 'badge-neutral'"><span class="dot"></span>{{ u.active ? L('Hai', 'Active') : L('Imezimwa', 'Disabled') }}</span></td></tr>
              } @empty { <tr><td colspan="5" class="table-td text-center text-ink-500">—</td></tr> }</tbody>
            </table></div></section>
          }
          @case ('branches') {
            <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              @for (b of d.branches; track b.id) {
                <div class="card card-pad" [class.opacity-60]="!b.active">
                  <div class="flex items-center gap-2"><fc-icon name="building" [size]="18" class="text-ink-400" /><p class="font-semibold">{{ b.name }}</p>
                    @if (b.main) { <span class="badge-success">{{ L('Kuu', 'Main') }}</span> }</div>
                  <p class="mt-1 text-sm text-ink-500">{{ b.address ?? '—' }}</p>
                  <a [href]="'/tv/' + d.summary.slug + '?branch=' + b.id" target="_blank" rel="noopener" class="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><fc-icon name="tv" [size]="13" />{{ L('Fungua skrini ya TV', 'Open TV board') }}</a>
                </div>
              } @empty { <p class="text-sm text-ink-500">—</p> }
            </div>
          }
          @case ('payments') {
            <section class="card overflow-hidden"><div class="overflow-x-auto"><table class="w-full">
              <thead><tr><th class="table-th">{{ L('Tarehe', 'Date') }}</th><th class="table-th">{{ L('Aina', 'Type') }}</th><th class="table-th">{{ L('Mtandao', 'Network') }}</th><th class="table-th">Ref</th><th class="table-th text-right">{{ L('Kiasi', 'Amount') }}</th><th class="table-th">{{ L('Hali', 'Status') }}</th></tr></thead>
              <tbody>@for (p of d.payments; track p.id) {
                <tr><td class="table-td whitespace-nowrap text-xs">{{ fmt(p.createdAt) }}</td><td class="table-td text-xs">{{ p.type === 'SAAS_SUBSCRIPTION' ? L('Usajili', 'Subscription') : L('Ada ya huduma', 'Booking fee') }}</td>
                  <td class="table-td text-xs">{{ p.provider }}</td><td class="table-td font-mono text-2xs">{{ p.reference }}</td>
                  <td class="table-td text-right font-semibold tabular">{{ money(p.amount, p.currency) }}</td>
                  <td class="table-td"><span [class]="p.status === 'SUCCESS' ? 'badge-success' : p.status === 'FAILED' ? 'badge-danger' : 'badge-warning'"><span class="dot"></span>{{ p.status }}</span></td></tr>
              } @empty { <tr><td colspan="6" class="table-td text-center text-ink-500">{{ L('Hakuna malipo bado', 'No payments yet') }}</td></tr> }</tbody>
            </table></div></section>
          }
          @case ('credits') {
            <section class="card overflow-hidden">
              <div class="card-header">
                <div><h2 class="card-title">{{ L('Historia ya credit', 'Credit history') }}</h2><p class="text-xs text-ink-500">{{ L('Salio la sasa', 'Current balance') }}: <b class="text-ink">{{ n(d.summary.smsCredits) }}</b> · {{ L('Imetumika siku 30', 'Used in 30 days') }}: {{ n(d.usage.messagesSent30d) }}</p></div>
                <button class="btn-primary btn-sm" (click)="creditOpen.set(true)"><fc-icon name="plus" [size]="14" />{{ L('Badiliko jipya', 'New change') }}</button>
              </div>
              <ul class="divide-y divide-ink-100">
                @for (c of d.credits; track c.id) {
                  <li class="flex items-center gap-4 px-5 py-3 sm:px-6">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" [class]="c.delta > 0 ? 'bg-brand-50 text-brand-700' : 'bg-rose-50 text-rose-700'"><fc-icon [name]="c.delta > 0 ? 'plus' : 'minus'" [size]="16" /></span>
                    <div class="min-w-0 flex-1"><p class="truncate text-sm font-medium">{{ c.reason }}</p>
                      <p class="truncate text-2xs text-ink-500">{{ fmt(c.createdAt) }} · {{ c.createdBy ?? L('Mfumo', 'System') }}@if (c.reference) { · <span class="font-mono">{{ c.reference }}</span> }</p></div>
                    <span [class]="kindCls(c.kind)">{{ kindText(c.kind) }}</span>
                    <div class="w-24 text-right"><p class="font-bold tabular" [class.text-brand-700]="c.delta > 0" [class.text-rose-700]="c.delta < 0">{{ signed(c.delta) }}</p><p class="text-2xs text-ink-500 tabular">= {{ n(c.balanceAfter) }}</p></div>
                  </li>
                } @empty { <li class="p-8 text-center text-sm text-ink-500">{{ L('Bado hakuna mabadiliko ya credit', 'No credit changes yet') }}</li> }
              </ul>
            </section>
          }
          @case ('activity') {
            <section class="card p-2">
              <ul>
                @for (e of d.activity; track e.id) {
                  <li class="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-ink-50/60">
                    <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-600"><fc-icon [name]="icon(e.action)" [size]="15" /></span>
                    <div class="min-w-0 flex-1"><p class="text-sm">{{ label(e) }}</p><p class="text-2xs text-ink-500">{{ e.actorName ?? L('Mfumo', 'System') }} · {{ fmt(e.createdAt) }}</p></div>
                  </li>
                } @empty { <li class="p-8 text-center text-sm text-ink-500">—</li> }
              </ul>
            </section>
          }
        }
      </div>

      @if (creditOpen()) { <fc-credit-dialog [target]="d.summary" (closed)="creditOpen.set(false)" /> }
      @if (statusTarget(); as st) { <fc-status-dialog [tenant]="d.summary" [target]="st" (closed)="statusTarget.set(null)" /> }
      @if (trialOpen()) { <fc-trial-dialog [tenant]="d.summary" (closed)="trialOpen.set(false)" /> }
      @if (planOpen()) { <fc-plan-dialog [tenant]="d.summary" (closed)="planOpen.set(false)" /> }
    } @else if (notFound()) {
      <div class="card flex flex-col items-center gap-2 p-12 text-center"><fc-icon name="inbox" [size]="28" class="text-ink-400" /><p class="font-semibold">{{ L('Biashara haikupatikana', 'Business not found') }}</p></div>
    } @else {
      <div class="skeleton h-44"></div>
      <div class="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">@for (i of [1,2,3,4,5,6,7]; track i) { <div class="skeleton h-20"></div> }</div>
      <div class="skeleton mt-6 h-72"></div>
    }
  `
})
export class SuperTenantDetailComponent {
  readonly id = input.required<string>();

  private readonly api = inject(SuperApi);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly n = num;
  protected readonly fmt = dateTime;
  protected readonly money = money;

  protected readonly d = signal<TenantDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly tab = signal<Tab>('overview');
  protected readonly creditOpen = signal(false);
  protected readonly trialOpen = signal(false);
  protected readonly planOpen = signal(false);
  protected readonly statusTarget = signal<TenantStatus | null>(null);

  protected readonly avatar = computed(() => avatarCls(this.d()?.summary.slug ?? ''));
  protected readonly ini = computed(() => initials(this.d()?.summary.businessName));
  protected readonly planCls = computed(() => planBadge(this.d()?.summary.plan ?? ''));
  protected readonly stCls = computed(() => statusBadge(this.d()?.summary.status ?? ''));
  protected readonly series = computed<ChartPoint[]>(() => (this.d()?.ticketsDaily ?? []).map(p => ({
    label: new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value: p.count })));

  protected readonly stats = computed(() => {
    const d = this.d();
    if (!d) return [];
    const u = d.usage;
    const noShowRate = u.completed30d + u.noShows30d > 0 ? Math.round((u.noShows30d / (u.completed30d + u.noShows30d)) * 100) : 0;
    const lowCredits = d.summary.smsCredits < LOW_CREDIT_THRESHOLD && (d.summary.status === 'TRIAL' || d.summary.plan === 'PRO');
    return [
      { label: this.L('Tiketi 30s', 'Tickets 30d'), value: num(u.tickets30d), icon: 'ticket', alert: false },
      { label: this.L('Wamehudumiwa', 'Served'), value: num(u.completed30d), icon: 'check-circle', alert: false },
      { label: this.L('Kutofika', 'No-show'), value: `${noShowRate}%`, icon: 'user-x', alert: false },
      { label: this.L('Kusubiri (wastani)', 'Avg. wait'), value: u.avgWaitMinutes != null ? `${u.avgWaitMinutes} ${this.L('dk', 'min')}` : '—', icon: 'clock', alert: false },
      { label: this.L('Miadi 30s', 'Appointments'), value: num(u.appointments30d), icon: 'calendar', alert: false },
      { label: this.L('Mapato ya ada', 'Fee revenue'), value: money(u.feeRevenue30d), icon: 'banknote', alert: false },
      { label: 'Credit', value: num(d.summary.smsCredits), icon: 'coins', alert: lowCredits }
    ];
  });

  protected readonly tabs = computed(() => {
    const d = this.d();
    return [
      { key: 'overview' as Tab, label: this.L('Muhtasari', 'Overview'), count: null as number | null },
      { key: 'staff' as Tab, label: this.L('Wafanyakazi', 'Staff'), count: d?.staff.length ?? null },
      { key: 'branches' as Tab, label: this.L('Matawi', 'Branches'), count: d?.branches.length ?? null },
      { key: 'payments' as Tab, label: this.L('Malipo', 'Payments'), count: d?.payments.length ?? null },
      { key: 'credits' as Tab, label: 'Credit', count: d?.credits.length ?? null },
      { key: 'activity' as Tab, label: this.L('Kumbukumbu', 'Activity'), count: null }
    ];
  });

  constructor() {
    effect(() => { const id = this.id(); untracked(() => this.load(id)); });
    effect(() => { if (this.api.changed() > 0) untracked(() => this.load(this.id())); });
  }

  private load(id: string): void {
    this.api.tenant(id).subscribe({ next: d => { this.d.set(d); this.notFound.set(false); }, error: () => this.notFound.set(true) });
  }

  protected askStatus(s: TenantStatus): void { this.statusTarget.set(s); }
  protected stLabel(s: string): string { return statusLabel(s, this.L); }
  protected rel(iso?: string | null): string { return iso ? relative(iso, this.L) : this.L('hajawahi', 'never'); }
  protected date(iso?: string | null): string { return iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }
  protected label(e: Parameters<typeof actionLabel>[0]): string { return actionLabel(e, this.L); }
  protected icon(a: string): string { return actionIcon(a); }
  protected kindText(k: string): string { return kindLabel(k, this.L); }
  protected kindCls(k: string): string { return kindBadge(k); }
  protected initialsOf(n: string): string { return initials(n); }
  protected signed(v: number): string { return (v > 0 ? '+' : '−') + num(Math.abs(v)); }
}
