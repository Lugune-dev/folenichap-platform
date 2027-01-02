import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, output } from '@angular/core';
import { IconComponent } from './icon.component';

/**
 * Accessible modal dialog: backdrop, Esc / backdrop-click to close, focus moved inside on open.
 * Usage:
 *   <fc-dialog [title]="..." icon="coins" (closed)="...">  body  <div dialog-footer> buttons </div> </fc-dialog>
 */
@Component({
  selector: 'fc-dialog',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    <div class="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6" role="presentation">
      <div class="absolute inset-0 bg-night-950/50 backdrop-blur-[2px] animate-[fadeUp_.15s_ease-out]" (click)="dismissible() && closed.emit()" aria-hidden="true"></div>
      <section class="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-ink-200 bg-surface shadow-lift animate-fade-up sm:rounded-3xl"
        [class]="sizeCls()"
        role="dialog" aria-modal="true" [attr.aria-label]="title()" tabindex="-1">
        <header class="flex items-start gap-3 border-b border-ink-100 px-5 py-4 sm:px-6">
          @if (icon()) {
            <span class="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" [class]="toneCls()">
              <fc-icon [name]="icon()!" [size]="20" />
            </span>
          }
          <div class="min-w-0 flex-1">
            <h2 class="text-base font-semibold text-ink">{{ title() }}</h2>
            @if (subtitle()) { <p class="mt-0.5 truncate text-sm text-ink-500">{{ subtitle() }}</p> }
          </div>
          @if (dismissible()) {
            <button type="button" class="btn-icon -mr-2 -mt-1 h-9 w-9" (click)="closed.emit()" aria-label="Close"><fc-icon name="x" [size]="18" /></button>
          }
        </header>
        <div class="flex-1 overflow-y-auto px-5 py-5 sm:px-6"><ng-content /></div>
        <footer class="flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/50 px-5 py-3.5 sm:px-6 safe-bottom sm:pb-3.5">
          <ng-content select="[dialog-footer]" />
        </footer>
      </section>
    </div>
  `
})
export class DialogComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly icon = input<string | null>(null);
  readonly tone = input<'brand' | 'danger' | 'warning' | 'info' | 'violet'>('brand');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  /** false while a request is running, so the dialog can't be closed half-way. */
  readonly dismissible = input(true);
  readonly closed = output<void>();

  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement as HTMLElement;
      const target = el.querySelector<HTMLElement>('[autofocus], input:not([type=hidden]), select, textarea') ?? el.querySelector<HTMLElement>('[role=dialog]');
      target?.focus();
    });
  }

  protected sizeCls(): string {
    return this.size() === 'sm' ? 'sm:max-w-md' : this.size() === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  }

  protected toneCls(): string {
    switch (this.tone()) {
      case 'danger': return 'bg-rose-50 text-rose-700';
      case 'warning': return 'bg-accent-50 text-accent-700';
      case 'info': return 'bg-sky-50 text-sky-700';
      case 'violet': return 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200';
      default: return 'bg-brand-50 text-brand-700';
    }
  }

  protected onEscape(): void {
    if (this.dismissible()) this.closed.emit();
  }
}
