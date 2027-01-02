package tz.co.folenichap.tenant;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.SqlParameterValue;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tz.co.folenichap.common.ApiException;
import tz.co.folenichap.common.AuditService;
import tz.co.folenichap.tenant.SuperDtos.CreditTransaction;

import java.sql.Timestamp;
import java.sql.Types;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Message-credit balance changes with a full ledger (who, how many, why, balance after).
 * The balance update is a single atomic SQL statement, so concurrent message sends
 * (which debit the same column) can never be lost or push the balance below zero.
 */
@Service
@RequiredArgsConstructor
public class CreditService {

    public enum Kind { PURCHASE, BONUS, REFUND, CORRECTION, PLAN_RENEWAL, DEDUCTION }

    private static final int MAX_ADJUSTMENT = 100_000;

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    /**
     * Adds (positive) or removes (negative) credits and writes a ledger row.
     * PURCHASE / BONUS / REFUND must add, DEDUCTION must remove, CORRECTION may do either.
     */
    @Transactional
    public CreditTransaction adjust(UUID tenantId, int requested, Kind kind, String reason, String reference, UUID actorId) {
        if (requested == 0 || Math.abs(requested) > MAX_ADJUSTMENT) {
            throw ApiException.badRequest("INVALID_CREDITS", "Credits must be between 1 and " + MAX_ADJUSTMENT);
        }
        if (kind == Kind.PLAN_RENEWAL) {
            throw ApiException.badRequest("INVALID_KIND", "Plan renewals are recorded automatically");
        }
        int delta = switch (kind) {
            case DEDUCTION -> -Math.abs(requested);
            case CORRECTION -> requested;
            default -> Math.abs(requested);
        };
        String cleanReason = reason == null || reason.isBlank() ? defaultReason(kind) : reason.trim();
        String cleanRef = reference == null || reference.isBlank() ? null : reference.trim();

        List<Integer> balance = jdbc.query(
                "UPDATE tenants SET sms_credits = sms_credits + ? WHERE id = ? AND sms_credits + ? >= 0 RETURNING sms_credits",
                (rs, i) -> rs.getInt(1), delta, tenantId, delta);
        if (balance.isEmpty()) {
            Integer current = jdbc.query("SELECT sms_credits FROM tenants WHERE id = ?",
                    rs -> rs.next() ? rs.getInt(1) : null, tenantId);
            if (current == null) {
                throw ApiException.notFound("Tenant");
            }
            throw ApiException.conflict("INSUFFICIENT_CREDITS",
                    "Cannot remove " + Math.abs(delta) + " credits: the balance is only " + current);
        }
        CreditTransaction tx = insert(tenantId, delta, balance.get(0), kind, cleanReason, cleanRef, actorId);

        Map<String, Object> details = new LinkedHashMap<>();
        details.put("delta", delta);
        details.put("balanceAfter", tx.balanceAfter());
        details.put("kind", kind.name());
        details.put("reason", cleanReason);
        if (cleanRef != null) details.put("reference", cleanRef);
        audit.record(tenantId, actorId, delta > 0 ? "SUPER_ADD_CREDITS" : "SUPER_REMOVE_CREDITS", "tenant", tenantId, details);
        return tx;
    }

    /** Records a change whose balance was already applied elsewhere (e.g. Pro renewal in PaymentService). */
    public void recordApplied(UUID tenantId, int delta, int balanceAfter, Kind kind, String reason, String reference) {
        if (delta == 0) return;
        insert(tenantId, delta, Math.max(0, balanceAfter), kind, reason, reference, null);
    }

    public List<CreditTransaction> recent(UUID tenantIdOrNull, String kindOrNull, int limit) {
        int lim = Math.max(1, Math.min(500, limit));
        StringBuilder sql = new StringBuilder("""
                SELECT c.id, c.tenant_id, t.business_name, t.slug, c.delta, c.balance_after, c.kind, c.reason, c.reference,
                       u.full_name AS actor, c.created_at
                FROM credit_transactions c
                JOIN tenants t ON t.id = c.tenant_id
                LEFT JOIN users u ON u.id = c.created_by
                WHERE 1 = 1
                """);
        List<Object> args = new java.util.ArrayList<>();
        if (tenantIdOrNull != null) { sql.append(" AND c.tenant_id = ?"); args.add(tenantIdOrNull); }
        if (kindOrNull != null && !kindOrNull.isBlank()) { sql.append(" AND c.kind = ?"); args.add(kindOrNull); }
        sql.append(" ORDER BY c.created_at DESC LIMIT ").append(lim);
        return jdbc.query(sql.toString(), (rs, i) -> new CreditTransaction(
                rs.getObject("id", UUID.class), rs.getObject("tenant_id", UUID.class), rs.getString("business_name"),
                rs.getString("slug"), rs.getInt("delta"), rs.getInt("balance_after"), rs.getString("kind"),
                rs.getString("reason"), rs.getString("reference"), rs.getString("actor"),
                rs.getTimestamp("created_at").toInstant()), args.toArray());
    }

    private CreditTransaction insert(UUID tenantId, int delta, int balanceAfter, Kind kind, String reason,
                                     String reference, UUID actorId) {
        return jdbc.query("""
                WITH ins AS (
                    INSERT INTO credit_transactions (tenant_id, delta, balance_after, kind, reason, reference, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    RETURNING *
                )
                SELECT ins.id, ins.tenant_id, t.business_name, t.slug, ins.delta, ins.balance_after, ins.kind, ins.reason,
                       ins.reference, u.full_name AS actor, ins.created_at
                FROM ins JOIN tenants t ON t.id = ins.tenant_id LEFT JOIN users u ON u.id = ins.created_by
                """, rs -> {
            rs.next();
            Timestamp at = rs.getTimestamp("created_at");
            return new CreditTransaction(rs.getObject("id", UUID.class), rs.getObject("tenant_id", UUID.class),
                    rs.getString("business_name"), rs.getString("slug"), rs.getInt("delta"), rs.getInt("balance_after"),
                    rs.getString("kind"), rs.getString("reason"), rs.getString("reference"), rs.getString("actor"),
                    at.toInstant());
        }, tenantId, delta, balanceAfter, kind.name(), truncate(reason, 300), truncate(reference, 80),
                new SqlParameterValue(Types.OTHER, actorId));
    }

    private static String defaultReason(Kind kind) {
        return switch (kind) {
            case PURCHASE -> "Credit purchase";
            case BONUS -> "Promotional bonus";
            case REFUND -> "Refund for failed messages";
            case CORRECTION -> "Balance correction";
            case PLAN_RENEWAL -> "Pro plan monthly credits";
            case DEDUCTION -> "Credits removed";
        };
    }

    private static String truncate(String s, int max) {
        return s == null ? null : s.length() > max ? s.substring(0, max) : s;
    }
}
