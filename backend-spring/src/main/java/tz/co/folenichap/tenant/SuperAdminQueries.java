package tz.co.folenichap.tenant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.SqlParameterValue;
import org.springframework.stereotype.Service;
import tz.co.folenichap.common.ApiException;
import tz.co.folenichap.tenant.SuperDtos.AttentionItem;
import tz.co.folenichap.tenant.SuperDtos.AuditEntry;
import tz.co.folenichap.tenant.SuperDtos.BranchLite;
import tz.co.folenichap.tenant.SuperDtos.CreditStats;
import tz.co.folenichap.tenant.SuperDtos.DayPoint;
import tz.co.folenichap.tenant.SuperDtos.LowBalanceTenant;
import tz.co.folenichap.tenant.SuperDtos.MonthPoint;
import tz.co.folenichap.tenant.SuperDtos.OwnerInfo;
import tz.co.folenichap.tenant.SuperDtos.PaymentLite;
import tz.co.folenichap.tenant.SuperDtos.Slice;
import tz.co.folenichap.tenant.SuperDtos.StaffLite;
import tz.co.folenichap.tenant.SuperDtos.TopTenant;
import tz.co.folenichap.tenant.SuperDtos.Usage;
import tz.co.folenichap.tenant.TenantDtos.TenantSummary;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Read-only, SQL-based aggregates for the platform owner console. */
@Service
@RequiredArgsConstructor
public class SuperAdminQueries {

    /** A tenant is "low on credits" below this balance (only matters where alerts are enabled). */
    public static final int LOW_CREDIT_THRESHOLD = 30;

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    // ------------------------------------------------------------------ tenants

    private static final String TENANT_SUMMARY_SQL = """
            SELECT t.*,
                   (SELECT count(*) FROM queue_tickets q WHERE q.tenant_id = t.id AND q.queue_date >= current_date - 30) AS tickets_30d,
                   (SELECT count(*) FROM users u WHERE u.tenant_id = t.id AND u.is_active) AS staff,
                   (SELECT count(*) FROM branches b WHERE b.tenant_id = t.id AND b.is_active) AS branch_count,
                   (SELECT count(*) FROM notification_log n WHERE n.tenant_id = t.id AND n.status = 'SENT'
                      AND n.created_at > now() - interval '30 days') AS messages_30d,
                   (SELECT max(q.joined_at) FROM queue_tickets q WHERE q.tenant_id = t.id) AS last_activity,
                   (SELECT u.full_name FROM users u WHERE u.tenant_id = t.id AND u.role = 'TENANT_ADMIN'
                      ORDER BY u.created_at LIMIT 1) AS owner_name
            FROM tenants t
            """;

    public List<TenantSummary> tenants() {
        return jdbc.query(TENANT_SUMMARY_SQL + " ORDER BY t.created_at DESC", (rs, i) -> summary(rs));
    }

    public TenantSummary tenant(UUID id) {
        List<TenantSummary> list = jdbc.query(TENANT_SUMMARY_SQL + " WHERE t.id = ?", (rs, i) -> summary(rs), id);
        if (list.isEmpty()) throw ApiException.notFound("Tenant");
        return list.get(0);
    }

    private TenantSummary summary(ResultSet rs) throws SQLException {
        return new TenantSummary(rs.getObject("id", UUID.class), rs.getString("business_name"), rs.getString("slug"),
                rs.getString("email"), rs.getString("phone"), rs.getString("subscription_plan"),
                rs.getString("subscription_status"), instant(rs.getTimestamp("trial_ends_at")),
                instant(rs.getTimestamp("current_period_ends_at")), rs.getInt("sms_credits"),
                instant(rs.getTimestamp("created_at")), rs.getLong("tickets_30d"), rs.getLong("staff"),
                rs.getString("business_category"), rs.getString("owner_name"), rs.getLong("branch_count"),
                rs.getLong("messages_30d"), instant(rs.getTimestamp("last_activity")));
    }

    // ------------------------------------------------------------------ overview

    public List<MonthPoint> signupsByMonth() {
        return jdbc.query("""
                WITH months AS (
                    SELECT date_trunc('month', current_date) - (g * interval '1 month') AS m FROM generate_series(0, 11) g
                )
                SELECT to_char(months.m, 'YYYY-MM') AS month, count(t.id) AS n
                FROM months LEFT JOIN tenants t ON date_trunc('month', t.created_at AT TIME ZONE 'Africa/Dar_es_Salaam') = months.m
                GROUP BY months.m ORDER BY months.m
                """, (rs, i) -> new MonthPoint(rs.getString("month"), rs.getLong("n"), null));
    }

