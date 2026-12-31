/** TanStack Query hooks — one place for every endpoint, cache keys and invalidations. */
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatReply, ChatRequest } from "@/features/owner/chat/types";
import { api, USE_MOCKS } from "./client";
import {
  ApiError,
  adminUpdatePricingPayloadSchema,
  adminUpdateShopSchema,
  aiWriterInputSchema,
  auditLogsQuerySchema,
  devInboundPayloadSchema,
  estimateCampaignSchema,
  updateConsentSchema,
  templateContentSidSchema,
  updateTemplateStatusSchema,
  walletTopupPayloadSchema,
  weeklySummarySubscriptionSchema,
  type AdminUpdatePricingPayload, type AuditLog, type Campaign, type CustomerMembershipView, type DashboardStats, type EarnInput, type EarnResult,
  type LoyaltyRule, type LoyaltyRuleInput, type MemberRow, type MessageLog, type Outlet, type Paginated, type Plan,
  type PlanCode, type PlatformPricing, type PointsLedger, type PublicShop, type Reward, type Role, type Segment,
  type SegmentKey, type Session, type Shop, type SignupInput, type SubscriptionCheckout, type SubscriptionView,
  type TemplateStatus, type TopupOrder, type User, type WalletTransaction, type WalletView, type WeeklySummarySubscriptionView, type WhatsAppTemplate, type Membership,
} from "./types";
import { openCheckout } from "@/lib/razorpay";
import { toE164 } from "@/lib/phone";

export const qk = {
  health: ["health"] as const,
  shop: ["shop"] as const,
  outlets: ["outlets"] as const,
  staff: ["staff"] as const,
  rule: ["rule"] as const,
  rewards: ["rewards"] as const,
  members: (q = "", seg = "", page = 1) => ["members", q, seg, page] as const,
  member: (id: string) => ["member", id] as const,
  segments: ["segments"] as const,
  campaigns: (page = 1) => ["campaigns", page] as const,
  templates: ["templates"] as const,
  wallet: ["wallet"] as const,
  walletTxns: (page = 1) => ["wallet", "transactions", page] as const,
  subscription: ["subscription"] as const,
  plans: ["plans"] as const,
  dashboard: ["dashboard"] as const,
  weeklySummary: ["weekly-summary-subscription"] as const,
  audit: (page = 1) => ["audit", page] as const,
  messages: (page = 1) => ["messages", page] as const,
  inbox: ["dev-inbox"] as const,
  me: ["me-memberships"] as const,
  adminShops: (page = 1) => ["admin-shops", page] as const,
  adminPricing: ["admin-pricing"] as const,
};

export const useHealth = () =>
  useQuery({ queryKey: qk.health, queryFn: () => api.get<{ ok: boolean; database: string; redis?: string }>("/health"), retry: false });

// ---------------- auth
export const authApi = {
  login: (b: { email: string; password: string }) => api.post<Session>("/auth/login", b),
  google: (id_token?: string) => api.post<Session>("/auth/google", id_token ? { id_token } : undefined),
  signup: (b: SignupInput) => api.post<Session>("/auth/signup", b),
  acceptInvite: (b: { token: string; name?: string; password: string }) =>
    api.post<{ ok?: boolean; access_token?: string; user?: Session["user"] }>("/auth/accept-invite", b),
  me: () => api.get<{ sub: string; role: Role; shop_id: string | null; outlet_id?: string | null; customer_id?: string }>("/auth/me"),
  logout: () => api.post("/auth/logout"),
  otpRequest: (phone_e164: string) => api.post<{ otp_id: string; channel: string; dev_code?: string }>("/customer-auth/otp/request", { phone_e164 }),
  otpVerify: (otp_id: string, code: string) => api.post<Session>("/customer-auth/otp/verify", { otp_id, code }),
};

// ---------------- generic helper
function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: readonly (readonly unknown[])[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
}

