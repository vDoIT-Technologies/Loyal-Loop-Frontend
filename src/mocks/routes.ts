/**
 * Mock backend route table — same method + path + roles as the Express API under /api/v1.
 * Handlers are thin: validate → call a service → return JSON (exactly what the real controller returns).
 */
import type { PublicShop, CustomerMembershipView } from "@/api/types";
import type { TemplateStatus } from "@/types/db";
import { resetDb, t } from "./db/store";
import { DAY, nowIso, sha256, uuid } from "./db/util";
import { fail, Router } from "./router";
import { audit, paginate, ruleOf, shopOf, toShop, toUser } from "./services/common";
import * as auth from "./services/auth";
import * as points from "./services/points";
import * as campaigns from "./services/campaigns";
import * as chat from "./services/chat";
import * as billing from "./services/billing";
import * as reports from "./services/reports";
import * as messaging from "./services/messaging";

export const r = new Router();
const OWNER = ["owner"] as const;
const SHOP = ["owner", "staff"] as const;
const ADMIN = ["super_admin"] as const;

// ── auth ──
r.post("/auth/login", "public", auth.login);
r.post("/auth/google", "public", auth.google);
r.post("/auth/signup", "public", auth.signup);
r.post("/auth/refresh", "public", auth.refresh);
r.post("/auth/logout", "public", auth.logout);
r.post("/auth/accept-invite", "public", auth.acceptInvite);
r.get("/auth/me", ["owner", "staff", "super_admin", "customer"], (c) => c.claims);
r.post("/customer-auth/otp/request", "public", auth.customerOtpRequest);
r.post("/customer-auth/otp/verify", "public", auth.customerOtpVerify);

