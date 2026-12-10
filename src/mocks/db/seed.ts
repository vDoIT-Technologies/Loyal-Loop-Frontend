/**
 * Seed data for the mock database (same shape as a `prisma db seed` would create).
 * Deterministic so every reset looks the same.
 * Demo logins: owner@demo.in / staff@demo.in / fatima@demo.in / glow@demo.in (demo1234), admin@loyalloop.in (admin1234).
 */
import type { CustomerRow, Database, MembershipRow, ShopRow, Tables, UserRow, LoyaltyRuleRow } from "@/types/db";
import { appendLedger, appendWallet } from "./ops";
import { DAY, sha256 } from "./util";

/** Stable, readable UUIDs for seeded rows: 00000000-0000-4000-8000-<12 hex>. */
export const sid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
export const SEED = {
  shopBrew: sid(1), shopGlow: sid(2),
  outIndira: sid(11), outKora: sid(12), outGlow: sid(13),
  admin: sid(21), owner: sid(22), staff: sid(23), staff2: sid(24), glowOwner: sid(25),
  rwCoffee: sid(31), rwCake: sid(32), rw200: sid(33), rwMug: sid(34), rwGlow: sid(35),
  tpl: { points_earned: sid(41), redeem_otp: sid(42), login_otp: sid(43), welcome: sid(44), reward_redeemed: sid(45), low_balance: sid(46), we_miss_you: sid(47), birthday_treat: sid(48), general_offer: sid(49), festive_offer: sid(50) },
};

function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
const iso = (ms: number) => new Date(ms).toISOString();
const date = (ms: number) => iso(ms).slice(0, 10);
let n = 1000;
const id = () => sid(++n);

const FIRST = ["Aarav", "Priya", "Rohan", "Ananya", "Vikram", "Sneha", "Kabir", "Isha", "Arjun", "Meera", "Rahul", "Diya", "Karan", "Neha", "Aditya", "Pooja", "Siddharth", "Riya", "Varun", "Kavya", "Nikhil", "Tanvi", "Harsh", "Aisha", "Manish", "Shreya", "Yash", "Nisha", "Dev", "Simran", "Aman", "Kriti", "Rajat", "Zoya", "Gaurav", "Anjali"];
const LAST = ["Sharma", "Patel", "Iyer", "Reddy", "Gupta", "Nair", "Singh", "Mehta", "Kapoor", "Joshi", "Das", "Rao"];

