/**
 * Mock REST API — same paths/shapes as the Express backend (/api/v1).
 * Enforces every rule in PDF §8 so the frontend workflow is exercised for real:
 * tenancy from token, append-only ledger, idempotency keys, OTP redemption,
 * consent + 2/week cap + quiet hours, wallet hold-before-send, AI feature flag,
 * fraud guards (max bill, staff daily limit), audit log, verified idempotent webhooks.
 */
import { ApiError } from "@/api/types";
import type {
  Campaign, CustomerMembershipView, DashboardStats, EarnResult, LoyaltyRule, MemberRow, Membership, MessageLog,
  PlanCode, Role, Segment, SegmentKey, Session, Shop, User, WalletTransaction,
} from "@/api/types";
import { addLedger, getDB, id, persist, resetDB, _DAY as DAY, type DB } from "./db";

interface Claims { sub: string; role: Role; shop_id: string | null; outlet_id?: string | null; customer_id?: string }
interface Ctx { db: DB; claims: Claims | null; body: any; params: Record<string, string>; query: URLSearchParams; headers: Record<string, string> }
type Handler = (c: Ctx) => unknown;

const routes: { method: string; re: RegExp; keys: string[]; roles: Role[] | "public"; h: Handler }[] = [];
function route(method: string, path: string, roles: Role[] | "public", h: Handler) {
  const keys: string[] = [];
  const re = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push({ method, re, keys, roles, h });
}

const fail = (status: number, code: string, message: string): never => { throw new ApiError(status, code, message); };
const nowIso = () => new Date().toISOString();
const sign = (c: Claims) => "mock." + btoa(unescape(encodeURIComponent(JSON.stringify(c))));
const verify = (t?: string): Claims | null => {
  if (!t?.startsWith("Bearer mock.")) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(t.slice(12))))); } catch { return null; }
};

// ---------- tenancy helpers: shop_id ALWAYS from the token, never from the body (PDF §8)
const shopOf = (c: Ctx): Shop => {
  const s = c.db.shops.find((x) => x.id === c.claims?.shop_id) ?? fail(403, "no_shop", "No shop on token");
  if (s.status === "suspended" && c.claims?.role !== "super_admin") fail(423, "suspended", "This shop is suspended. Contact support.");
  return s;
};
const ruleOf = (db: DB, shopId: string) => db.rules.find((r) => r.shop_id === shopId)!;
const memberRow = (db: DB, m: Membership): MemberRow => ({ ...m, customer: db.customers.find((c) => c.id === m.customer_id)! });
const audit = (c: Ctx, action: string, entity: string, entity_id: string, before: unknown, after: unknown) => {
  const u = c.db.users.find((x) => x.id === c.claims?.sub);
  c.db.audit.unshift({ id: id("aud"), user_id: c.claims!.sub, user_name: u?.name ?? "system", shop_id: c.claims!.shop_id ?? "-", action, entity, entity_id, before, after, ip: "127.0.0.1", created_at: nowIso() });
};
const fill = (body: string, vars: Record<string, string | number>) => body.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));

// ---------- MessageProvider (ConsoleProvider in dev — PDF §4): writes to the dev inbox + debits wallet
function sendWhatsApp(db: DB, shop: Shop | null, customerId: string, templateId: string, vars: Record<string, string | number>, campaignId: string | null = null): MessageLog {
  const tpl = db.templates.find((t) => t.id === templateId)!;
  const cust = db.customers.find((c) => c.id === customerId)!;
  const cost = tpl.category === "marketing" ? db.pricing.marketing_paise : db.pricing.utility_paise;
  const msg: MessageLog = {
    id: id("msg"), shop_id: shop?.id ?? "platform", customer_id: customerId, campaign_id: campaignId, template: tpl.name,
    provider_message_id: "wamid.console." + Math.random().toString(36).slice(2, 10), status: "delivered",
    cost_paise: shop ? cost : 0, error: null, body: fill(tpl.body, vars), to: cust.phone_e164, channel: "whatsapp", created_at: nowIso(),
  };
  if (shop && !campaignId) {
    // utility messages are debited one by one; campaigns debit from their hold
    if (shop.wallet_balance_paise < cost) { msg.status = "failed"; msg.error = "wallet_insufficient"; msg.cost_paise = 0; }
    else walletTxn(db, shop, "debit", -cost, msg.id, `WhatsApp: ${tpl.name}`);
  }
  db.messages.unshift(msg);
  return msg;
}
function walletTxn(db: DB, shop: Shop, type: WalletTransaction["type"], amount: number, ref: string | null, note: string) {
  db.wallet.unshift({ id: id("wt"), shop_id: shop.id, type, amount_paise: amount, ref_id: ref, note, created_at: nowIso() });
  shop.wallet_balance_paise += amount;
}
function issueOtp(db: DB, purpose: "redeem" | "login", phone: string, payload?: Record<string, string>) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.otps = db.otps.filter((o) => !(o.phone_e164 === phone && o.purpose === purpose));
  const rec = { id: id("otp"), purpose, phone_e164: phone, code, expires_at: Date.now() + 5 * 60_000, attempts: 0, payload };
  db.otps.push(rec);
  console.info(`[dev] OTP for ${phone} (${purpose}): ${code}`); // PDF §4: OTP printed to server logs in dev
  return rec;
}
function checkOtp(db: DB, otpId: string, code: string) {
  const o = db.otps.find((x) => x.id === otpId) ?? fail(400, "otp_invalid", "OTP expired. Request a new one.");
  if (Date.now() > o.expires_at) fail(400, "otp_expired", "OTP expired. Request a new one.");
  if (++o.attempts > 5) fail(429, "otp_locked", "Too many attempts");
  if (o.code !== code) fail(400, "otp_wrong", "Wrong code");
  db.otps = db.otps.filter((x) => x.id !== otpId);
  return o;
}
const isQuietHour = (d = new Date()) => d.getHours() >= 21 || d.getHours() < 9;
const next9am = () => { const d = new Date(); if (d.getHours() >= 21) d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); };

