/**
 * API contract types (JSON the REST API returns).
 * Built from the DB row types in src/types/db.ts, which mirror db/schema.prisma = the schema PDF.
 * Rule: API JSON = table columns in snake_case, minus secrets (password_hash, google_sub, invite_token_hash),
 * with storage keys swapped for signed URLs (logo_key → logo_url, pdf_key → pdf_url).
 * In production these are regenerated from the backend OpenAPI doc with orval (`npm run gen:api`).
 * All money fields are integer paise.
 */
import { z } from "zod";
import { toE164 } from "@/lib/phone";
import { istToday, rupeesToPaise } from "@/lib/utils";
import type {
  AuditLogRow, CampaignRow, CustomerRow, InvoiceRow, LoyaltyRuleRow, MembershipRow, MessageLogRow, OutletRow, PaymentOrderRow, PlanRow,
  PlatformPricingRow, PointsLedgerRow, RedemptionRow, RewardRow, SegmentKey, ShopRow, SubscriptionRow, UserRole, UserRow,
  WalletTransactionRow, WhatsAppTemplateRow,
} from "@/types/db";

export type {
  CampaignStatus, ConsentSource, LedgerType, MessageStatus, PlanCode, SegmentKey, ShopCategory, ShopStatus, SubscriptionStatus,
  TemplateCategory, TemplateStatus, UserRole, WalletTxnType,
} from "@/types/db";

export type Role = UserRole | "customer";

// ---------- resources (1:1 with PDF tables) ----------
export type Shop = Omit<ShopRow, "logo_key"> & { logo_url: string | null };
export type Outlet = OutletRow;
export type User = Omit<UserRow, "password_hash" | "google_sub" | "invite_token_hash">;
export type Customer = CustomerRow;
export type Membership = MembershipRow;
export type MemberRow = Membership & { customer: Customer };
export type PointsLedger = PointsLedgerRow;
export type LoyaltyRule = LoyaltyRuleRow;
export type LoyaltyRuleInput = Omit<LoyaltyRuleRow, "shop_id" | "updated_at">;
export type Reward = RewardRow;
export type Redemption = RedemptionRow;
export type WhatsAppTemplate = WhatsAppTemplateRow;
export type Campaign = CampaignRow;
export type MessageLog = MessageLogRow;
export type WalletTransaction = WalletTransactionRow;
export type PaymentOrder = PaymentOrderRow;
export type Plan = PlanRow;
export type PlatformPricing = PlatformPricingRow;
export type Subscription = SubscriptionRow;
export type Invoice = Omit<InvoiceRow, "pdf_key"> & { pdf_url: string | null };
export type AuditLog = AuditLogRow;

// ---------- pagination (every list endpoint: ?page=1&limit=10, limit max 100) ----------
export interface Paginated<T> { items: T[]; page: number; limit: number; total: number; total_pages: number }
export interface PageParams { page?: number; limit?: number }

// ---------- computed / composite responses ----------
export interface Segment { key: SegmentKey; label: string; description: string; count: number; reachable: number }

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

export interface PublicShop { name: string; slug: string; logo_url: string | null; category: ShopRow["category"]; welcome_bonus: number; points_per_100_rupees: number }

export interface CustomerMembershipView {
  shop: Pick<ShopRow, "id" | "name" | "slug" | "category">;
  membership: Membership;
  rewards: Reward[];
  ledger: PointsLedger[];
}

export interface WalletView { balance_paise: number; low_balance: boolean; pricing: PlatformPricing } // transactions: GET /wallet/transactions (paged)
export interface WeeklySummarySubscriptionView { ok: boolean; subscribed: boolean }
export interface SubscriptionView { subscription: Subscription; plan: Plan; shop_status: ShopRow["status"]; trial_ends_at: string; invoices: Invoice[]; outlets: number }
export interface SubscriptionCheckout { subscription_id: string; short_url: string; key_id: string; plan: Plan["code"]; quantity: number; amount_paise: number; gst_paise: number; total_paise: number; currency: "INR"; status: "pending" }
export interface TopupOrder { order_id: string; razorpay_order_id: string; amount_paise: number; currency: "INR"; key_id: string }

export interface EarnResult { ledger: PointsLedger; membership: MemberRow; enrolled: boolean; message_id: string | null; duplicate: boolean }

// ---------- Request schemas (React Hook Form + Zod) ----------

