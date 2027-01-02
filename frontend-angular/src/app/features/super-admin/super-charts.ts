import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ChartPoint { label: string; value: number; title?: string; highlight?: boolean; }

/** Vertical bars (HTML/CSS so they stretch to any card size). Colours follow the theme. */
@Component({
  selector: 'fc-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-full flex-col" role="img" [attr.aria-label]="ariaLabel()">
      <div class="relative min-h-0 flex-1">
        @for (g of grid(); track g.pct) {
          <div class="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-100" [style.bottom.%]="g.pct">
            <span class="absolute -top-4 left-0 text-[10px] text-ink-400 tabular">{{ g.label }}</span>
          </div>
        }
        <div class="absolute inset-0 flex items-end gap-[3%]">
          @for (b of bars(); track b.label) {
            <div class="group relative flex h-full flex-1 items-end justify-center">
              <div class="w-full max-w-[2.75rem] rounded-t-md transition-all duration-500"
                [style.height.%]="b.pct" [class]="b.highlight ? 'bg-brand-600' : 'bg-brand-300 group-hover:bg-brand-500 dark:bg-brand-700 dark:group-hover:bg-brand-500'"></div>
              <span class="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-night-900 px-2 py-1 text-2xs font-semibold text-white shadow group-hover:block"
                [style.bottom.%]="b.pct">{{ b.title }}</span>
            </div>
          }
        </div>
      </div>
      <div class="mt-2 flex gap-[3%]">
        @for (b of bars(); track b.label; let i = $index) {
          <span class="flex-1 truncate text-center text-[10px] text-ink-400">{{ showLabel(i) ? b.label : '' }}</span>
        }
      </div>
    </div>
  `,
  host: { class: 'block' }
})
export class BarChartComponent {
  readonly points = input.required<ChartPoint[]>();
  readonly ariaLabel = input('chart');
  readonly format = input<(v: number) => string>(v => String(v));

  private readonly max = computed(() => niceMax(Math.max(1, ...this.points().map(p => p.value))));
  protected readonly grid = computed(() => [50, 100].map(pct => ({ pct, label: this.format()(Math.round((this.max() * pct) / 100)) })));
  protected readonly bars = computed(() => this.points().map(p => ({
    ...p, pct: p.value > 0 ? Math.max(2, (p.value / this.max()) * 100) : 0, title: p.title ?? `${p.label}: ${this.format()(p.value)}`
  })));
  protected showLabel(i: number): boolean {
    const n = this.points().length;
    const every = n > 16 ? Math.ceil(n / 7) : n > 8 ? 2 : 1;
    return i % every === 0;
  }
}

/** Smooth area/line chart for daily series. */
@Component({
  selector: 'fc-area-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="h-full w-full overflow-visible" role="img" [attr.aria-label]="ariaLabel()" preserveAspectRatio="none">
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#209a70" stop-opacity=".32" />
          <stop offset="100%" stop-color="#209a70" stop-opacity="0" />
        </linearGradient>
      </defs>
      @for (g of grid(); track g) { <line x1="0" [attr.x2]="W" [attr.y1]="g" [attr.y2]="g" class="stroke-ink-100" stroke-dasharray="3 4" /> }
      <path [attr.d]="area()" [attr.fill]="'url(#' + gid + ')'" />
      <path [attr.d]="line()" fill="none" stroke="#209a70" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      @for (p of dots(); track p.x) {
        <circle [attr.cx]="p.x" [attr.cy]="p.y" r="9" fill="transparent" class="cursor-default"><title>{{ p.title }}</title></circle>
      }
    </svg>
    <div class="mt-1 flex justify-between text-2xs text-ink-400 tabular">
      <span>{{ points()[0]?.label }}</span><span>{{ points()[mid()]?.label }}</span><span>{{ points()[points().length - 1]?.label }}</span>
    </div>
  `,
  host: { class: 'block' }
})
export class AreaChartComponent {
  readonly points = input.required<ChartPoint[]>();
  readonly ariaLabel = input('chart');
  protected readonly W = 600;
  protected readonly H = 160;
  protected readonly gid = 'fcg' + Math.random().toString(36).slice(2, 8);
  protected readonly grid = computed(() => [this.H * 0.33, this.H * 0.66]);
  protected readonly mid = computed(() => Math.floor((this.points().length - 1) / 2));