function findOrEnrol(c: Ctx, shop: Shop, phone: string, name?: string, opts: { referral_code?: string; birthday?: string; consent?: boolean } = {}) {
  const db = c.db;
  let cust = db.customers.find((x) => x.phone_e164 === phone);
  if (!cust) { cust = { id: id("cus"), phone_e164: phone, name: name ?? null, birthday: opts.birthday ?? null }; db.customers.push(cust); }
  else { if (name && !cust.name) cust.name = name; if (opts.birthday && !cust.birthday) cust.birthday = opts.birthday; }
  let m = db.memberships.find((x) => x.shop_id === shop.id && x.customer_id === cust!.id);
  let enrolled = false;
  if (!m) {
    enrolled = true;
    const rule = ruleOf(db, shop.id);
    const referrer = opts.referral_code ? db.memberships.find((x) => x.shop_id === shop.id && x.referral_code === opts.referral_code!.toUpperCase()) : undefined;
    m = {
      id: id("mem"), shop_id: shop.id, customer_id: cust.id, points_balance: 0, total_spent_paise: 0, visits: 0, last_visit_at: null,
      referral_code: ((name ?? cust.name ?? "LOOP").replace(/\W/g, "").slice(0, 4).toUpperCase() || "LOOP") + Math.floor(10 + Math.random() * 89),
      referred_by: referrer?.id ?? null, whatsapp_opt_in: opts.consent ?? true, opted_out_at: null, created_at: nowIso(),
    };
    db.memberships.push(m);
    if (rule.welcome_bonus > 0) addLedger(db, m, { type: "bonus", points: rule.welcome_bonus, note: "Welcome bonus" });
    if (m.whatsapp_opt_in) sendWhatsApp(db, shop, cust.id, "tpl_welcome", { name: cust.name ?? "there", shop: shop.name, bonus: rule.welcome_bonus, link: `loyalloop.in/me` });
  }
  return { cust, m, enrolled };
}

function segmentMembers(db: DB, shopId: string, key: SegmentKey): Membership[] {
  const ms = db.memberships.filter((m) => m.shop_id === shopId);
  const now = Date.now();
  switch (key) {
    case "all": return ms;
    case "not_visited_30d": return ms.filter((m) => !m.last_visit_at || now - +new Date(m.last_visit_at) > 30 * DAY);
    case "new_this_month": return ms.filter((m) => now - +new Date(m.created_at) < 30 * DAY);
    case "top_customers": return [...ms].sort((a, b) => b.total_spent_paise - a.total_spent_paise).slice(0, Math.max(1, Math.ceil(ms.length * 0.2)));
    case "points_expiring": return ms.filter((m) => m.points_balance >= 50 && db.ledger.some((l) => l.membership_id === m.id && l.type === "earn" && l.expires_at && +new Date(l.expires_at) - now < 30 * DAY && +new Date(l.expires_at) > now));
    case "birthday_this_week": return ms.filter((m) => {
      const b = db.customers.find((c) => c.id === m.customer_id)?.birthday; if (!b) return false;
      for (let i = 0; i < 7; i++) { const d = new Date(now + i * DAY); if (b.slice(5) === `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`) return true; }
      return false;
    });
  }
}
const SEGMENTS: Record<SegmentKey, [string, string]> = {
  all: ["Everyone", "All members of your programme"],
  not_visited_30d: ["Not visited in 30 days", "Win back customers who stopped coming"],
  birthday_this_week: ["Birthday this week", "Send a birthday treat"],
  top_customers: ["Top 20% customers", "Reward your best regulars"],
  new_this_month: ["Joined this month", "Bring new members back for visit #2"],
  points_expiring: ["Points expiring soon", "Remind them to use points within 30 days"],
};
/** Consent + frequency cap (PDF §8): opted-in only, not opted out, ≤2 campaigns/customer/shop/week. */
function reachable(db: DB, shopId: string, ms: Membership[]) {
  const weekAgo = Date.now() - 7 * DAY;
  return ms.filter((m) => m.whatsapp_opt_in && !m.opted_out_at &&
    db.messages.filter((x) => x.shop_id === shopId && x.customer_id === m.customer_id && x.campaign_id && +new Date(x.created_at) > weekAgo).length < 2);
}

function runCampaign(db: DB, shop: Shop, cmp: Campaign) {
  const recips = reachable(db, shop.id, segmentMembers(db, shop.id, cmp.segment_key));
  const est = recips.length * db.pricing.marketing_paise;
  cmp.recipient_count = recips.length;
  cmp.estimated_cost_paise = est;
  if (recips.length === 0) { cmp.status = "blocked"; cmp.block_reason = "No reachable customers (consent / weekly cap)"; return; }
  if (shop.wallet_balance_paise < est) { cmp.status = "blocked"; cmp.block_reason = `Wallet needs ${est / 100} ₹, has ${shop.wallet_balance_paise / 100} ₹. Top up and retry.`; return; }
  // hold → send → debit actual → release remainder (PDF §9)
  walletTxn(db, shop, "hold", -est, cmp.id, `Hold for campaign: ${cmp.name}`);
  cmp.status = "sending";
  let actual = 0;
  for (const m of recips) {
    const cust = db.customers.find((c) => c.id === m.customer_id)!;
    const msg = sendWhatsApp(db, shop, cust.id, cmp.template_id, { name: cust.name?.split(" ")[0] ?? "there", shop: shop.name, ...cmp.variables }, cmp.id);
    actual += msg.cost_paise;
  }
  walletTxn(db, shop, "release", est, cmp.id, "Release hold");
  walletTxn(db, shop, "debit", -actual, cmp.id, `Campaign: ${cmp.name}`);
  cmp.actual_cost_paise = actual;
  cmp.delivered = recips.length;
  cmp.read = Math.round(recips.length * 0.8);
  cmp.status = "sent";
}
/** Simulates the BullMQ delayed job: scheduled campaigns run once their time arrives. */
function tickScheduler(db: DB) {
  for (const cmp of db.campaigns) {
    if (cmp.status === "scheduled" && cmp.scheduled_at && +new Date(cmp.scheduled_at) <= Date.now() && !isQuietHour()) {
      runCampaign(db, db.shops.find((s) => s.id === cmp.shop_id)!, cmp);
    }
  }
}