export function seed(): Database {
  n = 1000;
  const now = Date.now();
  const r = rng(42);
  const tb: Tables = {
    shops: [], outlets: [], users: [], refresh_tokens: [], customers: [], memberships: [], loyalty_rules: [], points_ledger: [], rewards: [],
    redemptions: [], whatsapp_templates: [], campaigns: [], message_logs: [], wallet_transactions: [], payment_orders: [], processed_webhooks: [],
    plans: [], platform_pricing: [], subscriptions: [], invoices: [], audit_logs: [],
  };
  const ts = iso(now);

  tb.plans.push(
    { code: "basic", name: "Basic", price_paise: 29900, per: "shop", max_outlets: 1, active: true, features: ["1 outlet", "Points & rewards", "WhatsApp receipts", "QR self-enrolment", "OTP redemption"] },
    { code: "growth", name: "Growth", price_paise: 59900, per: "shop", max_outlets: 1, active: true, features: ["Everything in Basic", "Segments & campaigns", "Referrals", "AI campaign writer", "CSV export"] },
    { code: "multi_outlet", name: "Multi-outlet", price_paise: 79900, per: "outlet", max_outlets: 10, active: true, features: ["Everything in Growth", "Up to 10 outlets", "Outlet comparison (Phase 2)", "POS integration (Phase 2)"] },
  );
  tb.platform_pricing.push({ id: 1, utility_paise: 20, marketing_paise: 110, authentication_paise: 18, updated_at: ts });

  const tpl = (name: keyof typeof SEED.tpl, category: "utility" | "marketing" | "authentication", body: string, variables: string[], status: "approved" | "pending" = "approved") =>
    tb.whatsapp_templates.push({ id: SEED.tpl[name], name, category, language: "en", body, variables, status, meta_template_id: status === "approved" ? `meta_${name}` : null, updated_at: ts });
  tpl("points_earned", "utility", "Hi {{name}}, you earned {{points}} points at {{shop}}! Balance: {{balance}} pts. Reply STOP to opt out.", ["name", "points", "shop", "balance"]);
  tpl("redeem_otp", "authentication", "Your LoyalLoop code is {{code}} to redeem \"{{reward}}\" at {{shop}}. Valid 5 minutes. Don't share it.", ["code", "reward", "shop"]);
  tpl("login_otp", "authentication", "{{code}} is your LoyalLoop login code. Valid 5 minutes.", ["code"]);
  tpl("welcome", "utility", "Welcome to {{shop}} rewards, {{name}}! {{bonus}} bonus points added. See your points: {{link}}", ["name", "shop", "bonus", "link"]);
  tpl("reward_redeemed", "utility", "Enjoy your {{reward}} at {{shop}}! {{points}} points used. Balance: {{balance}} pts.", ["reward", "shop", "points", "balance"]);
  tpl("low_balance", "utility", "Your LoyalLoop message wallet for {{shop}} is low ({{balance}}). Top up to keep receipts and campaigns going.", ["shop", "balance"]);
  tpl("we_miss_you", "marketing", "Hi {{name}}, we miss you at {{shop}}! {{offer}} Show this message at the counter.", ["name", "shop", "offer"]);
  tpl("birthday_treat", "marketing", "Happy birthday {{name}}! 🎂 {{shop}} has a treat for you: {{offer}}", ["name", "shop", "offer"]);
  tpl("general_offer", "marketing", "Hi {{name}}, {{shop}} has something for you: {{offer}}", ["name", "shop", "offer"]);
  tpl("festive_offer", "marketing", "Festive special for you {{name}}: {{offer}}", ["name", "offer"], "pending");

  const user = (u: Partial<UserRow> & Pick<UserRow, "id" | "name" | "email" | "role">, pw: string) =>
    tb.users.push({ shop_id: null, outlet_id: null, password_hash: sha256(pw), google_sub: null, active: true, invite_token_hash: null, invite_expires_at: null, last_login_at: null, created_at: iso(now - 64 * DAY), ...u });
  user({ id: SEED.admin, name: "Platform Admin", email: "admin@loyalloop.in", role: "super_admin" }, "admin1234");

  // ── Shop A: Brew & Bake Café (rich data)
  const shopA: ShopRow = {
    id: SEED.shopBrew, name: "Brew & Bake Café", slug: "brew-and-bake", logo_key: null, category: "cafe", gst_number: "29ABCDE1234F1Z5", state: "Karnataka",
    plan: "growth", status: "active", trial_ends_at: iso(now - 50 * DAY), wallet_balance_paise: 0, ai_enabled: true, created_at: iso(now - 64 * DAY), updated_at: ts,
  };
  tb.shops.push(shopA);
  tb.outlets.push(
    { id: SEED.outIndira, shop_id: shopA.id, name: "Indiranagar", address: "100 Ft Rd, Indiranagar, Bengaluru", created_at: shopA.created_at },
    { id: SEED.outKora, shop_id: shopA.id, name: "Koramangala", address: "5th Block, Koramangala, Bengaluru", created_at: shopA.created_at },
  );
  user({ id: SEED.owner, shop_id: shopA.id, name: "Asha Rao", email: "owner@demo.in", role: "owner", google_sub: "google-demo-owner" }, "demo1234");
  user({ id: SEED.staff, shop_id: shopA.id, outlet_id: SEED.outIndira, name: "Ravi K", email: "staff@demo.in", role: "staff" }, "demo1234");
  user({ id: SEED.staff2, shop_id: shopA.id, outlet_id: SEED.outKora, name: "Fatima S", email: "fatima@demo.in", role: "staff" }, "demo1234");
  const ruleA: LoyaltyRuleRow = { shop_id: shopA.id, points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365, welcome_bonus: 50, referral_bonus: 100, birthday_bonus: 100, max_bill_paise: 2_000_000, staff_daily_points_limit: 5000, updated_at: ts };
  tb.loyalty_rules.push(ruleA);
  const rw = (id: string, shop_id: string, title: string, points_cost: number, active = true) => tb.rewards.push({ id, shop_id, title, points_cost, active, created_at: shopA.created_at, updated_at: ts });
  rw(SEED.rwCoffee, shopA.id, "Free Cappuccino", 100); rw(SEED.rwCake, shopA.id, "Slice of Cake", 150); rw(SEED.rw200, shopA.id, "₹200 off next bill", 400); rw(SEED.rwMug, shopA.id, "Branded Mug", 800, false);
  tb.subscriptions.push({ shop_id: shopA.id, plan: "growth", razorpay_subscription_id: "sub_test_Brew01", status: "active", current_period_end: iso(now + 10 * DAY), cancelled_at: null, updated_at: ts });
  tb.invoices.push({ id: id(), shop_id: shopA.id, invoice_no: "LL/2026/0001", amount_paise: 59900, gst_paise: 10782, total_paise: 70682, period_start: date(now - 20 * DAY), period_end: date(now + 10 * DAY), razorpay_payment_id: "pay_test_inv0001", pdf_key: "invoices/LL-2026-0001.pdf", created_at: iso(now - 20 * DAY) });
  tb.payment_orders.push({ id: id(), shop_id: shopA.id, razorpay_order_id: "order_test_seed1", amount_paise: 100000, purpose: "wallet_topup", status: "paid", razorpay_payment_id: "pay_test_seed1", paid_at: iso(now - 40 * DAY), created_at: iso(now - 40 * DAY) });
  tb.processed_webhooks.push({ id: id(), provider: "razorpay", event_id: "evt_pay_test_seed1", received_at: iso(now - 40 * DAY) });
  appendWallet(tb, shopA, "topup", 100000, { ref_type: "payment", ref_id: "pay_test_seed1" }, "Razorpay top-up", iso(now - 40 * DAY));

  const staffIds = [SEED.staff, SEED.staff2];
  for (let i = 0; i < 36; i++) {
    const cust: CustomerRow = {
      id: id(), phone_e164: i === 0 ? "+919876543210" : `+9198${String(45000000 + Math.floor(r() * 9_999_999)).padStart(8, "0")}`,
      name: `${FIRST[i]} ${LAST[i % LAST.length]}`,
      birthday: i % 9 === 0 ? `1995-${date(now + (i % 3) * DAY).slice(5)}` : null, created_at: "",
    };
    const joinedAgo = 5 + Math.floor(r() * 58);
    cust.created_at = iso(now - joinedAgo * DAY);
    tb.customers.push(cust);
    const qr = i % 3 !== 2; // two thirds joined via QR (consent recorded); the rest were enrolled at the counter
    const stopped = i % 11 === 5;
    const m: MembershipRow = {
      id: id(), shop_id: shopA.id, customer_id: cust.id, points_balance: 0, total_spent_paise: 0, visits: 0, last_visit_at: null,
      referral_code: `${(cust.name ?? "LOOP").slice(0, 4).toUpperCase()}${i + 10}`, referred_by: null,
      whatsapp_opt_in: qr && !stopped, consent_source: qr ? "qr_join" : null, consent_at: qr ? cust.created_at : null, consent_ip: qr ? "49.207.1.10" : null,
      opted_out_at: stopped ? iso(now - 3 * DAY) : null, created_at: cust.created_at,
    };
    tb.memberships.push(m);
    appendLedger(tb, m, { type: "bonus", points: ruleA.welcome_bonus, note: "Welcome bonus", created_at: m.created_at });
    const lapsed = i % 5 === 3; const oneTimer = i % 4 === 1;
    const visits = lapsed ? 1 + Math.floor(r() * 2) : oneTimer ? 1 : 2 + Math.floor(r() * 12);
    for (let v = 0; v < visits; v++) {
      const ago = lapsed ? 32 + Math.floor(r() * Math.max(1, joinedAgo - 32)) : Math.floor(r() * joinedAgo);
      const at = now - ago * DAY - Math.floor(r() * 10) * 3_600_000;
      const bill = (150 + Math.floor(r() * 900)) * 100;
      appendLedger(tb, m, {
        type: "earn", points: Math.floor((bill * ruleA.points_per_100_rupees) / 10000), bill_amount_paise: bill, bill_no: `B${1000 + tb.points_ledger.length}`,
        outlet_id: v % 3 ? SEED.outIndira : SEED.outKora, staff_id: staffIds[v % 2], created_at: iso(at), expires_at: iso(at + ruleA.expiry_days * DAY),
        rule_snapshot: { points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365 },
      });
      m.total_spent_paise += bill; m.visits++;
      if (!m.last_visit_at || m.last_visit_at < iso(at)) m.last_visit_at = iso(at);
    }
    if (m.points_balance > 160 && r() > 0.5) {
      const reward = tb.rewards[r() > 0.5 ? 0 : 1];
      const at = iso(now - Math.floor(r() * 20) * DAY);
      const led = appendLedger(tb, m, { type: "redeem", points: -reward.points_cost, note: reward.title, created_at: at, staff_id: SEED.staff, outlet_id: SEED.outIndira });
      tb.redemptions.push({ id: id(), shop_id: shopA.id, membership_id: m.id, reward_id: reward.id, ledger_id: led.id, staff_id: SEED.staff, outlet_id: SEED.outIndira, otp_verified_at: at, created_at: at });
    }
  }
  tb.points_ledger.sort((a, b) => a.created_at.localeCompare(b.created_at));

  // a past campaign + its wallet rows
  const cmpId = id(); const cmpAt = iso(now - 12 * DAY);
  tb.campaigns.push({
    id: cmpId, shop_id: shopA.id, name: "Win-back: 20% off", segment_key: "not_visited_30d", template_id: SEED.tpl.we_miss_you, variables: { offer: "Get 20% off your next coffee this week." },
    scheduled_at: null, status: "sent", block_reason: null, recipient_count: 6, estimated_cost_paise: 660, actual_cost_paise: 660, delivered: 6, read: 5, came_back: 2,
    revenue_paise: 84000, created_by: SEED.owner, sent_at: cmpAt, created_at: cmpAt,
  });
  appendWallet(tb, shopA, "debit", -660, { ref_type: "campaign", ref_id: cmpId }, "Campaign: Win-back: 20% off", cmpAt);

  // ── Shop B: Glow Salon (second tenant, isolation tests)
  const shopB: ShopRow = {
    id: SEED.shopGlow, name: "Glow Salon", slug: "glow-salon", logo_key: null, category: "salon", gst_number: null, state: "Maharashtra",
    plan: "basic", status: "trial", trial_ends_at: iso(now + 9 * DAY), wallet_balance_paise: 0, ai_enabled: false, created_at: iso(now - 5 * DAY), updated_at: ts,
  };
  tb.shops.push(shopB);
  tb.outlets.push({ id: SEED.outGlow, shop_id: shopB.id, name: "Bandra", address: "Hill Rd, Bandra West, Mumbai", created_at: shopB.created_at });
  user({ id: SEED.glowOwner, shop_id: shopB.id, name: "Neha Joshi", email: "glow@demo.in", role: "owner", created_at: shopB.created_at }, "demo1234");
  tb.loyalty_rules.push({ shop_id: shopB.id, points_per_100_rupees: 10, min_bill_paise: 30000, expiry_days: 180, welcome_bonus: 100, referral_bonus: 150, birthday_bonus: 200, max_bill_paise: 5_000_000, staff_daily_points_limit: 8000, updated_at: ts });
  tb.rewards.push({ id: SEED.rwGlow, shop_id: shopB.id, title: "Free hair spa", points_cost: 500, active: true, created_at: shopB.created_at, updated_at: ts });
  tb.subscriptions.push({ shop_id: shopB.id, plan: "basic", razorpay_subscription_id: null, status: "trialing", current_period_end: shopB.trial_ends_at, cancelled_at: null, updated_at: ts });
  tb.payment_orders.push({ id: id(), shop_id: shopB.id, razorpay_order_id: "order_test_seed2", amount_paise: 20000, purpose: "wallet_topup", status: "paid", razorpay_payment_id: "pay_test_seed2", paid_at: iso(now - 4 * DAY), created_at: iso(now - 4 * DAY) });
  appendWallet(tb, shopB, "topup", 20000, { ref_type: "payment", ref_id: "pay_test_seed2" }, "Razorpay top-up", iso(now - 4 * DAY));
  // same customer is a member of both shops (customers are global, memberships per shop)
  const shared = tb.customers[0];
  const mB: MembershipRow = {
    id: id(), shop_id: shopB.id, customer_id: shared.id, points_balance: 0, total_spent_paise: 120000, visits: 1, last_visit_at: iso(now - 2 * DAY),
    referral_code: "AARA99", referred_by: null, whatsapp_opt_in: true, consent_source: "qr_join", consent_at: iso(now - 4 * DAY), consent_ip: "49.207.1.11",
    opted_out_at: null, created_at: iso(now - 4 * DAY),
  };
  tb.memberships.push(mB);
  appendLedger(tb, mB, { type: "bonus", points: 100, note: "Welcome bonus", created_at: mB.created_at });
  appendLedger(tb, mB, { type: "earn", points: 120, bill_amount_paise: 120000, bill_no: "G-12", outlet_id: SEED.outGlow, created_at: iso(now - 2 * DAY), expires_at: iso(now + 178 * DAY), rule_snapshot: { points_per_100_rupees: 10, min_bill_paise: 30000, expiry_days: 180 } });

  return { version: 5, tables: tb, redis: { otp: {}, otp_last: {} }, seq: { invoice_no: 1, audit_id: 0 } };
}
