/**
 * Contract tests for the "Definition of Done" — run through the real API client (same code path as production),
 * against the mock backend. The same scenarios should pass against the Express API with VITE_USE_MOCKS=false.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { api, request, setAccessToken } from "@/api/client";
import type { Campaign, EarnResult, MemberRow, Paginated, PointsLedger, Session, TopupOrder, WalletTransaction, WalletView } from "@/api/types";
import { SEED } from "./db/seed";
import { getDb } from "./db/store";

const AARAV = "+919876543210";
async function loginAs(email: string, password = "demo1234") {
  setAccessToken(null);
  const s = await api.post<Session>("/auth/login", { email, password });
  setAccessToken(s.access_token);
  return s;
}
const earn = (phone: string, bill: number, key: string, extra: object = {}) =>
  api.post<EarnResult>("/points/earn", { phone_e164: phone, bill_amount_paise: bill, ...extra }, { idempotencyKey: key });
const lookup = (phone: string) => api.get<MemberRow>("/members/lookup", { phone });

beforeEach(async () => { setAccessToken(null); await api.post("/dev/reset"); });

describe("points ledger", () => {
  it("calculates points from the rule and appends a ledger row with shop_id + rule_snapshot", async () => {
    await loginAs("staff@demo.in");
    const r = await earn(AARAV, 45000, "k1");
    expect(r.ledger.points).toBe(22); // 5 pts per ₹100 on ₹450 → floor(22.5)
    expect(r.ledger).toMatchObject({ type: "earn", shop_id: SEED.shopBrew, outlet_id: SEED.outIndira, rule_snapshot: { points_per_100_rupees: 5 } });
  });

  it("is idempotent: the same key never double-credits", async () => {
    await loginAs("staff@demo.in");
    const a = await earn(AARAV, 50000, "same");
    const b = await earn(AARAV, 50000, "same");
    expect(b.duplicate).toBe(true);
    expect(b.membership.points_balance).toBe(a.membership.points_balance);
  });

  it("stays correct under concurrent requests (balance = SUM(ledger))", async () => {
    await loginAs("owner@demo.in");
    const before = await lookup(AARAV);
    await Promise.all(Array.from({ length: 10 }, (_, i) => earn(AARAV, 20000, `c${i}`)));
    const after = await api.get<MemberRow & { ledger: PointsLedger[] }>(`/members/${before.id}`);
    expect(after.points_balance).toBe(before.points_balance + 100);
    expect(after.ledger.reduce((a, l) => a + l.points, 0)).toBe(after.points_balance);
  });

  it("rejects bills below min / above max and duplicate bill numbers", async () => {
    await loginAs("staff@demo.in");
    await expect(earn(AARAV, 5000, "lo")).rejects.toMatchObject({ code: "below_min_bill" });
    await expect(earn(AARAV, 9_000_000, "hi")).rejects.toMatchObject({ code: "above_max_bill" });
    await earn(AARAV, 20000, "b1", { bill_no: "INV-77" });
    await expect(earn(AARAV, 20000, "b2", { bill_no: "INV-77" })).rejects.toMatchObject({ code: "duplicate_bill" });
  });

  it("staff enrolment does NOT opt in; QR join records consent", async () => {
    await loginAs("staff@demo.in");
    const r = await earn("+919811122233", 20000, "n1", { name: "New Guy" });
    expect(r.enrolled).toBe(true);
    expect(r.membership).toMatchObject({ points_balance: 60, whatsapp_opt_in: false, consent_source: null });
    setAccessToken(null);
    await expect(api.post("/public/shops/brew-and-bake/join", { phone_e164: "+919811144455", name: "QR Person", consent: true, otp_id: "missing", code: "000000" })).rejects.toThrow();
    const joinOtp1 = await api.post<{ otp_id: string; dev_code: string }>("/public/shops/brew-and-bake/join/otp", { phone_e164: "+919811144455" });
    await api.post("/public/shops/brew-and-bake/join", { phone_e164: "+919811144455", name: "QR Person", consent: true, otp_id: joinOtp1.otp_id, code: joinOtp1.dev_code });
    const m = getDb().tables.memberships.find((x) => getDb().tables.customers.find((c) => c.id === x.customer_id)?.phone_e164 === "+919811144455")!;
    expect(m).toMatchObject({ whatsapp_opt_in: true, consent_source: "qr_join" });
    expect(m.consent_at).toBeTruthy();
  });

  it("referral: both members get the bonus on the first purchase", async () => {
    const joinOtp2 = await api.post<{ otp_id: string; dev_code: string }>("/public/shops/brew-and-bake/join/otp", { phone_e164: "+919811155566" });
    await api.post("/public/shops/brew-and-bake/join", { phone_e164: "+919811155566", name: "Friend", consent: true, referral_code: "AARA10", otp_id: joinOtp2.otp_id, code: joinOtp2.dev_code });
    await loginAs("staff@demo.in");
    const referrerBefore = (await lookup(AARAV)).points_balance;
    const r = await earn("+919811155566", 20000, "ref1");
    expect(r.membership.points_balance).toBe(50 + 10 + 100);
    expect((await lookup(AARAV)).points_balance).toBe(referrerBefore + 100);
  });
});

describe("tenant isolation", () => {
  it("Shop A can never see Shop B's members", async () => {
    await loginAs("glow@demo.in");
    const bMembers = (await api.get<Paginated<MemberRow>>("/members", { limit: 100 })).items;
    await loginAs("owner@demo.in");
    const aMembers = (await api.get<Paginated<MemberRow>>("/members", { limit: 100 })).items;
    expect(bMembers.some((m) => aMembers.some((a) => a.id === m.id))).toBe(false);
    await expect(api.get(`/members/${bMembers[0].id}`)).rejects.toMatchObject({ status: 404 });
  });
});

describe("OTP redemption", () => {
  it("stores only a code hash, counts wrong attempts, deducts only after the right code", async () => {
    await loginAs("staff@demo.in");
    await earn(AARAV, 400000, "big");
    const m = await lookup(AARAV);
    const s = await api.post<{ otp_id: string; dev_code: string }>("/redemptions/start", { membership_id: m.id, reward_id: SEED.rwCoffee });
    const otp = getDb().redis.otp[s.otp_id];
    expect(otp.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(otp)).not.toContain(s.dev_code);
    await expect(api.post("/redemptions/verify", { otp_id: s.otp_id, code: "000000" })).rejects.toMatchObject({ code: "otp_wrong" });
    expect(getDb().redis.otp[s.otp_id].attempts).toBe(1); // committed despite the error
    const v = await api.post<{ membership: MemberRow; redemption: { ledger_id: string } }>("/redemptions/verify", { otp_id: s.otp_id, code: s.dev_code });
    expect(v.membership.points_balance).toBe(m.points_balance - 100);
    expect(getDb().tables.points_ledger.find((l) => l.id === v.redemption.ledger_id)?.type).toBe("redeem");
  });
});

describe("consent, caps and wallet", () => {
  it("STOP (WhatsApp webhook) opts out immediately and excludes from campaigns", async () => {
    await loginAs("owner@demo.in");
    const e1 = await api.post<{ reachable: number }>("/campaigns/estimate", { segment_key: "all" });
    await api.post("/webhooks/whatsapp", { type: "message", event_id: "in1", from: AARAV, text: "STOP" });
    const e2 = await api.post<{ reachable: number }>("/campaigns/estimate", { segment_key: "all" });
    expect(e2.reachable).toBe(e1.reachable - 1);
  });

  it("campaign: hold → debit → release keeps balance_after_paise consistent; weekly cap blocks a 3rd send", async () => {
    await loginAs("owner@demo.in");
    const results: Campaign[] = [];
    for (let i = 0; i < 3; i++) results.push(await api.post<Campaign>("/campaigns", { name: `c${i}`, segment_key: "all", template_id: SEED.tpl.general_offer, offer: "x" }));
    if (results[0].status === "scheduled") return; // ran during IST quiet hours — auto-scheduled, nothing sent
    expect(results[0].status).toBe("sent");
    expect(results[2]).toMatchObject({ status: "blocked", block_reason: expect.stringContaining("weekly cap") });
    const w = await api.get<WalletView>("/wallet");
    const txns = await api.get<Paginated<WalletTransaction>>("/wallet/transactions", { page: 1, limit: 10 });
    expect(txns.items[0].balance_after_paise).toBe(w.balance_paise);
  });

  it("product works with AI off (writer returns feature_disabled)", async () => {
    await loginAs("owner@demo.in");
    await api.patch("/shop", { ai_enabled: false });
    await expect(api.post("/ai/campaign-writer", { segment_key: "all" })).rejects.toMatchObject({ code: "feature_disabled" });
  });
});

describe("auth", () => {
  it("expired access token → client refreshes via rotating refresh token and retries", async () => {
    await loginAs("owner@demo.in");
    setAccessToken("mock.expired");
    const shop = await api.get<{ id: string }>("/shop");
    expect(shop.id).toBe(SEED.shopBrew);
    const tokens = getDb().tables.refresh_tokens.filter((r) => r.user_id === SEED.owner);
    expect(tokens.filter((r) => !r.revoked_at)).toHaveLength(1); // old one rotated out
    expect(new Set(tokens.map((r) => r.family_id)).size).toBe(1);
  });
});

describe("webhooks", () => {
  it("razorpay: signature verified, replays do nothing (processed_webhooks)", async () => {
    await loginAs("owner@demo.in");
    const o = await api.post<TopupOrder>("/wallet/topup", { amount_paise: 50000 });
    const body = { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: o.razorpay_order_id } } } };
    await expect(request("POST", "/webhooks/razorpay", { body, headers: { "X-Razorpay-Signature": "forged", "X-Razorpay-Event-Id": "e1" } })).rejects.toMatchObject({ status: 401 });
    const w0 = await api.get<WalletView>("/wallet");
    for (let i = 0; i < 2; i++) await request("POST", "/webhooks/razorpay", { body, headers: { "X-Razorpay-Signature": "valid-test-signature", "X-Razorpay-Event-Id": "e1" } });
    const w1 = await api.get<WalletView>("/wallet");
    expect(w1.balance_paise - w0.balance_paise).toBe(50000);
    expect(getDb().tables.payment_orders.find((p) => p.razorpay_order_id === o.razorpay_order_id)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_1" });
  });

  it("subscription change issues a sequential GST invoice", async () => {
    await loginAs("glow@demo.in");
    await api.post("/subscription/change", { plan: "growth" });
    const inv = getDb().tables.invoices.filter((i) => i.shop_id === SEED.shopGlow);
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ invoice_no: expect.stringMatching(/^LL\/\d{4}\/0002$/), amount_paise: 59900, gst_paise: 10782, total_paise: 70682 });
    expect(getDb().tables.subscriptions.find((s) => s.shop_id === SEED.shopGlow)?.status).toBe("active");
  });
});

describe("pagination", () => {
  it("lists return pages of 10 with totals; out-of-range pages clamp", async () => {
    await loginAs("owner@demo.in");
    const p1 = await api.get<Paginated<MemberRow>>("/members", { page: 1, limit: 10 });
    expect(p1).toMatchObject({ page: 1, limit: 10, total: 36, total_pages: 4 });
    expect(p1.items).toHaveLength(10);
    const p4 = await api.get<Paginated<MemberRow>>("/members", { page: 4, limit: 10 });
    expect(p4.items).toHaveLength(6);
    const all = new Set([...p1.items, ...(await api.get<Paginated<MemberRow>>("/members", { page: 2 })).items, ...(await api.get<Paginated<MemberRow>>("/members", { page: 3 })).items, ...p4.items].map((m) => m.id));
    expect(all.size).toBe(36); // no duplicates or gaps across pages
    expect((await api.get<Paginated<MemberRow>>("/members", { page: 99 })).page).toBe(4);
    expect((await api.get<Paginated<MemberRow>>("/members", { limit: 1000 })).limit).toBe(100);
    for (const path of ["/campaigns", "/audit-logs", "/messages", "/wallet/transactions"]) {
      const r = await api.get<Paginated<unknown>>(path);
      expect(r, path).toMatchObject({ page: 1, limit: 10 });
      expect(Array.isArray(r.items)).toBe(true);
    }
  });
});

describe("wallet low_balance threshold (BE-037)", () => {
  it("reports low_balance when below ₹100 or 1-day average debit spend", async () => {
    await loginAs("owner@demo.in");
    const db = getDb().tables;
    const shop = db.shops.find((s) => s.id === SEED.shopBrew)!;

    // Healthy default balance (>= ₹100 and above average spend)
    const okWallet = await api.get<WalletView>("/wallet");
    expect(okWallet.low_balance).toBe(false);

    // Below ₹100 minimum boundary -> low_balance = true
    shop.wallet_balance_paise = 9999;
    const belowMin = await api.get<WalletView>("/wallet");
    expect(belowMin.low_balance).toBe(true);

    // Dynamic 1-day average spend above ₹100 (₹6,000 over 30d = ₹200/day avg)
    shop.wallet_balance_paise = 15000;
    db.wallet_transactions.push({
      id: "wtx-avg-spend",
      shop_id: shop.id,
      type: "debit",
      amount_paise: -600000,
      balance_after_paise: 15000,
      ref_type: "campaign",
      ref_id: "cmp-avg",
      note: "High volume blast",
      created_at: new Date().toISOString(),
    });
    const belowAvg = await api.get<WalletView>("/wallet");
    expect(belowAvg.low_balance).toBe(true);
  });
});