const phone = z.string().trim().refine((v) => toE164(v) !== null, "Enter a valid mobile number");
const rupees = z.string().regex(/^\d+(\.\d{1,2})?$/, "Enter amount like 349 or 349.50");

export const loginSchema = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email")),
  password: z.string().min(8, "Min 8 characters"),
});
export type LoginInput = z.input<typeof loginSchema>;

const gstinRegex = /^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const signupSchema = z.object({
  owner_name: z.string().trim().min(2, "Your name"),
  email: z.string().trim().pipe(z.email("Enter a valid email")),
  password: z.string().min(8, "Min 8 characters"),
  shop_name: z.string().trim().min(2, "Shop name"),
  category: z.enum(["cafe", "bakery", "salon", "gym", "clothing", "grocery", "other"]),
  state: z.string().trim().min(2, "State is required"),
  gst_number: z
    .string()
    .trim()
    .refine((v) => gstinRegex.test(v.toUpperCase()), "Invalid GSTIN")
    .optional(),
  outlet_name: z.string().trim().min(2, "Outlet name"),
  outlet_address: z.string().trim().min(4, "Address"),
});
export type SignupInput = z.input<typeof signupSchema>;

export const acceptInviteSchema = z
  .object({
    name: z
      .string()
      .trim()
      .refine((v) => v === "" || v.length >= 2, "Min 2 characters")
      .optional(),
    password: z.string().min(8, "Min 8 characters"),
    confirm_password: z.string().min(8, "Min 8 characters"),
  })
  .refine((v) => v.password === v.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });
export type AcceptInviteForm = z.input<typeof acceptInviteSchema>;

export const earnSchema = z.object({
  phone,
  amount: rupees,
  bill_no: z.string().trim().max(40, "Max 40 characters").optional(),
  name: z.string().trim().optional(),
});
export type EarnForm = z.input<typeof earnSchema>;
export interface EarnInput { phone_e164: string; bill_amount_paise: number; bill_no?: string; name?: string; outlet_id?: string | null }

const optionalBirthday = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= istToday()),
    "Enter a valid birth date",
  )
  .optional();

export const otpCodeSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code");

export const customerOtpRequestSchema = z.object({
  phone,
});
export type CustomerOtpRequestForm = z.input<typeof customerOtpRequestSchema>;

export const customerOtpVerifySchema = z.object({
  otp_id: z.string().trim().min(1, "OTP session missing — request a new code"),
  code: otpCodeSchema,
});
export type CustomerOtpVerifyForm = z.input<typeof customerOtpVerifySchema>;

export const updateConsentSchema = z.object({
  whatsapp_opt_in: z.boolean(),
});

export const enrolMemberSchema = z.object({
  phone,
  name: z.string().trim().min(1, "Name is required"),
  birthday: optionalBirthday,
});
export type EnrolMemberForm = z.input<typeof enrolMemberSchema>;

export const adjustPointsSchema = z.object({
  points: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number({ error: "Points are required" }).int("Points must be a whole number").refine((n) => n !== 0, "Points cannot be zero"),
  ),
  reason: z.string().trim().min(1, "Reason is required"),
});
export type AdjustPointsForm = z.input<typeof adjustPointsSchema>;

export const shopSettingsSchema = z.object({
  name: z.string().trim().min(2, "Shop name must be at least 2 characters"),
  category: z.enum(["cafe", "bakery", "salon", "gym", "clothing", "grocery", "other"]),
  state: z.string().trim().min(2, "State is required"),
  gst_number: z
    .string()
    .trim()
    .refine((v) => gstinRegex.test(v.toUpperCase()), "Invalid GSTIN")
    .optional(),
});
export type ShopSettingsForm = z.input<typeof shopSettingsSchema>;

export const outletSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  address: z.string().trim().min(1, "Address is required"),
});
export type OutletForm = z.input<typeof outletSchema>;

export const ruleSchema = z
  .object({
    points_per_100_rupees: z.coerce.number().int().min(1).max(100),
    min_bill_rupees: z.coerce.number().min(0),
    expiry_days: z.coerce.number().int().min(0).max(1095),
    welcome_bonus: z.coerce.number().int().min(0),
    referral_bonus: z.coerce.number().int().min(0),
    birthday_bonus: z.coerce.number().int().min(0),
    max_bill_rupees: z.coerce.number().min(1, "Max bill must be at least ₹1"),
    staff_daily_points_limit: z.coerce.number().int().min(1),
  })
  .refine((v) => Number(v.max_bill_rupees) >= Number(v.min_bill_rupees), {
    message: "Max bill must be at least the minimum bill",
    path: ["max_bill_rupees"],
  });