// ---------------- shop setup
const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const useShop = () => useQuery({ queryKey: qk.shop, queryFn: () => api.get<Shop>("/shop") });
export function useUpdateShop() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: Partial<Shop> & { logo_key?: string | null }) => api.patch<Shop>("/shop", b),
    onSuccess: () => inv(qk.shop, ["audit"]),
  });
}
export function useUploadLogo() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (file: File) => {
      if (!ALLOWED_LOGO_TYPES.has(file.type)) {
        throw new ApiError(400, "bad_file_type", "Only PNG, JPEG or WebP images are allowed");
      }
      if (file.size < 1 || file.size > MAX_LOGO_BYTES) {
        throw new ApiError(400, "validation_failed", "Max file size is 2 MB");
      }
      const { upload_url, key } = await api.post<{ upload_url: string; key: string; expires_in: number }>(
        "/uploads/presign",
        { filename: file.name || "logo.png", content_type: file.type, size: file.size },
      );
      await api.uploadPut(upload_url, file);
      return api.patch<Shop>("/shop", { logo_key: key });
    },
    onSuccess: () => inv(qk.shop, ["audit"]),
  });
}
export const downloadQrStandeePdf = () => api.blob("/shop/qr-standee.pdf");
export const useOutlets = () => useQuery({ queryKey: qk.outlets, queryFn: () => api.get<Outlet[]>("/outlets") });
export function useCreateOutlet() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (b: { name: string; address: string }) => api.post<Outlet>("/outlets", b), onSuccess: () => inv(qk.outlets, ["audit"]) });
}
export const useStaff = () => useQuery({ queryKey: qk.staff, queryFn: () => api.get<User[]>("/staff") });
export function useInviteStaff() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (b: { name: string; email: string; outlet_id: string }) => api.post<User & { invite_sent_to: string; dev_invite_link?: string }>("/staff", b), onSuccess: () => inv(qk.staff, ["audit"]) });
}
export function useToggleStaff() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (b: { id: string; active: boolean }) => api.patch<User>(`/staff/${b.id}`, { active: b.active }), onSuccess: () => inv(qk.staff, ["audit"]) });
}
export const useRule = () => useQuery({ queryKey: qk.rule, queryFn: () => api.get<LoyaltyRule>("/loyalty-rule") });
export function useSaveRule() {
  const inv = useInvalidate();
  return useMutation({ mutationFn: (b: LoyaltyRuleInput) => api.put<LoyaltyRule>("/loyalty-rule", b), onSuccess: () => inv(qk.rule, ["audit"]) });
}
export const useRewards = () => useQuery({ queryKey: qk.rewards, queryFn: () => api.get<Reward[]>("/rewards") });
export function useSaveReward() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...b }: Partial<Reward> & { title: string; points_cost: number }) => (id ? api.patch<Reward>(`/rewards/${id}`, b) : api.post<Reward>("/rewards", b)),
    onSuccess: () => inv(qk.rewards, ["audit"]),
  });
}

// ---------------- members & points
/** Paged list query: ?page&limit=10. Keeps the previous page on screen while the next loads. */
const paged = <T>(path: string, page: number, extra: Record<string, string | undefined> = {}) =>
  api.get<Paginated<T>>(path, { ...extra, page, limit: PAGE_LIMIT });
export const PAGE_LIMIT = 10;

export const useMembers = (q = "", segment = "", page = 1) =>
  useQuery({ queryKey: qk.members(q, segment, page), queryFn: () => paged<MemberRow>("/members", page, { q, segment }), placeholderData: keepPreviousData });
export const useMember = (id: string) =>
  useQuery({ queryKey: qk.member(id), queryFn: () => api.get<MemberRow & { ledger: PointsLedger[] }>(`/members/${id}`), enabled: !!id });
