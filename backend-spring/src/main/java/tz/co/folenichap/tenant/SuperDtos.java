package tz.co.folenichap.tenant;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import tz.co.folenichap.tenant.TenantDtos.PlatformMetrics;
import tz.co.folenichap.tenant.TenantDtos.TenantSummary;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Response and request shapes for the platform-owner (super admin) console. */
public final class SuperDtos {

    private SuperDtos() {}

    // ---------- shared ----------
    public record MonthPoint(String month, long count, BigDecimal amount) {}

    public record DayPoint(LocalDate date, long count) {}

    public record Slice(String key, long count) {}

    public record CreditTransaction(UUID id, UUID tenantId, String businessName, String slug, int delta, int balanceAfter,
                                    String kind, String reason, String reference, String createdBy, Instant createdAt) {}

    public record CreditStats(long totalBalance, long issued30d, long removed30d, long used30d, long lowBalanceTenants) {}

    public record AuditEntry(long id, UUID tenantId, String businessName, String actorName, String action,
                             String entityType, JsonNode details, Instant createdAt) {}

    // ---------- overview ----------
    public record AttentionItem(String type, UUID tenantId, String businessName, String slug, String detail, Instant at) {}

    public record TopTenant(UUID id, String businessName, String slug, String plan, String status, long tickets30d,
                            long completed30d) {}

    public record Overview(PlatformMetrics metrics, List<MonthPoint> signups, List<MonthPoint> revenue,
                           List<DayPoint> ticketsDaily, List<Slice> planMix, List<Slice> statusMix,
                           List<TopTenant> topTenants, List<AttentionItem> attention, CreditStats credits,
                           List<AuditEntry> recentActivity) {}

    // ---------- tenant detail ----------
    public record OwnerInfo(UUID id, String fullName, String email, String phone, Instant lastLoginAt) {}

    public record BranchLite(UUID id, String name, String address, boolean main, boolean active) {}

    public record StaffLite(UUID id, String fullName, String email, String role, String counterLabel, boolean active,
                            Instant lastLoginAt) {}

    public record PaymentLite(UUID id, String type, String provider, BigDecimal amount, String currency, String status,
                              String reference, Instant createdAt) {}

    public record Usage(long tickets30d, long completed30d, long noShows30d, BigDecimal avgWaitMinutes,
                        long messagesSent30d, BigDecimal feeRevenue30d, long appointments30d, long servicesCount) {}

    public record TenantDetail(TenantSummary summary, String businessCategory, String timezone, String defaultLanguage,
                               OwnerInfo owner, Usage usage, List<DayPoint> ticketsDaily, List<BranchLite> branches,
                               List<StaffLite> staff, List<PaymentLite> payments, List<CreditTransaction> credits,
                               List<AuditEntry> activity) {}

    // ---------- credits centre ----------
    public record LowBalanceTenant(UUID id, String businessName, String slug, String plan, String status, int credits,
                                   long used30d, Integer daysLeft) {}

    public record CreditsCentre(CreditStats stats, List<DayPoint> usageDaily, List<LowBalanceTenant> lowBalance,
                                List<CreditTransaction> transactions) {}

    // ---------- requests ----------
    /** credits is positive for PURCHASE/BONUS/REFUND, removed for DEDUCTION, signed for CORRECTION. */
    public record CreditAdjustRequest(@NotNull Integer credits,
                                      CreditService.Kind kind,
                                      @Size(max = 300) String reason,
                                      @Size(max = 80) String reference) {}

    public record CreditResult(int balance, CreditTransaction transaction) {}
}