export type RuleForm = z.input<typeof ruleSchema>;

export const rewardSchema = z.object({
  title: z.string().trim().min(2, "Reward title is required"),
  points_cost: z.coerce.number().int("Points must be a whole number").min(1, "Points must be > 0"),
  active: z.boolean(),
});
export type RewardForm = z.input<typeof rewardSchema>;

export const staffSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().pipe(z.email("Enter a valid email")),
  outlet_id: z.string().min(1, "Pick an outlet"),
});
export type StaffForm = z.input<typeof staffSchema>;

export const templateStatusSchema = z.enum(["approved", "pending", "rejected"]);
export const updateTemplateStatusSchema = z.object({
  status: templateStatusSchema,
});
/** Twilio's id for the template; empty clears it. */
export const templateContentSidSchema = z
  .string()
  .trim()
  .regex(/^(HX[0-9a-fA-F]{32})?$/, "Must be HX followed by 32 letters or numbers from Twilio")
  .transform((v) => v || null);
export type UpdateTemplateStatusForm = z.input<typeof updateTemplateStatusSchema>;

export const adminUpdateShopSchema = z
  .object({
    status: z.enum(["active", "suspended"]).optional(),
    ai_enabled: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.ai_enabled !== undefined, "Send status or ai_enabled");
export type AdminUpdateShopInput = z.infer<typeof adminUpdateShopSchema>;

const nonNegativeRupees = z
  .string()
  .trim()
  .refine((v) => {
    const p = rupeesToPaise(v);
    return Number.isInteger(p) && p >= 0 && p <= 100_000_00;
  }, "Enter a valid amount in ₹ (e.g. 0.20 or 299)");

export const adminMessagePricingFormSchema = z.object({
  utility_rupees: nonNegativeRupees,
  marketing_rupees: nonNegativeRupees,
  authentication_rupees: nonNegativeRupees,
});
export type AdminMessagePricingForm = z.input<typeof adminMessagePricingFormSchema>;

export const adminPlanFormRowSchema = z.object({
  code: z.enum(["basic", "growth", "multi_outlet"]),
  name: z.string().trim().min(1, "Plan name is required"),
  price_rupees: nonNegativeRupees,
  max_outlets: z.coerce
    .number({ error: "Enter a whole number" })
    .int("Max outlets must be a whole number")
    .min(1, "At least 1 outlet is required"),
  active: z.boolean(),
});

export const adminPlansFormSchema = z.object({
  plans: z.array(adminPlanFormRowSchema).min(1, "At least one plan is required"),
});
export type AdminPlansForm = z.input<typeof adminPlansFormSchema>;

const hasAnyDefinedField = (obj: Record<string, unknown>) =>
  Object.values(obj).some((value) => value !== undefined);

export const adminUpdatePricingPayloadSchema = z
  .object({
    pricing: z
      .object({
        utility_paise: z.number().int().min(0).optional(),
        marketing_paise: z.number().int().min(0).optional(),
        authentication_paise: z.number().int().min(0).optional(),
      })
      .optional(),
    plans: z
      .array(
        z.object({
          code: z.enum(["basic", "growth", "multi_outlet"]),
          name: z.string().trim().min(1).optional(),
          price_paise: z.number().int().min(0).optional(),
          max_outlets: z.number().int().min(1).optional(),
          features: z.array(z.string()).optional(),
          active: z.boolean().optional(),
        }),
      )
      .optional(),
  })
  .refine(
    (body) =>
      hasAnyDefinedField(body.pricing ?? {}) ||
      (body.plans ?? []).some(({ code: _code, ...fields }) => hasAnyDefinedField(fields)),
    "Send at least one price or plan field to change",
  );
export type AdminUpdatePricingPayload = z.infer<typeof adminUpdatePricingPayloadSchema>;

export const SEGMENT_KEYS = [
  "all",
  "not_visited_30d",
  "birthday_this_week",
  "top_customers",
  "new_this_month",
  "points_expiring",
] as const;

export const MAX_CAMPAIGN_SCHEDULE_DAYS = 30;
export const AI_GOAL_MAX_LENGTH = 300;

export const estimateCampaignSchema = z.object({
  segment_key: z.enum(SEGMENT_KEYS),
});

export const aiWriterInputSchema = z.object({
  segment_key: z.enum(SEGMENT_KEYS),
  goal: z.string().trim().max(AI_GOAL_MAX_LENGTH, "Goal must be at most 300 characters").optional(),
});

export const auditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});
export type AuditLogsQuery = z.infer<typeof auditLogsQuerySchema>;