export const lookupMember = (phone: string) => api.get<MemberRow | null>("/members/lookup", { phone });
export function useEnrol() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { phone_e164: string; name: string; birthday?: string }) => api.post<MemberRow>("/members", b),
    onSuccess: () => inv(["members"], ["lookup"], qk.dashboard),
  });
}
/** Every earn carries an idempotency key: a retry (flaky wifi at the counter) never double-credits. */
export function useEarn() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: ({ input, idempotencyKey }: { input: EarnInput; idempotencyKey: string }) => api.post<EarnResult>("/points/earn", input, { idempotencyKey }),
    retry: (n, e) => !(e instanceof ApiError && (e.status < 500 || e.status === 501)) && n < 2,
    onSuccess: () => inv(["members"], ["lookup"], qk.dashboard, qk.wallet, ["messages"], ["audit"]),
  });
}
export function useAdjust() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { membership_id: string; points: number; reason: string }) => api.post<PointsLedger>("/points/adjust", b),
    onSuccess: (_d, v) => inv(qk.member(v.membership_id), ["members"], ["lookup"], ["audit"]),
  });
}
export const redemptionApi = {
  start: (membership_id: string, reward_id: string) => api.post<{ otp_id: string; sent_to: string; expires_in: number; dev_code?: string }>("/redemptions/start", { membership_id, reward_id }),
  verify: (otp_id: string, code: string) => api.post<{ membership: MemberRow }>("/redemptions/verify", { otp_id, code }),
};

// ---------------- campaigns
export const useSegments = (enabled = true) =>
  useQuery({ queryKey: qk.segments, queryFn: () => api.get<Segment[]>("/segments"), enabled });
export const useTemplates = () => useQuery({ queryKey: qk.templates, queryFn: () => api.get<WhatsAppTemplate[]>("/templates") });
export const useCampaigns = (page = 1) => {
  const qc = useQueryClient();
  const prevStatusesRef = useRef<Map<string, Campaign["status"]>>(new Map());
  const query = useQuery({
    queryKey: qk.campaigns(page),
    queryFn: () => paged<Campaign>("/campaigns", page),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.items?.some((c) => c.status === "sending") ? 2000 : false),
  });

  useEffect(() => {
    if (query.isPlaceholderData || !query.data?.items) return;
    const prev = prevStatusesRef.current;
    const finished = query.data.items.some(
      (c) => prev.get(c.id) === "sending" && c.status !== "sending",
    );
    for (const c of query.data.items) {
      prev.set(c.id, c.status);
    }
    if (finished) {
      void Promise.all([
        qc.invalidateQueries({ queryKey: qk.shop }),
        qc.invalidateQueries({ queryKey: qk.wallet }),
        qc.invalidateQueries({ queryKey: qk.dashboard }),
        qc.invalidateQueries({ queryKey: qk.segments }),
        qc.invalidateQueries({ queryKey: ["messages"] }),
        qc.invalidateQueries({ queryKey: ["estimate"] }),
      ]);
    }
  }, [query.data, query.isPlaceholderData, qc]);

  return query;
};
export const estimateCampaign = (segment_key: SegmentKey) =>
  api.post<{ count: number; reachable: number; excluded: number; estimated_cost_paise: number; wallet_balance_paise: number; quiet_hours: boolean }>(
    "/campaigns/estimate",
    estimateCampaignSchema.parse({ segment_key }),
  );
export function useCreateCampaign() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { name: string; segment_key: SegmentKey; template_id: string; offer: string; scheduled_at?: string }) =>
      api.post<Campaign>("/campaigns", { ...b, name: b.name.trim(), offer: b.offer.trim() }),
    onSuccess: () => inv(["campaigns"], qk.shop, qk.wallet, qk.segments, qk.dashboard, ["messages"], ["audit"], ["estimate"]),
  });
}
export function useRetryCampaign() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<Campaign>(`/campaigns/${id}/retry`),
    onSuccess: () => inv(["campaigns"], qk.shop, qk.wallet, qk.dashboard, qk.segments, ["messages"], ["estimate"]),
  });
}
export const aiWrite = (segment_key: SegmentKey, goal?: string) => {
  const parsed = aiWriterInputSchema.parse({ segment_key, goal: goal?.trim() || undefined });
  return api.post<{ suggestions: string[]; model: string }>("/ai/campaign-writer", parsed);
};
export const askChat = (body: ChatRequest) => api.post<ChatReply>("/ai/chat", body);

