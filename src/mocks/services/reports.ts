/** Dashboard (IST day buckets) + CSV export. */
import type { DashboardStats, WeeklySummarySubscriptionView } from "@/api/types";
import { t } from "../db/store";
import { DAY } from "../db/util";
import { fail, Raw, type Ctx } from "../router";
import { audit, istDayKey, shopOf, toMemberRow } from "./common";
import { tick } from "./campaigns";

export function dashboard(c: Ctx): DashboardStats {
  tick();
  const s = shopOf(c); const tb = t(); const now = Date.now(); const since = new Date(now - 30 * DAY).toISOString();
  const ms = tb.memberships.filter((m) => m.shop_id === s.id);
  const led = tb.points_ledger.filter((l) => l.shop_id === s.id && l.created_at >= since);
  const byDay = new Map<string, { earn: number; redeem: number; visits: number }>();
  for (const l of led) {
    const k = istDayKey(l.created_at); const d = byDay.get(k) ?? { earn: 0, redeem: 0, visits: 0 };
    if (l.type === "earn") { d.earn += l.points; d.visits++; } else if (l.type === "redeem") d.redeem -= l.points;
    byDay.set(k, d);
  }
  const daily = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now - (29 - i) * DAY); const k = istDayKey(d);
    return { date: new Date(k + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }), ...(byDay.get(k) ?? { earn: 0, redeem: 0, visits: 0 }) };
  });
  return {
    members: ms.length,
    active_30d: ms.filter((m) => m.last_visit_at && m.last_visit_at >= since).length,
    repeat_rate: ms.length ? ms.filter((m) => m.visits >= 2).length / ms.length : 0,
    points_issued_30d: led.filter((l) => l.points > 0).reduce((a, l) => a + l.points, 0),
    points_redeemed_30d: -led.filter((l) => l.type === "redeem").reduce((a, l) => a + l.points, 0),
    revenue_30d_paise: led.reduce((a, l) => a + (l.bill_amount_paise ?? 0), 0),
    wallet_balance_paise: s.wallet_balance_paise, daily,
    top_customers: [...ms].sort((a, b) => b.total_spent_paise - a.total_spent_paise).slice(0, 5).map((m) => {
      const cu = tb.customers.find((x) => x.id === m.customer_id)!; return { name: cu.name ?? "—", phone: cu.phone_e164, visits: m.visits, spent_paise: m.total_spent_paise };
    }),
    campaigns: tb.campaigns.filter((x) => x.shop_id === s.id && x.status === "sent").map((x) => ({ name: x.name, sent: x.delivered, came_back: x.came_back, revenue_paise: x.revenue_paise })),
  };
}

export function membersCsv(c: Ctx) {
  const s = shopOf(c);
  if (s.plan === "basic") fail(403, "plan_limit", "CSV export is available on Growth and Multi-outlet plans");
  audit(c, "export.members", "membership", "*", null, { format: "csv" });
  const rows = t().memberships.filter((m) => m.shop_id === s.id).map(toMemberRow);
  const csv = [
    "name,phone_e164,points_balance,visits,total_spent_inr,last_visit_at,whatsapp_opt_in,consent_source",
    ...rows.map((r) =>
      [
        JSON.stringify(r.customer.name ?? ""),
        r.customer.phone_e164,
        r.points_balance,
        r.visits,
        (r.total_spent_paise / 100).toFixed(2),
        r.last_visit_at ?? "",
        r.whatsapp_opt_in && !r.opted_out_at,
        r.consent_source ?? "",
      ].join(","),
    ),
  ].join("\n");
  return new Raw(`\uFEFF${csv}`, "text/csv; charset=utf-8");
}

export function getWeeklySummarySubscription(c: Ctx): WeeklySummarySubscriptionView {
  const u = t().users.find((x) => x.id === c.claims!.sub) ?? fail(404, "not_found", "User not found");
  return { ok: true, subscribed: u!.weekly_summary_subscribed !== false };
}

export function updateWeeklySummarySubscription(c: Ctx): WeeklySummarySubscriptionView {
  if (typeof c.body?.subscribed !== "boolean") {
    fail(400, "validation_failed", "subscribed must be true or false");
  }
  const u = t().users.find((x) => x.id === c.claims!.sub) ?? fail(404, "not_found", "User not found");
  const before = { weekly_summary_subscribed: u!.weekly_summary_subscribed !== false };
  u!.weekly_summary_subscribed = c.body.subscribed;
  audit(
    c,
    c.body.subscribed ? "weekly_summary.subscribe" : "weekly_summary.unsubscribe",
    "user",
    u!.id,
    before,
    { weekly_summary_subscribed: u!.weekly_summary_subscribed },
  );
  return { ok: true, subscribed: u!.weekly_summary_subscribed };
}
