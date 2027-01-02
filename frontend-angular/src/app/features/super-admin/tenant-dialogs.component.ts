import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toProblem } from '../../core/api';
import { dateTime } from '../../core/format';
import { I18nService } from '../../core/i18n.service';
import { planPrice } from '../../core/plans';
import { ToastService } from '../../core/toast.service';
import { DialogComponent } from '../../shared/dialog.component';
import { IconComponent } from '../../shared/icon.component';
import { SuperApi } from './super-api.service';
import { TenantPlan, TenantRow, TenantStatus } from './super.models';
import { statusLabel } from './super-ui';

type Tenantish = Pick<TenantRow, 'id' | 'businessName' | 'status' | 'plan' | 'trialEndsAt'>;

/** Approve / activate / suspend / reactivate, with an optional reason saved in the audit log. */
@Component({
  selector: 'fc-status-dialog',
  imports: [FormsModule, DialogComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fc-dialog [title]="copy().title" [subtitle]="tenant().businessName" [icon]="copy().icon" [tone]="copy().tone" size="sm"
      [dismissible]="!busy()" (closed)="closed.emit()">
      <p class="text-sm text-ink-600">{{ copy().body }}</p>
      <div class="mt-4 flex items-center gap-3 rounded-xl bg-ink-50 p-3 text-sm">
        <span class="font-medium">{{ statusText(tenant().status) }}</span>
        <fc-icon name="arrow-right" [size]="14" class="text-ink-400" />
        <span class="font-semibold">{{ statusText(target()) }}</span>
      </div>
      <label class="label mt-4" for="st-reason">{{ L('Sababu (hiari)', 'Reason (optional)') }}</label>
      <textarea id="st-reason" class="input min-h-[5rem]" maxlength="300" [(ngModel)]="reason"
        [placeholder]="target() === 'SUSPENDED' ? L('Mfano: Hajalipa kwa miezi 2', 'e.g. Unpaid for 2 months') : ''"></textarea>
      @if (target() === 'SUSPENDED') {
        <div class="alert-warning mt-4"><fc-icon name="alert" [size]="18" />
          {{ L('Wateja hawataweza kuchukua namba, na wafanyakazi wataondolewa kwenye mfumo mara moja.', 'Customers can no longer take tickets, and staff are signed out immediately.') }}</div>
      }
      @if (error()) { <div class="alert-danger mt-4"><fc-icon name="alert" [size]="18" />{{ error() }}</div> }
      <div dialog-footer class="contents">
        <button type="button" class="btn-ghost" (click)="closed.emit()" [disabled]="busy()">{{ L('Ghairi', 'Cancel') }}</button>
        <button type="button" [class]="target() === 'SUSPENDED' ? 'btn-danger' : 'btn-primary'" [disabled]="busy()" (click)="submit()">
          @if (busy()) { <span class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span> }
          {{ copy().action }}
        </button>
      </div>
    </fc-dialog>
  `
})
export class StatusDialogComponent {
  readonly tenant = input.required<Tenantish>();
  readonly target = input.required<TenantStatus>();
  readonly closed = output<void>();
  readonly done = output<void>();

  private readonly api = inject(SuperApi);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected reason = '';

  protected statusText(s: string): string { return statusLabel(s, this.L); }

  protected readonly copy = computed(() => {
    const from = this.tenant().status;
    switch (this.target()) {
      case 'TRIAL': return { icon: 'check-circle', tone: 'brand' as const,
        title: from === 'PENDING_APPROVAL' ? this.L('Idhinisha biashara', 'Approve business') : this.L('Rudisha kwenye majaribio', 'Back to trial'),
        body: this.L('Biashara itaanza majaribio ya siku 14 na kupata huduma zote za Pro.', 'The business starts a 14-day trial with all Pro features.'),
        action: from === 'PENDING_APPROVAL' ? this.L('Idhinisha', 'Approve') : this.L('Anzisha majaribio', 'Start trial') };
      case 'ACTIVE': return { icon: 'zap', tone: 'brand' as const,
        title: this.L('Washa usajili', 'Activate subscription'),
        body: this.L('Biashara itawekwa kama imelipia kwa siku 30 zijazo (kama haina kipindi kilichopo).', 'The business is marked as paid for the next 30 days (if no period is running).'),
        action: this.L('Washa', 'Activate') };
      case 'SUSPENDED': return { icon: 'power', tone: 'danger' as const,
        title: this.L('Simamisha biashara', 'Suspend business'),
        body: this.L('Biashara haitaweza kutumia foleni hadi utakapoiwasha tena.', 'The business cannot run queues until you reactivate it.'),
        action: this.L('Simamisha', 'Suspend') };
      default: return { icon: 'shield', tone: 'warning' as const, title: this.L('Badili hali', 'Change status'),
        body: '', action: this.L('Hifadhi', 'Save') };
    }
  });

  protected submit(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.setStatus(this.tenant().id, this.target(), this.reason.trim()).subscribe({
      next: () => { this.busy.set(false); this.toast.success(this.L('Imehifadhiwa', 'Saved')); this.done.emit(); this.closed.emit(); },
      error: err => { this.busy.set(false); const p = toProblem(err); this.error.set(this.i18n.error(p.code, p.detail)); }
    });
  }
}

/** Extend a trial with quick presets. */
@Component({
  selector: 'fc-trial-dialog',
  imports: [FormsModule, DialogComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fc-dialog [title]="L('Ongeza muda wa majaribio', 'Extend trial')" [subtitle]="tenant().businessName" icon="hourglass" tone="info" size="sm"
      [dismissible]="!busy()" (closed)="closed.emit()">
      <p class="label">{{ L('Siku za kuongeza', 'Days to add') }}</p>
      <div class="grid grid-cols-4 gap-2">
        @for (d of presets; track d) {
          <button type="button" class="option justify-center p-3 text-sm font-semibold" [class.selected]="days() === d" (click)="days.set(d)">+{{ d }}</button>
        }
      </div>
      <label class="label mt-4" for="tr-days">{{ L('Au weka idadi', 'Or enter a number') }}</label>
      <input id="tr-days" class="input" type="number" min="1" max="365" [ngModel]="days()" (ngModelChange)="setDays($event)">
      <div class="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-ink-50 p-3 text-sm">
        <div><p class="text-2xs uppercase tracking-wide text-ink-500">{{ L('Inaisha sasa', 'Ends now') }}</p><p class="font-semibold">{{ fmt(tenant().trialEndsAt) }}</p></div>
        <div><p class="text-2xs uppercase tracking-wide text-ink-500">{{ L('Itaisha', 'Will end') }}</p><p class="font-semibold text-brand-700">{{ fmt(newEnd()) }}</p></div>
      </div>
      @if (tenant().status === 'SUSPENDED' || tenant().status === 'PENDING_APPROVAL') {
        <p class="hint">{{ L('Biashara itarudishwa kwenye hali ya majaribio.', 'The business will be moved back to trial.') }}</p>
      }
      @if (error()) { <div class="alert-danger mt-4"><fc-icon name="alert" [size]="18" />{{ error() }}</div> }
      <div dialog-footer class="contents">
        <button type="button" class="btn-ghost" (click)="closed.emit()" [disabled]="busy()">{{ L('Ghairi', 'Cancel') }}</button>
        <button type="button" class="btn-primary" [disabled]="busy() || days() < 1" (click)="submit()">
          @if (busy()) { <span class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span> }
          {{ L('Ongeza siku ' + days(), 'Add ' + days() + ' days') }}
        </button>
      </div>
    </fc-dialog>
  `
})
export class TrialDialogComponent {
  readonly tenant = input.required<Tenantish>();
  readonly closed = output<void>();
  readonly done = output<void>();

  private readonly api = inject(SuperApi);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly fmt = dateTime;
  protected readonly presets = [7, 14, 30, 60];
  protected readonly days = signal(7);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly newEnd = computed(() => {
    const cur = new Date(this.tenant().trialEndsAt).getTime();
    const base = Math.max(cur, Date.now());
    return new Date(base + this.days() * 86_400_000).toISOString();
  });

  protected setDays(v: unknown): void {
    const n = Math.floor(Number(v));
    this.days.set(Number.isFinite(n) ? Math.max(0, Math.min(365, n)) : 0);
  }

  protected submit(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.extendTrial(this.tenant().id, this.days()).subscribe({
      next: () => { this.busy.set(false); this.toast.success(this.L('Majaribio yameongezwa', 'Trial extended')); this.done.emit(); this.closed.emit(); },
      error: err => { this.busy.set(false); const p = toProblem(err); this.error.set(this.i18n.error(p.code, p.detail)); }
    });
  }
}

/** Switch a business between Starter and Pro. */
@Component({
  selector: 'fc-plan-dialog',
  imports: [DialogComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fc-dialog [title]="L('Badili mpango', 'Change plan')" [subtitle]="tenant().businessName" icon="crown" tone="violet"
      [dismissible]="!busy()" (closed)="closed.emit()">
      <div class="grid gap-3 sm:grid-cols-2">
        @for (p of plans; track p.id) {
          <button type="button" class="option flex-col items-start gap-2 p-4" [class.selected]="plan() === p.id" (click)="plan.set(p.id)">
            <span class="flex w-full items-center justify-between">
              <span class="text-base font-bold">{{ p.id === 'PRO' ? 'Pro' : 'Starter' }}</span>
              @if (tenant().plan === p.id) { <span class="badge-neutral">{{ L('Sasa', 'Current') }}</span> }
            </span>
            <span class="text-lg font-bold tabular">TZS {{ p.price }}<span class="text-xs font-medium text-ink-500"> / {{ L('mwezi', 'month') }}</span></span>
            <ul class="space-y-1 text-xs text-ink-600">
              @for (f of (i18n.isSw() ? p.sw : p.en); track f) { <li class="flex items-start gap-1.5"><fc-icon name="check" [size]="13" class="mt-0.5 text-brand-600" />{{ f }}</li> }
            </ul>
          </button>
        }
      </div>
      <p class="hint">{{ L('Hii haibadilishi malipo — inabadilisha tu huduma ambazo biashara inaweza kutumia.', 'This does not charge anything — it only changes which features the business can use.') }}</p>
      @if (error()) { <div class="alert-danger mt-4"><fc-icon name="alert" [size]="18" />{{ error() }}</div> }
      <div dialog-footer class="contents">
        <button type="button" class="btn-ghost" (click)="closed.emit()" [disabled]="busy()">{{ L('Ghairi', 'Cancel') }}</button>
        <button type="button" class="btn-primary" [disabled]="busy() || plan() === tenant().plan" (click)="submit()">
          @if (busy()) { <span class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span> }
          {{ L('Hifadhi mpango', 'Save plan') }}
        </button>
      </div>
    </fc-dialog>
  `
})
export class PlanDialogComponent {
  readonly tenant = input.required<Tenantish>();
  readonly closed = output<void>();
  readonly done = output<void>();

  private readonly api = inject(SuperApi);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly plan = signal<TenantPlan>('PRO');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly plans: { id: TenantPlan; price: string; sw: string[]; en: string[] }[] = [
    { id: 'STARTER', price: planPrice('STARTER'), sw: ['Tawi 1', 'Wahudumu hadi 3', 'Foleni ya QR + TV'], en: ['1 branch', 'Up to 3 agents', 'QR queue + TV board'] },
    { id: 'PRO', price: planPrice('PRO'), sw: ['Matawi hadi 3', 'Wahudumu bila kikomo', 'WhatsApp/SMS + credit 300/mwezi', 'Malipo ya simu'],
      en: ['Up to 3 branches', 'Unlimited agents', 'WhatsApp/SMS + 300 credits/month', 'Mobile money'] }
  ];

  ngOnInit(): void { this.plan.set(this.tenant().plan === 'PRO' ? 'STARTER' : 'PRO'); }

  protected submit(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.setPlan(this.tenant().id, this.plan()).subscribe({
      next: () => { this.busy.set(false); this.toast.success(this.L('Mpango umebadilishwa', 'Plan updated')); this.done.emit(); this.closed.emit(); },
      error: err => { this.busy.set(false); const p = toProblem(err); this.error.set(this.i18n.error(p.code, p.detail)); }
    });
  }
}
