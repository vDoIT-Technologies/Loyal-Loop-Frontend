/**
 * Database row types — one interface per table in db/schema.prisma (= the schema PDF).
 * Shared by the API types (src/api/types.ts) and the mock backend (src/mocks).
 * JSON representation: uuid/text → string, bigint/int → number (integer paise), timestamptz → ISO string,
 * date → "YYYY-MM-DD", jsonb → object, text[] → string[], inet → string.
 * Keep this file in lock-step with db/schema.prisma.
 */

// ─── enums ───
export type ShopCategory = "cafe" | "bakery" | "salon" | "gym" | "clothing" | "grocery" | "other";
export type PlanCode = "basic" | "growth" | "multi_outlet";
export type ShopStatus = "trial" | "active" | "past_due" | "suspended";
export type UserRole = "super_admin" | "owner" | "staff";
export type ConsentSource = "qr_join" | "customer_portal";
export type LedgerType = "earn" | "redeem" | "bonus" | "referral" | "expire" | "adjust" | "reverse";
export type TemplateCategory = "utility" | "marketing" | "authentication";
export type TemplateStatus = "approved" | "pending" | "rejected";
export type SegmentKey = "all" | "not_visited_30d" | "birthday_this_week" | "top_customers" | "new_this_month" | "points_expiring";
export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "failed" | "blocked";
export type MessageChannel = "whatsapp" | "email" | "sms";
export type MessageStatus = "queued" | "sent" | "delivered" | "read" | "failed" | "skipped";
export type WalletTxnType = "topup" | "debit" | "refund" | "hold" | "release";
export type OrderPurpose = "wallet_topup";
export type OrderStatus = "created" | "paid" | "failed";
export type WebhookProvider = "razorpay" | "whatsapp";
export type PlanPer = "shop" | "outlet";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "halted" | "cancelled";