// =============================== AUTH ===============================
route("POST", "/auth/login", "public", ({ db, body }) => {
  const u = db.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase() && x.password === body.password);
  if (!u || !u.active) fail(401, "bad_credentials", "Email or password is incorrect");
  return session(u!);
});
route("POST", "/auth/google", "public", ({ db }) => session(db.users.find((u) => u.id === "usr_owner")!));
function session(u: User): Session {
  return { access_token: sign({ sub: u.id, role: u.role, shop_id: u.shop_id, outlet_id: u.outlet_id }), user: { id: u.id, name: u.name, email: u.email, role: u.role, shop_id: u.shop_id, outlet_id: u.outlet_id } };
}
route("POST", "/auth/signup", "public", (c) => {
  const { db, body: b } = c;
  if (db.users.some((u) => u.email.toLowerCase() === b.email.toLowerCase())) fail(409, "email_taken", "An account with this email exists");
  let slug = b.shop_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (db.shops.some((s) => s.slug === slug)) slug += "-" + Math.floor(Math.random() * 999);
  const shop: Shop = {
    id: id("shp"), name: b.shop_name, slug, logo_url: null, category: b.category, gst_number: b.gst_number || null, state: b.state,
    plan: "basic", status: "trial", trial_ends_at: new Date(Date.now() + 14 * DAY).toISOString(), wallet_balance_paise: 0, ai_enabled: false, created_at: nowIso(),
  };
  db.shops.push(shop);
  const outlet = { id: id("out"), shop_id: shop.id, name: b.outlet_name, address: b.outlet_address };
  db.outlets.push(outlet);
  const user = { id: id("usr"), shop_id: shop.id, outlet_id: null, name: b.owner_name, email: b.email, password: b.password, role: "owner" as const, active: true };
  db.users.push(user);
  db.rules.push({ shop_id: shop.id, points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365, welcome_bonus: 50, referral_bonus: 100, birthday_bonus: 100, max_bill_paise: 2_000_000, staff_daily_points_limit: 5000 });
  db.subscriptions.push({ shop_id: shop.id, plan: "basic", razorpay_subscription_id: null, current_period_end: shop.trial_ends_at });
  return session(user);
});
route("GET", "/auth/me", ["owner", "staff", "super_admin", "customer"], ({ claims }) => claims);
route("POST", "/auth/logout", "public", () => ({ ok: true }));

// Customer phone-OTP login (WhatsApp; email/SMS fallback later)
route("POST", "/customer-auth/otp/request", "public", ({ db, body }) => {
  const cust = db.customers.find((x) => x.phone_e164 === body.phone_e164);
  if (!cust) fail(404, "not_member", "This number isn't a member of any shop yet. Scan a shop's QR to join.");
  const o = issueOtp(db, "login", cust!.phone_e164);
  sendWhatsApp(db, null, cust!.id, "tpl_login", { code: o.code });
  return { otp_id: o.id, channel: "whatsapp", dev_code: o.code };
});
route("POST", "/customer-auth/otp/verify", "public", ({ db, body }) => {
  const o = checkOtp(db, body.otp_id, body.code);
  const cust = db.customers.find((x) => x.phone_e164 === o.phone_e164)!;
  return { access_token: sign({ sub: cust.id, role: "customer", shop_id: null, customer_id: cust.id }), user: { id: cust.id, name: cust.name ?? "Member", phone: cust.phone_e164, role: "customer", shop_id: null } } satisfies Session;
});

// =============================== SHOP SETUP ===============================
route("GET", "/shop", ["owner", "staff"], (c) => shopOf(c));
route("PATCH", "/shop", ["owner"], (c) => {
  const s = shopOf(c); const before = { ...s };
  for (const k of ["name", "logo_url", "gst_number", "state", "category", "ai_enabled"] as const) if (k in c.body) (s as any)[k] = c.body[k];
  audit(c, "shop.update", "shop", s.id, before, { ...s });
  return s;
});
route("GET", "/outlets", ["owner", "staff"], (c) => c.db.outlets.filter((o) => o.shop_id === shopOf(c).id));
route("POST", "/outlets", ["owner"], (c) => {
  const s = shopOf(c);
  const count = c.db.outlets.filter((o) => o.shop_id === s.id).length;
  if (s.plan !== "multi_outlet" && count >= 1) fail(402, "plan_limit", "Upgrade to Multi-outlet to add more outlets");
  if (count >= 10) fail(402, "plan_limit", "Max 10 outlets");
  const o = { id: id("out"), shop_id: s.id, name: c.body.name, address: c.body.address };
  c.db.outlets.push(o); audit(c, "outlet.create", "outlet", o.id, null, o); return o;
});
route("GET", "/staff", ["owner"], (c) => c.db.users.filter((u) => u.shop_id === shopOf(c).id && u.role === "staff").map(({ password: _p, ...u }) => u));
route("POST", "/staff", ["owner"], (c) => {
  const s = shopOf(c);
  if (c.db.users.some((u) => u.email === c.body.email)) fail(409, "email_taken", "Email already in use");
  if (!c.db.outlets.some((o) => o.id === c.body.outlet_id && o.shop_id === s.id)) fail(400, "bad_outlet", "Unknown outlet");
  const u = { id: id("usr"), shop_id: s.id, outlet_id: c.body.outlet_id, name: c.body.name, email: c.body.email, password: "demo1234", role: "staff" as const, active: true };
  c.db.users.push(u); audit(c, "staff.invite", "user", u.id, null, { name: u.name, email: u.email });
  return { ...u, password: undefined, invite_sent_to: u.email };
});
route("PATCH", "/staff/:id", ["owner"], (c) => {
  const u = c.db.users.find((x) => x.id === c.params.id && x.shop_id === shopOf(c).id) ?? fail(404, "not_found", "Staff not found");
  const before = { active: u!.active }; u!.active = !!c.body.active; audit(c, "staff.update", "user", u!.id, before, { active: u!.active }); return u;
});
route("GET", "/loyalty-rule", ["owner", "staff"], (c) => ruleOf(c.db, shopOf(c).id));
route("PUT", "/loyalty-rule", ["owner"], (c) => {
  const r = ruleOf(c.db, shopOf(c).id); const before = { ...r };
  Object.assign(r, c.body, { shop_id: r.shop_id }); audit(c, "rule.update", "loyalty_rule", r.shop_id, before, { ...r }); return r;
});
route("GET", "/rewards", ["owner", "staff"], (c) => c.db.rewards.filter((r) => r.shop_id === shopOf(c).id));
route("POST", "/rewards", ["owner"], (c) => { const r = { id: id("rw"), shop_id: shopOf(c).id, title: c.body.title, points_cost: c.body.points_cost, active: c.body.active ?? true }; c.db.rewards.push(r); audit(c, "reward.create", "reward", r.id, null, r); return r; });
route("PATCH", "/rewards/:id", ["owner"], (c) => {
  const r = c.db.rewards.find((x) => x.id === c.params.id && x.shop_id === shopOf(c).id) ?? fail(404, "not_found", "Reward not found");
  const before = { ...r! }; Object.assign(r!, c.body, { id: r!.id, shop_id: r!.shop_id }); audit(c, "reward.update", "reward", r!.id, before, { ...r! }); return r;
});

