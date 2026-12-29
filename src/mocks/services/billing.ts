/** Wallet top-ups (payment_orders + verified, idempotent Razorpay webhook), subscriptions and GST invoices. */
import type { SubscriptionView, TopupOrder } from "@/api/types";
import { getDb, t } from "../db/store";
import { appendWallet } from "../db/ops";
import { DAY, nowIso, uuid } from "../db/util";
import { fail, type Ctx } from "../router";
import { audit, paginate, shopOf, toInvoice } from "./common";

export const RAZORPAY_TEST_SIGNATURE = "valid-test-signature"; // real backend: HMAC-SHA256(body, webhook secret)

const LOW_BALANCE_MIN_PAISE = 10_000;

export function wallet(c: Ctx) {
  const s = shopOf(c);
  const sinceMs = Date.now() - 30 * DAY;
  const spend30dPaise = t()
    .wallet_transactions.filter(
      (w) => w.shop_id === s.id && w.type === "debit" && Date.parse(w.created_at) >= sinceMs,
    )
    .reduce((sum, w) => sum + Math.abs(w.amount_paise), 0);
  const threshold = Math.max(LOW_BALANCE_MIN_PAISE, Math.round(spend30dPaise / 30));
  return {
    balance_paise: s.wallet_balance_paise,
    low_balance: s.wallet_balance_paise < threshold,
    pricing: t().platform_pricing[0],
  };
}

/** GET /wallet/transactions?page&limit — newest first (insertion order breaks ties, so the running balance reads correctly). */
export function walletTransactions(c: Ctx) {
  const s = shopOf(c);
  const rows = t().wallet_transactions.map((w, i) => ({ w, i })).filter(({ w }) => w.shop_id === s.id)
    .sort((a, b) => b.w.created_at.localeCompare(a.w.created_at) || b.i - a.i).map(({ w }) => w);
  return paginate(c, rows);
}

export function createTopup(c: Ctx): TopupOrder {
  const s = shopOf(c); const amt = Number(c.body.amount_paise);
  if (!Number.isInteger(amt) || amt < 10000) fail(400, "min_topup", "Minimum top-up is ₹100"); // CHECK amount_paise ≥ 10000
  const order = { id: uuid(), shop_id: s.id, razorpay_order_id: "order_test_" + uuid().replace(/-/g, "").slice(0, 14), amount_paise: amt,
    purpose: "wallet_topup" as const, status: "created" as const, razorpay_payment_id: null, paid_at: null, created_at: nowIso() };
  t().payment_orders.push(order);
  return { order_id: order.id, razorpay_order_id: order.razorpay_order_id, amount_paise: amt, currency: "INR", key_id: "rzp_test_LoyalLoopDev" };
}

/** POST /webhooks/razorpay — payment.captured / payment.failed. Signature verified, replays do nothing. */
export function razorpayWebhook(c: Ctx) {
  if (c.headers.get("X-Razorpay-Signature") !== RAZORPAY_TEST_SIGNATURE) fail(401, "bad_signature", "Signature verification failed");
  const tb = t(); const eventId = String(c.headers.get("X-Razorpay-Event-Id") ?? c.body.event_id ?? "");
  if (!eventId) fail(400, "no_event_id", "Missing event id");
  if (tb.processed_webhooks.some((w) => w.provider === "razorpay" && w.event_id === eventId)) return { ok: true, duplicate: true };
  tb.processed_webhooks.push({ id: uuid(), provider: "razorpay", event_id: eventId, received_at: nowIso() });
  const p = c.body.payload?.payment?.entity ?? {};
  const order = tb.payment_orders.find((o) => o.razorpay_order_id === p.order_id) ?? fail(404, "no_order", "Unknown order");
  if (order!.status === "paid") return { ok: true, duplicate: true };
  if (c.body.event === "payment.failed") { order!.status = "failed"; return { ok: true }; }
  order!.status = "paid"; order!.razorpay_payment_id = p.id; order!.paid_at = nowIso();
  appendWallet(tb, tb.shops.find((s) => s.id === order!.shop_id)!, "topup", order!.amount_paise, { ref_type: "payment", ref_id: p.id }, "Razorpay top-up");
  return { ok: true };
}

export function subscription(c: Ctx): SubscriptionView {
  const s = shopOf(c); const tb = t();
  const sub = tb.subscriptions.find((x) => x.shop_id === s.id)!;
  return {
    subscription: sub, plan: tb.plans.find((p) => p.code === sub.plan)!, shop_status: s.status, trial_ends_at: s.trial_ends_at,
    invoices: tb.invoices.filter((i) => i.shop_id === s.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(toInvoice),
    outlets: tb.outlets.filter((o) => o.shop_id === s.id).length,
  };
}

export function changePlan(c: Ctx) {
  const s = shopOf(c); const tb = t(); const db = getDb();
  const plan = tb.plans.find((p) => p.code === c.body.plan && p.active) ?? fail(400, "bad_plan", "Unknown plan");
  const sub = tb.subscriptions.find((x) => x.shop_id === s.id)!; const before = { plan: sub.plan, status: sub.status };
  const outlets = tb.outlets.filter((o) => o.shop_id === s.id).length;
  if (outlets > plan!.max_outlets) fail(409, "too_many_outlets", `${plan!.name} allows ${plan!.max_outlets} outlet(s). Remove extra outlets first.`);
  const now = nowIso();
  sub.plan = plan!.code; sub.status = "active"; sub.cancelled_at = null; sub.updated_at = now;
  sub.razorpay_subscription_id ??= "sub_test_" + uuid().slice(0, 8);
  sub.current_period_end = new Date(Date.now() + 30 * DAY).toISOString();
  s.plan = plan!.code; s.status = "active"; s.updated_at = now;
  const amount = plan!.price_paise * (plan!.per === "outlet" ? outlets : 1); const gst = Math.round(amount * 0.18);
  const no = `LL/${new Date().getFullYear()}/${String(++db.seq.invoice_no).padStart(4, "0")}`; // sequence: never repeats or skips
  tb.invoices.push({ id: uuid(), shop_id: s.id, invoice_no: no, amount_paise: amount, gst_paise: gst, total_paise: amount + gst,
    period_start: now.slice(0, 10), period_end: sub.current_period_end.slice(0, 10), razorpay_payment_id: "pay_test_" + uuid().slice(0, 10),
    pdf_key: `invoices/${no.replace(/\//g, "-")}.pdf`, created_at: now });
  audit(c, "subscription.change", "subscription", s.id, before, { plan: sub.plan, status: sub.status });
  return sub;
}
