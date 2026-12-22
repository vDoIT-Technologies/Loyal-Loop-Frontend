/**
 * Auth service: email/password (argon2id in prod — sha256 here), Google sign-in, customer WhatsApp OTP,
 * short-lived access JWT + rotating refresh tokens stored as refresh_tokens.token_hash (httpOnly cookie in prod).
 */
import type { Session } from "@/api/types";
import type { ShopCategory, UserRow } from "@/types/db";
import { t } from "../db/store";
import { DAY, nowIso, sha256, uuid } from "../db/util";
import { fail, type Claims, type Ctx } from "../router";
import { issueOtp, sendTemplate, verifyOtp } from "./messaging";
import { audit, toShop } from "./common";

const ACCESS_TTL = 15 * 60_000;
const CUSTOMER_TTL = DAY;

// ── token codec (unsigned in the mock; the backend signs HS256) ──
export const signAccess = (c: Omit<Claims, "exp">, ttl = ACCESS_TTL) =>
  "mock." + btoa(unescape(encodeURIComponent(JSON.stringify({ ...c, exp: Date.now() + ttl }))));
export function verifyAccess(header: string | null): Claims | null {
  if (!header?.startsWith("Bearer mock.")) return null;
  try {
    const c = JSON.parse(decodeURIComponent(escape(atob(header.slice(12))))) as Claims;
    return c.exp > Date.now() ? c : null;
  } catch { return null; }
}

// ── refresh-token cookie jar (stands in for the browser's httpOnly cookie) ──
const JAR = "ll.mock.refresh_cookie";
let cookie: string | null = (() => { try { return sessionStorage.getItem(JAR); } catch { return null; } })();
const setCookie = (v: string | null) => { cookie = v; try { v ? sessionStorage.setItem(JAR, v) : sessionStorage.removeItem(JAR); } catch { /* blocked */ } };

function issueRefresh(c: Ctx, user: UserRow, family_id = uuid()) {
  const raw = uuid() + uuid();
  t().refresh_tokens.push({
    id: uuid(), user_id: user.id, token_hash: sha256(raw), family_id, expires_at: new Date(Date.now() + 30 * DAY).toISOString(),
    revoked_at: null, ip: c.ip, user_agent: c.headers.get("User-Agent"), created_at: nowIso(),
  });
  setCookie(raw);
}

function sessionFor(c: Ctx, u: UserRow): Session {
  if (!u.active) fail(403, "inactive", "This login has been disabled");
  if (!u.password_hash && !u.google_sub) fail(403, "invite_pending", "Accept your invite first");
  u.last_login_at = nowIso();
  issueRefresh(c, u);
  return {
    access_token: signAccess({ sub: u.id, role: u.role, shop_id: u.shop_id, outlet_id: u.outlet_id }),
    user: { id: u.id, name: u.name, email: u.email, role: u.role, shop_id: u.shop_id, outlet_id: u.outlet_id },
  };
}

export function login(c: Ctx) {
  const u = t().users.find((x) => x.email.toLowerCase() === String(c.body.email ?? "").toLowerCase()); // citext
  if (!u || !u.password_hash || u.password_hash !== sha256(String(c.body.password ?? ""))) fail(401, "bad_credentials", "Email or password is incorrect");
  return sessionFor(c, u!);
}

/** Mock Google: real backend verifies the Google ID token and matches users.google_sub. */
export function google(c: Ctx) {
  const u = t().users.find((x) => x.google_sub === (c.body.google_sub ?? "google-demo-owner")) ?? fail(404, "no_account", "No LoyalLoop account for this Google user");
  return sessionFor(c, u!);
}

export function refresh(c: Ctx) {
  if (!cookie) fail(401, "no_refresh", "Session expired");
  const tb = t();
  const row = tb.refresh_tokens.find((r) => r.token_hash === sha256(cookie!));
  if (!row || Date.parse(row.expires_at) < Date.now()) { setCookie(null); fail(401, "refresh_expired", "Session expired"); }
  if (row!.revoked_at) {
    // reuse of a revoked token → revoke the whole family (token theft protection)
    tb.refresh_tokens.filter((r) => r.family_id === row!.family_id).forEach((r) => (r.revoked_at ??= nowIso()));
    setCookie(null);
    fail(401, "refresh_reused", "Session revoked");
  }
  row!.revoked_at = nowIso();
  const u = tb.users.find((x) => x.id === row!.user_id)!;
  if (!u.active) fail(401, "inactive", "This login has been disabled");
  issueRefresh(c, u, row!.family_id);
  return { access_token: signAccess({ sub: u.id, role: u.role, shop_id: u.shop_id, outlet_id: u.outlet_id }) };
}