// =============================== MEMBERS ===============================
route("GET", "/members", ["owner", "staff"], (c) => {
  const s = shopOf(c); const q = (c.query.get("q") ?? "").toLowerCase(); const seg = c.query.get("segment") as SegmentKey | null;
  const base = seg ? segmentMembers(c.db, s.id, seg) : c.db.memberships.filter((m) => m.shop_id === s.id);
  return base.map((m) => memberRow(c.db, m))
    .filter((r) => !q || r.customer.phone_e164.includes(q.replace(/\D/g, "") || "~") || (r.customer.name ?? "").toLowerCase().includes(q))
    .sort((a, b) => (b.last_visit_at ?? "").localeCompare(a.last_visit_at ?? ""));
});
route("GET", "/members/lookup", ["owner", "staff"], (c) => {
  const s = shopOf(c); const phone = c.query.get("phone");
  const cust = c.db.customers.find((x) => x.phone_e164 === phone);
  const m = cust && c.db.memberships.find((x) => x.shop_id === s.id && x.customer_id === cust.id);
  return m ? memberRow(c.db, m) : null;
});
route("GET", "/members/:id", ["owner", "staff"], (c) => {
  const s = shopOf(c);
  const m = c.db.memberships.find((x) => x.id === c.params.id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  return { ...memberRow(c.db, m!), ledger: c.db.ledger.filter((l) => l.membership_id === m!.id).reverse() };
});
route("POST", "/members", ["owner", "staff"], (c) => {
  const s = shopOf(c);
  const { m, enrolled } = findOrEnrol(c, s, c.body.phone_e164, c.body.name, { birthday: c.body.birthday, consent: c.body.consent });
  if (!enrolled) fail(409, "already_member", "Already a member");
  return memberRow(c.db, m);
});

// =============================== POINTS ===============================
route("POST", "/points/earn", ["owner", "staff"], (c) => {
  const s = shopOf(c); const db = c.db; const key = c.headers["Idempotency-Key"];
  if (!key) fail(400, "idempotency_required", "Idempotency-Key header is required");
  const dup = db.ledger.find((l) => l.idempotency_key === key);
  if (dup) {
    const m = db.memberships.find((x) => x.id === dup.membership_id)!;
    if (m.shop_id !== s.id) fail(409, "idempotency_conflict", "Key reused");
    return { ledger: dup, membership: memberRow(db, m), enrolled: false, message_id: null, duplicate: true } satisfies EarnResult;
  }
  const rule = ruleOf(db, s.id); const bill = Number(c.body.bill_amount_paise);
  if (!Number.isInteger(bill) || bill <= 0) fail(400, "bad_amount", "Bill amount must be positive paise");
  if (bill < rule.min_bill_paise) fail(422, "below_min_bill", `Minimum bill for points is ₹${rule.min_bill_paise / 100}`);
  if (bill > rule.max_bill_paise) fail(422, "above_max_bill", `Bills above ₹${rule.max_bill_paise / 100} need owner approval`);
  const points = Math.floor((bill * rule.points_per_100_rupees) / 10000);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const issuedToday = db.ledger.filter((l) => l.staff_id === c.claims!.sub && l.type === "earn" && +new Date(l.created_at) >= +today).reduce((a, l) => a + l.points, 0);
  if (c.claims!.role === "staff" && issuedToday + points > rule.staff_daily_points_limit) fail(429, "staff_daily_limit", "Daily points limit reached for this staff login. Ask the owner.");
  if (c.body.bill_no && db.ledger.some((l) => l.bill_no === c.body.bill_no && db.memberships.find((m) => m.id === l.membership_id)?.shop_id === s.id && +new Date(l.created_at) > Date.now() - DAY))
    fail(409, "duplicate_bill", `Bill ${c.body.bill_no} already got points today`);

  const { cust, m, enrolled } = findOrEnrol(c, s, c.body.phone_e164, c.body.name);
  const isFirstPurchase = !db.ledger.some((l) => l.membership_id === m.id && l.type === "earn");
  const row = addLedger(db, m, {
    type: "earn", points, bill_amount_paise: bill, bill_no: c.body.bill_no ?? null, outlet_id: c.body.outlet_id ?? c.claims!.outlet_id ?? null,
    staff_id: c.claims!.sub, idempotency_key: key, expires_at: new Date(Date.now() + rule.expiry_days * DAY).toISOString(),
    rule_snapshot: { points_per_100_rupees: rule.points_per_100_rupees, min_bill_paise: rule.min_bill_paise, expiry_days: rule.expiry_days },
  });
  m.visits++; m.total_spent_paise += bill; m.last_visit_at = row.created_at;
  // Referral: both get bonus on the new customer's first purchase
  if (isFirstPurchase && m.referred_by && rule.referral_bonus > 0) {
    addLedger(db, m, { type: "referral", points: rule.referral_bonus, note: "Referral bonus (you joined via a friend)" });
    const ref = db.memberships.find((x) => x.id === m.referred_by);
    if (ref) addLedger(db, ref, { type: "referral", points: rule.referral_bonus, note: `Referral bonus (${cust.name ?? "friend"} joined)` });
  }
  if (bill >= rule.max_bill_paise * 0.6) audit(c, "points.large_bill", "points_ledger", row.id, null, { bill, points }); // unusual-activity alert
  const msg = m.whatsapp_opt_in && !m.opted_out_at
    ? sendWhatsApp(db, s, cust.id, "tpl_earn", { name: cust.name?.split(" ")[0] ?? "there", points, shop: s.name, balance: m.points_balance })
    : null;
  return { ledger: row, membership: memberRow(db, m), enrolled, message_id: msg?.id ?? null, duplicate: false } satisfies EarnResult;
});
route("POST", "/points/adjust", ["owner"], (c) => {
  const s = shopOf(c);
  const m = c.db.memberships.find((x) => x.id === c.body.membership_id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  if (!c.body.reason) fail(400, "reason_required", "Reason is required");
  const before = m!.points_balance;
  const row = addLedger(c.db, m!, { type: c.body.reverse_of ? "reverse" : "adjust", points: Number(c.body.points), note: c.body.reason, staff_id: c.claims!.sub });
  audit(c, "points.adjust", "membership", m!.id, { balance: before }, { balance: m!.points_balance, reason: c.body.reason });
  return row;
});

// =============================== REDEMPTION (OTP) ===============================
route("POST", "/redemptions/start", ["owner", "staff"], (c) => {
  const s = shopOf(c);
  const m = c.db.memberships.find((x) => x.id === c.body.membership_id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  const rw = c.db.rewards.find((x) => x.id === c.body.reward_id && x.shop_id === s.id && x.active) ?? fail(404, "not_found", "Reward not available");
  if (m!.points_balance < rw!.points_cost) fail(422, "insufficient_points", `Needs ${rw!.points_cost} pts, has ${m!.points_balance}`);
  const cust = c.db.customers.find((x) => x.id === m!.customer_id)!;
  const o = issueOtp(c.db, "redeem", cust.phone_e164, { membership_id: m!.id, reward_id: rw!.id, shop_id: s.id });
  sendWhatsApp(c.db, s, cust.id, "tpl_otp", { code: o.code, reward: rw!.title, shop: s.name });
  return { otp_id: o.id, sent_to: cust.phone_e164, expires_in: 300, dev_code: o.code };
});
route("POST", "/redemptions/verify", ["owner", "staff"], (c) => {
  const s = shopOf(c);
  const o = checkOtp(c.db, c.body.otp_id, c.body.code);
  if (o.payload?.shop_id !== s.id) fail(403, "forbidden", "OTP belongs to another shop");
  const m = c.db.memberships.find((x) => x.id === o.payload!.membership_id)!;
  const rw = c.db.rewards.find((x) => x.id === o.payload!.reward_id)!;
  const row = addLedger(c.db, m, { type: "redeem", points: -rw.points_cost, note: rw.title, staff_id: c.claims!.sub, outlet_id: c.claims!.outlet_id ?? null });
  const red = { id: id("red"), membership_id: m.id, reward_id: rw.id, otp_verified_at: nowIso(), staff_id: c.claims!.sub, created_at: nowIso() };
  c.db.redemptions.push(red);
  return { redemption: red, ledger: row, membership: memberRow(c.db, m) };
});

// =============================== SEGMENTS / CAMPAIGNS / AI ===============================
route("GET", "/segments", ["owner"], (c) => {
  const s = shopOf(c);
  return (Object.keys(SEGMENTS) as SegmentKey[]).map((k): Segment => {
    const ms = segmentMembers(c.db, s.id, k);
    return { key: k, label: SEGMENTS[k][0], description: SEGMENTS[k][1], count: ms.length, reachable: reachable(c.db, s.id, ms).length };
  });
});
route("GET", "/templates", ["owner", "super_admin"], ({ db }) => db.templates);
route("GET", "/campaigns", ["owner"], (c) => { tickScheduler(c.db); return c.db.campaigns.filter((x) => x.shop_id === shopOf(c).id).sort((a, b) => b.created_at.localeCompare(a.created_at)); });
route("POST", "/campaigns/estimate", ["owner"], (c) => {
  const s = shopOf(c); const ms = segmentMembers(c.db, s.id, c.body.segment_key); const r = reachable(c.db, s.id, ms);
  return { count: ms.length, reachable: r.length, excluded: ms.length - r.length, estimated_cost_paise: r.length * c.db.pricing.marketing_paise, wallet_balance_paise: s.wallet_balance_paise, quiet_hours: isQuietHour() };
});
route("POST", "/campaigns", ["owner"], (c) => {
  const s = shopOf(c);
  if (s.plan === "basic") fail(402, "plan_limit", "Campaigns are on Growth and Multi-outlet plans");
  const tpl = c.db.templates.find((t) => t.id === c.body.template_id) ?? fail(400, "bad_template", "Unknown template");
  if (tpl!.status !== "approved") fail(422, "template_pending", "Template not approved by WhatsApp yet");
  const cmp: Campaign = {
    id: id("cmp"), shop_id: s.id, name: c.body.name, segment_key: c.body.segment_key, template_id: c.body.template_id, variables: { offer: c.body.offer },
    scheduled_at: c.body.scheduled_at ?? null, status: "draft", recipient_count: 0, estimated_cost_paise: 0, actual_cost_paise: 0,
    delivered: 0, read: 0, came_back: 0, revenue_paise: 0, created_at: nowIso(),
  };
  c.db.campaigns.push(cmp);
  const later = cmp.scheduled_at && +new Date(cmp.scheduled_at) > Date.now();
  if (later) cmp.status = "scheduled";
  else if (isQuietHour()) { cmp.status = "scheduled"; cmp.scheduled_at = next9am(); cmp.block_reason = "Quiet hours (9 PM – 9 AM): auto-scheduled for 9 AM"; }
  else runCampaign(c.db, s, cmp);
  audit(c, "campaign.create", "campaign", cmp.id, null, { name: cmp.name, status: cmp.status });
  return cmp;
});
route("POST", "/campaigns/:id/retry", ["owner"], (c) => {
  const s = shopOf(c);
  const cmp = c.db.campaigns.find((x) => x.id === c.params.id && x.shop_id === s.id) ?? fail(404, "not_found", "Campaign not found");
  if (cmp!.status !== "blocked") fail(409, "bad_state", "Only blocked campaigns can be retried");
  cmp!.block_reason = null; runCampaign(c.db, s, cmp!); return cmp;
});
route("POST", "/ai/campaign-writer", ["owner"], (c) => {
  const s = shopOf(c);
  if (!s.ai_enabled) fail(403, "feature_disabled", "AI writer is switched off for this shop");
  const used = c.db.audit.filter((a) => a.shop_id === s.id && a.action === "ai.generate" && +new Date(a.created_at) > Date.now() - 30 * DAY).length;
  if (used >= 100) fail(429, "ai_monthly_cap", "Monthly AI limit reached");
  audit(c, "ai.generate", "campaign", "-", null, { segment: c.body.segment_key });
  const goal = String(c.body.goal ?? "").trim();
  const ideas: Record<SegmentKey, string[]> = {
    not_visited_30d: ["It's been a while! Enjoy 20% off any order this week.", "Your favourite table misses you — get a free cookie with any coffee till Sunday."],
    birthday_this_week: ["Birthday treat: a free slice of cake on us, any day this week!", "Celebrate with double points on your birthday visit 🎉"],
    top_customers: ["You're one of our regulars — here's a free upgrade to large on your next 3 visits.", "VIP week: 2x points on every bill, just for you."],
    new_this_month: ["Thanks for joining! Visit again this week and get 50 bonus points.", "Your 2nd visit = a free add-on. See you soon!"],
    points_expiring: ["Some of your points expire soon — redeem a free cappuccino before they go!", "Don't lose your points! Use them on anything this week."],
    all: ["This weekend only: buy 2, get 1 free on all bakes.", "Happy hour 4–6 PM: 15% off everything."],
  };
  const pool = ideas[c.body.segment_key as SegmentKey] ?? ideas.all;
  return { suggestions: goal ? [`${goal.replace(/\.$/, "")} — only at ${s.name} this week.`, ...pool] : pool, model: "gpt-4o-mini (mock)" };
});

// =============================== WALLET / BILLING ===============================
route("GET", "/wallet", ["owner"], (c) => { const s = shopOf(c); return { balance_paise: s.wallet_balance_paise, pricing: c.db.pricing, transactions: c.db.wallet.filter((w) => w.shop_id === s.id) }; });
route("POST", "/wallet/topup", ["owner"], (c) => {
  const s = shopOf(c); const amt = Number(c.body.amount_paise);
  if (!Number.isInteger(amt) || amt < 10000) fail(400, "min_topup", "Minimum top-up is ₹100");
  const order = { id: "order_test_" + Math.random().toString(36).slice(2, 12), shop_id: s.id, amount_paise: amt, status: "created" as const };
  c.db.orders.push(order);
  return { order_id: order.id, amount_paise: amt, currency: "INR", key_id: "rzp_test_LoyalLoopDev" };
});
/** Simulates Razorpay Checkout success → signed webhook `payment.captured` (verified + idempotent). */
route("POST", "/webhooks/razorpay", "public", ({ db, body, headers }) => {
  if (headers["X-Razorpay-Signature"] !== "valid-test-signature") fail(401, "bad_signature", "Signature verification failed");
  if (db.processed_webhooks.includes(body.event_id)) return { ok: true, duplicate: true };
  db.processed_webhooks.push(body.event_id);
  const order = db.orders.find((o) => o.id === body.order_id) ?? fail(404, "no_order", "Unknown order");
  if (order!.status === "paid") return { ok: true, duplicate: true };
  order!.status = "paid";
  walletTxn(db, db.shops.find((s) => s.id === order!.shop_id)!, "topup", order!.amount_paise, body.payment_id, "Razorpay top-up");
  return { ok: true };
});
route("GET", "/plans", "public", ({ db }) => db.plans);
route("GET", "/subscription", ["owner"], (c) => {
  const s = shopOf(c); const sub = c.db.subscriptions.find((x) => x.shop_id === s.id)!;
  return { subscription: { ...sub, status: s.status, trial_ends_at: s.trial_ends_at }, invoices: c.db.invoices.filter((i) => i.shop_id === s.id).reverse(), outlets: c.db.outlets.filter((o) => o.shop_id === s.id).length };
});
route("POST", "/subscription/change", ["owner"], (c) => {
  const s = shopOf(c); const plan = c.db.plans.find((p) => p.code === c.body.plan) ?? fail(400, "bad_plan", "Unknown plan");
  const sub = c.db.subscriptions.find((x) => x.shop_id === s.id)!; const before = sub.plan;
  const outlets = c.db.outlets.filter((o) => o.shop_id === s.id).length;
  if (plan!.code !== "multi_outlet" && outlets > 1) fail(409, "too_many_outlets", "Remove extra outlets before downgrading");
  sub.plan = plan!.code as PlanCode; s.plan = sub.plan; s.status = "active"; sub.razorpay_subscription_id ??= "sub_test_" + Math.random().toString(36).slice(2, 8);
  sub.current_period_end = new Date(Date.now() + 30 * DAY).toISOString();
  const base = plan!.price_paise * (plan!.per === "outlet" ? outlets : 1);
  c.db.invoices.push({ id: id("inv"), shop_id: s.id, invoice_no: `LL/2026/${String(c.db.invoices.length + 142).padStart(4, "0")}`, amount_paise: base, gst_paise: Math.round(base * 0.18), pdf_url: "#", created_at: nowIso() });
  audit(c, "subscription.change", "subscription", s.id, { plan: before }, { plan: sub.plan });
  return sub;
});

// =============================== REPORTS / AUDIT ===============================
route("GET", "/reports/dashboard", ["owner"], (c): DashboardStats => {
  tickScheduler(c.db);
  const s = shopOf(c); const db = c.db; const now = Date.now();
  const ms = db.memberships.filter((m) => m.shop_id === s.id); const mids = new Set(ms.map((m) => m.id));
  const led = db.ledger.filter((l) => mids.has(l.membership_id) && now - +new Date(l.created_at) < 30 * DAY);
  const daily: DashboardStats["daily"] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now - i * DAY); const key = d.toISOString().slice(0, 10);
    const day = led.filter((l) => l.created_at.slice(0, 10) === key);
    daily.push({ date: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), earn: day.filter((l) => l.type === "earn").reduce((a, l) => a + l.points, 0), redeem: -day.filter((l) => l.type === "redeem").reduce((a, l) => a + l.points, 0), visits: day.filter((l) => l.type === "earn").length });
  }
  const active = ms.filter((m) => m.last_visit_at && now - +new Date(m.last_visit_at) < 30 * DAY);
  return {
    members: ms.length, active_30d: active.length, repeat_rate: ms.length ? ms.filter((m) => m.visits >= 2).length / ms.length : 0,
    points_issued_30d: led.filter((l) => l.points > 0).reduce((a, l) => a + l.points, 0),
    points_redeemed_30d: -led.filter((l) => l.type === "redeem").reduce((a, l) => a + l.points, 0),
    revenue_30d_paise: led.reduce((a, l) => a + (l.bill_amount_paise ?? 0), 0), wallet_balance_paise: s.wallet_balance_paise, daily,
    top_customers: [...ms].sort((a, b) => b.total_spent_paise - a.total_spent_paise).slice(0, 5).map((m) => { const cu = db.customers.find((x) => x.id === m.customer_id)!; return { name: cu.name ?? "—", phone: cu.phone_e164, visits: m.visits, spent_paise: m.total_spent_paise }; }),
    campaigns: db.campaigns.filter((x) => x.shop_id === s.id && x.status === "sent").map((x) => ({ name: x.name, sent: x.delivered, came_back: x.came_back, revenue_paise: x.revenue_paise })),
  };
});
route("GET", "/reports/members.csv", ["owner"], (c) => {
  const s = shopOf(c); audit(c, "export.members", "membership", "*", null, { format: "csv" });
  const rows = c.db.memberships.filter((m) => m.shop_id === s.id).map((m) => memberRow(c.db, m));
  return ["name,phone,points,visits,total_spent_inr,last_visit,opted_in", ...rows.map((r) => [JSON.stringify(r.customer.name ?? ""), r.customer.phone_e164, r.points_balance, r.visits, (r.total_spent_paise / 100).toFixed(2), r.last_visit_at ?? "", r.whatsapp_opt_in && !r.opted_out_at].join(","))].join("\n");
});
route("GET", "/audit-logs", ["owner"], (c) => c.db.audit.filter((a) => a.shop_id === shopOf(c).id).slice(0, 200));
route("GET", "/messages", ["owner"], (c) => c.db.messages.filter((m) => m.shop_id === shopOf(c).id).slice(0, 200));

