-- =====================================================================
-- V4: message-credit ledger
-- Every change to tenants.sms_credits made by a person or a billing event is recorded here,
-- so the platform owner can see who added/removed credits, why, and the balance afterwards.
-- (Per-message usage is already recorded in notification_log.)
--
-- Idempotent on purpose: the table may already have been created by hand in the online
-- database before this migration ran, so every statement uses IF NOT EXISTS.
-- =====================================================================
CREATE TABLE IF NOT EXISTS credit_transactions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    delta          INT  NOT NULL,
    balance_after  INT  NOT NULL,
    kind           VARCHAR(20)  NOT NULL,
    reason         VARCHAR(300) NOT NULL,
    reference      VARCHAR(80),
    created_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_credit_delta   CHECK (delta <> 0),
    CONSTRAINT ck_credit_balance CHECK (balance_after >= 0),
    CONSTRAINT ck_credit_kind    CHECK (kind IN ('PURCHASE', 'BONUS', 'REFUND', 'CORRECTION', 'PLAN_RENEWAL', 'DEDUCTION'))
);
CREATE INDEX IF NOT EXISTS idx_credit_tx_tenant_created ON credit_transactions (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_tx_created ON credit_transactions (created_at DESC);

-- fast platform-wide usage counts for the credits dashboard
CREATE INDEX IF NOT EXISTS idx_notif_status_created ON notification_log (status, created_at);
