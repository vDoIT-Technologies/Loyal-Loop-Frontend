/**
 * Members & points ledger service.
 * Every points change = one points_ledger row + balance update in the same transaction (row "lock" = sync handler).
 */
import type { EarnResult } from "@/api/types";
import type { MembershipRow, ShopRow } from "@/types/db";
import { t } from "../db/store";
import { appendLedger } from "../db/ops";
import { DAY, nowIso, uuid } from "../db/util";
import { fail, type Ctx } from "../router";
import { audit, istDayKey, istStartOfDay, paginate, ruleOf, shopOf, toMemberRow } from "./common";
import { canReceiveUtility, issueOtp, sendTemplate, verifyOtp } from "./messaging";

const referralCode = (name: string | null) => ((name ?? "LOOP").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase() || "LOOP").padEnd(4, "X") + String(Math.floor(10 + Math.random() * 90));

type Consent = { source: "qr_join" | "customer_portal"; ip: string } | null;

/** Find the global customer by phone, then their membership at this shop; create both if missing. */
export function findOrEnrol(shop: ShopRow, phone: string, name?: string, opts: { referral_code?: string; birthday?: string; consent?: Consent } = {}) {
  const tb = t();
  let cust = tb.customers.find((x) => x.phone_e164 === phone);
  if (!cust) { cust = { id: uuid(), phone_e164: phone, name: name || null, birthday: opts.birthday || null, created_at: nowIso() }; tb.customers.push(cust); }
  else { if (name && !cust.name) cust.name = name; if (opts.birthday && !cust.birthday) cust.birthday = opts.birthday; }
  let m = tb.memberships.find((x) => x.shop_id === shop.id && x.customer_id === cust!.id);
  let enrolled = false;
  if (!m) {
    enrolled = true;
    const rule = ruleOf(shop.id);
    const referrer = opts.referral_code ? tb.memberships.find((x) => x.shop_id === shop.id && x.referral_code === opts.referral_code!.trim().toUpperCase()) : undefined;
    let code = referralCode(cust.name);
    while (tb.memberships.some((x) => x.shop_id === shop.id && x.referral_code === code)) code = referralCode(cust.name); // UNIQUE (shop_id, referral_code)
    const c = opts.consent ?? null;
    m = {
      id: uuid(), shop_id: shop.id, customer_id: cust.id, points_balance: 0, total_spent_paise: 0, visits: 0, last_visit_at: null,
      referral_code: code, referred_by: referrer?.id ?? null,
      whatsapp_opt_in: !!c, consent_source: c?.source ?? null, consent_at: c ? nowIso() : null, consent_ip: c?.ip ?? null, // staff enrolment does NOT opt in
      opted_out_at: null, created_at: nowIso(),
    };
    tb.memberships.push(m);
    if (rule.welcome_bonus > 0) appendLedger(tb, m, { type: "bonus", points: rule.welcome_bonus, note: "Welcome bonus" });
    sendTemplate(shop, cust.id, "welcome", { name: cust.name?.split(" ")[0] ?? "there", shop: shop.name, bonus: rule.welcome_bonus, link: "loyalloop.in/me" });
  }
  return { cust, m, enrolled };
}

export function listMembers(c: Ctx, segmentMembers: (shopId: string, key: string) => MembershipRow[]) {
  const s = shopOf(c); const q = (c.query.get("q") ?? "").toLowerCase().trim(); const seg = c.query.get("segment");
  const base = seg ? segmentMembers(s.id, seg) : t().memberships.filter((m) => m.shop_id === s.id);
  const digits = q.replace(/\D/g, "");
  return paginate(c, base.map(toMemberRow)
    .filter((r) => !q || (digits && r.customer.phone_e164.includes(digits)) || (r.customer.name ?? "").toLowerCase().includes(q))
    .sort((a, b) => (b.last_visit_at ?? "").localeCompare(a.last_visit_at ?? "") || a.id.localeCompare(b.id)));
}

export function lookup(c: Ctx) {
  const s = shopOf(c);
  const cust = t().customers.find((x) => x.phone_e164 === c.query.get("phone"));
  const m = cust && t().memberships.find((x) => x.shop_id === s.id && x.customer_id === cust.id);
  return m ? toMemberRow(m) : null;
}

