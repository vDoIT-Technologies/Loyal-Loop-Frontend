/**
 * API contract types — mirrors PDF §7 Data Model.
 * In production these are regenerated from the backend OpenAPI doc with orval
 * (`npm run gen:api`); kept hand-written here so the app runs standalone.
 * All money fields are integer paise (PDF §8).
 */
import { z } from "zod";

export type Role = "super_admin" | "owner" | "staff" | "customer";
export type PlanCode = "basic" | "growth" | "multi_outlet";
export type ShopStatus = "trial" | "active" | "past_due" | "suspended";

export interface Shop {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  category: string;
  gst_number: string | null;
  state: string;
  plan: PlanCode;
  status: ShopStatus;
  trial_ends_at: string;
  wallet_balance_paise: number;
  ai_enabled: boolean;
  created_at: string;
}

export interface Outlet { id: string; shop_id: string; name: string; address: string }

export interface User {
  id: string;
  shop_id: string | null;
  outlet_id: string | null;
  name: string;
  email: string;
  role: Exclude<Role, "customer">;
  active: boolean;
  daily_points_limit?: number;
}

export interface Customer { id: string; phone_e164: string; name: string | null; birthday: string | null }

export interface Membership {
  id: string;
  shop_id: string;
  customer_id: string;
  points_balance: number;
  total_spent_paise: number;
  visits: number;
  last_visit_at: string | null;
  referral_code: string;
  referred_by: string | null;
  whatsapp_opt_in: boolean;
  opted_out_at: string | null;
  created_at: string;
}

export type MemberRow = Membership & { customer: Customer };

export type LedgerType = "earn" | "redeem" | "bonus" | "referral" | "expire" | "adjust" | "reverse";

export interface PointsLedger {
  id: string;
  membership_id: string;
  type: LedgerType;
  points: number; // signed
  bill_amount_paise: number | null;
  bill_no: string | null;
  outlet_id: string | null;
  staff_id: string | null;
  expires_at: string | null;
  rule_snapshot: Partial<LoyaltyRule> | null;
  idempotency_key: string | null;
  note?: string | null;
  created_at: string;
}

export interface LoyaltyRule {
  shop_id: string;
  points_per_100_rupees: number;
  min_bill_paise: number;
  expiry_days: number;
  welcome_bonus: number;
  referral_bonus: number;
  birthday_bonus: number;
  max_bill_paise: number; // fraud guard (PDF §9)
  staff_daily_points_limit: number; // fraud guard (PDF §9)
}

export interface Reward { id: string; shop_id: string; title: string; points_cost: number; active: boolean }

export interface Redemption {
  id: string;
  membership_id: string;
  reward_id: string;
  otp_verified_at: string | null;
  staff_id: string | null;
  created_at: string;
}

export type SegmentKey = "all" | "not_visited_30d" | "birthday_this_week" | "top_customers" | "new_this_month" | "points_expiring";

export interface Segment { key: SegmentKey; label: string; description: string; count: number; reachable: number }

export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "failed" | "blocked";

export interface Campaign {
  id: string;
  shop_id: string;
  name: string;
  segment_key: SegmentKey;
  template_id: string;
  variables: Record<string, string>;
  scheduled_at: string | null;
  status: CampaignStatus;
  recipient_count: number;
  estimated_cost_paise: number;
  actual_cost_paise: number;
  delivered: number;
  read: number;
  came_back: number;
  revenue_paise: number;
  block_reason?: string | null;
  created_at: string;
}

export type MessageStatus = "queued" | "sent" | "delivered" | "read" | "failed" | "skipped";

export interface MessageLog {
  id: string;
  shop_id: string;
  customer_id: string;
  campaign_id: string | null;
  template: string;
  provider_message_id: string | null;
  status: MessageStatus;
  cost_paise: number;
  error: string | null;
  body: string;
  to: string;
  channel: "whatsapp" | "email" | "sms";
  created_at: string;
}

export type WalletTxnType = "topup" | "debit" | "refund" | "hold" | "release";

export interface WalletTransaction {
  id: string;
  shop_id: string;
  type: WalletTxnType;
  amount_paise: number; // signed
  ref_id: string | null;
  note: string;
  created_at: string;
}

export interface Plan { code: PlanCode; name: string; price_paise: number; per: "shop" | "outlet"; features: string[] }

export interface Subscription {
  plan: PlanCode;
  razorpay_subscription_id: string | null;
  status: ShopStatus;
  current_period_end: string;
  trial_ends_at: string;
}