// =============================== CUSTOMER / PUBLIC ===============================
route("GET", "/public/shops/:slug", "public", ({ db, params }) => {
  const s = db.shops.find((x) => x.slug === params.slug) ?? fail(404, "not_found", "Shop not found");
  if (s!.status === "suspended") fail(423, "suspended", "This programme is paused");
  const r = ruleOf(db, s!.id);
  return { name: s!.name, slug: s!.slug, logo_url: s!.logo_url, category: s!.category, welcome_bonus: r.welcome_bonus, points_per_100_rupees: r.points_per_100_rupees };
});
route("POST", "/public/shops/:slug/join", "public", (c) => {
  const s = c.db.shops.find((x) => x.slug === c.params.slug) ?? fail(404, "not_found", "Shop not found");
  if (!c.body.consent) fail(400, "consent_required", "Consent is required");
  const { m, enrolled } = findOrEnrol({ ...c, claims: null }, s!, c.body.phone_e164, c.body.name, { referral_code: c.body.referral_code, birthday: c.body.birthday, consent: true });
  return { enrolled, points_balance: m.points_balance, referral_code: m.referral_code };
});
route("GET", "/me/memberships", ["customer"], ({ db, claims }) =>
  db.memberships.filter((m) => m.customer_id === claims!.customer_id).map((m): CustomerMembershipView => {
    const s = db.shops.find((x) => x.id === m.shop_id)!;
    return { shop: { id: s.id, name: s.name, slug: s.slug, category: s.category }, membership: m, rewards: db.rewards.filter((r) => r.shop_id === s.id && r.active), ledger: db.ledger.filter((l) => l.membership_id === m.id).reverse().slice(0, 50) };
  }));
