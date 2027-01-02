package tz.co.folenichap.tenant;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tz.co.folenichap.common.ApiException;
import tz.co.folenichap.common.AuditService;
import tz.co.folenichap.config.AppProperties;
import tz.co.folenichap.queue.live.SseBroadcaster;
import tz.co.folenichap.security.AuthPrincipal;
import tz.co.folenichap.security.CurrentUser;
import tz.co.folenichap.tenant.SuperDtos.AuditEntry;
import tz.co.folenichap.tenant.SuperDtos.CreditAdjustRequest;
import tz.co.folenichap.tenant.SuperDtos.CreditResult;
import tz.co.folenichap.tenant.SuperDtos.CreditTransaction;
import tz.co.folenichap.tenant.SuperDtos.CreditsCentre;
import tz.co.folenichap.tenant.SuperDtos.Overview;
import tz.co.folenichap.tenant.SuperDtos.TenantDetail;
import tz.co.folenichap.tenant.TenantDtos.PlatformMetrics;
import tz.co.folenichap.tenant.TenantDtos.TenantPlanUpdate;
import tz.co.folenichap.tenant.TenantDtos.TenantStatusUpdate;
import tz.co.folenichap.tenant.TenantDtos.TenantSummary;
import tz.co.folenichap.tenant.TenantDtos.TrialExtension;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Platform owner console: tenant lifecycle, revenue, message credits (with ledger),
 * platform analytics and the audit trail.
 */
@RestController
@RequestMapping("/api/v1/super")
@RequiredArgsConstructor
public class SuperAdminController {

    private final TenantRepository tenants;
    private final JdbcTemplate jdbc;
    private final AppProperties props;
    private final SseBroadcaster broadcaster;
    private final AuditService audit;
    private final SuperAdminQueries queries;
    private final CreditService credits;

    // ------------------------------------------------------------------ dashboards

    @GetMapping("/overview")
    public Overview overview() {
        return new Overview(metrics(), queries.signupsByMonth(), queries.subscriptionRevenueByMonth(),
                queries.ticketsDaily(null), queries.planMix(), queries.statusMix(), queries.topTenants(5),
                queries.attention(), queries.creditStats(), queries.activity(null, null, 8));
    }

    @GetMapping("/metrics")
    public PlatformMetrics metrics() {
        Map<String, Object> m = jdbc.queryForMap("""
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE subscription_status IN ('ACTIVE','PAST_DUE')) AS active,
                       count(*) FILTER (WHERE subscription_status = 'TRIAL') AS trial,
                       count(*) FILTER (WHERE subscription_status = 'SUSPENDED') AS suspended,
                       count(*) FILTER (WHERE subscription_status = 'PENDING_APPROVAL') AS pending,
                       count(*) FILTER (WHERE subscription_status IN ('ACTIVE','PAST_DUE') AND subscription_plan = 'STARTER') AS starter_paying,
                       count(*) FILTER (WHERE subscription_status IN ('ACTIVE','PAST_DUE') AND subscription_plan = 'PRO') AS pro_paying,
                       COALESCE(sum(sms_credits), 0) AS credits
                FROM tenants
                """);
        Map<String, Object> p = jdbc.queryForMap("""
                SELECT COALESCE(sum(amount) FILTER (WHERE payment_type = 'SAAS_SUBSCRIPTION' AND status = 'SUCCESS'
                                                     AND paid_at > now() - interval '30 days'), 0) AS collected,
                       count(*) FILTER (WHERE created_at > now() - interval '24 hours' AND gateway <> 'CASH') AS p24,
                       count(*) FILTER (WHERE created_at > now() - interval '24 hours' AND status = 'FAILED') AS f24
                FROM payments
                """);
        Map<String, Object> q = jdbc.queryForMap("""
                SELECT count(*) FILTER (WHERE queue_date = current_date) AS today, count(*) AS last30
                FROM queue_tickets WHERE queue_date >= current_date - 30
                """);
        Timestamp lastWebhook = jdbc.queryForObject("SELECT max(received_at) FROM webhook_events", Timestamp.class);

        BigDecimal mrr = props.plans().starterPrice().multiply(BigDecimal.valueOf(num(m, "starter_paying")))
                .add(props.plans().proPrice().multiply(BigDecimal.valueOf(num(m, "pro_paying"))));
        return new PlatformMetrics(num(m, "total"), num(m, "active"), num(m, "trial"), num(m, "suspended"),
                num(m, "pending"), mrr, (BigDecimal) p.get("collected"), num(q, "today"), num(q, "last30"),
                num(m, "credits"), broadcaster.connectionCount(), props.payment().gateway(), num(p, "p24"),
                num(p, "f24"), SuperAdminQueries.instant(lastWebhook));
    }

    // ------------------------------------------------------------------ tenants

    @GetMapping("/tenants")
    public List<TenantSummary> tenants() {
        return queries.tenants();
    }

    @GetMapping("/tenants/{id}")
    public TenantDetail tenant(@PathVariable UUID id) {
        Tenant t = load(id);
        return new TenantDetail(queries.tenant(id), t.getBusinessCategory(), t.getTimezone(), t.getDefaultLanguage(),
                queries.owner(id), queries.usage(id), queries.ticketsDaily(id), queries.branches(id), queries.staff(id),
                queries.payments(id, 10), credits.recent(id, null, 25), queries.activity(id, null, 25));
    }

