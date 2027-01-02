import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API } from '../../core/api';
import { CreditKind, CreditResult, CreditsCentre, AuditEntry, Overview, TenantDetail, TenantPlan, TenantRow, TenantStatus, CreditTx } from './super.models';

/** HTTP calls for the platform-owner console. `changed` ticks after every successful write so open pages can refresh. */
@Injectable({ providedIn: 'root' })
export class SuperApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${API}/super`;
  readonly changed = signal(0);
  /** Pending approvals, shown as a badge in the sidebar. */
  readonly pendingCount = signal(0);

  overview(): Observable<Overview> {
    return this.http.get<Overview>(`${this.base}/overview`).pipe(tap(o => this.pendingCount.set(o.metrics.pendingApproval)));
  }
  tenants(): Observable<TenantRow[]> {
    return this.http.get<TenantRow[]>(`${this.base}/tenants`)
      .pipe(tap(list => this.pendingCount.set(list.filter(t => t.status === 'PENDING_APPROVAL').length)));
  }
  tenant(id: string): Observable<TenantDetail> { return this.http.get<TenantDetail>(`${this.base}/tenants/${id}`); }
  credits(kind?: string): Observable<CreditsCentre> {
    return this.http.get<CreditsCentre>(`${this.base}/credits`, { params: kind ? { kind, limit: 200 } : { limit: 200 } });
  }
  tenantCredits(id: string): Observable<CreditTx[]> { return this.http.get<CreditTx[]>(`${this.base}/tenants/${id}/credits`); }
  activity(action?: string, tenantId?: string): Observable<AuditEntry[]> {
    const params: Record<string, string | number> = { limit: 200 };
    if (action) params['action'] = action;
    if (tenantId) params['tenantId'] = tenantId;
    return this.http.get<AuditEntry[]>(`${this.base}/activity`, { params });
  }

  setStatus(id: string, status: TenantStatus, reason?: string): Observable<TenantRow> {
    return this.http.patch<TenantRow>(`${this.base}/tenants/${id}/status`, { status, reason: reason || null }).pipe(tap(() => this.bump()));
  }
  setPlan(id: string, plan: TenantPlan): Observable<TenantRow> {
    return this.http.patch<TenantRow>(`${this.base}/tenants/${id}/plan`, { plan }).pipe(tap(() => this.bump()));
  }
  extendTrial(id: string, days: number): Observable<TenantRow> {
    return this.http.post<TenantRow>(`${this.base}/tenants/${id}/extend-trial`, { days }).pipe(tap(() => this.bump()));
  }
  adjustCredits(id: string, credits: number, kind: CreditKind, reason: string, reference?: string): Observable<CreditResult> {
    return this.http.post<CreditResult>(`${this.base}/tenants/${id}/credits`, { credits, kind, reason, reference: reference || null })
      .pipe(tap(() => this.bump()));
  }

  private bump(): void { this.changed.update(n => n + 1); }
}