route("PATCH", "/me/memberships/:id", ["customer"], ({ db, claims, params, body }) => {
  const m = db.memberships.find((x) => x.id === params.id && x.customer_id === claims!.customer_id) ?? fail(404, "not_found", "Not found");
  m!.whatsapp_opt_in = !!body.whatsapp_opt_in; m!.opted_out_at = body.whatsapp_opt_in ? null : nowIso(); return m;
});

// =============================== SUPER ADMIN ===============================
route("GET", "/admin/shops", ["super_admin"], ({ db }) => db.shops.map((s) => ({
  ...s, members: db.memberships.filter((m) => m.shop_id === s.id).length, outlets: db.outlets.filter((o) => o.shop_id === s.id).length,
  messages_30d: db.messages.filter((m) => m.shop_id === s.id && Date.now() - +new Date(m.created_at) < 30 * DAY).length,
  owner: db.users.find((u) => u.shop_id === s.id && u.role === "owner")?.email,
})));
route("PATCH", "/admin/shops/:id", ["super_admin"], (c) => {
  const s = c.db.shops.find((x) => x.id === c.params.id) ?? fail(404, "not_found", "Shop not found");
  const before = { status: s!.status, ai_enabled: s!.ai_enabled };
  if (c.body.status) s!.status = c.body.status; if ("ai_enabled" in c.body) s!.ai_enabled = c.body.ai_enabled;
  c.db.audit.unshift({ id: id("aud"), user_id: c.claims!.sub, user_name: "Platform Admin", shop_id: s!.id, action: "admin.shop.update", entity: "shop", entity_id: s!.id, before, after: { status: s!.status, ai_enabled: s!.ai_enabled }, ip: "127.0.0.1", created_at: nowIso() });
  return s;
});
route("GET", "/admin/pricing", ["super_admin"], ({ db }) => ({ pricing: db.pricing, plans: db.plans }));
route("PUT", "/admin/pricing", ["super_admin"], ({ db, body }) => { Object.assign(db.pricing, body.pricing ?? {}); if (body.plans) db.plans = body.plans; return { pricing: db.pricing, plans: db.plans }; });
route("PATCH", "/admin/templates/:id", ["super_admin"], ({ db, params, body }) => { const t = db.templates.find((x) => x.id === params.id) ?? fail(404, "not_found", "Template not found"); t!.status = body.status; return t; });

