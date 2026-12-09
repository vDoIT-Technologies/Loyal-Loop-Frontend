/**
 * In-browser mock database. Shapes match PDF §7 so swapping to the real API is a config flip.
 * Persisted to localStorage (wrapped — storage can be blocked); reset from Dev Tools.
 */
import type {
  AuditLog, Campaign, Customer, Invoice, LoyaltyRule, Membership, MessageLog, Outlet, Plan,
  PointsLedger, Redemption, Reward, Shop, User, WalletTransaction, WhatsAppTemplate, PlanCode,
} from "@/api/types";

export interface DBUser extends User { password: string }
export interface OtpRecord { id: string; purpose: "redeem" | "login"; phone_e164: string; code: string; expires_at: number; attempts: number; payload?: Record<string, string> }

export interface DB {
  version: number;
  shops: Shop[];
  outlets: Outlet[];
  users: DBUser[];
  customers: Customer[];
  memberships: Membership[];
  ledger: PointsLedger[];
  rules: LoyaltyRule[];
  rewards: Reward[];
  redemptions: Redemption[];
  campaigns: Campaign[];
  messages: MessageLog[];
  wallet: WalletTransaction[];
  subscriptions: { shop_id: string; plan: PlanCode; razorpay_subscription_id: string | null; current_period_end: string }[];
  invoices: (Invoice & { shop_id: string })[];
  audit: AuditLog[];
  otps: OtpRecord[];
  templates: WhatsAppTemplate[];
  plans: Plan[];
  pricing: { utility_paise: number; marketing_paise: number; authentication_paise: number };
  processed_webhooks: string[];
  orders: { id: string; shop_id: string; amount_paise: number; status: "created" | "paid" }[];
  expired_ledger_ids: string[];
}

