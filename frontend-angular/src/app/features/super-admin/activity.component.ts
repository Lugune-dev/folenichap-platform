import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n.service';
import { IconComponent } from '../../shared/icon.component';
import { SuperApi } from './super-api.service';
import { AuditEntry } from './super.models';
import { actionIcon, actionLabel, relative } from './super-ui';

interface DayGroup { day: string; entries: AuditEntry[]; }

/** Platform-wide audit trail grouped by day, with quick filters. */
@Component({
  selector: 'fc-super-activity',
  imports: [FormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-header">
      <div>
        <p class="eyebrow">{{ L('Ukaguzi', 'Audit') }}</p>
        <h1 class="page-title">{{ L('Kumbukumbu za shughuli', 'Activity log') }}</h1>
        <p class="page-subtitle">{{ L('Nani alifanya nini, na lini — kwa biashara zote.', 'Who did what, and when — across all businesses.') }}</p>
      </div>
      <button class="btn-secondary" (click)="load()"><fc-icon name="refresh" [size]="16" />{{ L('Onyesha upya', 'Refresh') }}</button>
    </div>

    <div class="mb-4 flex flex-wrap items-center gap-2">
      @for (f of filters(); track f.key) {
        <button type="button" class="chip h-8 border px-3 transition" (click)="setFilter(f.key)"
          [class]="filter() === f.key ? 'border-ink bg-ink text-surface' : 'border-ink-200 bg-surface text-ink-600 hover:border-ink-300'">
          <fc-icon [name]="f.icon" [size]="13" />{{ f.label }}</button>
      }
      <div class="relative ml-auto w-full sm:w-64">
        <fc-icon name="search" [size]="15" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
        <input class="input h-9 pl-9 text-sm" [ngModel]="q()" (ngModelChange)="q.set($event)" [placeholder]="L('Tafuta biashara au mtu…', 'Search business or person…')">
      </div>
    </div>

    @if (loading()) {
      <div class="space-y-2">@for (i of [1,2,3,4,5,6]; track i) { <div class="skeleton h-14"></div> }</div>
    } @else if (groups().length === 0) {
      <div class="card flex flex-col items-center gap-2 p-12 text-center text-ink-500"><fc-icon name="activity" [size]="26" />{{ L('Hakuna kumbukumbu', 'No activity') }}</div>
    } @else {
      <div class="space-y-6">
        @for (g of groups(); track g.day) {
          <section>
            <h2 class="mb-2 px-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">{{ g.day }}</h2>
            <ol class="card relative divide-y divide-ink-100">
              @for (e of g.entries; track e.id) {
                <li class="flex gap-4 px-4 py-3 sm:px-5">
                  <span class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" [class]="tone(e.action)"><fc-icon [name]="icon(e.action)" [size]="16" /></span>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-medium text-ink">{{ label(e) }}</p>
                    <p class="mt-0.5 flex flex-wrap items-center gap-x-2 text-2xs text-ink-500">
                      @if (e.tenantId) { <a [routerLink]="['/super/tenants', e.tenantId]" class="font-semibold text-brand-700 hover:underline">{{ e.businessName }}</a><span>·</span> }
                      <span>{{ e.actorName ?? L('Mfumo', 'System') }}</span>
                      @if (reason(e); as r) { <span>·</span><span class="italic">“{{ r }}”</span> }
                    </p>
                  </div>
                  <time class="shrink-0 text-2xs text-ink-400 tabular" [attr.datetime]="e.createdAt" [title]="e.createdAt">{{ time(e.createdAt) }}</time>
                </li>
              }
            </ol>
          </section>
        }
      </div>
    }
  `
})
export class SuperActivityComponent {
  private readonly api = inject(SuperApi);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly entries = signal<AuditEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly filter = signal('');
  protected readonly q = signal('');

  protected readonly filters = computed(() => [
    { key: '', icon: 'activity', label: this.L('Zote', 'All') },
    { key: 'SUPER_', icon: 'shield', label: this.L('Vitendo vya admin', 'Admin actions') },
    { key: 'CREDITS', icon: 'coins', label: 'Credit' },
    { key: 'SUBSCRIPTION', icon: 'wallet', label: this.L('Usajili', 'Subscriptions') },
    { key: 'TENANT_', icon: 'building', label: this.L('Biashara', 'Businesses') },
    { key: 'TRIAL', icon: 'hourglass', label: this.L('Majaribio', 'Trials') }
  ]);

  protected readonly groups = computed<DayGroup[]>(() => {
    const q = this.q().trim().toLowerCase();
    const list = this.entries().filter(e => !q || `${e.businessName ?? ''} ${e.actorName ?? ''} ${e.action}`.toLowerCase().includes(q));
    const map = new Map<string, AuditEntry[]>();
    for (const e of list) {
      const key = new Date(e.createdAt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      (map.get(key) ?? map.set(key, []).get(key)!).push(e);
    }
    return [...map.entries()].map(([day, entries]) => ({ day, entries }));
  });

  constructor() {
    this.load();
    effect(() => { if (this.api.changed() > 0) untracked(() => this.load()); });
  }

  load(): void {
    this.loading.set(true);
    this.api.activity(this.filter() || undefined).subscribe({
      next: e => { this.entries.set(e); this.loading.set(false); },
      error: () => this.loading.set(false)
    });
  }

  protected setFilter(k: string): void { this.filter.set(k); this.load(); }
  protected label(e: AuditEntry): string { return actionLabel(e, this.L); }
  protected icon(a: string): string { return actionIcon(a); }
  protected reason(e: AuditEntry): string | null { const r = e.details?.['reason']; return typeof r === 'string' && r ? r : null; }
  protected time(iso: string): string { return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  protected rel(iso: string): string { return relative(iso, this.L); }

  protected tone(a: string): string {
    if (a.includes('REMOVE') || a.includes('SUSPEND') || a.includes('EXPIRED') || a.includes('PAST_DUE')) return 'bg-rose-50 text-rose-700';
    if (a.includes('CREDITS')) return 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200';
    if (a.includes('PAID') || a.includes('REGISTER')) return 'bg-brand-50 text-brand-700';
    if (a.includes('TRIAL')) return 'bg-sky-50 text-sky-700';
    return 'bg-ink-100 text-ink-600';
  }
}