const TOPUP_CHECKS = 15;
const TOPUP_INTERVAL_MS = 2000;
async function waitForTopupCredit(beforeBalance: number, addedPaise: number) {
  for (let i = 0; i < TOPUP_CHECKS; i++) {
    const view = await api.get<WalletView>("/wallet").catch(() => null);
    if (view && view.balance_paise >= beforeBalance + addedPaise) return true;
    await new Promise((resolve) => setTimeout(resolve, TOPUP_INTERVAL_MS));
  }
  return false;
}

// ---------------- wallet & subscription
export const useWallet = (enabled = true) =>
  useQuery({ queryKey: qk.wallet, queryFn: () => api.get<WalletView>("/wallet"), enabled });
export const useWalletTransactions = (page = 1) =>
  useQuery({ queryKey: qk.walletTxns(page), queryFn: () => paged<WalletTransaction>("/wallet/transactions", page), placeholderData: keepPreviousData });
export type TopupPhase = "idle" | "opening" | "confirming";

export function useTopup() {
  const qc = useQueryClient();
  const inv = useInvalidate();
  const [phase, setPhase] = useState<TopupPhase>("idle");
  const mutation = useMutation({
    mutationFn: async (amount_paise: number): Promise<{ order: TopupOrder; credited: boolean }> => {
      setPhase("opening");
      try {
        const parsed = walletTopupPayloadSchema.parse({ amount_paise });
        const cached = qc.getQueryData<WalletView>(qk.wallet);
        const beforeBalance =
          cached?.balance_paise ??
          (await api.get<WalletView>("/wallet").catch(() => null))?.balance_paise ??
          0;
        const order = await api.post<TopupOrder>("/wallet/topup", parsed);
        await openRazorpayCheckout(order);
        setPhase("confirming");
        if (USE_MOCKS) {
          return { order, credited: true };
        }
        const credited = await waitForTopupCredit(beforeBalance, parsed.amount_paise);
        return { order, credited };
      } finally {
        setPhase("idle");
      }
    },
    onSettled: () => inv(qk.wallet, qk.shop, qk.dashboard),
  });
  return { ...mutation, phase };
}
/**
 * Real mode: loads Razorpay Checkout (test keys) and resolves on success; the wallet is credited by
 * the backend only when the signed `payment.captured` webhook arrives (then the wallet query refetches).
 * Mock mode: plays Razorpay's part — posts the same signed webhook to the mock backend.
 */
async function openRazorpayCheckout(order: TopupOrder) {
  if (USE_MOCKS) {
    const payment_id = "pay_test_" + Math.random().toString(36).slice(2, 12);
    await api.post("/webhooks/razorpay",
      { event: "payment.captured", payload: { payment: { entity: { id: payment_id, order_id: order.razorpay_order_id, amount: order.amount_paise, status: "captured" } } } },
      { headers: { "X-Razorpay-Signature": "valid-test-signature", "X-Razorpay-Event-Id": "evt_" + payment_id } });
    return;
  }
  await openCheckout({ key: order.key_id, order_id: order.razorpay_order_id, amount: order.amount_paise, currency: "INR", description: "Message wallet top-up" });
}
export const usePlans = () => useQuery({ queryKey: qk.plans, queryFn: () => api.get<Plan[]>("/plans") });
export const useSubscription = () => useQuery({ queryKey: qk.subscription, queryFn: () => api.get<SubscriptionView>("/subscription") });
/**
 * Real mode: the API creates a Razorpay subscription, Checkout collects the payment, and the plan
 * changes only when the webhook reaches the backend – so wait for that before calling it active.
 * Mock mode: the mock backend switches the plan straight away.
 */