    @PatchMapping("/tenants/{id}/status")
    @Transactional
    public TenantSummary setStatus(@CurrentUser AuthPrincipal admin, @PathVariable UUID id,
                                   @Valid @RequestBody TenantStatusUpdate req) {
        Tenant t = load(id);
        SubscriptionStatus from = t.getSubscriptionStatus();
        SubscriptionStatus target = req.status();
        if (target == SubscriptionStatus.TRIAL && t.getTrialEndsAt().isBefore(Instant.now())) {
            t.setTrialEndsAt(Instant.now().plus(Duration.ofDays(props.trialDays())));
        }
        if (target == SubscriptionStatus.ACTIVE && (t.getCurrentPeriodEndsAt() == null
                || t.getCurrentPeriodEndsAt().isBefore(Instant.now()))) {
            t.setCurrentPeriodEndsAt(Instant.now().plus(Duration.ofDays(30)));
        }
        t.setSubscriptionStatus(target);
        tenants.saveAndFlush(t);
        if (target == SubscriptionStatus.SUSPENDED) {
            // sign out the business's staff immediately (owners may still sign in to pay)
            jdbc.update("""
                    UPDATE refresh_tokens SET revoked_at = now()
                    WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE tenant_id = ? AND role = 'STAFF')
                    """, id);
        }
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("from", from.name());
        details.put("to", target.name());
        if (req.reason() != null && !req.reason().isBlank()) details.put("reason", req.reason().trim());
        audit.record(t.getId(), admin.userId(), "SUPER_SET_STATUS", "tenant", t.getId(), details);
        return queries.tenant(id);
    }

    @PatchMapping("/tenants/{id}/plan")
    @Transactional
    public TenantSummary setPlan(@CurrentUser AuthPrincipal admin, @PathVariable UUID id, @Valid @RequestBody TenantPlanUpdate req) {
        Tenant t = load(id);
        String from = t.getSubscriptionPlan().name();
        t.setSubscriptionPlan(req.plan());
        tenants.saveAndFlush(t);
        audit.record(t.getId(), admin.userId(), "SUPER_SET_PLAN", "tenant", t.getId(),
                Map.of("from", from, "to", req.plan().name()));
        return queries.tenant(id);
    }

    @PostMapping("/tenants/{id}/extend-trial")
    @Transactional
    public TenantSummary extendTrial(@CurrentUser AuthPrincipal admin, @PathVariable UUID id, @Valid @RequestBody TrialExtension req) {
        Tenant t = load(id);
        Instant base = t.getTrialEndsAt().isAfter(Instant.now()) ? t.getTrialEndsAt() : Instant.now();
        t.setTrialEndsAt(base.plus(Duration.ofDays(req.days())));
        if (t.getSubscriptionStatus() == SubscriptionStatus.SUSPENDED || t.getSubscriptionStatus() == SubscriptionStatus.PENDING_APPROVAL) {
            t.setSubscriptionStatus(SubscriptionStatus.TRIAL);
        }
        tenants.saveAndFlush(t);
        audit.record(t.getId(), admin.userId(), "SUPER_EXTEND_TRIAL", "tenant", t.getId(),
                Map.of("days", req.days(), "trialEndsAt", t.getTrialEndsAt().toString()));
        return queries.tenant(id);
    }

    // ------------------------------------------------------------------ credits

    /** Add or remove message credits. Every change is written to the credit ledger and the audit log. */
    @PostMapping("/tenants/{id}/credits")
    public CreditResult adjustCredits(@CurrentUser AuthPrincipal admin, @PathVariable UUID id,
                                      @Valid @RequestBody CreditAdjustRequest req) {
        CreditService.Kind kind = req.kind() == null ? CreditService.Kind.PURCHASE : req.kind();
        CreditTransaction tx = credits.adjust(id, req.credits(), kind, req.reason(), req.reference(), admin.userId());
        return new CreditResult(tx.balanceAfter(), tx);
    }

    @GetMapping("/tenants/{id}/credits")
    public List<CreditTransaction> tenantCredits(@PathVariable UUID id, @RequestParam(defaultValue = "50") int limit) {
        load(id);
        return credits.recent(id, null, limit);
    }

    @GetMapping("/credits")
    public CreditsCentre creditsCentre(@RequestParam(required = false) String kind,
                                       @RequestParam(defaultValue = "100") int limit) {
        return new CreditsCentre(queries.creditStats(), queries.messagesDaily(), queries.lowBalance(8),
                credits.recent(null, kind, limit));
    }

    // ------------------------------------------------------------------ audit

    @GetMapping("/activity")
    public List<AuditEntry> activity(@RequestParam(required = false) UUID tenantId,
                                     @RequestParam(required = false) String action,
                                     @RequestParam(defaultValue = "100") int limit) {
        return queries.activity(tenantId, action, limit);
    }

    // ------------------------------------------------------------------ helpers

    private Tenant load(UUID id) {
        return tenants.findById(id).orElseThrow(() -> ApiException.notFound("Tenant"));
    }

    private static long num(Map<String, Object> m, String k) {
        Object v = m.get(k);
        return v == null ? 0 : ((Number) v).longValue();
    }
}