export function getMember(c: Ctx) {
  const s = shopOf(c);
  const m = t().memberships.find((x) => x.id === c.params.id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  return { ...toMemberRow(m!), ledger: t().points_ledger.filter((l) => l.membership_id === m!.id && l.shop_id === s.id).reverse() };
}

export function enrolAtCounter(c: Ctx) {
  const s = shopOf(c);
  if (!c.body.phone_e164) fail(400, "phone_required", "Phone is required");
  const { m, enrolled } = findOrEnrol(s, c.body.phone_e164, c.body.name, { birthday: c.body.birthday }); // no consent: staff enrolment
  if (!enrolled) fail(409, "already_member", "Already a member");
  return toMemberRow(m);
}

export function earn(c: Ctx): EarnResult {
  const s = shopOf(c); const tb = t();
  const key = c.headers.get("Idempotency-Key") ?? fail(400, "idempotency_required", "Idempotency-Key header is required");
  if (key!.length > 64) fail(400, "bad_idempotency_key", "Idempotency-Key max 64 chars");
  const dup = tb.points_ledger.find((l) => l.idempotency_key === key);
  if (dup) {
    if (dup.shop_id !== s.id) fail(409, "idempotency_conflict", "Key reused");
    return { ledger: dup, membership: toMemberRow(tb.memberships.find((x) => x.id === dup.membership_id)!), enrolled: false, message_id: null, duplicate: true };
  }
  const rule = ruleOf(s.id); const bill = Number(c.body.bill_amount_paise);
  if (!Number.isInteger(bill) || bill <= 0) fail(400, "bad_amount", "Bill amount must be positive integer paise");
  if (bill < rule.min_bill_paise) fail(422, "below_min_bill", `Minimum bill for points is ₹${rule.min_bill_paise / 100}`);
  if (bill > rule.max_bill_paise) fail(422, "above_max_bill", `Bills above ₹${rule.max_bill_paise / 100} need owner approval`);
  const points = Math.floor((bill * rule.points_per_100_rupees) / 10000);
  if (points <= 0) fail(422, "bill_too_small", "This bill is too small to earn points");
  const billNo = c.body.bill_no ? String(c.body.bill_no).slice(0, 40) : null;
  if (billNo && tb.points_ledger.some((l) => l.shop_id === s.id && l.bill_no === billNo && Date.parse(l.created_at) > Date.now() - DAY))
    fail(409, "duplicate_bill", `Bill ${billNo} already got points in the last 24 h`);
  if (c.claims!.role === "staff") {
    const since = istStartOfDay().toISOString();
    const issued = tb.points_ledger.filter((l) => l.staff_id === c.claims!.sub && l.type === "earn" && l.created_at >= since).reduce((a, l) => a + l.points, 0);
    if (issued + points > rule.staff_daily_points_limit) fail(429, "staff_daily_limit", "Daily points limit reached for this staff login. Ask the owner.");
  }
  const { cust, m, enrolled } = findOrEnrol(s, c.body.phone_e164, c.body.name);
  const firstPurchase = !tb.points_ledger.some((l) => l.membership_id === m.id && l.type === "earn");
  const outlet = c.claims!.outlet_id ?? (tb.outlets.some((o) => o.id === c.body.outlet_id && o.shop_id === s.id) ? c.body.outlet_id : null);
  const row = appendLedger(tb, m, {
    type: "earn", points, bill_amount_paise: bill, bill_no: billNo, outlet_id: outlet, staff_id: c.claims!.sub, idempotency_key: key,
    rule_snapshot: { points_per_100_rupees: rule.points_per_100_rupees, min_bill_paise: rule.min_bill_paise, expiry_days: rule.expiry_days },
    expires_at: rule.expiry_days > 0 ? new Date(Date.now() + rule.expiry_days * DAY).toISOString() : null,
  });
  m.visits++; m.total_spent_paise += bill; m.last_visit_at = row.created_at;
  if (firstPurchase && m.referred_by && rule.referral_bonus > 0) {
    appendLedger(tb, m, { type: "referral", points: rule.referral_bonus, note: "Referral bonus (you joined via a friend)" });
    const ref = tb.memberships.find((x) => x.id === m.referred_by);
    if (ref) appendLedger(tb, ref, { type: "referral", points: rule.referral_bonus, note: `Referral bonus (${cust.name ?? "friend"} joined)` });
  }
  if (bill >= rule.max_bill_paise * 0.6) audit(c, "points.large_bill", "points_ledger", row.id, null, { bill_amount_paise: bill, points }); // unusual-activity alert
  const msg = canReceiveUtility(m) ? sendTemplate(s, cust.id, "points_earned", { name: cust.name?.split(" ")[0] ?? "there", points, shop: s.name, balance: m.points_balance }) : null;
  return { ledger: row, membership: toMemberRow(m), enrolled, message_id: msg?.status === "delivered" ? msg.id : null, duplicate: false };
}

export function adjust(c: Ctx) {
  const s = shopOf(c); const tb = t();
  const m = tb.memberships.find((x) => x.id === c.body.membership_id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  const reason = String(c.body.reason ?? "").trim() || fail(400, "reason_required", "Reason is required");
  const before = m!.points_balance;
  let row;
  if (c.body.reverse_of) {
    const target = tb.points_ledger.find((l) => l.id === c.body.reverse_of && l.membership_id === m!.id) ?? fail(404, "not_found", "Ledger row not found");
    if (tb.points_ledger.some((l) => l.reverse_of === target!.id)) fail(409, "already_reversed", "Already reversed");
    row = appendLedger(tb, m!, { type: "reverse", points: -target!.points, reverse_of: target!.id, note: reason as string, staff_id: c.claims!.sub });
  } else {
    row = appendLedger(tb, m!, { type: "adjust", points: Number(c.body.points), note: reason as string, staff_id: c.claims!.sub });
  }
  audit(c, "points.adjust", "membership", m!.id, { points_balance: before }, { points_balance: m!.points_balance, reason });
  return row;
}

export function redeemStart(c: Ctx) {
  const s = shopOf(c); const tb = t();
  const m = tb.memberships.find((x) => x.id === c.body.membership_id && x.shop_id === s.id) ?? fail(404, "not_found", "Member not found");
  const rw = tb.rewards.find((x) => x.id === c.body.reward_id && x.shop_id === s.id && x.active) ?? fail(404, "not_found", "Reward not available");
  if (m!.points_balance < rw!.points_cost) fail(422, "insufficient_points", `Needs ${rw!.points_cost} pts, has ${m!.points_balance}`);
  const cust = tb.customers.find((x) => x.id === m!.customer_id)!;
  const { otp_id, code } = issueOtp("redeem", cust.phone_e164, { membership_id: m!.id, reward_id: rw!.id, shop_id: s.id });
  sendTemplate(s, cust.id, "redeem_otp", { code, reward: rw!.title, shop: s.name });
  return { otp_id, sent_to: cust.phone_e164, expires_in: 300, dev_code: code };
}

export function redeemVerify(c: Ctx) {
  const s = shopOf(c); const tb = t();
  const o = verifyOtp(c.body.otp_id, c.body.code, "redeem");
  if (o.payload.shop_id !== s.id) fail(403, "forbidden", "Code belongs to another shop");
  const m = tb.memberships.find((x) => x.id === o.payload.membership_id)!;
  const rw = tb.rewards.find((x) => x.id === o.payload.reward_id)!;
  const outlet = c.claims!.outlet_id ?? null;
  const row = appendLedger(tb, m, { type: "redeem", points: -rw.points_cost, note: rw.title, staff_id: c.claims!.sub, outlet_id: outlet });
  const now = nowIso();
  const red = { id: uuid(), shop_id: s.id, membership_id: m.id, reward_id: rw.id, ledger_id: row.id, staff_id: c.claims!.sub, outlet_id: outlet, otp_verified_at: now, created_at: now };
  tb.redemptions.push(red);
  if (canReceiveUtility(m)) sendTemplate(s, m.customer_id, "reward_redeemed", { reward: rw.title, shop: s.name, points: rw.points_cost, balance: m.points_balance });
  return { redemption: red, ledger: row, membership: toMemberRow(m) };
}

// ── BullMQ repeatable jobs (triggered from Dev tools in the mock) ──
export function runExpiryJob() {
  const tb = t(); const now = nowIso(); let n = 0;
  for (const l of tb.points_ledger.filter((x) => x.type === "earn" && x.expires_at && x.expires_at < now && !x.expired_at)) {
    const m = tb.memberships.find((x) => x.id === l.membership_id)!;
    const amt = Math.min(l.points, m.points_balance);
    if (amt > 0) { appendLedger(tb, m, { type: "expire", points: -amt, note: `Expired from bill ${l.bill_no ?? l.id.slice(0, 8)}` }); n++; }
    l.expired_at = now; // the only UPDATE allowed on points_ledger
  }
  return { expired_entries: n };
}

export function runBirthdayJob() {
  const tb = t(); const today = istDayKey(new Date()).slice(5); const year = istDayKey(new Date()).slice(0, 4); let n = 0;
  for (const m of tb.memberships) {
    const cu = tb.customers.find((c) => c.id === m.customer_id)!;
    if (cu.birthday?.slice(5) !== today) continue;
    if (tb.points_ledger.some((l) => l.membership_id === m.id && l.type === "bonus" && l.note === "Birthday bonus" && istDayKey(l.created_at).startsWith(year))) continue;
    const r = ruleOf(m.shop_id);
    if (r.birthday_bonus > 0) { appendLedger(tb, m, { type: "bonus", points: r.birthday_bonus, note: "Birthday bonus" }); n++; }
  }
  return { birthday_bonuses: n };
}