export function useChangePlan() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (plan: PlanCode): Promise<{ active: boolean }> => {
      if (USE_MOCKS) {
        await api.post("/subscription/change", { plan });
        return { active: true };
      }
      const checkout = await api.post<SubscriptionCheckout>("/subscription/change", { plan });
      await openCheckout({ key: checkout.key_id, subscription_id: checkout.subscription_id, description: "Monthly subscription" });
      return { active: await waitForActivation(checkout.subscription_id) };
    },
    onSettled: () => inv(qk.subscription, qk.shop, ["audit"]),
  });
}
const ACTIVATION_CHECKS = 15;
const ACTIVATION_INTERVAL_MS = 2000;
async function waitForActivation(subscriptionId: string) {
  for (let i = 0; i < ACTIVATION_CHECKS; i++) {
    // The payment already went through, so a failed check must not look like a failed payment.
    const view = await api.get<SubscriptionView>("/subscription").catch(() => null);
    if (view?.subscription.razorpay_subscription_id === subscriptionId && view.subscription.status === "active") return true;
    await new Promise((resolve) => setTimeout(resolve, ACTIVATION_INTERVAL_MS));
  }
  return false;
}
/** Asks the API for a short-lived signed link, then downloads the PDF. */
export const useInvoicePdf = () =>
  useMutation({
    mutationFn: (invoiceId: string) => api.get<{ url: string }>(`/subscription/invoices/${invoiceId}/pdf`),
    onSuccess: ({ url }) => window.location.assign(url),
  });

// ---------------- reports
export const useDashboard = () => useQuery({ queryKey: qk.dashboard, queryFn: () => api.get<DashboardStats>("/reports/dashboard") });
export const useAudit = (page = 1, limit = PAGE_LIMIT) => {
  const q = auditLogsQuerySchema.parse({ page, limit });
  return useQuery({
    queryKey: qk.audit(q.page),
    queryFn: () => api.get<Paginated<AuditLog>>("/audit-logs", { page: q.page, limit: q.limit }),
    placeholderData: keepPreviousData,
  });
};
export const useMessages = (page = 1) =>
  useQuery({ queryKey: qk.messages(page), queryFn: () => paged<MessageLog>("/messages", page), placeholderData: keepPreviousData });
export const exportMembersCsv = () => api.get<string>("/reports/members.csv");
export function useExportMembersCsv() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: () => exportMembersCsv(),
    onSuccess: () => inv(["audit"]),
  });
}
export const useWeeklySummarySubscription = () =>
  useQuery({
    queryKey: qk.weeklySummary,
    queryFn: () => api.get<WeeklySummarySubscriptionView>("/reports/weekly-summary/subscription"),
  });
export function useUpdateWeeklySummarySubscription() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (subscribed: boolean) => {
      const payload = weeklySummarySubscriptionSchema.parse({ subscribed });
      return api.patch<WeeklySummarySubscriptionView>("/reports/weekly-summary/subscription", payload);
    },
    onSuccess: () => inv(qk.weeklySummary, ["audit"]),
  });
}

// ---------------- customer
export const usePublicShop = (slug: string) =>
  useQuery({ queryKey: ["public-shop", slug], queryFn: () => api.get<PublicShop>(`/public/shops/${slug}`), enabled: Boolean(slug.trim()), retry: false });
export const joinOtp = (slug: string, phone_e164: string) =>
  api.post<{ otp_id: string; channel: string; dev_code?: string }>(`/public/shops/${slug}/join/otp`, { phone_e164 });
export const joinShop = (slug: string, b: { phone_e164: string; name: string; birthday?: string; referral_code?: string; consent: true; otp_id: string; code: string }) =>
  api.post<{ enrolled: boolean; points_balance: number; referral_code: string }>(`/public/shops/${slug}/join`, b);