// =============================== DEV TOOLS (dev inbox, STOP, jobs) ===============================
route("GET", "/dev/inbox", "public", ({ db }) => db.messages.slice(0, 100).map((m) => ({ ...m, shop_name: db.shops.find((s) => s.id === m.shop_id)?.name ?? "LoyalLoop" })));
route("POST", "/dev/inbound", "public", ({ db, body }) => {
  // Simulates Meta webhook for a customer reply. "STOP" opts out immediately (PDF §8).
  const cust = db.customers.find((c) => c.phone_e164 === body.from) ?? fail(404, "not_found", "Unknown number");
  if (String(body.text).trim().toUpperCase() === "STOP") {
    const ms = db.memberships.filter((m) => m.customer_id === cust!.id && (!body.shop_id || m.shop_id === body.shop_id));
    ms.forEach((m) => { m.whatsapp_opt_in = false; m.opted_out_at = nowIso(); });
    return { opted_out: ms.length };
  }
  return { ignored: true };
});
route("POST", "/dev/jobs/expire-points", "public", ({ db }) => {
  // BullMQ nightly job: expire earned points past expires_at
  let n = 0;
  for (const l of db.ledger.filter((x) => x.type === "earn" && x.expires_at && +new Date(x.expires_at) < Date.now() && !db.expired_ledger_ids.includes(x.id))) {
    const m = db.memberships.find((x) => x.id === l.membership_id)!; const amt = Math.min(l.points, m.points_balance);
    if (amt > 0) { addLedger(db, m, { type: "expire", points: -amt, note: `Expired from ${l.bill_no ?? "earn"}` }); n++; }
    db.expired_ledger_ids.push(l.id);
  }
  return { expired_entries: n };
});
route("POST", "/dev/jobs/birthdays", "public", ({ db }) => {
  let n = 0; const today = new Date(); const md = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  for (const m of db.memberships) {
    const cu = db.customers.find((c) => c.id === m.customer_id)!; if (cu.birthday?.slice(5) !== md) continue;
    const already = db.ledger.some((l) => l.membership_id === m.id && l.type === "bonus" && l.note === "Birthday bonus" && l.created_at.slice(0, 4) === String(today.getFullYear()));
    if (already) continue; const r = ruleOf(db, m.shop_id); if (r.birthday_bonus > 0) { addLedger(db, m, { type: "bonus", points: r.birthday_bonus, note: "Birthday bonus" }); n++; }
  }
  return { birthday_bonuses: n };
});
route("POST", "/dev/reset", "public", () => { resetDB(); return { ok: true }; });