export interface Invoice { id: string; invoice_no: string; amount_paise: number; gst_paise: number; pdf_url: string; created_at: string }

export interface AuditLog {
  id: string;
  user_id: string;
  user_name: string;
  shop_id: string;
  action: string;
  entity: string;
  entity_id: string;
  before: unknown;
  after: unknown;
  ip: string;
  created_at: string;
}

export interface WhatsAppTemplate { id: string; name: string; category: "utility" | "marketing"; body: string; variables: string[]; status: "approved" | "pending" }

export interface DashboardStats {
  members: number;
  active_30d: number;
  repeat_rate: number; // 0..1
  points_issued_30d: number;
  points_redeemed_30d: number;
  revenue_30d_paise: number;
  wallet_balance_paise: number;
  daily: { date: string; earn: number; redeem: number; visits: number }[];
  top_customers: { name: string; phone: string; visits: number; spent_paise: number }[];
  campaigns: { name: string; sent: number; came_back: number; revenue_paise: number }[];
}

export interface Session {
  access_token: string;
  user: { id: string; name: string; email?: string; phone?: string; role: Role; shop_id: string | null; outlet_id?: string | null };
}

export interface PublicShop { name: string; slug: string; logo_url: string | null; category: string; welcome_bonus: number; points_per_100_rupees: number }

export interface CustomerMembershipView {
  shop: { id: string; name: string; slug: string; category: string };
  membership: Membership;
  rewards: Reward[];
  ledger: PointsLedger[];
}

export interface EarnResult { ledger: PointsLedger; membership: MemberRow; enrolled: boolean; message_id: string | null; duplicate: boolean }

// ---------- Request schemas (React Hook Form + Zod) ----------

const phone = z.string().min(10, "Enter a valid mobile number");
const rupees = z.string().regex(/^\d+(\.\d{1,2})?$/, "Enter amount like 349 or 349.50");

export const loginSchema = z.object({ email: z.email("Enter a valid email"), password: z.string().min(8, "Min 8 characters") });
export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  owner_name: z.string().min(2, "Your name"),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Min 8 characters"),
  shop_name: z.string().min(2, "Shop name"),
  category: z.enum(["cafe", "bakery", "salon", "gym", "clothing", "grocery", "other"]),
  state: z.string().min(2),
  gst_number: z.string().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Invalid GSTIN").optional(),
  outlet_name: z.string().min(2, "Outlet name"),
  outlet_address: z.string().min(4, "Address"),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const earnSchema = z.object({ phone, amount: rupees, bill_no: z.string().max(40).optional(), name: z.string().optional() });
export type EarnForm = z.infer<typeof earnSchema>;
export interface EarnInput { phone_e164: string; bill_amount_paise: number; bill_no?: string; name?: string; outlet_id?: string | null }

export const ruleSchema = z.object({
  points_per_100_rupees: z.coerce.number().int().min(1).max(100),
  min_bill_rupees: z.coerce.number().min(0),
  expiry_days: z.coerce.number().int().min(0).max(1095),
  welcome_bonus: z.coerce.number().int().min(0),
  referral_bonus: z.coerce.number().int().min(0),
  birthday_bonus: z.coerce.number().int().min(0),
  max_bill_rupees: z.coerce.number().min(1),
  staff_daily_points_limit: z.coerce.number().int().min(1),
});
export type RuleForm = z.input<typeof ruleSchema>;

export const rewardSchema = z.object({ title: z.string().min(2), points_cost: z.coerce.number().int().min(1), active: z.boolean() });
export type RewardForm = z.input<typeof rewardSchema>;

export const staffSchema = z.object({ name: z.string().min(2), email: z.email(), outlet_id: z.string().min(1, "Pick an outlet") });
export type StaffForm = z.infer<typeof staffSchema>;

export const campaignSchema = z.object({
  name: z.string().min(2),
  segment_key: z.enum(["all", "not_visited_30d", "birthday_this_week", "top_customers", "new_this_month", "points_expiring"]),
  template_id: z.string().min(1),
  offer: z.string().min(2, "Describe the offer"),
  schedule: z.enum(["now", "later"]),
  scheduled_at: z.string().optional(),
});
export type CampaignForm = z.infer<typeof campaignSchema>;

export const joinSchema = z.object({
  phone,
  name: z.string().min(1, "Your name"),
  birthday: z.string().optional(),
  referral_code: z.string().optional(),
  consent: z.literal(true, { error: "Please agree to receive WhatsApp updates" }),
});
export type JoinForm = z.input<typeof joinSchema>;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