// ── shop setup ──
r.get("/shop", [...SHOP], (c) => toShop(shopOf(c)));
r.patch("/shop", [...OWNER], (c) => {
  const s = shopOf(c); const before = toShop(s);
  for (const k of ["name", "gst_number", "state", "category", "ai_enabled", "logo_key"] as const) if (k in c.body) (s as unknown as Record<string, unknown>)[k] = c.body[k];
  s.updated_at = nowIso();
  audit(c, "shop.update", "shop", s.id, before, toShop(s));
  return toShop(s);
});
r.post("/uploads/presign", [...OWNER], (c) => {
  const s = shopOf(c);
  const extMap: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
  const ext = extMap[String(c.body.content_type ?? "")];
  if (!ext) fail(400, "bad_file_type", "Only PNG, JPEG or WebP");
  const size = Number(c.body.size ?? 0);
  if (!Number.isInteger(size) || size < 1 || size > 2 * 1024 * 1024) fail(400, "validation_failed", "Max file size is 2 MB");
  const key = `shops/${s.id}/logo-${uuid()}.${ext}`;
  return { key, upload_url: `/api/v1/uploads/local/${encodeURIComponent(key)}`, expires_in: 300 };
});
r.put("/uploads/local/:key", [...OWNER], (c) => {
  const s = shopOf(c);
  if (!String(c.params.key ?? "").startsWith(`shops/${s.id}/`)) fail(403, "forbidden", "You don't have access to this");
  return undefined;
});
r.get("/outlets", [...SHOP], (c) => t().outlets.filter((o) => o.shop_id === shopOf(c).id));
r.post("/outlets", [...OWNER], (c) => {
  const s = shopOf(c); const tb = t();
  const max = tb.plans.find((p) => p.code === s.plan)!.max_outlets;
  if (tb.outlets.filter((o) => o.shop_id === s.id).length >= max) fail(402, "plan_limit", max === 1 ? "Upgrade to Multi-outlet to add more outlets" : `Max ${max} outlets`);
  const o = { id: uuid(), shop_id: s.id, name: String(c.body.name ?? "").trim() || fail(400, "name_required", "Name is required"), address: String(c.body.address ?? ""), created_at: nowIso() } as const;
  tb.outlets.push({ ...o }); audit(c, "outlet.create", "outlet", o.id, null, o); return o;
});
r.get("/staff", [...OWNER], (c) => t().users.filter((u) => u.shop_id === shopOf(c).id && u.role === "staff").map(toUser));
r.post("/staff", [...OWNER], (c) => {
  const s = shopOf(c); const tb = t();
  if (tb.users.some((u) => u.email.toLowerCase() === String(c.body.email).toLowerCase())) fail(409, "email_taken", "Email already in use");
  if (!tb.outlets.some((o) => o.id === c.body.outlet_id && o.shop_id === s.id)) fail(400, "bad_outlet", "Unknown outlet");
  const token = uuid();
  const u = { id: uuid(), shop_id: s.id, outlet_id: c.body.outlet_id, name: c.body.name, email: c.body.email, password_hash: null, google_sub: null,
    role: "staff" as const, active: true, invite_token_hash: sha256(token), invite_expires_at: new Date(Date.now() + 2 * DAY).toISOString(), last_login_at: null, created_at: nowIso() };
  tb.users.push(u);
  audit(c, "staff.invite", "user", u.id, null, { name: u.name, email: u.email });
  return { ...toUser(u), invite_sent_to: u.email, dev_invite_link: `/accept-invite?token=${token}` }; // real API emails the link (Nodemailer)
});
r.patch("/staff/:id", [...OWNER], (c) => {
  const u = t().users.find((x) => x.id === c.params.id && x.shop_id === shopOf(c).id && x.role === "staff") ?? fail(404, "not_found", "Staff not found");
  const before = { active: u!.active }; u!.active = !!c.body.active;
  if (!u!.active) auth.revokeUserTokens(u!.id); // false = cannot log in; refresh tokens revoked
  audit(c, "staff.update", "user", u!.id, before, { active: u!.active }); return toUser(u!);
});
r.get("/loyalty-rule", [...SHOP], (c) => ruleOf(shopOf(c).id));
r.put("/loyalty-rule", [...OWNER], (c) => {
  const rule = ruleOf(shopOf(c).id); const before = { ...rule }; const b = c.body;
  const int = (k: string, min: number, max = Number.MAX_SAFE_INTEGER) => { const v = Number(b[k]); if (!Number.isInteger(v) || v < min || v > max) fail(400, "bad_rule", `${k} must be an integer ${min}–${max}`); return v; };
  Object.assign(rule, {
    points_per_100_rupees: int("points_per_100_rupees", 1, 100), min_bill_paise: int("min_bill_paise", 0), expiry_days: int("expiry_days", 0, 1095),
    welcome_bonus: int("welcome_bonus", 0), referral_bonus: int("referral_bonus", 0), birthday_bonus: int("birthday_bonus", 0),
    max_bill_paise: int("max_bill_paise", 100), staff_daily_points_limit: int("staff_daily_points_limit", 1), updated_at: nowIso(),
  });
  audit(c, "rule.update", "loyalty_rules", rule.shop_id, before, { ...rule }); return rule;
});
r.get("/rewards", [...SHOP], (c) => t().rewards.filter((x) => x.shop_id === shopOf(c).id));
r.post("/rewards", [...OWNER], (c) => {
  const cost = Number(c.body.points_cost); if (!Number.isInteger(cost) || cost <= 0) fail(400, "bad_cost", "points_cost must be > 0");
  const now = nowIso();
  const rw = { id: uuid(), shop_id: shopOf(c).id, title: String(c.body.title ?? "").trim(), points_cost: cost, active: c.body.active ?? true, created_at: now, updated_at: now };
  t().rewards.push(rw); audit(c, "reward.create", "reward", rw.id, null, rw); return rw;
});
r.patch("/rewards/:id", [...OWNER], (c) => {
  const rw = t().rewards.find((x) => x.id === c.params.id && x.shop_id === shopOf(c).id) ?? fail(404, "not_found", "Reward not found");
  const before = { ...rw! };
  if ("title" in c.body) rw!.title = String(c.body.title);
  if ("points_cost" in c.body) { const v = Number(c.body.points_cost); if (!Number.isInteger(v) || v <= 0) fail(400, "bad_cost", "points_cost must be > 0"); rw!.points_cost = v; }
  if ("active" in c.body) rw!.active = !!c.body.active;
  rw!.updated_at = nowIso(); audit(c, "reward.update", "reward", rw!.id, before, { ...rw! }); return rw;
}); // never hard-deleted: redemptions point to rewards

