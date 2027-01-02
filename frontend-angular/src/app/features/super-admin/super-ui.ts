import { CreditKind, TenantStatus } from './super.models';

type L = (sw: string, en: string) => string;

export const STATUS_ORDER: TenantStatus[] = ['PENDING_APPROVAL', 'TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED'];

export function statusLabel(s: string, L: L): string {
  switch (s) {
    case 'PENDING_APPROVAL': return L('Inasubiri idhini', 'Pending approval');
    case 'TRIAL': return L('Majaribio', 'Trial');
    case 'ACTIVE': return L('Hai', 'Active');
    case 'PAST_DUE': return L('Imechelewa kulipa', 'Past due');
    case 'SUSPENDED': return L('Imesimamishwa', 'Suspended');
    default: return s;
  }
}

export function statusBadge(s: string): string {
  switch (s) {
    case 'ACTIVE': return 'badge-success';
    case 'TRIAL': return 'badge-info';
    case 'PAST_DUE': return 'badge-warning';
    case 'SUSPENDED': return 'badge-danger';
    case 'PENDING_APPROVAL': return 'badge bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400/30';
    default: return 'badge-neutral';
  }
}

export function planBadge(p: string): string {
  return p === 'PRO'
    ? 'badge bg-night-900 text-white ring-night-900 dark:bg-white dark:text-night-900 dark:ring-white'
    : 'badge-neutral';
}

export function kindLabel(k: CreditKind | string, L: L): string {
  switch (k) {
    case 'PURCHASE': return L('Ununuzi', 'Purchase');
    case 'BONUS': return L('Zawadi', 'Bonus');
    case 'REFUND': return L('Fidia', 'Refund');
    case 'CORRECTION': return L('Marekebisho', 'Correction');
    case 'PLAN_RENEWAL': return L('Mpango wa Pro', 'Pro renewal');
    case 'DEDUCTION': return L('Kupunguzwa', 'Deduction');
    default: return k;
  }
}

export function kindBadge(k: string): string {
  switch (k) {
    case 'PURCHASE': return 'badge-success';
    case 'BONUS': return 'badge bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400/30';
    case 'REFUND': return 'badge-info';
    case 'PLAN_RENEWAL': return 'badge-neutral';
    case 'DEDUCTION': return 'badge-danger';
    default: return 'badge-warning';
  }
}

/** Human description of an audit-log action. */
export function actionLabel(a: { action: string; details?: Record<string, unknown> | null }, L: L): string {
  const d = a.details ?? {};
  const v = (k: string) => (d[k] == null ? '' : String(d[k]));
  switch (a.action) {
    case 'SUPER_SET_STATUS': return L(`Hali imebadilishwa: ${statusLabel(v('from'), L)} → ${statusLabel(v('to'), L)}`,
      `Status changed: ${statusLabel(v('from'), L)} → ${statusLabel(v('to'), L)}`);
    case 'SUPER_SET_PLAN': return L(`Mpango umebadilishwa: ${v('from')} → ${v('to')}`, `Plan changed: ${v('from')} → ${v('to')}`);
    case 'SUPER_EXTEND_TRIAL': return L(`Majaribio yameongezwa siku ${v('days')}`, `Trial extended by ${v('days')} days`);
    case 'SUPER_ADD_CREDITS': return L(`Credit ${v('delta') || v('credits')} zimeongezwa`, `${v('delta') || v('credits')} credits added`);
    case 'SUPER_REMOVE_CREDITS': return L(`Credit ${Math.abs(Number(v('delta')))} zimeondolewa`, `${Math.abs(Number(v('delta')))} credits removed`);
    case 'TENANT_REGISTERED': return L('Biashara imejisajili', 'Business registered');
    case 'SUBSCRIPTION_PAID': return L(`Usajili umelipwa (${v('plan')})`, `Subscription paid (${v('plan')})`);
    case 'TRIAL_EXPIRED': return L('Majaribio yameisha', 'Trial expired');
    case 'SUBSCRIPTION_PAST_DUE': return L('Usajili umechelewa kulipwa', 'Subscription past due');
    case 'SUBSCRIPTION_SUSPENDED': return L('Imesimamishwa kwa kutolipa', 'Suspended for non-payment');
    default: return a.action.toLowerCase().split('_').map((w, i) => i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(' ');
  }
}

export function actionIcon(action: string): string {
  if (action.includes('CREDITS')) return 'coins';
  if (action.includes('PLAN')) return 'crown';
  if (action.includes('TRIAL')) return 'hourglass';
  if (action.includes('STATUS') || action.includes('SUSPEND')) return 'shield';
  if (action.includes('PAID') || action.includes('PAYMENT')) return 'wallet';
  if (action.includes('REGISTER')) return 'sparkles';
  if (action.includes('LOGIN')) return 'key';
  if (action.includes('STAFF')) return 'users';
  return 'activity';
}

export function initials(name?: string | null): string {
  return (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

const AVATAR = ['bg-brand-600', 'bg-sky-600', 'bg-violet-600', 'bg-accent-500', 'bg-rose-500', 'bg-night-700', 'bg-teal-600', 'bg-indigo-500'];
export function avatarCls(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
}

export function relative(iso: string | null | undefined, L: L): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000), hours = Math.round(abs / 3_600_000), days = Math.round(abs / 86_400_000);
  const past = diff < 0;
  if (mins < 1) return L('sasa hivi', 'just now');
  if (mins < 60) return past ? L(`dakika ${mins} zilizopita`, `${mins} min ago`) : L(`baada ya dakika ${mins}`, `in ${mins} min`);
  if (hours < 24) return past ? L(`saa ${hours} zilizopita`, `${hours} h ago`) : L(`baada ya saa ${hours}`, `in ${hours} h`);
  if (days < 45) return past ? L(`siku ${days} zilizopita`, `${days} days ago`) : L(`siku ${days} zimebaki`, `in ${days} days`);
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function compact(n: number | null | undefined): string {
  if (n == null) return '—';
  const v = Number(n);
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (Math.abs(v) >= 10_000) return (v / 1000).toFixed(0) + 'k';
  return v.toLocaleString('en-US');
}

export function num(n: number | null | undefined): string {
  return n == null ? '—' : Number(n).toLocaleString('en-US');
}

export const LOW_CREDIT_THRESHOLD = 30;