// =============================== DISPATCH ===============================
export async function mockFetch<T>(method: string, url: string, body: unknown, headers: Record<string, string>): Promise<T> {
  await new Promise((r) => setTimeout(r, 120 + Math.random() * 200));
  const [path, qs = ""] = url.split("?");
  const db = getDB();
  for (const r of routes) {
    if (r.method !== method) continue;
    const match = path.match(r.re); if (!match) continue;
    const claims = verify(headers.Authorization);
    if (r.roles !== "public") {
      if (!claims) throw new ApiError(401, "unauthenticated", "Please sign in");
      if (!r.roles.includes(claims.role)) throw new ApiError(403, "forbidden", "You don't have access to this");
    }
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
    // Transaction semantics: work on a snapshot; only persist if the handler succeeds.
    const snapshot = JSON.stringify(db);
    try {
      const out = r.h({ db, claims, body: body ?? {}, params, query: new URLSearchParams(qs), headers });
      persist();
      return structuredClone(out) as T;
    } catch (e) {
      Object.assign(db, JSON.parse(snapshot)); // rollback
      if (e instanceof ApiError) throw e;
      throw new ApiError(500, "internal", (e as Error).message);
    }
  }
  throw new ApiError(404, "no_route", `${method} ${path} not found`);
}

export type { LoyaltyRule };