// ── members & points ──
r.get("/members", [...SHOP], (c) => points.listMembers(c, campaigns.segmentMembers));
r.get("/members/lookup", [...SHOP], points.lookup);
r.get("/members/:id", [...SHOP], points.getMember);
r.post("/members", [...SHOP], points.enrolAtCounter);
r.post("/points/earn", [...SHOP], points.earn);
r.post("/points/adjust", [...OWNER], points.adjust);
r.post("/redemptions/start", [...SHOP], points.redeemStart);
r.post("/redemptions/verify", [...SHOP], points.redeemVerify);

// ── campaigns ──
r.get("/segments", [...OWNER], campaigns.listSegments);
r.get("/templates", ["owner", "super_admin"], () => t().whatsapp_templates);
r.get("/campaigns", [...OWNER], campaigns.list);
r.post("/campaigns/estimate", [...OWNER], campaigns.estimate);
r.post("/campaigns", [...OWNER], campaigns.create);
r.post("/campaigns/:id/retry", [...OWNER], campaigns.retry);
r.post("/ai/campaign-writer", [...OWNER], campaigns.aiWriter);
r.post("/ai/chat", [...OWNER], chat.chat);

// ── wallet, billing, webhooks ──
r.get("/wallet", [...OWNER], billing.wallet);
r.get("/wallet/transactions", [...OWNER], billing.walletTransactions);
r.post("/wallet/topup", [...OWNER], billing.createTopup);
r.post("/webhooks/razorpay", "public", billing.razorpayWebhook);
r.get("/plans", "public", () => t().plans.filter((p) => p.active));
r.get("/subscription", [...OWNER], billing.subscription);
r.post("/subscription/change", [...OWNER], billing.changePlan);

/** Shared mock WhatsApp STOP opt-out helper reused by /webhooks/whatsapp and /dev/inbound (BE-054). */
function applyMockInboundStop(from: string, text: unknown, shopId?: string | null) {
  const tb = t();
  if (String(text ?? "").trim().toUpperCase() !== "STOP") {
    return { ok: true as const, action: "ignored" as const, opted_out: null };
  }
  if (shopId) {
    const shop = tb.shops.find((s) => s.id === shopId);
    if (!shop) fail(404, "not_found", "Shop not found");
  }
  const cust = tb.customers.find((x) => x.phone_e164 === from);
  if (!cust) {
    return { ok: true as const, action: "stop" as const, opted_out: 0 };
  }
  const now = nowIso();
  const ms = tb.memberships.filter(
    (m) =>
      m.customer_id === cust.id &&
      (!shopId || m.shop_id === shopId) &&
      (m.whatsapp_opt_in || !m.opted_out_at),
  );
  ms.forEach((m) => {
    m.whatsapp_opt_in = false;
    m.opted_out_at = now;
  });
  return { ok: true as const, action: "stop" as const, opted_out: ms.length };
}

/** POST /webhooks/whatsapp — Meta status updates (by provider_message_id) and inbound replies ("STOP" opts out). */
r.post("/webhooks/whatsapp", "public", (c) => {
  const tb = t(); const eventId = String(c.body.event_id ?? "");
  if (eventId) {
    if (tb.processed_webhooks.some((w) => w.provider === "whatsapp" && w.event_id === eventId)) return { ok: true, duplicate: true };
    tb.processed_webhooks.push({ id: uuid(), provider: "whatsapp", event_id: eventId, received_at: nowIso() });
  }
  if (c.body.type === "status") {
    const m = tb.message_logs.find((x) => x.provider_message_id === c.body.provider_message_id) ?? fail(404, "not_found", "Unknown message");
    m!.status = c.body.status; m!.updated_at = nowIso(); return { ok: true };
  }
  t().customers.find((x) => x.phone_e164 === c.body.from) ?? fail(404, "not_found", "Unknown number");
  const res = applyMockInboundStop(String(c.body.from), c.body.text, c.body.shop_id ?? null);
  return res.action === "stop" ? { opted_out: res.opted_out } : { ignored: true };
});

