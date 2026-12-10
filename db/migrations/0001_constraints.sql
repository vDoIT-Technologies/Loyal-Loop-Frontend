-- LoyalLoop — constraints and partial indexes from the schema PDF that Prisma can't express.
-- Apply after the Prisma-generated init migration (create it with `prisma migrate dev --create-only`
-- and append this file's contents).

-- shops
ALTER TABLE shops ADD CONSTRAINT shops_wallet_balance_nonneg CHECK (wallet_balance_paise >= 0);

-- users: platform admin has no shop; everyone else has one
ALTER TABLE users ADD CONSTRAINT users_admin_has_no_shop CHECK ((role = 'super_admin') = (shop_id IS NULL));

-- memberships
ALTER TABLE memberships ADD CONSTRAINT memberships_points_nonneg CHECK (points_balance >= 0);

-- loyalty_rules
ALTER TABLE loyalty_rules ADD CONSTRAINT loyalty_rules_ppr_range CHECK (points_per_100_rupees BETWEEN 1 AND 100);
ALTER TABLE loyalty_rules ADD CONSTRAINT loyalty_rules_expiry_range CHECK (expiry_days BETWEEN 0 AND 1095);

-- points_ledger (append-only)
ALTER TABLE points_ledger ADD CONSTRAINT points_ledger_points_nonzero CHECK (points <> 0);
CREATE INDEX points_ledger_dup_bill_idx   ON points_ledger (shop_id, bill_no, created_at) WHERE bill_no IS NOT NULL;
CREATE INDEX points_ledger_staff_earn_idx ON points_ledger (staff_id, created_at)        WHERE type = 'earn';
CREATE INDEX points_ledger_expiry_idx     ON points_ledger (expires_at)                  WHERE type = 'earn' AND expired_at IS NULL;

-- rewards
ALTER TABLE rewards ADD CONSTRAINT rewards_cost_positive CHECK (points_cost > 0);

-- campaigns
CREATE INDEX campaigns_scheduler_idx ON campaigns (status, scheduled_at) WHERE status = 'scheduled';

-- message_logs: 2 campaigns / customer / week cap
CREATE INDEX message_logs_campaign_cap_idx ON message_logs (shop_id, customer_id, created_at) WHERE campaign_id IS NOT NULL;

-- wallet_transactions (append-only)
ALTER TABLE wallet_transactions ADD CONSTRAINT wallet_txn_amount_nonzero CHECK (amount_paise <> 0);
ALTER TABLE wallet_transactions ADD CONSTRAINT wallet_txn_balance_nonneg CHECK (balance_after_paise >= 0);

-- payment_orders
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_min_topup CHECK (amount_paise >= 10000);

-- platform_pricing: single row
ALTER TABLE platform_pricing ADD CONSTRAINT platform_pricing_single_row CHECK (id = 1);

-- invoices: invoice numbers come from a sequence so they never repeat or skip
CREATE SEQUENCE IF NOT EXISTS invoice_no_seq START 1;

-- Append-only tables: the app role gets no UPDATE/DELETE (points_ledger may only set expired_at)
REVOKE UPDATE, DELETE ON points_ledger, wallet_transactions, audit_logs FROM loyalloop_app;
GRANT UPDATE (expired_at) ON points_ledger TO loyalloop_app;