export const campaignSchema = z
  .object({
    name: z.string().trim().min(2, "Campaign name must be at least 2 characters"),
    segment_key: z.enum(SEGMENT_KEYS),
    template_id: z.string().trim().min(1, "Pick an approved marketing template"),
    offer: z.string().trim().min(2, "Describe the offer (at least 2 characters)"),
    schedule: z.enum(["now", "later"]),
    scheduled_at: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.schedule !== "later") return;
    const raw = v.scheduled_at?.trim() ?? "";
    if (!raw) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: "Pick a date and time to schedule",
      });
      return;
    }
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: "Enter a valid date and time",
      });
      return;
    }
    const diffMs = dt.getTime() - Date.now();
    if (diffMs <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: "Scheduled time must be in the future",
      });
      return;
    }
    if (diffMs > MAX_CAMPAIGN_SCHEDULE_DAYS * 24 * 60 * 60 * 1000) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduled_at"],
        message: `Scheduled time can be at most ${MAX_CAMPAIGN_SCHEDULE_DAYS} days ahead`,
      });
    }
  });
export type CampaignForm = z.input<typeof campaignSchema>;

export const joinSchema = z.object({
  phone,
  name: z.string().trim().min(1, "Your name"),
  birthday: optionalBirthday,
  referral_code: z.string().trim().max(12, "Max 12 characters").optional(),
  consent: z.literal(true, { error: "Please agree to receive WhatsApp updates" }),
});
export type JoinForm = z.input<typeof joinSchema>;

export const MIN_WALLET_TOPUP_PAISE = 10_000;
export const MAX_WALLET_TOPUP_PAISE = 50_000_000; // ₹5,00,000

export const walletTopupFormSchema = z.object({
  amount: z
    .string()
    .trim()
    .min(1, "Enter a top-up amount in ₹")
    .refine(
      (v) => /^\d+(\.\d{1,2})?$/.test(v),
      "Enter a valid amount in ₹ (e.g. 500 or 500.50)",
    )
    .refine((v) => {
      const paise = rupeesToPaise(v);
      return Number.isSafeInteger(paise) && paise >= MIN_WALLET_TOPUP_PAISE;
    }, "Minimum top-up is ₹100")
    .refine((v) => {
      const paise = rupeesToPaise(v);
      return Number.isSafeInteger(paise) && paise <= MAX_WALLET_TOPUP_PAISE;
    }, "Maximum top-up is ₹5,00,000"),
});
export type WalletTopupForm = z.input<typeof walletTopupFormSchema>;

export const walletTopupPayloadSchema = z.object({
  amount_paise: z
    .number()
    .int()
    .min(MIN_WALLET_TOPUP_PAISE, "Minimum top-up is ₹100")
    .max(MAX_WALLET_TOPUP_PAISE, "Maximum top-up is ₹5,00,000"),
});

export const devInboundFormSchema = z.object({
  from: phone,
  text: z.string().trim().min(1, "Enter a message reply (e.g. STOP)"),
  shop_id: z
    .string()
    .trim()
    .refine((v) => v === "" || z.string().uuid().safeParse(v).success, "Enter a valid shop ID (UUID)")
    .optional(),
});
export type DevInboundForm = z.input<typeof devInboundFormSchema>;

export const devInboundPayloadSchema = z.object({
  from: z.string().regex(/^\+[1-9]\d{9,14}$/, "Phone must be in E.164 format (e.g. +919876543210)"),
  text: z.string().trim().min(1, "Message text is required"),
  shop_id: z.string().uuid().optional(),
});
export type DevInboundPayload = z.infer<typeof devInboundPayloadSchema>;

export const weeklySummarySubscriptionSchema = z.object({
  subscribed: z.boolean(),
});
export type WeeklySummarySubscriptionPayload = z.infer<typeof weeklySummarySubscriptionSchema>;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