export const useMyMemberships = (enabled = true) => useQuery({ queryKey: qk.me, queryFn: () => api.get<CustomerMembershipView[]>("/me/memberships"), enabled });
export function useSetOptIn() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { id: string; whatsapp_opt_in: boolean }) =>
      api.patch<Membership>(`/me/memberships/${b.id}`, updateConsentSchema.parse({ whatsapp_opt_in: b.whatsapp_opt_in })),
    onSuccess: () => inv(qk.me),
  });
}

// ---------------- admin
export type AdminShop = Shop & { members: number; outlets: number; messages_30d: number; owner?: string };
export const useAdminStats = () =>
  useQuery({ queryKey: ["admin-stats"], queryFn: () => api.get<{ shops: number; on_trial: number; mrr_paise: number; messages_30d: number }>("/admin/stats") });
export const useAdminShops = (page = 1) =>
  useQuery({ queryKey: qk.adminShops(page), queryFn: () => paged<AdminShop>("/admin/shops", page), placeholderData: keepPreviousData });
export function useAdminUpdateShop() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string; status?: "active" | "suspended"; ai_enabled?: boolean }) =>
      api.patch<Shop>(`/admin/shops/${id}`, adminUpdateShopSchema.parse(b)),
    onSuccess: () => inv(["admin-shops"], ["admin-stats"], qk.shop, ["audit"]),
  });
}
export const useAdminPricing = () => useQuery({ queryKey: qk.adminPricing, queryFn: () => api.get<{ pricing: PlatformPricing; plans: Plan[] }>("/admin/pricing") });
export function useSaveAdminPricing() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: AdminUpdatePricingPayload) =>
      api.put<{ pricing: PlatformPricing; plans: Plan[] }>("/admin/pricing", adminUpdatePricingPayloadSchema.parse(b)),
    onSuccess: () => inv(qk.adminPricing, qk.plans, qk.wallet, ["audit"]),
  });
}
export function useSetTemplateStatus() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { id: string; status: TemplateStatus }) => {
      const payload = updateTemplateStatusSchema.parse({ status: b.status });
      return api.patch<WhatsAppTemplate>(`/admin/templates/${b.id}`, payload);
    },
    onSuccess: () => inv(qk.templates, ["audit"]),
  });
}
export function useSetTemplateContentSid() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (b: { id: string; sid: string }) =>
      api.patch<WhatsAppTemplate>(`/admin/templates/${b.id}`, { twilio_content_sid: templateContentSidSchema.parse(b.sid) }),
    onSuccess: () => inv(qk.templates, ["audit"]),
  });
}

// ---------------- dev tools (BE-054)
export type InboxMessage = MessageLog & { shop_name: string };
export type DevInboundResult = { ok: true; action: "stop" | "ignored"; opted_out: number | null };
export type DevExpireResult = { ok?: true; expired_entries: number };
export type DevBirthdayResult = { ok?: true; birthday_bonuses: number };

export const useDevInbox = () =>
  useQuery({
    queryKey: qk.inbox,
    queryFn: () => api.get<InboxMessage[]>("/dev/inbox"),
    refetchInterval: (q) => (q.state.error ? false : 2000),
    retry: false,
  });

export const devApi = {
  /** Simulates an inbound WhatsApp customer reply via POST /dev/inbound (BE-054). */
  inbound: (input: { from: string; text: string; shop_id?: string }) => {
    const normalizedFrom = toE164(input.from) ?? input.from.trim();
    const trimmedShopId = input.shop_id?.trim() || undefined;
    const payload = devInboundPayloadSchema.parse({
      from: normalizedFrom,
      text: input.text,
      ...(trimmedShopId ? { shop_id: trimmedShopId } : {}),
    });
    return api.post<DevInboundResult>("/dev/inbound", payload);
  },
  expire: () => api.post<DevExpireResult>("/dev/jobs/expire-points"),
  birthdays: () => api.post<DevBirthdayResult>("/dev/jobs/birthdays"),
  reset: () => api.post<{ ok: boolean }>("/dev/reset"),
};
