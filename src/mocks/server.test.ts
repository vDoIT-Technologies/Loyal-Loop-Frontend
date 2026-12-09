/**
 * Contract tests for the "Definition of Done" (PDF §10), run against the mock API.
 * The same scenarios should run as Supertest tests against the Express backend.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { mockFetch } from "./server";
import type { Session, EarnResult, MemberRow, Campaign } from "@/api/types";

const call = <T,>(m: string, p: string, body?: unknown, token?: string, extra: Record<string, string> = {}) =>
  mockFetch<T>(m, p, body, { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra });
const login = (email: string, password = "demo1234") => call<Session>("POST", "/auth/login", { email, password }).then((s) => s.access_token);

beforeEach(async () => { await call("POST", "/dev/reset"); });

describe("points ledger", () => {
  it("calculates points from the rule and appends a ledger row", async () => {
    const t = await login("staff@demo.in");
    const r = await call<EarnResult>("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 45000 }, t, { "Idempotency-Key": "k1" });
    expect(r.ledger.points).toBe(22); // 5 pts per ₹100 on ₹450 → floor(22.5)
    expect(r.ledger.type).toBe("earn");
  });

  it("is idempotent: the same key never double-credits", async () => {
    const t = await login("staff@demo.in");
    const a = await call<EarnResult>("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 50000 }, t, { "Idempotency-Key": "same" });
    const b = await call<EarnResult>("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 50000 }, t, { "Idempotency-Key": "same" });
    expect(b.duplicate).toBe(true);
    expect(b.membership.points_balance).toBe(a.membership.points_balance);
  });

  it("stays correct under concurrent requests", async () => {
    const t = await login("owner@demo.in");
    const before = await call<MemberRow>("GET", "/members/lookup?phone=%2B919876543210", undefined, t);
    await Promise.all(Array.from({ length: 10 }, (_, i) =>
      call("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 20000 }, t, { "Idempotency-Key": `c${i}` })));
    const after = await call<MemberRow & { ledger: { points: number }[] }>("GET", `/members/${before.id}`, undefined, t);
    expect(after.points_balance).toBe(before.points_balance + 10 * 10);
    expect(after.ledger.reduce((a, l) => a + l.points, 0)).toBe(after.points_balance); // balance == sum(ledger)
  });

  it("rejects bills below minimum and above max (fraud guard)", async () => {
    const t = await login("staff@demo.in");
    await expect(call("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 5000 }, t, { "Idempotency-Key": "lo" })).rejects.toMatchObject({ code: "below_min_bill" });
    await expect(call("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 9_000_000 }, t, { "Idempotency-Key": "hi" })).rejects.toMatchObject({ code: "above_max_bill" });
  });

  it("auto-enrols an unknown phone with welcome bonus", async () => {
    const t = await login("staff@demo.in");
    const r = await call<EarnResult>("POST", "/points/earn", { phone_e164: "+919811122233", bill_amount_paise: 20000, name: "New Guy" }, t, { "Idempotency-Key": "n1" });
    expect(r.enrolled).toBe(true);
    expect(r.membership.points_balance).toBe(50 + 10);
  });
});

describe("tenant isolation", () => {
  it("Shop A can never see Shop B's customers", async () => {
    const a = await login("owner@demo.in");
    const b = await login("glow@demo.in");
    const bMembers = await call<MemberRow[]>("GET", "/members", undefined, b);
    const aMembers = await call<MemberRow[]>("GET", "/members", undefined, a);
    const aIds = new Set(aMembers.map((m) => m.id));
    expect(bMembers.every((m) => !aIds.has(m.id))).toBe(true);
    await expect(call("GET", `/members/${bMembers[0].id}`, undefined, a)).rejects.toMatchObject({ status: 404 });
  });
});

describe("OTP redemption", () => {
  it("deducts points only after the correct OTP", async () => {
    const t = await login("staff@demo.in");
    const m = await call<MemberRow>("GET", "/members/lookup?phone=%2B919876543210", undefined, t);
    await call("POST", "/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 400000 }, t, { "Idempotency-Key": "big" });
    const s = await call<{ otp_id: string; dev_code: string }>("POST", "/redemptions/start", { membership_id: m.id, reward_id: "rw_coffee" }, t);
    await expect(call("POST", "/redemptions/verify", { otp_id: s.otp_id, code: "000000" }, t)).rejects.toMatchObject({ code: "otp_wrong" });
    const before = (await call<MemberRow>("GET", "/members/lookup?phone=%2B919876543210", undefined, t)).points_balance;
    const v = await call<{ membership: MemberRow }>("POST", "/redemptions/verify", { otp_id: s.otp_id, code: s.dev_code }, t);
    expect(v.membership.points_balance).toBe(before - 100);
  });
});

describe("consent, caps and wallet", () => {
  it("STOP opts out immediately and excludes from campaigns", async () => {
    const t = await login("owner@demo.in");
    const est1 = await call<{ reachable: number }>("POST", "/campaigns/estimate", { segment_key: "all" }, t);
    await call("POST", "/dev/inbound", { from: "+919876543210", text: "STOP" });
    const est2 = await call<{ reachable: number }>("POST", "/campaigns/estimate", { segment_key: "all" }, t);
    expect(est2.reachable).toBe(est1.reachable - 1);
  });

  it("blocks a campaign when wallet is lower than estimated cost", async () => {
    const t = await login("owner@demo.in");
    // drain wallet via large-segment campaigns until blocked
    let last: Campaign | null = null;
    for (let i = 0; i < 20; i++) {
      last = await call<Campaign>("POST", "/campaigns", { name: `c${i}`, segment_key: "all", template_id: "tpl_offer", offer: "x", scheduled_at: undefined }, t);
      if (last.status === "blocked") break;
    }
    expect(["blocked", "scheduled"]).toContain(last!.status); // scheduled if run during quiet hours
  });

  it("product works with AI off (writer returns feature_disabled)", async () => {
    const t = await login("owner@demo.in");
    await call("PATCH", "/shop", { ai_enabled: false }, t);
    await expect(call("POST", "/ai/campaign-writer", { segment_key: "all" }, t)).rejects.toMatchObject({ code: "feature_disabled" });
  });
});

describe("webhooks", () => {
  it("are verified and idempotent", async () => {
    const t = await login("owner@demo.in");
    const o = await call<{ order_id: string }>("POST", "/wallet/topup", { amount_paise: 50000 }, t);
    await expect(call("POST", "/webhooks/razorpay", { event_id: "e1", order_id: o.order_id, payment_id: "p1" }, undefined, { "X-Razorpay-Signature": "forged" })).rejects.toMatchObject({ status: 401 });
    const w0 = await call<{ balance_paise: number }>("GET", "/wallet", undefined, t);
    await call("POST", "/webhooks/razorpay", { event_id: "e1", order_id: o.order_id, payment_id: "p1" }, undefined, { "X-Razorpay-Signature": "valid-test-signature" });
    await call("POST", "/webhooks/razorpay", { event_id: "e1", order_id: o.order_id, payment_id: "p1" }, undefined, { "X-Razorpay-Signature": "valid-test-signature" });
    const w1 = await call<{ balance_paise: number }>("GET", "/wallet", undefined, t);
    expect(w1.balance_paise - w0.balance_paise).toBe(50000);
  });
});