    public List<MonthPoint> subscriptionRevenueByMonth() {
        return jdbc.query("""
                WITH months AS (
                    SELECT date_trunc('month', current_date) - (g * interval '1 month') AS m FROM generate_series(0, 11) g
                )
                SELECT to_char(months.m, 'YYYY-MM') AS month, count(p.id) AS n, COALESCE(sum(p.amount), 0) AS amount
                FROM months LEFT JOIN payments p
                  ON p.payment_type = 'SAAS_SUBSCRIPTION' AND p.status = 'SUCCESS'
                 AND date_trunc('month', p.paid_at AT TIME ZONE 'Africa/Dar_es_Salaam') = months.m
                GROUP BY months.m ORDER BY months.m
                """, (rs, i) -> new MonthPoint(rs.getString("month"), rs.getLong("n"), rs.getBigDecimal("amount")));
    }

    public List<DayPoint> ticketsDaily(UUID tenantIdOrNull) {
        return jdbc.query("""
                WITH days AS (SELECT (current_date - g)::date AS d FROM generate_series(0, 29) g)
                SELECT days.d, count(q.id) AS n
                FROM days LEFT JOIN queue_tickets q ON q.queue_date = days.d AND (CAST(? AS uuid) IS NULL OR q.tenant_id = CAST(? AS uuid))
                GROUP BY days.d ORDER BY days.d
                """, (rs, i) -> new DayPoint(rs.getDate("d").toLocalDate(), rs.getLong("n")),
                uuid(tenantIdOrNull), uuid(tenantIdOrNull));
    }

    public List<DayPoint> messagesDaily() {
        return jdbc.query("""
                WITH days AS (SELECT (current_date - g)::date AS d FROM generate_series(0, 29) g)
                SELECT days.d, count(n.id) AS n
                FROM days LEFT JOIN notification_log n
                  ON n.status = 'SENT' AND (n.created_at AT TIME ZONE 'Africa/Dar_es_Salaam')::date = days.d
                GROUP BY days.d ORDER BY days.d
                """, (rs, i) -> new DayPoint(rs.getDate("d").toLocalDate(), rs.getLong("n")));
    }

    public List<Slice> planMix() {
        return jdbc.query("""
                SELECT CASE WHEN subscription_status = 'TRIAL' THEN 'TRIAL' ELSE subscription_plan END AS k, count(*) AS n
                FROM tenants WHERE subscription_status IN ('TRIAL', 'ACTIVE', 'PAST_DUE')
                GROUP BY 1 ORDER BY 2 DESC
                """, (rs, i) -> new Slice(rs.getString("k"), rs.getLong("n")));
    }

    public List<Slice> statusMix() {
        return jdbc.query("SELECT subscription_status AS k, count(*) AS n FROM tenants GROUP BY 1 ORDER BY 2 DESC",
                (rs, i) -> new Slice(rs.getString("k"), rs.getLong("n")));
    }

    public List<TopTenant> topTenants(int limit) {
        return jdbc.query("""
                SELECT t.id, t.business_name, t.slug, t.subscription_plan, t.subscription_status,
                       count(q.id) AS tickets, count(q.id) FILTER (WHERE q.status = 'COMPLETED') AS completed
                FROM tenants t JOIN queue_tickets q ON q.tenant_id = t.id AND q.queue_date >= current_date - 30
                GROUP BY t.id ORDER BY tickets DESC LIMIT ?
                """, (rs, i) -> new TopTenant(rs.getObject("id", UUID.class), rs.getString("business_name"),
                rs.getString("slug"), rs.getString("subscription_plan"), rs.getString("subscription_status"),
                rs.getLong("tickets"), rs.getLong("completed")), limit);
    }

