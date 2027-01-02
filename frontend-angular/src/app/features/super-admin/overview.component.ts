import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { money } from '../../core/format';
import { AuthService } from '../../core/auth.service';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { CreditDialogComponent } from './credit-dialog.component';
import { AreaChartComponent, BarChartComponent, ChartPoint, DonutComponent, DonutSlice } from './super-charts';
import { SuperApi } from './super-api.service';
import { AttentionItem, CreditTarget, Overview, TenantRow, TenantStatus } from './super.models';
import { StatusDialogComponent, TrialDialogComponent } from './tenant-dialogs.component';
import { actionIcon, actionLabel, avatarCls, compact, initials, num, planBadge, relative, statusBadge, statusLabel } from './super-ui';

@Component({
  selector: 'fc-super-overview',
  imports: [RouterLink, IconComponent, BarChartComponent, AreaChartComponent, DonutComponent, CreditDialogComponent, StatusDialogComponent, TrialDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-header">
      <div>
        <p class="eyebrow">{{ today }}</p>
        <h1 class="page-title">{{ greeting() }}, {{ firstName() }} 👋</h1>
        <p class="page-subtitle">{{ L('Hali ya jukwaa la FoleniChap kwa muhtasari.', 'Here is how the FoleniChap platform is doing.') }}</p>
      </div>
      <div class="flex gap-2">
        <button class="btn-secondary" (click)="load()" [disabled]="loading()"><fc-icon name="refresh" [size]="16" [class.animate-spin]="loading()" />{{ L('Onyesha upya', 'Refresh') }}</button>
        <a routerLink="../tenants" class="btn-primary"><fc-icon name="building" [size]="16" />{{ L('Biashara zote', 'All businesses') }}</a>
      </div>
    </div>

    @if (data(); as d) {
      <!-- KPI cards -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        @for (k of kpis(); track k.label) {
          <div class="card relative overflow-hidden p-5 animate-fade-up">
            <div class="flex items-start justify-between">
              <div>
                <p class="stat-label">{{ k.label }}</p>
                <p class="mt-2 text-[1.75rem] font-bold leading-none tracking-tight tabular">{{ k.value }}</p>
              </div>
              <span class="flex h-11 w-11 items-center justify-center rounded-2xl" [class]="k.tone"><fc-icon [name]="k.icon" [size]="20" /></span>
            </div>
            <p class="mt-3 text-xs text-ink-500">{{ k.sub }}</p>
          </div>
        }
      </div>

      <div class="mt-6 grid gap-6 xl:grid-cols-3">
        <!-- tickets trend -->
        <section class="card xl:col-span-2">
          <div class="card-header">
            <div><h2 class="card-title">{{ L('Tiketi kwenye jukwaa', 'Platform tickets') }}</h2><p class="text-xs text-ink-500">{{ L('Siku 30 zilizopita', 'Last 30 days') }}</p></div>
            <div class="text-right"><p class="text-2xl font-bold tabular">{{ n(ticketsTotal()) }}</p><p class="text-2xs text-ink-500">{{ L('wastani', 'avg') }} {{ n(ticketsAvg()) }}/{{ L('siku', 'day') }}</p></div>
          </div>
          <div class="h-56 px-5 pb-4 pt-5 sm:px-6"><fc-area-chart [points]="ticketsSeries()" ariaLabel="Tickets per day" class="h-44" /></div>
        </section>

        <!-- attention -->
        <section class="card flex flex-col">
          <div class="card-header">
            <h2 class="card-title flex items-center gap-2"><fc-icon name="bell" [size]="18" class="text-accent-600" />{{ L('Inahitaji hatua', 'Needs attention') }}</h2>
            <span class="rounded-full bg-ink-100 px-2 py-0.5 text-xs font-semibold tabular">{{ d.attention.length }}</span>
          </div>
          @if (d.attention.length === 0) {
            <div class="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <span class="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><fc-icon name="check" [size]="22" /></span>
              <p class="text-sm font-medium">{{ L('Kila kitu kiko sawa', 'All clear') }}</p>
              <p class="text-xs text-ink-500">{{ L('Hakuna biashara inayohitaji hatua sasa.', 'No business needs action right now.') }}</p>
            </div>
          } @else {
            <ul class="max-h-[19rem] divide-y divide-ink-100 overflow-y-auto">
              @for (a of d.attention; track a.type + a.tenantId) {
                <li class="flex items-center gap-3 px-5 py-3">
                  <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" [class]="attn(a).tone"><fc-icon [name]="attn(a).icon" [size]="17" /></span>
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['../tenants', a.tenantId]" class="block truncate text-sm font-semibold hover:underline">{{ a.businessName }}</a>
                    <p class="truncate text-2xs text-ink-500">{{ attn(a).text }}</p>
                  </div>
                  <button class="btn-subtle btn-sm shrink-0" (click)="act(a)">{{ attn(a).cta }}</button>
                </li>
              }
            </ul>
          }
        </section>
      </div>

      <div class="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <section class="card">
          <div class="card-header"><div><h2 class="card-title">{{ L('Usajili mpya', 'New businesses') }}</h2><p class="text-xs text-ink-500">{{ L('Miezi 12', '12 months') }}</p></div>
            <p class="text-xl font-bold tabular">{{ n(signupsTotal()) }}</p></div>
          <div class="px-5 pb-4 pt-7"><fc-bar-chart [points]="signupSeries()" ariaLabel="Sign-ups per month" class="h-56" /></div>
        </section>
        <section class="card">
          <div class="card-header"><div><h2 class="card-title">{{ L('Mapato ya usajili', 'Subscription revenue') }}</h2><p class="text-xs text-ink-500">{{ L('Miezi 12 (TZS)', '12 months (TZS)') }}</p></div>
            <p class="text-xl font-bold tabular">{{ compactMoney(revenueTotal()) }}</p></div>
          <div class="px-5 pb-4 pt-7"><fc-bar-chart [points]="revenueSeries()" [format]="compactFmt" ariaLabel="Revenue per month" class="h-56" /></div>
        </section>
        <section class="card lg:col-span-2 xl:col-span-1">
          <div class="card-header"><h2 class="card-title">{{ L('Mchanganyiko wa mipango', 'Plan mix') }}</h2></div>
          <div class="p-5 sm:p-6"><fc-donut [slices]="planSlices()" [totalLabel]="L('zinazotumika', 'live')" ariaLabel="Plan mix" /></div>
          <div class="divider"></div>
          <div class="space-y-2.5 p-5 sm:px-6">
            @for (s of statusRows(); track s.key) {
              <div class="flex items-center gap-3 text-sm">
                <span class="w-32 shrink-0" ><span [class]="s.cls"><span class="dot"></span>{{ s.label }}</span></span>
                <div class="h-2 flex-1 overflow-hidden rounded-full bg-ink-100"><div class="h-full rounded-full bg-ink-400" [style.width.%]="s.pct"></div></div>
                <span class="w-8 text-right font-semibold tabular">{{ s.count }}</span>
              </div>
            }
          </div>
        </section>
      </div>

      <div class="mt-6 grid gap-6 xl:grid-cols-3">
        <!-- top businesses -->
        <section class="card self-start xl:col-span-2">
          <div class="card-header"><h2 class="card-title">{{ L('Biashara zinazoongoza', 'Top businesses') }}</h2><span class="text-xs text-ink-500">{{ L('kwa tiketi, siku 30', 'by tickets, 30 days') }}</span></div>
          @if (d.topTenants.length === 0) { <p class="p-6 text-sm text-ink-500">{{ L('Bado hakuna tiketi.', 'No tickets yet.') }}</p> }
          <ul class="divide-y divide-ink-100">
            @for (t of d.topTenants; track t.id; let i = $index) {
              <li class="flex items-center gap-4 px-5 py-3 sm:px-6">
                <span class="w-5 text-sm font-bold text-ink-400 tabular">{{ i + 1 }}</span>
                <span class="flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold text-white" [class]="avatar(t.slug)">{{ ini(t.businessName) }}</span>
                <div class="min-w-0 flex-1">
                  <a [routerLink]="['../tenants', t.id]" class="block truncate text-sm font-semibold hover:underline">{{ t.businessName }}</a>
                  <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100"><div class="h-full rounded-full bg-brand-500" [style.width.%]="topPct(t.tickets30d)"></div></div>
                </div>
                <span [class]="planCls(t.plan)">{{ t.plan }}</span>
                <div class="w-20 text-right"><p class="text-sm font-bold tabular">{{ n(t.tickets30d) }}</p><p class="text-2xs text-ink-500">{{ completion(t) }}% {{ L('wamehudumiwa', 'served') }}</p></div>
              </li>
            }
          </ul>
        </section>

        <!-- health + activity -->
        <div class="space-y-6">
          <section class="card">
            <div class="card-header"><h2 class="card-title">{{ L('Afya ya mfumo', 'System health') }}</h2>
              <span [class]="healthy() ? 'badge-success' : 'badge-warning'"><span class="dot"></span>{{ healthy() ? L('Sawa', 'Healthy') : L('Angalia', 'Check') }}</span></div>
            <dl class="divide-y divide-ink-100 text-sm">
              <div class="flex items-center justify-between px-5 py-2.5"><dt class="flex items-center gap-2 text-ink-500"><fc-icon name="wallet" [size]="15" />Gateway</dt><dd class="font-semibold">{{ d.metrics.paymentGateway }}</dd></div>
              <div class="flex items-center justify-between px-5 py-2.5"><dt class="flex items-center gap-2 text-ink-500"><fc-icon name="clock" [size]="15" />{{ L('Webhook ya mwisho', 'Last webhook') }}</dt><dd class="font-medium">{{ rel(d.metrics.lastWebhookAt) }}</dd></div>
              <div class="flex items-center justify-between px-5 py-2.5"><dt class="flex items-center gap-2 text-ink-500"><fc-icon name="card" [size]="15" />{{ L('Malipo yaliyoshindwa (saa 24)', 'Failed payments (24 h)') }}</dt>
                <dd class="font-semibold tabular" [class.text-rose-700]="failRate() > 30">{{ d.metrics.paymentsFailed24h }}/{{ d.metrics.payments24h }}</dd></div>
              <div class="flex items-center justify-between px-5 py-2.5"><dt class="flex items-center gap-2 text-ink-500"><fc-icon name="wifi" [size]="15" />{{ L('Skrini/simu zilizounganishwa', 'Live connections') }}</dt><dd class="font-semibold tabular">{{ d.metrics.liveConnections }}</dd></div>
            </dl>
          </section>
          <section class="card">
            <div class="card-header"><h2 class="card-title">{{ L('Shughuli za hivi karibuni', 'Recent activity') }}</h2><a routerLink="../activity" class="text-xs font-semibold text-brand-700 hover:underline">{{ L('Zote', 'View all') }}</a></div>
            <ul class="space-y-0.5 p-2">
              @for (e of d.recentActivity; track e.id) {
                <li class="flex gap-3 rounded-xl px-3 py-2">
                  <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-600"><fc-icon [name]="icon(e.action)" [size]="14" /></span>
                  <div class="min-w-0"><p class="truncate text-sm">{{ label(e) }}</p><p class="truncate text-2xs text-ink-500">{{ e.businessName ?? '—' }} · {{ rel(e.createdAt) }}</p></div>
                </li>
              } @empty { <li class="px-3 py-4 text-sm text-ink-500">—</li> }
            </ul>
          </section>
        </div>
      </div>
    } @else {
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">@for (i of [1,2,3,4]; track i) { <div class="skeleton h-32"></div> }</div>
      <div class="mt-6 grid gap-6 xl:grid-cols-3"><div class="skeleton h-72 xl:col-span-2"></div><div class="skeleton h-72"></div></div>
    }

    @if (creditFor(); as c) { <fc-credit-dialog [target]="c" (closed)="creditFor.set(null)" /> }
    @if (statusFor(); as s) { <fc-status-dialog [tenant]="s.tenant" [target]="s.target" (closed)="statusFor.set(null)" /> }
    @if (trialFor(); as t) { <fc-trial-dialog [tenant]="t" (closed)="trialFor.set(null)" /> }
  `
})
export class SuperOverviewComponent {
  private readonly api = inject(SuperApi);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly n = num;
  protected readonly data = signal<Overview | null>(null);
  protected readonly loading = signal(false);
  private tenantsById = new Map<string, TenantRow>();

  protected readonly creditFor = signal<CreditTarget | null>(null);
  protected readonly statusFor = signal<{ tenant: TenantRow; target: TenantStatus } | null>(null);
  protected readonly trialFor = signal<TenantRow | null>(null);

  protected readonly today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  protected readonly firstName = computed(() => (this.auth.user()?.fullName ?? '').split(/\s+/)[0]);
  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? this.L('Habari za asubuhi', 'Good morning') : h < 17 ? this.L('Habari za mchana', 'Good afternoon') : this.L('Habari za jioni', 'Good evening');
  });
  protected readonly compactFmt = (v: number) => compact(v);

  protected readonly kpis = computed(() => {
    const d = this.data();
    if (!d) return [];
    const m = d.metrics;
    return [
      { label: this.L('Mapato ya kila mwezi (MRR)', 'Monthly recurring revenue'), value: money(m.mrr), icon: 'trending-up',
        tone: 'bg-brand-50 text-brand-700', sub: this.L(`Imekusanywa siku 30: ${money(m.collectedLast30d)}`, `Collected in 30 days: ${money(m.collectedLast30d)}`) },
      { label: this.L('Biashara zinazolipa', 'Paying businesses'), value: num(m.activeTenants), icon: 'building',
        tone: 'bg-sky-50 text-sky-700', sub: this.L(`${m.trialTenants} kwenye majaribio · ${m.totalTenants} jumla`, `${m.trialTenants} on trial · ${m.totalTenants} total`) },
      { label: this.L('Tiketi leo', 'Tickets today'), value: num(m.ticketsToday), icon: 'ticket',
        tone: 'bg-accent-50 text-accent-700', sub: this.L(`${num(m.ticketsLast30d)} katika siku 30`, `${num(m.ticketsLast30d)} in the last 30 days`) },
      { label: this.L('Salio la credit (jumla)', 'Credit balance (all)'), value: num(d.credits.totalBalance), icon: 'coins',
        tone: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200',
        sub: this.L(`${num(d.credits.used30d)} zimetumika siku 30 · ${d.credits.lowBalanceTenants} chini`, `${num(d.credits.used30d)} used in 30 days · ${d.credits.lowBalanceTenants} low`) }
    ];
  });

  protected readonly ticketsSeries = computed<ChartPoint[]>(() => (this.data()?.ticketsDaily ?? []).map(p => ({
    label: new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value: p.count })));
  protected readonly ticketsTotal = computed(() => (this.data()?.ticketsDaily ?? []).reduce((a, p) => a + p.count, 0));
  protected readonly ticketsAvg = computed(() => Math.round(this.ticketsTotal() / Math.max(1, this.data()?.ticketsDaily.length ?? 1)));
  protected readonly signupSeries = computed<ChartPoint[]>(() => (this.data()?.signups ?? []).map((p, i, arr) => ({
    label: monthLabel(p.month), value: p.count, highlight: i === arr.length - 1 })));
  protected readonly signupsTotal = computed(() => (this.data()?.signups ?? []).reduce((a, p) => a + p.count, 0));
  protected readonly revenueSeries = computed<ChartPoint[]>(() => (this.data()?.revenue ?? []).map((p, i, arr) => ({
    label: monthLabel(p.month), value: Number(p.amount ?? 0), highlight: i === arr.length - 1, title: `${monthLabel(p.month)}: ${money(p.amount)}` })));
  protected readonly revenueTotal = computed(() => (this.data()?.revenue ?? []).reduce((a, p) => a + Number(p.amount ?? 0), 0));

  protected readonly planSlices = computed<DonutSlice[]>(() => {
    const colors: Record<string, string> = { PRO: '#0f6549', STARTER: '#45b48b', TRIAL: '#38bdf8' };
    return (this.data()?.planMix ?? []).map(s => ({ key: s.key, value: s.count, color: colors[s.key] ?? '#94a3b8',
      label: s.key === 'TRIAL' ? this.L('Majaribio', 'Trial') : s.key === 'PRO' ? 'Pro' : 'Starter' }));
  });
  protected readonly statusRows = computed(() => {
    const mix = this.data()?.statusMix ?? [];
    const max = Math.max(1, ...mix.map(s => s.count));
    return mix.map(s => ({ key: s.key, count: s.count, pct: (s.count / max) * 100, label: statusLabel(s.key, this.L), cls: statusBadge(s.key) }));
  });
  private readonly topMax = computed(() => Math.max(1, ...(this.data()?.topTenants ?? []).map(t => t.tickets30d)));
  protected readonly failRate = computed(() => {
    const m = this.data()?.metrics;
    return m && m.payments24h > 0 ? (m.paymentsFailed24h / m.payments24h) * 100 : 0;
  });
  protected readonly healthy = computed(() => this.failRate() <= 30);

  constructor() {
    this.load();
    // refresh after any write made from a dialog elsewhere
    effect(() => { if (this.api.changed() > 0) untracked(() => this.load()); });
  }

  load(): void {
    this.loading.set(true);
    this.api.overview().subscribe({ next: d => { this.data.set(d); this.loading.set(false); }, error: () => this.loading.set(false) });
    this.api.tenants().subscribe(list => (this.tenantsById = new Map(list.map(t => [t.id, t]))));
  }

  protected attn(a: AttentionItem): { icon: string; tone: string; text: string; cta: string } {
    switch (a.type) {
      case 'PENDING_APPROVAL': return { icon: 'sparkles', tone: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200',
        text: this.L(`Imejisajili ${this.rel(a.at)} — inasubiri idhini`, `Registered ${this.rel(a.at)} — awaiting approval`), cta: this.L('Idhinisha', 'Approve') };
      case 'PAST_DUE': return { icon: 'alert', tone: 'bg-accent-50 text-accent-700',
        text: this.L('Usajili haujalipwa', 'Subscription unpaid'), cta: this.L('Fungua', 'Open') };
      case 'TRIAL_ENDING': return { icon: 'hourglass', tone: 'bg-sky-50 text-sky-700',
        text: this.L(`Majaribio yanaisha ${this.rel(a.at)}`, `Trial ends ${this.rel(a.at)}`), cta: this.L('Ongeza muda', 'Extend') };
      default: return { icon: 'coins', tone: 'bg-rose-50 text-rose-700',
        text: this.L(`Credit ${a.detail} tu zimebaki`, `Only ${a.detail} credits left`), cta: this.L('Ongeza credit', 'Top up') };
    }
  }

  protected act(a: AttentionItem): void {
    const t = this.tenantsById.get(a.tenantId);
    if (!t) return;
    if (a.type === 'PENDING_APPROVAL') this.statusFor.set({ tenant: t, target: 'TRIAL' });
    else if (a.type === 'TRIAL_ENDING') this.trialFor.set(t);
    else if (a.type === 'LOW_CREDITS') this.creditFor.set(t);
    else this.statusFor.set({ tenant: t, target: 'ACTIVE' });
  }

  protected rel(iso?: string | null): string { return relative(iso, this.L); }
  protected label(e: Parameters<typeof actionLabel>[0]): string { return actionLabel(e, this.L); }
  protected icon(a: string): string { return actionIcon(a); }
  protected avatar(seed: string): string { return avatarCls(seed); }
  protected ini(name: string): string { return initials(name); }
  protected planCls(p: string): string { return planBadge(p); }
  protected topPct(v: number): number { return (v / this.topMax()) * 100; }
  protected completion(t: { tickets30d: number; completed30d: number }): number { return Math.round((t.completed30d / Math.max(1, t.tickets30d)) * 100); }
  protected compactMoney(v: number): string { return 'TZS ' + compact(v); }
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short' });
}
