import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'fc-logo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex items-center gap-2.5" [class.text-white]="light()">
      <!-- One mark everywhere (same as the landing page): white tile, green lines, emerald dot.
           On light backgrounds a hairline ring + soft shadow keeps the white tile visible. -->
      <svg viewBox="0 0 32 32" [class]="light() ? 'shrink-0' : 'shrink-0 rounded-[9px] shadow-[0_2px_8px_-2px_rgba(15,101,73,.35)]'"
           [attr.width]="size()" [attr.height]="size()" aria-hidden="true">
        <rect x=".5" y=".5" width="31" height="31" rx="8.5" fill="#ffffff" [attr.stroke]="light() ? 'none' : '#cfe3da'"/>
        <path d="M9 10.5h14M9 16h10M9 21.5h6" stroke="#0f6549" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="22.5" cy="21.5" r="3" fill="#45b48b"/>
      </svg>
      @if (!compact()) {
        <span class="text-[17px] font-bold tracking-tight">Foleni<span [class]="light() ? 'text-brand-300' : 'text-brand-600 dark:text-brand-300'">Chap</span></span>
      }
    </span>
  `
})
export class LogoComponent {
  readonly light = input(false);
  readonly compact = input(false);
  readonly size = input(30);
}