    /** Things the owner should act on today, most urgent first. */
    public List<AttentionItem> attention() {
        List<AttentionItem> items = new ArrayList<>();
        items.addAll(jdbc.query("""
                SELECT id, business_name, slug, created_at FROM tenants WHERE subscription_status = 'PENDING_APPROVAL'
                ORDER BY created_at
                """, (rs, i) -> new AttentionItem("PENDING_APPROVAL", rs.getObject("id", UUID.class),
                rs.getString("business_name"), rs.getString("slug"), null, instant(rs.getTimestamp("created_at")))));
        items.addAll(jdbc.query("""
                SELECT id, business_name, slug, current_period_ends_at FROM tenants WHERE subscription_status = 'PAST_DUE'
                ORDER BY current_period_ends_at
                """, (rs, i) -> new AttentionItem("PAST_DUE", rs.getObject("id", UUID.class),
                rs.getString("business_name"), rs.getString("slug"), null, instant(rs.getTimestamp("current_period_ends_at")))));
        items.addAll(jdbc.query("""
                SELECT id, business_name, slug, trial_ends_at FROM tenants
                WHERE subscription_status = 'TRIAL' AND trial_ends_at < now() + interval '3 days'
                ORDER BY trial_ends_at
                """, (rs, i) -> new AttentionItem("TRIAL_ENDING", rs.getObject("id", UUID.class),
                rs.getString("business_name"), rs.getString("slug"), null, instant(rs.getTimestamp("trial_ends_at")))));
        items.addAll(jdbc.query("""
                SELECT id, business_name, slug, sms_credits FROM tenants
                WHERE sms_credits < ? AND (subscription_status = 'TRIAL' OR (subscription_plan = 'PRO' AND subscription_status IN ('ACTIVE', 'PAST_DUE')))
                ORDER BY sms_credits
                """, (rs, i) -> new AttentionItem("LOW_CREDITS", rs.getObject("id", UUID.class),
                rs.getString("business_name"), rs.getString("slug"), String.valueOf(rs.getInt("sms_credits")), null),
                LOW_CREDIT_THRESHOLD));
        return items;
    }

    // ------------------------------------------------------------------ credits

    public CreditStats creditStats() {
        return jdbc.queryForObject("""
                SELECT (SELECT COALESCE(sum(sms_credits), 0) FROM tenants) AS balance,
                       (SELECT COALESCE(sum(delta) FILTER (WHERE delta > 0), 0) FROM credit_transactions
                          WHERE created_at > now() - interval '30 days') AS issued,
                       (SELECT COALESCE(-sum(delta) FILTER (WHERE delta < 0), 0) FROM credit_transactions
                          WHERE created_at > now() - interval '30 days') AS removed,
                       (SELECT count(*) FROM notification_log WHERE status = 'SENT'
                          AND created_at > now() - interval '30 days') AS used,
                       (SELECT count(*) FROM tenants WHERE sms_credits < ?
                          AND (subscription_status = 'TRIAL' OR (subscription_plan = 'PRO' AND subscription_status IN ('ACTIVE', 'PAST_DUE')))) AS low
                """, (rs, i) -> new CreditStats(rs.getLong("balance"), rs.getLong("issued"), rs.getLong("removed"),
                rs.getLong("used"), rs.getLong("low")), LOW_CREDIT_THRESHOLD);
    }

    /** Tenants closest to running out, with a days-left estimate from their 30-day usage. */
    public List<LowBalanceTenant> lowBalance(int limit) {
        return jdbc.query("""
                SELECT t.id, t.business_name, t.slug, t.subscription_plan, t.subscription_status, t.sms_credits,
                       (SELECT count(*) FROM notification_log n WHERE n.tenant_id = t.id AND n.status = 'SENT'
                          AND n.created_at > now() - interval '30 days') AS used
                FROM tenants t
                WHERE t.subscription_status IN ('TRIAL', 'ACTIVE', 'PAST_DUE')
                ORDER BY (t.sms_credits < ?) DESC, t.sms_credits ASC
                LIMIT ?
                """, (rs, i) -> {
            long used = rs.getLong("used");
            int credits = rs.getInt("sms_credits");
            Integer daysLeft = used == 0 ? null : (int) Math.floor(credits / (used / 30.0));
            return new LowBalanceTenant(rs.getObject("id", UUID.class), rs.getString("business_name"), rs.getString("slug"),
                    rs.getString("subscription_plan"), rs.getString("subscription_status"), credits, used, daysLeft);
        }, LOW_CREDIT_THRESHOLD, limit);
    }

    // ------------------------------------------------------------------ tenant detail parts

    public OwnerInfo owner(UUID tenantId) {
        List<OwnerInfo> list = jdbc.query("""
                SELECT id, full_name, email, phone, last_login_at FROM users
                WHERE tenant_id = ? AND role = 'TENANT_ADMIN' ORDER BY created_at LIMIT 1
                """, (rs, i) -> new OwnerInfo(rs.getObject("id", UUID.class), rs.getString("full_name"),
                rs.getString("email"), rs.getString("phone"), instant(rs.getTimestamp("last_login_at"))), tenantId);
        return list.isEmpty() ? null : list.get(0);
    }