  private readonly xy = computed(() => {
    const pts = this.points();
    const max = niceMax(Math.max(1, ...pts.map(p => p.value)));
    const step = this.W / Math.max(1, pts.length - 1);
    return pts.map((p, i) => ({ x: i * step, y: this.H - 6 - (p.value / max) * (this.H - 16), title: p.title ?? `${p.label}: ${p.value}` }));
  });
  protected readonly dots = this.xy;
  protected readonly line = computed(() => smoothPath(this.xy()));
  protected readonly area = computed(() => {
    const pts = this.xy();
    if (!pts.length) return '';
    return `${smoothPath(pts)} L ${pts[pts.length - 1].x} ${this.H} L 0 ${this.H} Z`;
  });
}

export interface DonutSlice { key: string; label: string; value: number; color: string; }

/** Donut with a centred total. */
@Component({
  selector: 'fc-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center gap-5">
      <svg viewBox="0 0 120 120" class="h-32 w-32 shrink-0 -rotate-90" role="img" [attr.aria-label]="ariaLabel()">
        <circle cx="60" cy="60" r="46" fill="none" class="stroke-ink-100" stroke-width="16" />
        @for (s of arcs(); track s.key) {
          <circle cx="60" cy="60" r="46" fill="none" [attr.stroke]="s.color" stroke-width="16"
            [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.offset" stroke-linecap="butt"><title>{{ s.label }}: {{ s.value }}</title></circle>
        }
      </svg>
      <div class="min-w-0 flex-1 space-y-2">
        <p class="text-2xl font-bold tabular">{{ total() }}<span class="ml-1 text-xs font-medium text-ink-500">{{ totalLabel() }}</span></p>
        @for (s of slices(); track s.key) {
          <div class="flex items-center gap-2 text-sm">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" [style.background]="s.color"></span>
            <span class="flex-1 truncate text-ink-600">{{ s.label }}</span>
            <span class="font-semibold tabular">{{ s.value }}</span>
            <span class="w-10 text-right text-2xs text-ink-400 tabular">{{ pct(s.value) }}%</span>
          </div>
        }
      </div>
    </div>
  `,
  host: { class: 'block' }
})
export class DonutComponent {
  readonly slices = input.required<DonutSlice[]>();
  readonly totalLabel = input('');
  readonly ariaLabel = input('chart');
  protected readonly total = computed(() => this.slices().reduce((a, s) => a + s.value, 0));
  protected readonly arcs = computed(() => {
    const C = 2 * Math.PI * 46;
    const t = Math.max(1, this.total());
    let acc = 0;
    return this.slices().filter(s => s.value > 0).map(s => {
      const len = (s.value / t) * C;
      const arc = { ...s, dash: `${Math.max(0, len - 1.5)} ${C}`, offset: -acc };
      acc += len;
      return arc;
    });
  });
  protected pct(v: number): number { return Math.round((v / Math.max(1, this.total())) * 100); }
}

/** Tiny inline trend line for table rows and stat cards. */
@Component({
  selector: 'fc-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 100 28" class="h-7 w-24" preserveAspectRatio="none" aria-hidden="true">
    <path [attr.d]="d()" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>`,
  host: { class: 'inline-flex text-brand-500' }
})
export class SparklineComponent {
  readonly values = input.required<number[]>();
  protected readonly d = computed(() => {
    const v = this.values();
    if (v.length < 2) return '';
    const max = Math.max(1, ...v);
    const step = 100 / (v.length - 1);
    return smoothPath(v.map((y, i) => ({ x: i * step, y: 26 - (y / max) * 24 })));
  });
}

function niceMax(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function smoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1], p1 = pts[i];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}
