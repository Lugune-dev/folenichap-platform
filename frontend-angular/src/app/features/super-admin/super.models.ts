import { PlatformMetrics } from '../../core/models';

export type TenantStatus = 'PENDING_APPROVAL' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
export type TenantPlan = 'STARTER' | 'PRO';
export type CreditKind = 'PURCHASE' | 'BONUS' | 'REFUND' | 'CORRECTION' | 'PLAN_RENEWAL' | 'DEDUCTION';

export interface TenantRow {
  id: string; businessName: string; slug: string; email: string; phone: string; plan: TenantPlan; status: TenantStatus;
  trialEndsAt: string; currentPeriodEndsAt?: string; smsCredits: number; createdAt: string; ticketsLast30d: number;
  staffCount: number; businessCategory?: string; ownerName?: string; branchCount: number; messagesSent30d: number;
  lastActivityAt?: string;
}

export interface MonthPoint { month: string; count: number; amount?: number; }
export interface DayPoint { date: string; count: number; }
export interface Slice { key: string; count: number; }

export interface CreditTx {
  id: string; tenantId: string; businessName: string; slug: string; delta: number; balanceAfter: number; kind: CreditKind;
  reason: string; reference?: string; createdBy?: string; createdAt: string;
}
export interface CreditStats { totalBalance: number; issued30d: number; removed30d: number; used30d: number; lowBalanceTenants: number; }

export interface AuditEntry {
  id: number; tenantId?: string; businessName?: string; actorName?: string; action: string; entityType?: string;
  details?: Record<string, unknown> | null; createdAt: string;
}

export interface AttentionItem {
  type: 'PENDING_APPROVAL' | 'PAST_DUE' | 'TRIAL_ENDING' | 'LOW_CREDITS';
  tenantId: string; businessName: string; slug: string; detail?: string; at?: string;
}
export interface TopTenant { id: string; businessName: string; slug: string; plan: string; status: string; tickets30d: number; completed30d: number; }

export interface Overview {
  metrics: PlatformMetrics; signups: MonthPoint[]; revenue: MonthPoint[]; ticketsDaily: DayPoint[]; planMix: Slice[];
  statusMix: Slice[]; topTenants: TopTenant[]; attention: AttentionItem[]; credits: CreditStats; recentActivity: AuditEntry[];
}

export interface TenantDetail {
  summary: TenantRow; businessCategory?: string; timezone: string; defaultLanguage: string;
  owner?: { id: string; fullName: string; email: string; phone?: string; lastLoginAt?: string } | null;
  usage: { tickets30d: number; completed30d: number; noShows30d: number; avgWaitMinutes?: number; messagesSent30d: number;
           feeRevenue30d: number; appointments30d: number; servicesCount: number };
  ticketsDaily: DayPoint[];
  branches: { id: string; name: string; address?: string; main: boolean; active: boolean }[];
  staff: { id: string; fullName: string; email: string; role: string; counterLabel?: string; active: boolean; lastLoginAt?: string }[];
  payments: { id: string; type: string; provider: string; amount: number; currency: string; status: string; reference: string; createdAt: string }[];
  credits: CreditTx[];
  activity: AuditEntry[];
}

export interface LowBalanceTenant { id: string; businessName: string; slug: string; plan: string; status: string; credits: number; used30d: number; daysLeft?: number | null; }
export interface CreditsCentre { stats: CreditStats; usageDaily: DayPoint[]; lowBalance: LowBalanceTenant[]; transactions: CreditTx[]; }
export interface CreditResult { balance: number; transaction: CreditTx; }

/** What the credit dialog needs to know about the business it is changing. */
export interface CreditTarget { id: string; businessName: string; slug: string; plan: string; status: string; smsCredits: number; messagesSent30d?: number; }