// ── reports & logs ──
r.get("/reports/dashboard", [...OWNER], reports.dashboard);
r.get("/reports/members.csv", [...OWNER], reports.membersCsv);
r.get("/reports/weekly-summary/subscription", [...OWNER], reports.getWeeklySummarySubscription);
r.patch("/reports/weekly-summary/subscription", [...OWNER], reports.updateWeeklySummarySubscription);
r.get("/audit-logs", [...OWNER], (c) => {
  const shopId = shopOf(c).id;
  const rows = t()
    .audit_logs.filter((a) => a.shop_id === shopId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))
    .slice(0, 200);
  return paginate(c, rows);
});
r.get("/messages", [...OWNER], (c) => paginate(c, t().message_logs.filter((m) => m.shop_id === shopOf(c).id).sort((a, b) => b.created_at.localeCompare(a.created_at))));

// ── public + customer portal ──
r.get("/public/shops/:slug", "public", (c): PublicShop => {
  const s = t().shops.find((x) => x.slug === c.params.slug) ?? fail(404, "not_found", "Shop not found");
  if (s!.status === "suspended") fail(423, "suspended", "This programme is paused");
  const rule = ruleOf(s!.id);
  return { name: s!.name, slug: s!.slug, logo_url: toShop(s!).logo_url, category: s!.category, welcome_bonus: rule.welcome_bonus, points_per_100_rupees: rule.points_per_100_rupees };
});
r.post("/public/shops/:slug/join/otp", "public", (c) => {
  const s = t().shops.find((x) => x.slug === c.params.slug) ?? fail(404, "not_found", "Shop not found");
  if (s!.status === "suspended") fail(423, "suspended", "This programme is paused");
  const phone = String(c.body.phone_e164 ?? "");
  if (!/^\+\d{10,15}$/.test(phone)) fail(400, "bad_phone", "Phone must be E.164");
  const { otp_id, code } = messaging.issueOtp("join", phone, { shop_id: s!.id, slug: s!.slug });
  const existingCustomer = t().customers.find((x) => x.phone_e164 === phone);
  messaging.sendTemplate(null, existingCustomer?.id ?? null, "login_otp", { code }, null, phone);
  return { otp_id, channel: "whatsapp", dev_code: code };
});
r.post("/public/shops/:slug/join", "public", (c) => {
  const s = t().shops.find((x) => x.slug === c.params.slug) ?? fail(404, "not_found", "Shop not found");
  if (s!.status === "suspended") fail(423, "suspended", "This programme is paused");
  if (c.body.consent !== true) fail(400, "consent_required", "Consent is required");
  const phone = String(c.body.phone_e164 ?? "");
  if (!/^\+\d{10,15}$/.test(phone)) fail(400, "bad_phone", "Phone must be E.164");
  const verified = messaging.verifyOtp(String(c.body.otp_id ?? ""), String(c.body.code ?? ""), "join");
  if (verified.phone !== phone || verified.payload?.shop_id !== s!.id) fail(400, "otp_invalid", "Code expired. Request a new one.");
  const { m, enrolled } = points.findOrEnrol(s!, phone, c.body.name, { referral_code: c.body.referral_code, birthday: c.body.birthday, consent: { source: "qr_join", ip: c.ip } });
  if (!enrolled && !m.whatsapp_opt_in && !m.opted_out_at) { m.whatsapp_opt_in = true; m.consent_source = "qr_join"; m.consent_at = nowIso(); m.consent_ip = c.ip; } // counter member now consents via QR
  return { enrolled, points_balance: m.points_balance, referral_code: m.referral_code };
});
r.get("/me/memberships", ["customer"], (c) => {
  const tb = t();
  return tb.memberships.filter((m) => m.customer_id === c.claims!.customer_id).map((m): CustomerMembershipView => {
    const s = tb.shops.find((x) => x.id === m.shop_id)!;
    return { shop: { id: s.id, name: s.name, slug: s.slug, category: s.category }, membership: m, rewards: tb.rewards.filter((x) => x.shop_id === s.id && x.active),
      ledger: tb.points_ledger.filter((l) => l.membership_id === m.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 50) };
  });
});
r.patch("/me/memberships/:id", ["customer"], (c) => {
  const m = t().memberships.find((x) => x.id === c.params.id && x.customer_id === c.claims!.customer_id) ?? fail(404, "not_found", "Not found");
  if (c.body.whatsapp_opt_in) { m!.whatsapp_opt_in = true; m!.opted_out_at = null; m!.consent_source = "customer_portal"; m!.consent_at = nowIso(); m!.consent_ip = c.ip; }
  else { m!.whatsapp_opt_in = false; m!.opted_out_at = nowIso(); }
  return m;
});