const KEY = "ll.mockdb.v4";
const DAY = 86_400_000;
let seq = 1000;
export const id = (p: string) => `${p}_${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const iso = (t: number) => new Date(t).toISOString();

// Deterministic PRNG so the seeded demo looks the same on every reset
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const FIRST = ["Aarav", "Priya", "Rohan", "Ananya", "Vikram", "Sneha", "Kabir", "Isha", "Arjun", "Meera", "Rahul", "Diya", "Karan", "Neha", "Aditya", "Pooja", "Siddharth", "Riya", "Varun", "Kavya", "Nikhil", "Tanvi", "Harsh", "Aisha", "Manish", "Shreya", "Yash", "Nisha", "Dev", "Simran", "Aman", "Kriti", "Rajat", "Zoya", "Gaurav", "Anjali"];
const LAST = ["Sharma", "Patel", "Iyer", "Reddy", "Gupta", "Nair", "Singh", "Mehta", "Kapoor", "Joshi", "Das", "Rao"];

export function seed(): DB {
  const now = Date.now();
  const r = rng(42);
  const db: DB = {
    version: 3, shops: [], outlets: [], users: [], customers: [], memberships: [], ledger: [], rules: [], rewards: [],
    redemptions: [], campaigns: [], messages: [], wallet: [], subscriptions: [], invoices: [], audit: [], otps: [],
    processed_webhooks: [], orders: [], expired_ledger_ids: [],
    pricing: { utility_paise: 20, marketing_paise: 110, authentication_paise: 18 },
    plans: [
      { code: "basic", name: "Basic", price_paise: 29900, per: "shop", features: ["1 outlet", "Points & rewards", "WhatsApp receipts", "QR self-enrolment", "OTP redemption"] },
      { code: "growth", name: "Growth", price_paise: 59900, per: "shop", features: ["Everything in Basic", "Segments & campaigns", "Referrals", "AI campaign writer", "CSV export"] },
      { code: "multi_outlet", name: "Multi-outlet", price_paise: 79900, per: "outlet", features: ["Everything in Growth", "Up to 10 outlets", "Outlet comparison (Phase 2)", "POS integration (Phase 2)"] },
    ],
    templates: [
      { id: "tpl_earn", name: "points_earned", category: "utility", status: "approved", variables: ["name", "points", "shop", "balance"], body: "Hi {{name}}, you earned {{points}} points at {{shop}}! Balance: {{balance}} pts. Reply STOP to opt out." },
      { id: "tpl_otp", name: "redeem_otp", category: "utility", status: "approved", variables: ["code", "reward", "shop"], body: "Your LoyalLoop code is {{code}} to redeem \"{{reward}}\" at {{shop}}. Valid 5 minutes. Don't share it." },
      { id: "tpl_login", name: "login_otp", category: "utility", status: "approved", variables: ["code"], body: "{{code}} is your LoyalLoop login code. Valid 5 minutes." },
      { id: "tpl_welcome", name: "welcome", category: "utility", status: "approved", variables: ["name", "shop", "bonus", "link"], body: "Welcome to {{shop}} rewards, {{name}}! {{bonus}} bonus points added. See your points: {{link}}" },
      { id: "tpl_winback", name: "we_miss_you", category: "marketing", status: "approved", variables: ["name", "shop", "offer"], body: "Hi {{name}}, we miss you at {{shop}}! {{offer}} Show this message at the counter." },
      { id: "tpl_birthday", name: "birthday_treat", category: "marketing", status: "approved", variables: ["name", "shop", "offer"], body: "Happy birthday {{name}}! 🎂 {{shop}} has a treat for you: {{offer}}" },
      { id: "tpl_offer", name: "general_offer", category: "marketing", status: "approved", variables: ["name", "shop", "offer"], body: "Hi {{name}}, {{shop}} has something for you: {{offer}}" },
      { id: "tpl_festive", name: "festive_offer", category: "marketing", status: "pending", variables: ["name", "offer"], body: "Festive special for you {{name}}: {{offer}}" },
    ],
  };

  // ---- Platform admin
  db.users.push({ id: "usr_admin", shop_id: null, outlet_id: null, name: "Platform Admin", email: "admin@loyalloop.in", password: "admin1234", role: "super_admin", active: true });

  // ---- Demo shop A (rich data)
  const shopA: Shop = {
    id: "shp_brew", name: "Brew & Bake Café", slug: "brew-and-bake", logo_url: null, category: "cafe", gst_number: "29ABCDE1234F1Z5",
    state: "Karnataka", plan: "growth", status: "active", trial_ends_at: iso(now - 20 * DAY), wallet_balance_paise: 0, ai_enabled: true, created_at: iso(now - 64 * DAY),
  };
  db.shops.push(shopA);
  db.outlets.push(
    { id: "out_indira", shop_id: shopA.id, name: "Indiranagar", address: "100 Ft Rd, Indiranagar, Bengaluru" },
    { id: "out_kora", shop_id: shopA.id, name: "Koramangala", address: "5th Block, Koramangala, Bengaluru" },
  );
  db.users.push(
    { id: "usr_owner", shop_id: shopA.id, outlet_id: null, name: "Asha Rao", email: "owner@demo.in", password: "demo1234", role: "owner", active: true },
    { id: "usr_staff", shop_id: shopA.id, outlet_id: "out_indira", name: "Ravi K", email: "staff@demo.in", password: "demo1234", role: "staff", active: true },
    { id: "usr_staff2", shop_id: shopA.id, outlet_id: "out_kora", name: "Fatima S", email: "fatima@demo.in", password: "demo1234", role: "staff", active: true },
  );
  db.rules.push({
    shop_id: shopA.id, points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365, welcome_bonus: 50,
    referral_bonus: 100, birthday_bonus: 100, max_bill_paise: 2_000_000, staff_daily_points_limit: 5000,
  });
  db.rewards.push(
    { id: "rw_coffee", shop_id: shopA.id, title: "Free Cappuccino", points_cost: 100, active: true },
    { id: "rw_cake", shop_id: shopA.id, title: "Slice of Cake", points_cost: 150, active: true },
    { id: "rw_20off", shop_id: shopA.id, title: "₹200 off next bill", points_cost: 400, active: true },
    { id: "rw_mug", shop_id: shopA.id, title: "Branded Mug", points_cost: 800, active: false },
  );
  db.subscriptions.push({ shop_id: shopA.id, plan: "growth", razorpay_subscription_id: "sub_test_Brew01", current_period_end: iso(now + 10 * DAY) });
  db.invoices.push(
    { id: id("inv"), shop_id: shopA.id, invoice_no: "LL/2026/0141", amount_paise: 59900, gst_paise: 10782, pdf_url: "#", created_at: iso(now - 20 * DAY) },
  );
  db.wallet.push({ id: id("wt"), shop_id: shopA.id, type: "topup", amount_paise: 100000, ref_id: "pay_test_seed1", note: "Razorpay top-up", created_at: iso(now - 40 * DAY) });
  shopA.wallet_balance_paise = 100000;

  const rule = db.rules[0];
  const staffIds = ["usr_staff", "usr_staff2"];
  for (let i = 0; i < 36; i++) {
    const cust: Customer = {
      id: id("cus"),
      phone_e164: i === 0 ? "+919876543210" : `+9198${String(45000000 + Math.floor(r() * 9_999_999)).padStart(8, "0")}`,
      name: `${FIRST[i]} ${LAST[i % LAST.length]}`,
      birthday: i % 9 === 0 ? `1995-${String(new Date(now + (i % 3) * DAY).getMonth() + 1).padStart(2, "0")}-${String(new Date(now + (i % 3) * DAY).getDate()).padStart(2, "0")}` : null,
    };
    db.customers.push(cust);
    const joinedAgo = 5 + Math.floor(r() * 58);
    const m: Membership = {
      id: id("mem"), shop_id: shopA.id, customer_id: cust.id, points_balance: 0, total_spent_paise: 0, visits: 0, last_visit_at: null,
      referral_code: `${(cust.name ?? "LL").slice(0, 4).toUpperCase()}${i + 10}`, referred_by: null, whatsapp_opt_in: i % 11 !== 5,
      opted_out_at: i % 11 === 5 ? iso(now - 3 * DAY) : null, created_at: iso(now - joinedAgo * DAY),
    };
    db.memberships.push(m);
    addLedger(db, m, { type: "bonus", points: rule.welcome_bonus, note: "Welcome bonus", created_at: m.created_at });
    // visits: regulars visit a lot, some lapse
    const lapsed = i % 5 === 3;
    const oneTimer = i % 4 === 1; // ~25% never came back — realistic repeat rate
    const visits = lapsed ? 1 + Math.floor(r() * 2) : oneTimer ? 1 : 2 + Math.floor(r() * 12);
    for (let v = 0; v < visits; v++) {
      const ago = lapsed ? 32 + Math.floor(r() * Math.max(1, joinedAgo - 32)) : Math.floor(r() * joinedAgo);
      const t = now - ago * DAY - Math.floor(r() * 10) * 3_600_000;
      const bill = (150 + Math.floor(r() * 900)) * 100;
      const pts = Math.floor((bill * rule.points_per_100_rupees) / 10000);
      addLedger(db, m, {
        type: "earn", points: pts, bill_amount_paise: bill, bill_no: `B${1000 + db.ledger.length}`, outlet_id: v % 3 ? "out_indira" : "out_kora",
        staff_id: staffIds[v % 2], created_at: iso(t), expires_at: iso(t + rule.expiry_days * DAY),
      });
      m.total_spent_paise += bill; m.visits++;
      if (!m.last_visit_at || m.last_visit_at < iso(t)) m.last_visit_at = iso(t);
    }
    if (m.points_balance > 160 && r() > 0.5) {
      const rw = db.rewards[r() > 0.5 ? 0 : 1];
      const t = now - Math.floor(r() * 20) * DAY;
      addLedger(db, m, { type: "redeem", points: -rw.points_cost, note: rw.title, created_at: iso(t), staff_id: "usr_staff" });
      db.redemptions.push({ id: id("red"), membership_id: m.id, reward_id: rw.id, otp_verified_at: iso(t), staff_id: "usr_staff", created_at: iso(t) });
    }
  }
  db.ledger.sort((a, b) => a.created_at.localeCompare(b.created_at));

  // past campaign
  db.campaigns.push({
    id: id("cmp"), shop_id: shopA.id, name: "Win-back: 20% off", segment_key: "not_visited_30d", template_id: "tpl_winback",
    variables: { offer: "Get 20% off your next coffee this week." }, scheduled_at: null, status: "sent", recipient_count: 6,
    estimated_cost_paise: 660, actual_cost_paise: 660, delivered: 6, read: 5, came_back: 2, revenue_paise: 84000, created_at: iso(now - 12 * DAY),
  });
  db.wallet.push({ id: id("wt"), shop_id: shopA.id, type: "debit", amount_paise: -660, ref_id: db.campaigns[0].id, note: "Campaign: Win-back: 20% off", created_at: iso(now - 12 * DAY) });
  shopA.wallet_balance_paise -= 660;

  // ---- Shop B (isolation test target)
  const shopB: Shop = {
    id: "shp_glow", name: "Glow Salon", slug: "glow-salon", logo_url: null, category: "salon", gst_number: null, state: "Maharashtra",
    plan: "basic", status: "trial", trial_ends_at: iso(now + 9 * DAY), wallet_balance_paise: 20000, ai_enabled: false, created_at: iso(now - 5 * DAY),
  };
  db.shops.push(shopB);
  db.outlets.push({ id: "out_glow", shop_id: shopB.id, name: "Bandra", address: "Hill Rd, Bandra West, Mumbai" });
  db.users.push({ id: "usr_glow", shop_id: shopB.id, outlet_id: null, name: "Neha Joshi", email: "glow@demo.in", password: "demo1234", role: "owner", active: true });
  db.rules.push({ shop_id: shopB.id, points_per_100_rupees: 10, min_bill_paise: 30000, expiry_days: 180, welcome_bonus: 100, referral_bonus: 150, birthday_bonus: 200, max_bill_paise: 5_000_000, staff_daily_points_limit: 8000 });
  db.rewards.push({ id: "rw_glow1", shop_id: shopB.id, title: "Free hair spa", points_cost: 500, active: true });
  db.subscriptions.push({ shop_id: shopB.id, plan: "basic", razorpay_subscription_id: null, current_period_end: shopB.trial_ends_at });
  db.wallet.push({ id: id("wt"), shop_id: shopB.id, type: "topup", amount_paise: 20000, ref_id: "pay_test_seed2", note: "Razorpay top-up", created_at: iso(now - 4 * DAY) });
  // same customer is a member of both shops (global customer, PDF §7)
  const shared = db.customers[0];
  const mB: Membership = {
    id: id("mem"), shop_id: shopB.id, customer_id: shared.id, points_balance: 0, total_spent_paise: 0, visits: 0, last_visit_at: null,
    referral_code: "AARA99", referred_by: null, whatsapp_opt_in: true, opted_out_at: null, created_at: iso(now - 4 * DAY),
  };
  db.memberships.push(mB);
  addLedger(db, mB, { type: "bonus", points: 100, note: "Welcome bonus", created_at: mB.created_at });
  addLedger(db, mB, { type: "earn", points: 120, bill_amount_paise: 120000, bill_no: "G-12", created_at: iso(now - 2 * DAY), outlet_id: "out_glow" });
  mB.visits = 1; mB.total_spent_paise = 120000; mB.last_visit_at = iso(now - 2 * DAY);

  return db;
}

/** The ONLY way points change: append a ledger row and update the balance together (PDF §8). */
export function addLedger(db: DB, m: Membership, e: Partial<PointsLedger> & { type: PointsLedger["type"]; points: number }) {
  const row: PointsLedger = {
    id: id("led"), membership_id: m.id, bill_amount_paise: null, bill_no: null, outlet_id: null, staff_id: null, expires_at: null,
    rule_snapshot: null, idempotency_key: null, note: null, created_at: new Date().toISOString(), ...e,
  };
  if (m.points_balance + row.points < 0) throw new Error("Balance cannot go negative");
  db.ledger.push(row);
  m.points_balance += row.points;
  return row;
}

let cache: DB | null = null;
export function getDB(): DB {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) cache = JSON.parse(raw) as DB;
  } catch { /* storage blocked */ }
  if (!cache) { cache = seed(); persist(); }
  return cache;
}
export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* quota or blocked */ }
}
export function resetDB() {
  cache = seed();
  persist();
}
export const _DAY = DAY;