export function logout() {
  if (cookie) { const row = t().refresh_tokens.find((r) => r.token_hash === sha256(cookie!)); if (row) row.revoked_at ??= nowIso(); }
  setCookie(null);
  return { ok: true };
}

export function revokeUserTokens(userId: string) {
  t().refresh_tokens.filter((r) => r.user_id === userId && !r.revoked_at).forEach((r) => (r.revoked_at = nowIso()));
}

export function signup(c: Ctx) {
  const tb = t(); const b = c.body;
  if (tb.users.some((u) => u.email.toLowerCase() === String(b.email).toLowerCase())) fail(409, "email_taken", "An account with this email exists");
  let slug = String(b.shop_name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shop";
  if (tb.shops.some((s) => s.slug === slug)) slug += "-" + Math.floor(100 + Math.random() * 899);
  const now = nowIso(); const trialEnds = new Date(Date.now() + 14 * DAY).toISOString();
  const shop = { id: uuid(), name: b.shop_name, slug, logo_key: null, category: b.category as ShopCategory, gst_number: b.gst_number || null, state: b.state,
    plan: "basic" as const, status: "trial" as const, trial_ends_at: trialEnds, wallet_balance_paise: 0, ai_enabled: false, created_at: now, updated_at: now };
  tb.shops.push(shop);
  tb.outlets.push({ id: uuid(), shop_id: shop.id, name: b.outlet_name, address: b.outlet_address, created_at: now });
  const user: UserRow = { id: uuid(), shop_id: shop.id, outlet_id: null, name: b.owner_name, email: b.email, password_hash: sha256(b.password), google_sub: null,
    role: "owner", active: true, invite_token_hash: null, invite_expires_at: null, last_login_at: null, created_at: now };
  tb.users.push(user);
  tb.loyalty_rules.push({ shop_id: shop.id, points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365, welcome_bonus: 50, referral_bonus: 100,
    birthday_bonus: 100, max_bill_paise: 2_000_000, staff_daily_points_limit: 5000, updated_at: now });
  tb.subscriptions.push({ shop_id: shop.id, plan: "basic", razorpay_subscription_id: null, status: "trialing", current_period_end: trialEnds, cancelled_at: null, updated_at: now });
  const s = sessionFor(c, user);
  audit({ ...c, claims: { sub: user.id, role: "owner", shop_id: shop.id, exp: 0 } }, "shop.create", "shop", shop.id, null, toShop(shop), shop.id);
  return s;
}

export function acceptInvite(c: Ctx) {
  const u = t().users.find((x) => x.invite_token_hash && x.invite_token_hash === sha256(String(c.body.token ?? ""))) ?? fail(400, "invite_invalid", "Invite link is invalid");
  if (!u!.invite_expires_at || Date.parse(u!.invite_expires_at) < Date.now()) fail(400, "invite_expired", "Invite expired (valid 48 h). Ask the owner to resend.");
  if (String(c.body.password ?? "").length < 8) fail(400, "weak_password", "Min 8 characters");
  const trimmedName = String(c.body.name ?? "").trim();
  if (trimmedName) u!.name = trimmedName;
  u!.password_hash = sha256(c.body.password); u!.active = true; u!.invite_token_hash = null; u!.invite_expires_at = null; // single use
  return { ok: true };
}

// ── customers: WhatsApp OTP login (no refresh tokens — customers aren't users) ──
export function customerOtpRequest(c: Ctx) {
  const cust = t().customers.find((x) => x.phone_e164 === c.body.phone_e164) ?? fail(404, "not_member", "This number isn't a member of any shop yet. Scan a shop's QR to join.");
  const { otp_id, code } = issueOtp("login", cust!.phone_e164);
  sendTemplate(null, cust!.id, "login_otp", { code }); // platform message: shop_id NULL
  return { otp_id, channel: "whatsapp", dev_code: code };
}
export function customerOtpVerify(c: Ctx): Session {
  const o = verifyOtp(c.body.otp_id, c.body.code, "login");
  const cust = t().customers.find((x) => x.phone_e164 === o.phone)!;
  return {
    access_token: signAccess({ sub: cust.id, role: "customer", shop_id: null, customer_id: cust.id }, CUSTOMER_TTL),
    user: { id: cust.id, name: cust.name ?? "Member", phone: cust.phone_e164, role: "customer", shop_id: null },
  };
}