// ── super admin ──
r.get("/admin/shops", [...ADMIN], (c) => {
  const tb = t(); const since = new Date(Date.now() - 30 * DAY).toISOString();
  return paginate(c, tb.shops.map((s) => ({ ...toShop(s), members: tb.memberships.filter((m) => m.shop_id === s.id).length, outlets: tb.outlets.filter((o) => o.shop_id === s.id).length,
    messages_30d: tb.message_logs.filter((m) => m.shop_id === s.id && m.created_at >= since).length, owner: tb.users.find((u) => u.shop_id === s.id && u.role === "owner")?.email }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)));
});
/** Platform totals across ALL shops (the shop table itself is paged). */
r.get("/admin/stats", [...ADMIN], () => {
  const tb = t(); const since = new Date(Date.now() - 30 * DAY).toISOString();
  const mrr = tb.shops.filter((s) => s.status === "active").reduce((a, s) => {
    const plan = tb.plans.find((p) => p.code === s.plan)!;
    return a + plan.price_paise * (plan.per === "outlet" ? tb.outlets.filter((o) => o.shop_id === s.id).length : 1);
  }, 0);
  return { shops: tb.shops.length, on_trial: tb.shops.filter((s) => s.status === "trial").length, mrr_paise: mrr, messages_30d: tb.message_logs.filter((m) => m.shop_id && m.created_at >= since).length };
});
r.patch("/admin/shops/:id", [...ADMIN], (c) => {
  const s = t().shops.find((x) => x.id === c.params.id) ?? fail(404, "not_found", "Shop not found");
  const statusIn = c.body.status;
  const aiIn = c.body.ai_enabled;
  if (statusIn === undefined && aiIn === undefined) fail(400, "validation_failed", "Send status or ai_enabled");
  if (statusIn !== undefined && statusIn !== "active" && statusIn !== "suspended") fail(400, "validation_failed", "Status must be active or suspended");
  if (aiIn !== undefined && typeof aiIn !== "boolean") fail(400, "validation_failed", "ai_enabled must be boolean");

  const tb = t();
  const before = { status: s!.status, ai_enabled: s!.ai_enabled };
  if (statusIn === "suspended") {
    s!.status = "suspended";
  } else if (statusIn === "active" && s!.status === "suspended") {
    const suspAudit = [...tb.audit_logs].reverse().find(
      (a) =>
        a.shop_id === s!.id &&
        a.action === "admin.shop.update" &&
        (a.after as { status?: string } | null)?.status === "suspended" &&
        (a.before as { status?: string } | null)?.status !== "suspended",
    );
    const recorded = (suspAudit?.before as { status?: string } | null)?.status;
    if (recorded === "trial" || recorded === "active" || recorded === "past_due") {
      s!.status = recorded;
    } else {
      const sub = tb.subscriptions.find((x) => x.shop_id === s!.id);
      s!.status = sub?.status === "active" ? "active" : s!.trial_ends_at > nowIso() ? "trial" : "past_due";
    }
  }
  if (aiIn !== undefined) s!.ai_enabled = aiIn;
  s!.updated_at = nowIso();
  audit(c, "admin.shop.update", "shop", s!.id, before, { status: s!.status, ai_enabled: s!.ai_enabled }, s!.id);
  return toShop(s!);
});
r.get("/admin/pricing", [...ADMIN], () => ({ pricing: t().platform_pricing[0], plans: t().plans }));
r.put("/admin/pricing", [...ADMIN], (c) => {
  const tb = t(); const p = tb.platform_pricing[0];
  const hasPriceChange = ["utility_paise", "marketing_paise", "authentication_paise"].some((k) => c.body.pricing?.[k] !== undefined);
  const planUpdates: Array<{
    code?: string;
    name?: string;
    price_paise?: number;
    max_outlets?: number;
    features?: string[];
    active?: boolean;
  }> = Array.isArray(c.body.plans) ? c.body.plans : [];
  const hasPlanChange = planUpdates.some(
    (np) => np && typeof np === "object" && Object.entries(np).some(([k, v]) => k !== "code" && v !== undefined),
  );
  if (!hasPriceChange && !hasPlanChange) fail(400, "validation_failed", "Send at least one price or plan field to change");

  for (const k of ["utility_paise", "marketing_paise", "authentication_paise"] as const) if (c.body.pricing?.[k] !== undefined) {
    const v = c.body.pricing[k]; if (typeof v !== "number" || !Number.isInteger(v) || v < 0) fail(400, "validation_failed", `${k} must be integer paise >= 0`); p[k] = v;
  }
  p.updated_at = nowIso();
  for (const np of planUpdates) {
    const row = tb.plans.find((x) => x.code === np.code) ?? fail(400, "validation_failed", `Unknown plan ${np?.code}`);
    if (np.price_paise !== undefined && (typeof np.price_paise !== "number" || !Number.isInteger(np.price_paise) || np.price_paise < 0)) fail(400, "validation_failed", "price_paise must be integer >= 0");
    if (np.max_outlets !== undefined && (typeof np.max_outlets !== "number" || !Number.isInteger(np.max_outlets) || np.max_outlets < 1)) fail(400, "validation_failed", "max_outlets must be integer >= 1");
    if (np.name !== undefined && !String(np.name).trim()) fail(400, "validation_failed", "Plan name cannot be empty");
    Object.assign(row!, {
      name: np.name !== undefined ? String(np.name).trim() : row!.name,
      price_paise: np.price_paise ?? row!.price_paise,
      max_outlets: np.max_outlets ?? row!.max_outlets,
      features: np.features ?? row!.features,
      active: np.active !== undefined ? !!np.active : row!.active,
    });
  }
  audit(c, "admin.pricing.update", "platform_pricing", "1", null, { pricing: p }, null);
  return { pricing: p, plans: tb.plans };
});
r.patch("/admin/templates/:id", [...ADMIN], (c) => {
  const tpl = t().whatsapp_templates.find((x) => x.id === c.params.id) ?? fail(404, "not_found", "Template not found");
  if (c.body.status === undefined && c.body.twilio_content_sid === undefined) fail(400, "validation_failed", "Send status or twilio_content_sid");
  if (c.body.status !== undefined) {
    if (!["approved", "pending", "rejected"].includes(c.body.status)) fail(400, "bad_status", "Invalid status");
    tpl!.status = c.body.status as TemplateStatus;
  }
  if (c.body.twilio_content_sid !== undefined) tpl!.twilio_content_sid = c.body.twilio_content_sid;
  tpl!.updated_at = nowIso(); return tpl;
});

// ── dev tools (BE-054) ──
r.get("/dev/inbox", "public", () => {
  const tb = t();
  return [...tb.message_logs]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
    .slice(0, 100)
    .map((m) => ({ ...m, shop_name: tb.shops.find((s) => s.id === m.shop_id)?.name ?? "LoyalLoop" }));
});
r.post("/dev/inbound", "public", (c) => {
  const from = String(c.body?.from ?? "").trim();
  const text = String(c.body?.text ?? "");
  const shopId = c.body?.shop_id ? String(c.body.shop_id).trim() : null;
  if (!/^\+\d{10,15}$/.test(from)) fail(400, "validation_failed", "Phone must be in E.164 format (e.g. +919876543210)");
  if (!text.trim()) fail(400, "validation_failed", "Message text is required");
  return applyMockInboundStop(from, text, shopId);
});
r.post("/dev/jobs/expire-points", "public", () => ({ ok: true, ...points.runExpiryJob() }));
r.post("/dev/jobs/birthdays", "public", () => ({ ok: true, ...points.runBirthdayJob() }));
r.post("/dev/reset", "public", () => { resetDb(); return { ok: true }; });
