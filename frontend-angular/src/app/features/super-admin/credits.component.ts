import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { dateTime } from '../../core/format';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { CreditDialogComponent } from './credit-dialog.component';
import { BarChartComponent, ChartPoint } from './super-charts';
import { SuperApi } from './super-api.service';
import { CreditKind, CreditTarget, CreditsCentre, TenantRow } from './super.models';
import { LOW_CREDIT_THRESHOLD, avatarCls, initials, kindBadge, kindLabel, num, planBadge, statusBadge, statusLabel } from './super-ui';

@Component({
  selector: 'fc-super-credits',
  imports: [FormsModule, RouterLink, IconComponent, BarChartComponent, CreditDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-header">
      <div>
        <p class="eyebrow">{{ L('Credit za ujumbe', 'Message credits') }}</p>
        <h1 class="page-title">{{ L('Kituo cha credit', 'Credit centre') }}</h1>
        <p class="page-subtitle">{{ L('Salio, matumizi na historia ya kila badiliko la credit kwenye jukwaa.', 'Balances, usage and the history of every credit change on the platform.') }}</p>
      </div>
      <div class="relative w-full sm:w-80">
        <fc-icon name="search" [size]="16" class="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-ink-400" />
        <input class="input pl-9" [ngModel]="pickQuery()" (ngModelChange)="pickQuery.set($event)" (focus)="pickerOpen.set(true)" (blur)="closePickerSoon()"
          [placeholder]="L('Ongeza credit kwa biashara…', 'Top up a business…')" aria-label="Find business">
        @if (pickerOpen() && pickResults().length) {
          <ul class="absolute left-0 right-0 top-12 z-40 max-h-72 overflow-y-auto rounded-2xl border border-ink-200 bg-surface p-1.5 shadow-lift animate-fade-up">
            @for (t of pickResults(); track t.id) {
              <li><button type="button" class="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink-100" (mousedown)="openFor(t)">
                <span class="flex h-8 w-8 items-center justify-center rounded-lg text-2xs font-bold text-white" [class]="avatar(t.slug)">{{ ini(t.businessName) }}</span>
                <span class="min-w-0 flex-1"><span class="block truncate text-sm font-semibold">{{ t.businessName }}</span><span class="block text-2xs text-ink-500">{{ t.plan }} · {{ n(t.smsCredits) }} credit</span></span>
                <fc-icon name="plus" [size]="15" class="text-brand-700" />
              </button></li>
            }
          </ul>
        }
      </div>
    </div>

    @if (data(); as d) {
      <!-- stats -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card relative overflow-hidden bg-night-900 p-5 text-white dark:bg-night-900">
          <div class="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-brand-500/20"></div>
          <p class="text-xs font-medium text-night-300">{{ L('Salio la jukwaa lote', 'Platform balance') }}</p>
          <p class="mt-2 text-3xl font-bold tabular">{{ n(d.stats.totalBalance) }}</p>
          <p class="mt-3 text-xs text-night-300">{{ L('credit kwa biashara zote', 'credits across all businesses') }}</p>
        </div>
        <div class="stat">
          <div class="flex items-center justify-between"><p class="stat-label">{{ L('Zimetolewa (siku 30)', 'Issued (30 days)') }}</p><fc-icon name="trending-up" [size]="18" class="text-brand-600" /></div>
          <p class="stat-value">+{{ n(d.stats.issued30d) }}</p>
          <p class="mt-2 text-xs text-ink-500">{{ L('zimeondolewa', 'removed') }}: {{ n(d.stats.removed30d) }}</p>
        </div>
        <div class="stat">
          <div class="flex items-center justify-between"><p class="stat-label">{{ L('Zimetumika (siku 30)', 'Used (30 days)') }}</p><fc-icon name="message" [size]="18" class="text-sky-600" /></div>
          <p class="stat-value">{{ n(d.stats.used30d) }}</p>
          <p class="mt-2 text-xs text-ink-500">{{ L('ujumbe uliotumwa', 'messages delivered') }} · {{ n(dailyAvg()) }}/{{ L('siku', 'day') }}</p>
        </div>
        <div class="stat" [class.ring-2]="d.stats.lowBalanceTenants > 0" [class.ring-rose-200]="d.stats.lowBalanceTenants > 0">
          <div class="flex items-center justify-between"><p class="stat-label">{{ L('Salio la chini', 'Low balance') }}</p><fc-icon name="alert" [size]="18" class="text-rose-600" /></div>
          <p class="stat-value" [class.text-rose-700]="d.stats.lowBalanceTenants > 0">{{ d.stats.lowBalanceTenants }}</p>
          <p class="mt-2 text-xs text-ink-500">{{ L('biashara chini ya credit', 'businesses under') }} {{ low }}</p>
        </div>
      </div>

      <div class="mt-6 grid gap-6 xl:grid-cols-5">
        <section class="card xl:col-span-3">
          <div class="card-header"><div><h2 class="card-title">{{ L('Matumizi ya kila siku', 'Daily usage') }}</h2><p class="text-xs text-ink-500">{{ L('Ujumbe uliotumwa, siku 30', 'Messages delivered, 30 days') }}</p></div></div>
          <div class="px-5 pb-4 pt-7"><fc-bar-chart [points]="usageSeries()" class="h-56" ariaLabel="Messages per day" /></div>
        </section>

        <section class="card xl:col-span-2">
          <div class="card-header"><h2 class="card-title">{{ L('Zinazokaribia kuisha', 'Running low') }}</h2></div>
          <ul class="divide-y divide-ink-100">
            @for (t of d.lowBalance; track t.id) {
              <li class="flex items-center gap-3 px-5 py-3">
                <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white" [class]="avatar(t.slug)">{{ ini(t.businessName) }}</span>
                <div class="min-w-0 flex-1">
                  <a [routerLink]="['/super/tenants', t.id]" class="block truncate text-sm font-semibold hover:underline">{{ t.businessName }}</a>
                  <p class="text-2xs text-ink-500">{{ t.daysLeft != null ? L('takriban siku ' + t.daysLeft + ' zimebaki', 'about ' + t.daysLeft + ' days left') : L('hakuna matumizi ya hivi karibuni', 'no recent usage') }}</p>
                </div>
                <span class="text-right text-sm font-bold tabular" [class.text-rose-700]="t.credits < low">{{ n(t.credits) }}</span>
                <button class="btn-subtle btn-sm" (click)="openFor(t)"><fc-icon name="plus" [size]="14" />{{ L('Ongeza', 'Top up') }}</button>
              </li>
            } @empty { <li class="p-6 text-center text-sm text-ink-500">—</li> }
          </ul>
        </section>
      </div>

      <!-- ledger -->
      <section class="card mt-6 overflow-hidden">
        <div class="card-header flex-wrap">
          <div><h2 class="card-title">{{ L('Historia ya mabadiliko', 'Change history') }}</h2><p class="text-xs text-ink-500">{{ L('Kila badiliko la credit na aliyelifanya', 'Every credit change and who made it') }}</p></div>
          <div class="flex flex-wrap gap-1">
            @for (k of kindFilters(); track k.key) {
              <button type="button" class="chip border transition" (click)="setKind(k.key)"
                [class]="kind() === k.key ? 'border-ink bg-ink text-surface' : 'border-ink-200 text-ink-600 hover:border-ink-300'">{{ k.label }}</button>
            }
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full">
            <thead><tr><th class="table-th">{{ L('Tarehe', 'Date') }}</th><th class="table-th">{{ L('Biashara', 'Business') }}</th><th class="table-th">{{ L('Aina', 'Type') }}</th>
              <th class="table-th">{{ L('Sababu', 'Reason') }}</th><th class="table-th">{{ L('Na', 'By') }}</th><th class="table-th text-right">{{ L('Badiliko', 'Change') }}</th><th class="table-th text-right">{{ L('Salio', 'Balance') }}</th></tr></thead>
            <tbody>
              @for (c of d.transactions; track c.id) {
                <tr class="hover:bg-ink-50/60">
                  <td class="table-td whitespace-nowrap text-xs tabular">{{ fmt(c.createdAt) }}</td>
                  <td class="table-td"><a [routerLink]="['/super/tenants', c.tenantId]" class="font-semibold hover:underline">{{ c.businessName }}</a></td>
                  <td class="table-td"><span [class]="kindCls(c.kind)">{{ kindText(c.kind) }}</span></td>
                  <td class="table-td max-w-xs"><p class="truncate">{{ c.reason }}</p>@if (c.reference) { <p class="font-mono text-2xs text-ink-500">{{ c.reference }}</p> }</td>
                  <td class="table-td text-xs">{{ c.createdBy ?? L('Mfumo', 'System') }}</td>
                  <td class="table-td text-right font-bold tabular" [class.text-brand-700]="c.delta > 0" [class.text-rose-700]="c.delta < 0">{{ signed(c.delta) }}</td>
                  <td class="table-td text-right tabular">{{ n(c.balanceAfter) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="table-td"><div class="flex flex-col items-center gap-2 py-8 text-center text-ink-500"><fc-icon name="coins" [size]="24" />{{ L('Bado hakuna mabadiliko', 'No changes yet') }}</div></td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else {
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">@for (i of [1,2,3,4]; track i) { <div class="skeleton h-32"></div> }</div>
      <div class="skeleton mt-6 h-72"></div>
    }

    @if (target(); as t) { <fc-credit-dialog [target]="t" (closed)="target.set(null)" /> }
  `
})
export class SuperCreditsComponent {
  private readonly api = inject(SuperApi);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly n = num;
  protected readonly fmt = dateTime;
  protected readonly low = LOW_CREDIT_THRESHOLD;

  protected readonly data = signal<CreditsCentre | null>(null);
  protected readonly kind = signal<'' | CreditKind>('');
  protected readonly target = signal<CreditTarget | null>(null);
  private readonly tenants = signal<TenantRow[]>([]);
  protected readonly pickQuery = signal('');
  protected readonly pickerOpen = signal(false);

  protected readonly pickResults = computed(() => {
    const q = this.pickQuery().trim().toLowerCase();
    const list = this.tenants();
    return (q ? list.filter(t => `${t.businessName} ${t.slug} ${t.phone}`.toLowerCase().includes(q)) : list).slice(0, 8);
  });
  protected readonly usageSeries = computed<ChartPoint[]>(() => (this.data()?.usageDaily ?? []).map((p, i, arr) => ({
    label: new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value: p.count, highlight: i === arr.length - 1 })));
  protected readonly dailyAvg = computed(() => Math.round((this.data()?.stats.used30d ?? 0) / 30));
  protected readonly kindFilters = computed(() => [
    { key: '' as const, label: this.L('Zote', 'All') },
    ...(['PURCHASE', 'BONUS', 'REFUND', 'PLAN_RENEWAL', 'CORRECTION', 'DEDUCTION'] as CreditKind[]).map(k => ({ key: k, label: kindLabel(k, this.L) }))
  ]);

  constructor() {
    this.load();
    this.api.tenants().subscribe(t => this.tenants.set(t));
    effect(() => { if (this.api.changed() > 0) untracked(() => { this.load(); this.api.tenants().subscribe(t => this.tenants.set(t)); }); });
  }

  load(): void { this.api.credits(this.kind() || undefined).subscribe(d => this.data.set(d)); }

  protected setKind(k: '' | CreditKind): void { this.kind.set(k); this.load(); }

  /** Opens the credit dialog; looks up the full row so the dialog can show 30-day usage. */
  protected openFor(t: { id: string }): void {
    const row = this.tenants().find(x => x.id === t.id);
    if (row) this.target.set(row);
    this.pickerOpen.set(false);
    this.pickQuery.set('');
  }

  protected closePickerSoon(): void { setTimeout(() => this.pickerOpen.set(false), 150); }
  protected avatar(seed: string): string { return avatarCls(seed); }
  protected ini(name: string): string { return initials(name); }
  protected kindText(k: string): string { return kindLabel(k, this.L); }
  protected kindCls(k: string): string { return kindBadge(k); }
  protected planCls(p: string): string { return planBadge(p); }
  protected stCls(s: string): string { return statusBadge(s); }
  protected stLabel(s: string): string { return statusLabel(s, this.L); }
  protected signed(v: number): string { return (v > 0 ? '+' : '−') + num(Math.abs(v)); }
}
