import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toProblem } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { ToastService } from '../../core/toast.service';
import { DialogComponent } from '../../shared/dialog.component';
import { IconComponent } from '../../shared/icon.component';
import { SuperApi } from './super-api.service';
import { CreditKind, CreditResult, CreditTarget } from './super.models';
import { LOW_CREDIT_THRESHOLD, avatarCls, initials, kindLabel, num, planBadge, statusBadge, statusLabel } from './super-ui';

type Mode = 'add' | 'remove';

interface KindOption { kind: CreditKind; icon: string; sw: string; en: string; hintSw: string; hintEn: string; }

const ADD_KINDS: KindOption[] = [
  { kind: 'PURCHASE', icon: 'banknote', sw: 'Ununuzi', en: 'Purchase', hintSw: 'Mteja amelipia credit', hintEn: 'The business paid for credits' },
  { kind: 'BONUS', icon: 'gift', sw: 'Zawadi', en: 'Bonus', hintSw: 'Ofa au promosheni', hintEn: 'Promotion or goodwill' },
  { kind: 'REFUND', icon: 'undo', sw: 'Fidia', en: 'Refund', hintSw: 'Ujumbe ulioshindwa kutumwa', hintEn: 'Messages that failed to send' }
];
const REMOVE_KINDS: KindOption[] = [
  { kind: 'DEDUCTION', icon: 'minus', sw: 'Punguza', en: 'Deduction', hintSw: 'Ondoa credit kutoka salio', hintEn: 'Take credits off the balance' },
  { kind: 'CORRECTION', icon: 'edit', sw: 'Marekebisho', en: 'Correction', hintSw: 'Rekebisha kosa la salio', hintEn: 'Fix a balance mistake' }
];

const PACKAGES = [100, 300, 500, 1000, 2500];

/**
 * Add or remove message credits for one business.
 * Live preview of the new balance, ready-made packages, reason + receipt reference for the ledger,
 * and a success state that shows the recorded transaction.
 */