    public Usage usage(UUID tenantId) {
        return jdbc.queryForObject("""
                SELECT (SELECT count(*) FROM queue_tickets WHERE tenant_id = ? AND queue_date >= current_date - 30) AS tickets,
                       (SELECT count(*) FROM queue_tickets WHERE tenant_id = ? AND queue_date >= current_date - 30 AND status = 'COMPLETED') AS completed,
                       (SELECT count(*) FROM queue_tickets WHERE tenant_id = ? AND queue_date >= current_date - 30 AND status = 'NO_SHOW') AS no_shows,
                       (SELECT round((avg(extract(epoch FROM (called_at - joined_at))) / 60)::numeric, 1) FROM queue_tickets
                          WHERE tenant_id = ? AND queue_date >= current_date - 30 AND called_at IS NOT NULL) AS avg_wait,
                       (SELECT count(*) FROM notification_log WHERE tenant_id = ? AND status = 'SENT' AND created_at > now() - interval '30 days') AS messages,
                       (SELECT COALESCE(sum(amount), 0) FROM payments WHERE tenant_id = ? AND payment_type = 'BOOKING_FEE'
                          AND status = 'SUCCESS' AND paid_at > now() - interval '30 days') AS revenue,
                       (SELECT count(*) FROM appointments WHERE tenant_id = ? AND appointment_date >= current_date - 30) AS appointments,
                       (SELECT count(*) FROM services WHERE tenant_id = ? AND is_active) AS services
                """, (rs, i) -> new Usage(rs.getLong("tickets"), rs.getLong("completed"), rs.getLong("no_shows"),
                rs.getBigDecimal("avg_wait"), rs.getLong("messages"), rs.getBigDecimal("revenue"),
                rs.getLong("appointments"), rs.getLong("services")),
                tenantId, tenantId, tenantId, tenantId, tenantId, tenantId, tenantId, tenantId);
    }

    public List<BranchLite> branches(UUID tenantId) {
        return jdbc.query("SELECT id, name, address, is_main, is_active FROM branches WHERE tenant_id = ? ORDER BY is_main DESC, name",
                (rs, i) -> new BranchLite(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("address"),
                        rs.getBoolean("is_main"), rs.getBoolean("is_active")), tenantId);
    }

    public List<StaffLite> staff(UUID tenantId) {
        return jdbc.query("""
                SELECT id, full_name, email, role, counter_label, is_active, last_login_at FROM users
                WHERE tenant_id = ? ORDER BY role DESC, full_name
                """, (rs, i) -> new StaffLite(rs.getObject("id", UUID.class), rs.getString("full_name"), rs.getString("email"),
                rs.getString("role"), rs.getString("counter_label"), rs.getBoolean("is_active"),
                instant(rs.getTimestamp("last_login_at"))), tenantId);
    }

    public List<PaymentLite> payments(UUID tenantId, int limit) {
        return jdbc.query("""
                SELECT id, payment_type, provider, amount, currency, status, external_reference, created_at
                FROM payments WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?
                """, (rs, i) -> new PaymentLite(rs.getObject("id", UUID.class), rs.getString("payment_type"),
                rs.getString("provider"), rs.getBigDecimal("amount"), rs.getString("currency"), rs.getString("status"),
                rs.getString("external_reference"), instant(rs.getTimestamp("created_at"))), tenantId, limit);
    }

    // ------------------------------------------------------------------ audit feed

    public List<AuditEntry> activity(UUID tenantIdOrNull, String actionPrefix, int limit) {
        int lim = Math.max(1, Math.min(500, limit));
        StringBuilder sql = new StringBuilder("""
                SELECT a.id, a.tenant_id, t.business_name, u.full_name AS actor, a.action, a.entity_type,
                       a.details::text AS details, a.created_at
                FROM audit_log a
                LEFT JOIN tenants t ON t.id = a.tenant_id
                LEFT JOIN users u ON u.id = a.user_id
                WHERE 1 = 1
                """);
        List<Object> args = new ArrayList<>();
        if (tenantIdOrNull != null) { sql.append(" AND a.tenant_id = ?"); args.add(tenantIdOrNull); }
        if (actionPrefix != null && !actionPrefix.isBlank()) { sql.append(" AND a.action LIKE ?"); args.add("%" + actionPrefix.toUpperCase() + "%"); }
        sql.append(" ORDER BY a.created_at DESC LIMIT ").append(lim);
        return jdbc.query(sql.toString(), (rs, i) -> new AuditEntry(rs.getLong("id"), rs.getObject("tenant_id", UUID.class),
                rs.getString("business_name"), rs.getString("actor"), rs.getString("action"), rs.getString("entity_type"),
                json(rs.getString("details")), instant(rs.getTimestamp("created_at"))), args.toArray());
    }

    // ------------------------------------------------------------------ helpers

    private JsonNode json(String s) {
        if (s == null) return null;
        try {
            return mapper.readTree(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static SqlParameterValue uuid(UUID id) {
        return new SqlParameterValue(Types.OTHER, id);
    }

    static Instant instant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