// ─── tables ───
export interface ShopRow {
  id: string; name: string; slug: string; logo_key: string | null; category: ShopCategory; gst_number: string | null; state: string;
  plan: PlanCode; status: ShopStatus; trial_ends_at: string; wallet_balance_paise: number; ai_enabled: boolean; created_at: string; updated_at: string;
}
export interface OutletRow { id: string; shop_id: string; name: string; address: string; created_at: string }
export interface UserRow {
  id: string; shop_id: string | null; outlet_id: string | null; name: string; email: string; password_hash: string | null; google_sub: string | null;
  role: UserRole; active: boolean; weekly_summary_subscribed?: boolean; invite_token_hash: string | null; invite_expires_at: string | null; last_login_at: string | null; created_at: string;
}
export interface RefreshTokenRow {
  id: string; user_id: string; token_hash: string; family_id: string; expires_at: string; revoked_at: string | null; ip: string | null; user_agent: string | null; created_at: string;
}
export interface CustomerRow { id: string; phone_e164: string; name: string | null; birthday: string | null; created_at: string }
export interface MembershipRow {
  id: string; shop_id: string; customer_id: string; points_balance: number; total_spent_paise: number; visits: number; last_visit_at: string | null;
  referral_code: string; referred_by: string | null; whatsapp_opt_in: boolean; consent_source: ConsentSource | null; consent_at: string | null;
  consent_ip: string | null; opted_out_at: string | null; created_at: string;
}
export interface LoyaltyRuleRow {
  shop_id: string; points_per_100_rupees: number; min_bill_paise: number; expiry_days: number; welcome_bonus: number; referral_bonus: number;
  birthday_bonus: number; max_bill_paise: number; staff_daily_points_limit: number; updated_at: string;
}
export interface RuleSnapshot { points_per_100_rupees: number; min_bill_paise: number; expiry_days: number }
export interface PointsLedgerRow {
  id: string; shop_id: string; membership_id: string; type: LedgerType; points: number; bill_amount_paise: number | null; bill_no: string | null;
  outlet_id: string | null; staff_id: string | null; idempotency_key: string | null; rule_snapshot: RuleSnapshot | null; expires_at: string | null;
  expired_at: string | null; reverse_of: string | null; note: string | null; created_at: string;
}
export interface RewardRow { id: string; shop_id: string; title: string; points_cost: number; active: boolean; created_at: string; updated_at: string }
export interface RedemptionRow {
  id: string; shop_id: string; membership_id: string; reward_id: string; ledger_id: string; staff_id: string | null; outlet_id: string | null;
  otp_verified_at: string; created_at: string;
}
export interface WhatsAppTemplateRow {
  id: string; name: string; category: TemplateCategory; language: string; body: string; variables: string[]; status: TemplateStatus;
  meta_template_id: string | null; twilio_content_sid?: string | null; updated_at: string;
}
export interface CampaignRow {
  id: string; shop_id: string; name: string; segment_key: SegmentKey; template_id: string; variables: Record<string, string>; scheduled_at: string | null;
  status: CampaignStatus; block_reason: string | null; recipient_count: number; estimated_cost_paise: number; actual_cost_paise: number;
  delivered: number; read: number; came_back: number; revenue_paise: number; created_by: string; sent_at: string | null; created_at: string;
}
export interface MessageLogRow {
  id: string; shop_id: string | null; customer_id: string | null; campaign_id: string | null; template: string; channel: MessageChannel; to: string;
  body: string; status: MessageStatus; provider_message_id: string | null; cost_paise: number; error: string | null; created_at: string; updated_at: string;
}
export interface WalletTransactionRow {
  id: string; shop_id: string; type: WalletTxnType; amount_paise: number; balance_after_paise: number; ref_type: "payment" | "message" | "campaign" | null;
  ref_id: string | null; note: string; created_at: string;
}
export interface PaymentOrderRow {
  id: string; shop_id: string; razorpay_order_id: string; amount_paise: number; purpose: OrderPurpose; status: OrderStatus;
  razorpay_payment_id: string | null; paid_at: string | null; created_at: string;
}
export interface ProcessedWebhookRow { id: string; provider: WebhookProvider; event_id: string; received_at: string }
export interface PlanRow { code: PlanCode; name: string; price_paise: number; per: PlanPer; max_outlets: number; features: string[]; active: boolean }
export interface PlatformPricingRow { id: 1; utility_paise: number; marketing_paise: number; authentication_paise: number; updated_at: string }
export interface SubscriptionRow {
  shop_id: string; plan: PlanCode; razorpay_subscription_id: string | null; status: SubscriptionStatus; current_period_end: string;
  cancelled_at: string | null; updated_at: string;
}
export interface InvoiceRow {
  id: string; shop_id: string; invoice_no: string; amount_paise: number; gst_paise: number; total_paise: number; period_start: string; period_end: string;
  razorpay_payment_id: string | null; pdf_key: string | null; created_at: string;
}
export interface AuditLogRow {
  id: string | number; shop_id: string | null; user_id: string | null; user_name: string; action: string; entity: string; entity_id: string;
  before: unknown; after: unknown; ip: string | null; request_id: string | null; created_at: string;
}

/** The whole database: table name → rows (names exactly as in the PDF). */
export interface Tables {
  shops: ShopRow[];
  outlets: OutletRow[];
  users: UserRow[];
  refresh_tokens: RefreshTokenRow[];
  customers: CustomerRow[];
  memberships: MembershipRow[];
  loyalty_rules: LoyaltyRuleRow[];
  points_ledger: PointsLedgerRow[];
  rewards: RewardRow[];
  redemptions: RedemptionRow[];
  whatsapp_templates: WhatsAppTemplateRow[];
  campaigns: CampaignRow[];
  message_logs: MessageLogRow[];
  wallet_transactions: WalletTransactionRow[];
  payment_orders: PaymentOrderRow[];
  processed_webhooks: ProcessedWebhookRow[];
  plans: PlanRow[];
  platform_pricing: PlatformPricingRow[];
  subscriptions: SubscriptionRow[];
  invoices: InvoiceRow[];
  audit_logs: AuditLogRow[];
}

/** Redis (PDF "redis" rows). otp:{otp_id} hash with TTL 300 s; otp:last:{purpose}:{phone} → otp_id. */
export interface OtpHash { purpose: "redeem" | "login" | "join"; phone: string; code_hash: string; attempts: number; payload: Record<string, string>; expires_at: number }
export interface Redis {
  otp: Record<string, OtpHash>;
  otp_last: Record<string, string>;
}

export interface Database { version: number; tables: Tables; redis: Redis; seq: { invoice_no: number; audit_id: number } }