@Component({
  selector: 'fc-credit-dialog',
  imports: [FormsModule, DialogComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fc-dialog [title]="L('Simamia credit za ujumbe', 'Manage message credits')" [subtitle]="L('1 credit = ujumbe 1 wa WhatsApp au SMS', '1 credit = 1 WhatsApp or SMS message')"
      icon="coins" size="lg" [dismissible]="!busy()" (closed)="closed.emit()">

      @if (done(); as r) {
        <!-- ============ success ============ -->
        <div class="flex flex-col items-center py-4 text-center">
          <span class="flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-8 ring-brand-50/60 animate-fade-up">
            <fc-icon name="check" [size]="30" [stroke]="2.5" />
          </span>
          <h3 class="mt-5 text-xl font-bold">{{ r.transaction.delta > 0 ? L('Credit zimeongezwa', 'Credits added') : L('Credit zimeondolewa', 'Credits removed') }}</h3>
          <p class="mt-1 text-sm text-ink-500">{{ target().businessName }}</p>
          <div class="mt-6 grid w-full max-w-sm grid-cols-3 divide-x divide-ink-100 rounded-2xl border border-ink-200 py-4">
            <div><p class="text-2xs font-medium uppercase tracking-wide text-ink-500">{{ L('Kabla', 'Before') }}</p><p class="mt-1 text-lg font-bold tabular">{{ n(r.balance - r.transaction.delta) }}</p></div>
            <div><p class="text-2xs font-medium uppercase tracking-wide text-ink-500">{{ L('Badiliko', 'Change') }}</p>
              <p class="mt-1 text-lg font-bold tabular" [class.text-brand-700]="r.transaction.delta > 0" [class.text-rose-700]="r.transaction.delta < 0">{{ signed(r.transaction.delta) }}</p></div>
            <div><p class="text-2xs font-medium uppercase tracking-wide text-ink-500">{{ L('Salio jipya', 'New balance') }}</p><p class="mt-1 text-lg font-bold tabular">{{ n(r.balance) }}</p></div>
          </div>
          <p class="mt-4 max-w-sm text-xs text-ink-500">{{ kindText(r.transaction.kind) }} · {{ r.transaction.reason }}
            @if (r.transaction.reference) { · <span class="font-mono">{{ r.transaction.reference }}</span> }</p>
        </div>
      } @else {
        <!-- ============ form ============ -->
        <!-- business + current balance -->
        <div class="flex flex-wrap items-center gap-4 rounded-2xl border border-ink-200 bg-gradient-to-br from-ink-50 to-surface p-4">
          <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" [class]="avatar()">{{ ini() }}</span>
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold">{{ target().businessName }}</p>
            <div class="mt-1 flex flex-wrap items-center gap-1.5">
              <span [class]="planCls()">{{ target().plan }}</span>
              <span [class]="statusCls()"><span class="dot"></span>{{ statusText() }}</span>
            </div>
          </div>
          <div class="text-right">
            <p class="text-2xs font-medium uppercase tracking-wide text-ink-500">{{ L('Salio la sasa', 'Current balance') }}</p>
            <p class="text-3xl font-bold tabular" [class.text-rose-700]="balance() < low">{{ n(balance()) }}</p>
            @if (target().messagesSent30d != null) {
              <p class="text-2xs text-ink-500">{{ L('Imetumia', 'Used') }} {{ n(target().messagesSent30d!) }} {{ L('siku 30', 'in 30 days') }}</p>
            }
          </div>
        </div>

        <!-- add / remove -->
        <div class="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-ink-100 p-1" role="tablist">
          <button type="button" role="tab" [attr.aria-selected]="mode() === 'add'" (click)="setMode('add')"
            class="flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition"
            [class]="mode() === 'add' ? 'bg-surface text-brand-800 shadow-sm dark:text-brand-200' : 'text-ink-600 hover:text-ink'">
            <fc-icon name="plus" [size]="16" />{{ L('Ongeza credit', 'Add credits') }}</button>
          <button type="button" role="tab" [attr.aria-selected]="mode() === 'remove'" (click)="setMode('remove')"
            class="flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition"
            [class]="mode() === 'remove' ? 'bg-surface text-rose-700 shadow-sm' : 'text-ink-600 hover:text-ink'">
            <fc-icon name="minus" [size]="16" />{{ L('Punguza credit', 'Remove credits') }}</button>
        </div>

        <!-- type -->
        <p class="label mt-5">{{ L('Aina ya muamala', 'Transaction type') }}</p>
        <div class="grid gap-2" [class]="mode() === 'add' ? 'grid-cols-3' : 'grid-cols-2'">
          @for (k of kinds(); track k.kind) {
            <button type="button" (click)="pickKind(k.kind)" class="option flex-col items-start gap-1 p-3" [class.selected]="kind() === k.kind">
              <span class="flex items-center gap-2 text-sm font-semibold"><fc-icon [name]="k.icon" [size]="16" class="text-ink-500" />{{ L(k.sw, k.en) }}</span>
              <span class="text-2xs leading-snug text-ink-500">{{ L(k.hintSw, k.hintEn) }}</span>
            </button>
          }
        </div>

        <!-- packages -->
        @if (mode() === 'add') {
          <p class="label mt-5">{{ L('Chagua kifurushi', 'Choose a package') }}</p>
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
            @for (p of packages; track p) {
              <button type="button" (click)="pickAmount(p)" class="option relative flex-col gap-0.5 p-3 text-center" [class.selected]="amount() === p">
                @if (p === 300) { <span class="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">{{ L('Maarufu', 'Popular') }}</span> }
                <span class="w-full text-lg font-bold tabular">{{ n(p) }}</span>
                <span class="w-full text-2xs text-ink-500">{{ p === 300 ? L('= mwezi 1 wa Pro', '= 1 Pro month') : L('ujumbe', 'messages') }}</span>
              </button>
            }
          </div>
        }

        <!-- custom amount -->
        <label class="label mt-5" for="cr-amount">{{ mode() === 'add' ? L('Au weka idadi yako', 'Or enter an amount') : L('Idadi ya kuondoa', 'Amount to remove') }}</label>
        <div class="flex items-stretch gap-2">
          <button type="button" class="btn-secondary h-12 w-12 px-0" (click)="step(-stepSize)" [disabled]="amount() <= 0" [attr.aria-label]="L('Punguza', 'Decrease')"><fc-icon name="minus" [size]="18" /></button>
          <div class="relative flex-1">
            <input id="cr-amount" class="input h-12 pr-20 text-center text-lg font-bold tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" type="number" inputmode="numeric" min="1" max="100000"
              [ngModel]="amount() || null" (ngModelChange)="setAmount($event)" placeholder="0" autofocus>
            <span class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-ink-400">credits</span>
          </div>
          <button type="button" class="btn-secondary h-12 w-12 px-0" (click)="step(stepSize)" [attr.aria-label]="L('Ongeza', 'Increase')"><fc-icon name="plus" [size]="18" /></button>
        </div>
        @if (mode() === 'remove') {
          <div class="mt-2 flex flex-wrap gap-1.5">
            @for (p of [10, 50, 100]; track p) { <button type="button" class="btn-ghost btn-sm" (click)="pickAmount(p)" [disabled]="p > balance()">−{{ p }}</button> }
            <button type="button" class="btn-ghost btn-sm" (click)="pickAmount(balance())" [disabled]="balance() === 0">{{ L('Ondoa zote', 'Remove all') }}</button>
          </div>
        }

        <!-- live preview -->
        <div class="mt-5 rounded-2xl border p-4 transition" [class]="previewCls()">
          <div class="flex items-center justify-between gap-3 text-sm">
            <span class="font-medium">{{ L('Salio baada ya hapa', 'Balance after this') }}</span>
            <span class="flex items-center gap-2 font-semibold tabular">
              <span class="text-ink-500">{{ n(balance()) }}</span>
              <fc-icon name="arrow-right" [size]="14" class="text-ink-400" />
              <span class="text-xl" [class.text-rose-700]="overdraw()">{{ n(after()) }}</span>
              @if (amount() > 0) { <span class="chip" [class]="mode() === 'add' ? 'bg-brand-100 text-brand-800' : 'bg-rose-100 text-rose-700'">{{ signed(delta()) }}</span> }
            </span>
          </div>
          <div class="mt-3 h-2 overflow-hidden rounded-full bg-ink-100">
            <div class="h-full rounded-full transition-all duration-300" [class]="overdraw() ? 'bg-rose-500' : mode() === 'add' ? 'bg-brand-500' : 'bg-accent-400'" [style.width.%]="barPct()"></div>
          </div>
          @if (overdraw()) {
            <p class="field-error"><fc-icon name="alert" [size]="14" />{{ L('Huwezi kuondoa zaidi ya salio lililopo', 'You cannot remove more than the current balance') }}</p>
          } @else if (after() < low && amount() > 0) {
            <p class="mt-2 flex items-center gap-1 text-xs text-accent-700"><fc-icon name="alert" [size]="14" />{{ L('Salio litakuwa chini — arifa zinaweza kusimama hivi karibuni', 'Balance will be low — alerts may stop soon') }}</p>
          } @else if (usageDays() != null && amount() > 0) {
            <p class="mt-2 text-xs text-ink-500">{{ L('Kwa matumizi ya sasa, salio hili linatosha takriban siku ' + usageDays(), 'At current usage this balance lasts about ' + usageDays() + ' days') }}</p>
          }
        </div>

        <!-- reason + reference -->
        <div class="mt-5 grid gap-4 sm:grid-cols-[1fr_12rem]">
          <div>
            <label class="label" for="cr-reason">{{ L('Sababu', 'Reason') }} <span class="text-rose-600">*</span></label>
            <input id="cr-reason" class="input" maxlength="300" [(ngModel)]="reason" (input)="onReasonInput()" [placeholder]="L('Mfano: Amenunua kifurushi cha 500', 'e.g. Bought the 500 package')">
          </div>
          <div>
            <label class="label" for="cr-ref">{{ L('Kumbukumbu', 'Reference') }}</label>
            <input id="cr-ref" class="input font-mono text-sm uppercase" maxlength="80" [(ngModel)]="reference" placeholder="M-Pesa: QX1234…">
          </div>
        </div>
        <p class="hint">{{ L('Kila badiliko linahifadhiwa kwenye historia ya credit na kumbukumbu za ukaguzi.', 'Every change is saved to the credit history and the audit log.') }}</p>

        @if (error()) { <div class="alert-danger mt-4"><fc-icon name="alert" [size]="18" />{{ error() }}</div> }
      }

      <div dialog-footer class="flex w-full flex-wrap items-center justify-end gap-2">
        @if (done()) {
          <button type="button" class="btn-ghost mr-auto" (click)="again()"><fc-icon name="plus" [size]="16" />{{ L('Badiliko jingine', 'Another change') }}</button>
          <button type="button" class="btn-primary" (click)="closed.emit()">{{ L('Nimemaliza', 'Done') }}</button>
        } @else {
          <button type="button" class="btn-ghost" (click)="closed.emit()" [disabled]="busy()">{{ L('Ghairi', 'Cancel') }}</button>
          <button type="button" [class]="mode() === 'add' ? 'btn-primary min-w-[11rem]' : 'btn-danger min-w-[11rem]'" [disabled]="!valid() || busy()" (click)="submit()">
            @if (busy()) { <span class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span> }
            @else { <fc-icon [name]="mode() === 'add' ? 'plus' : 'minus'" [size]="16" /> }
            {{ submitLabel() }}
          </button>
        }
      </div>
    </fc-dialog>
  `
})
export class CreditDialogComponent {
  readonly target = input.required<CreditTarget>();
  readonly initialMode = input<Mode>('add');
  readonly closed = output<void>();
  /** Emitted with the new balance after a successful change. */
  readonly changed = output<CreditResult>();

  private readonly api = inject(SuperApi);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly L = (sw: string, en: string) => this.i18n.pick(sw, en);
  protected readonly n = num;
  protected readonly packages = PACKAGES;
  protected readonly low = LOW_CREDIT_THRESHOLD;
  protected readonly stepSize = 50;

  /** Local copy so a follow-up change ("Another change") starts from the new balance. */
  protected readonly balance = signal(0);
  protected readonly mode = signal<Mode>('add');
  protected readonly kind = signal<CreditKind>('PURCHASE');
  protected readonly amount = signal(300);
  protected reason = '';
  protected reference = '';
  private reasonTouched = false;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<CreditResult | null>(null);

  private initialised = false;

  protected readonly kinds = computed(() => (this.mode() === 'add' ? ADD_KINDS : REMOVE_KINDS));
  protected readonly delta = computed(() => (this.mode() === 'add' ? this.amount() : -this.amount()));
  protected readonly after = computed(() => this.balance() + this.delta());
  protected readonly overdraw = computed(() => this.after() < 0);
  protected readonly valid = computed(() => this.amount() > 0 && this.amount() <= 100_000 && !this.overdraw());
  protected readonly barPct = computed(() => {
    const max = Math.max(this.balance(), this.after(), 1);
    return Math.max(0, Math.min(100, (Math.max(0, this.after()) / max) * 100));
  });
  protected readonly usageDays = computed(() => {
    const used = this.target().messagesSent30d ?? 0;
    return used > 0 ? Math.floor(Math.max(0, this.after()) / (used / 30)) : null;
  });
  protected readonly submitLabel = computed(() => {
    const a = this.amount() > 0 ? num(this.amount()) + ' ' : '';
    return this.mode() === 'add' ? this.L(`Ongeza ${a}credit`, `Add ${a}credits`) : this.L(`Ondoa ${a}credit`, `Remove ${a}credits`);
  });
  protected readonly avatar = computed(() => avatarCls(this.target().slug));
  protected readonly ini = computed(() => initials(this.target().businessName));
  protected readonly planCls = computed(() => planBadge(this.target().plan));
  protected readonly statusCls = computed(() => statusBadge(this.target().status));
  protected readonly statusText = computed(() => statusLabel(this.target().status, this.L));
  protected readonly previewCls = computed(() => this.overdraw()
    ? 'border-rose-200 bg-rose-50/60'
    : this.mode() === 'add' ? 'border-brand-200 bg-brand-50/60' : 'border-accent-200 bg-accent-50/60');

  ngOnInit(): void {
    if (this.initialised) return;
    this.initialised = true;
    this.balance.set(this.target().smsCredits);
    this.setMode(this.initialMode());
  }

  protected setMode(m: Mode): void {
    this.mode.set(m);
    this.error.set(null);
    this.kind.set(m === 'add' ? 'PURCHASE' : 'DEDUCTION');
    this.amount.set(m === 'add' ? 300 : Math.min(50, this.balance()));
    if (!this.reasonTouched) this.reason = this.defaultReason();
  }

  protected pickKind(k: CreditKind): void {
    this.kind.set(k);
    if (!this.reasonTouched || !this.reason.trim()) { this.reason = this.defaultReason(); this.reasonTouched = false; }
  }

  protected pickAmount(v: number): void { this.amount.set(v); if (!this.reasonTouched) this.reason = this.defaultReason(); }

  protected setAmount(v: unknown): void {
    const n = Math.floor(Number(v));
    this.amount.set(Number.isFinite(n) && n > 0 ? Math.min(n, 100_000) : 0);
    if (!this.reasonTouched) this.reason = this.defaultReason();
  }

  protected step(d: number): void { this.setAmount(Math.max(0, this.amount() + d)); }

  protected signed(v: number): string { return (v > 0 ? '+' : '−') + num(Math.abs(v)); }

  protected kindText(k: string): string { return kindLabel(k, this.L); }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const reason = this.reason.trim() || this.defaultReason();
    this.busy.set(true);
    this.error.set(null);
    this.api.adjustCredits(this.target().id, this.delta(), this.kind(), reason, this.reference.trim().toUpperCase()).subscribe({
      next: r => {
        this.busy.set(false);
        this.done.set(r);
        this.changed.emit(r);
        this.toast.success(this.L(`Salio jipya: ${num(r.balance)} credit`, `New balance: ${num(r.balance)} credits`));
      },
      error: err => {
        this.busy.set(false);
        const p = toProblem(err);
        this.error.set(p.code === 'INSUFFICIENT_CREDITS'
          ? this.L('Salio halitoshi kwa kiasi hicho', 'The balance is too low for that amount')
          : this.i18n.error(p.code, p.detail));
      }
    });
  }

  protected again(): void {
    const r = this.done();
    this.done.set(null);
    this.reasonTouched = false;
    this.reference = '';
    if (r) this.balance.set(r.balance);
    this.setMode(this.mode());
  }

  /** Called from the template's reason input via ngModelChange-free two-way binding; keeps user text once typed. */
  protected onReasonInput(): void { this.reasonTouched = true; }

  private defaultReason(): string {
    const a = this.amount();
    switch (this.kind()) {
      case 'PURCHASE': return this.L(`Amenunua kifurushi cha credit ${a}`, `Bought a ${a}-credit package`);
      case 'BONUS': return this.L('Zawadi / promosheni', 'Promotional bonus');
      case 'REFUND': return this.L('Fidia ya ujumbe ulioshindwa', 'Refund for failed messages');
      case 'CORRECTION': return this.L('Marekebisho ya salio', 'Balance correction');
      case 'DEDUCTION': return this.L('Credit zimeondolewa', 'Credits removed');
      default: return '';
    }
  }
}
