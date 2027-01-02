/**
 * Subscription prices shown in the app (TZS per month).
 * Keep in sync with backend `foleni.plans.*` (application.yml / STARTER_PRICE, PRO_PRICE env vars),
 * which is what mobile-money subscription payments actually charge.
 */
export const PLAN_PRICES = { STARTER: 10_000, PRO: 25_000 } as const;

export type PlanId = keyof typeof PLAN_PRICES;

/** "10,000" */
export function planPrice(plan: PlanId): string {
  return PLAN_PRICES[plan].toLocaleString('en-US');
}
