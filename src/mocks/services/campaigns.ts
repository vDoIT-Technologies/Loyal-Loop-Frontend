/**
 * Segments + campaigns (PDF consent rules): opted-in only, STOP respected, max 2 campaigns per customer per shop per week,
 * no sending 9 PM – 9 AM IST (auto-scheduled), wallet hold → send → debit actual → release, block if wallet < estimate.
 */
import type { Segment } from "@/api/types";
import type { CampaignRow, MembershipRow, SegmentKey, ShopRow } from "@/types/db";
import { t } from "../db/store";
import { appendWallet } from "../db/ops";
import { DAY, nowIso, uuid } from "../db/util";
import { fail, type Ctx } from "../router";
import { audit, istDate, istDayKey, istHour, paginate, shopOf } from "./common";
import { canReceiveMarketing, sendTemplate } from "./messaging";

export const SEGMENTS: Record<SegmentKey, [string, string]> = {
  all: ["Everyone", "All members of your programme"],
  not_visited_30d: ["Not visited in 30 days", "Win back customers who stopped coming"],
  birthday_this_week: ["Birthday this week", "Send a birthday treat"],
  top_customers: ["Top 20% customers", "Reward your best regulars"],
  new_this_month: ["Joined this month", "Bring new members back for visit #2"],
  points_expiring: ["Points expiring soon", "Remind them to use points within 30 days"],
};

export function segmentMembers(shopId: string, key: string): MembershipRow[] {
  const tb = t(); const ms = tb.memberships.filter((m) => m.shop_id === shopId); const now = Date.now();
  switch (key as SegmentKey) {
    case "all": return ms;
    case "not_visited_30d": return ms.filter((m) => !m.last_visit_at || now - Date.parse(m.last_visit_at) > 30 * DAY);
    case "new_this_month": return ms.filter((m) => now - Date.parse(m.created_at) < 30 * DAY);
    case "top_customers": return [...ms].sort((a, b) => b.total_spent_paise - a.total_spent_paise).slice(0, Math.max(1, Math.ceil(ms.length * 0.2)));
    case "points_expiring": return ms.filter((m) => m.points_balance >= 50 && tb.points_ledger.some((l) => l.membership_id === m.id && l.type === "earn" && !l.expired_at && l.expires_at && Date.parse(l.expires_at) > now && Date.parse(l.expires_at) - now < 30 * DAY));
    case "birthday_this_week": {
      const days = Array.from({ length: 7 }, (_, i) => istDayKey(new Date(now + i * DAY)).slice(5));
      return ms.filter((m) => { const b = tb.customers.find((c) => c.id === m.customer_id)?.birthday; return !!b && days.includes(b.slice(5)); });
    }
    default: return fail(400, "bad_segment", "Unknown segment");
  }
}

export function reachable(shopId: string, ms: MembershipRow[]) {
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString(); const logs = t().message_logs;
  return ms.filter((m) => canReceiveMarketing(m) &&
    logs.filter((x) => x.shop_id === shopId && x.customer_id === m.customer_id && x.campaign_id && x.created_at > weekAgo).length < 2);
}

export const isQuietHour = (d = new Date()) => istHour(d) >= 21 || istHour(d) < 9;
function next9amIst() {
  const ist = istDate(); if (istHour() >= 21) ist.setUTCDate(ist.getUTCDate() + 1);
  ist.setUTCHours(9, 0, 0, 0);
  return new Date(ist.getTime() - 330 * 60_000).toISOString();
}

export function listSegments(c: Ctx): Segment[] {
  const s = shopOf(c);
  return (Object.keys(SEGMENTS) as SegmentKey[]).map((k) => {
    const ms = segmentMembers(s.id, k);
    return { key: k, label: SEGMENTS[k][0], description: SEGMENTS[k][1], count: ms.length, reachable: reachable(s.id, ms).length };
  });
}

export function estimate(c: Ctx) {
  const s = shopOf(c); const ms = segmentMembers(s.id, c.body.segment_key); const r = reachable(s.id, ms);
  const price = t().platform_pricing[0].marketing_paise;
  return { count: ms.length, reachable: r.length, excluded: ms.length - r.length, estimated_cost_paise: r.length * price, wallet_balance_paise: s.wallet_balance_paise, quiet_hours: isQuietHour() };
}

function run(shop: ShopRow, cmp: CampaignRow) {
  const tb = t(); const tpl = tb.whatsapp_templates.find((x) => x.id === cmp.template_id)!;
  const recips = reachable(shop.id, segmentMembers(shop.id, cmp.segment_key));
  const est = recips.length * tb.platform_pricing[0].marketing_paise;
  cmp.recipient_count = recips.length; cmp.estimated_cost_paise = est;
  if (recips.length === 0) { cmp.status = "blocked"; cmp.block_reason = "No reachable customers (consent / weekly cap)"; return; }
  if (shop.wallet_balance_paise < est) { cmp.status = "blocked"; cmp.block_reason = `Wallet needs ₹${(est / 100).toFixed(2)}, has ₹${(shop.wallet_balance_paise / 100).toFixed(2)}. Top up and retry.`; return; }
  appendWallet(tb, shop, "hold", -est, { ref_type: "campaign", ref_id: cmp.id }, `Hold for campaign: ${cmp.name}`);
  cmp.status = "sending";
  let actual = 0; let delivered = 0;
  for (const m of recips) {
    const cust = tb.customers.find((x) => x.id === m.customer_id)!;
    const msg = sendTemplate(shop, cust.id, tpl.name, { name: cust.name?.split(" ")[0] ?? "there", shop: shop.name, ...cmp.variables }, cmp.id);
    if (msg.status === "delivered") { actual += msg.cost_paise; delivered++; }
  }
  appendWallet(tb, shop, "release", est, { ref_type: "campaign", ref_id: cmp.id }, "Release hold");
  if (actual > 0) appendWallet(tb, shop, "debit", -actual, { ref_type: "campaign", ref_id: cmp.id }, `Campaign: ${cmp.name}`);
  cmp.actual_cost_paise = actual; cmp.delivered = delivered; cmp.read = Math.round(delivered * 0.8);
  cmp.status = delivered ? "sent" : "failed"; cmp.sent_at = nowIso(); cmp.block_reason = null;
}

/** BullMQ "scheduled" queue stand-in: due campaigns run; results (came back / revenue within 14 days) refresh. */
export function tick() {
  const tb = t();
  for (const cmp of tb.campaigns) {
    if (cmp.status === "scheduled" && cmp.scheduled_at && Date.parse(cmp.scheduled_at) <= Date.now() && !isQuietHour())
      run(tb.shops.find((s) => s.id === cmp.shop_id)!, cmp);
    if (cmp.status === "sent" && cmp.sent_at && Date.now() - Date.parse(cmp.sent_at) < 15 * DAY) {
      const until = new Date(Date.parse(cmp.sent_at) + 14 * DAY).toISOString();
      const custIds = new Set(tb.message_logs.filter((m) => m.campaign_id === cmp.id).map((m) => m.customer_id));
      if (!custIds.size) continue; // seeded history has no per-message rows
      const mids = new Set(tb.memberships.filter((m) => m.shop_id === cmp.shop_id && custIds.has(m.customer_id)).map((m) => m.id));
      const earns = tb.points_ledger.filter((l) => l.type === "earn" && mids.has(l.membership_id) && l.created_at > cmp.sent_at! && l.created_at <= until);
      cmp.came_back = new Set(earns.map((l) => l.membership_id)).size;
      cmp.revenue_paise = earns.reduce((a, l) => a + (l.bill_amount_paise ?? 0), 0);
    }
  }
}

export function list(c: Ctx) {
  tick();
  return paginate(c, t().campaigns.filter((x) => x.shop_id === shopOf(c).id).sort((a, b) => b.created_at.localeCompare(a.created_at)));
}

export function create(c: Ctx) {
  const s = shopOf(c); const tb = t();
  if (s.plan === "basic") fail(402, "plan_limit", "Campaigns are on Growth and Multi-outlet plans");
  const name = String(c.body.name ?? "").trim();
  if (name.length < 2) fail(400, "validation_failed", "Campaign name is required");
  if (!SEGMENTS[c.body.segment_key as SegmentKey]) fail(400, "validation_failed", "Unknown segment");
  const offer = String(c.body.offer ?? "").trim();
  if (offer.length < 2) fail(400, "validation_failed", "Describe the offer");
  const tpl = tb.whatsapp_templates.find((x) => x.id === c.body.template_id) ?? fail(404, "not_found", "Template not found");
  if (tpl!.category !== "marketing") fail(422, "validation_failed", "Only marketing templates can be used for campaigns");
  if (tpl!.status !== "approved") fail(422, "validation_failed", "Template is not approved");

  let requestedScheduledAt: string | null = null;
  if (c.body.scheduled_at !== undefined && c.body.scheduled_at !== null && String(c.body.scheduled_at).trim() !== "") {
    const ms = Date.parse(String(c.body.scheduled_at));
    if (Number.isNaN(ms)) fail(400, "validation_failed", "scheduled_at is not a valid date");
    if (ms <= Date.now()) fail(400, "validation_failed", "scheduled_at must be in the future");
    if (ms - Date.now() > 30 * DAY) fail(400, "validation_failed", "scheduled_at is at most 30 days ahead");
    requestedScheduledAt = new Date(ms).toISOString();
  }

  const cmp: CampaignRow = {
    id: uuid(), shop_id: s.id, name, segment_key: c.body.segment_key, template_id: tpl!.id,
    variables: { offer }, scheduled_at: requestedScheduledAt, status: "draft", block_reason: null,
    recipient_count: 0, estimated_cost_paise: 0, actual_cost_paise: 0, delivered: 0, read: 0, came_back: 0, revenue_paise: 0,
    created_by: c.claims!.sub, sent_at: null, created_at: nowIso(),
  };
  tb.campaigns.push(cmp);
  if (cmp.scheduled_at) {
    if (isQuietHour(new Date(cmp.scheduled_at))) {
      const targetIst = new Date(Date.parse(cmp.scheduled_at) + 330 * 60_000);
      targetIst.setUTCHours(9, 0, 0, 0);
      if (targetIst.getTime() <= Date.parse(cmp.scheduled_at) + 330 * 60_000) targetIst.setUTCDate(targetIst.getUTCDate() + 1);
      cmp.scheduled_at = new Date(targetIst.getTime() - 330 * 60_000).toISOString();
      cmp.block_reason = "Quiet hours: rescheduled for 09:00 IST";
    }
    cmp.status = "scheduled";
  }
  else if (isQuietHour()) { cmp.status = "scheduled"; cmp.scheduled_at = next9amIst(); cmp.block_reason = "Quiet hours (9 PM – 9 AM): auto-scheduled for 9 AM"; }
  else run(s, cmp);
  audit(c, "campaign.create", "campaign", cmp.id, null, { name: cmp.name, status: cmp.status, recipient_count: cmp.recipient_count });
  return cmp;
}

export function retry(c: Ctx) {
  const s = shopOf(c);
  const cmp = t().campaigns.find((x) => x.id === c.params.id && x.shop_id === s.id) ?? fail(404, "not_found", "Campaign not found");
  if (cmp!.status !== "blocked") fail(409, "bad_state", "Only blocked campaigns can be retried");
  if (isQuietHour()) { cmp!.status = "scheduled"; cmp!.scheduled_at = next9amIst(); cmp!.block_reason = "Quiet hours (9 PM – 9 AM): auto-scheduled for 9 AM"; }
  else run(s, cmp!);
  return cmp;
}

export function aiWriter(c: Ctx) {
  const s = shopOf(c);
  if (!s.ai_enabled) fail(403, "feature_disabled", "AI writer is switched off for this shop");
  if (c.body.goal !== undefined && String(c.body.goal).trim().length > 300) fail(400, "validation_failed", "Goal must be at most 300 characters");
  const monthAgo = new Date(Date.now() - 30 * DAY).toISOString();
  const used = t().audit_logs.filter((a) => a.shop_id === s.id && a.action === "ai.generate" && a.created_at > monthAgo).length;
  if (used >= 100) fail(429, "ai_monthly_cap", "Monthly AI limit reached");
  audit(c, "ai.generate", "campaign", "-", null, { segment_key: c.body.segment_key });
  const ideas: Record<SegmentKey, string[]> = {
    not_visited_30d: ["It's been a while! Enjoy 20% off any order this week.", "Your favourite table misses you — get a free cookie with any coffee till Sunday."],
    birthday_this_week: ["Birthday treat: a free slice of cake on us, any day this week!", "Celebrate with double points on your birthday visit 🎉"],
    top_customers: ["You're one of our regulars — here's a free upgrade to large on your next 3 visits.", "VIP week: 2x points on every bill, just for you."],
    new_this_month: ["Thanks for joining! Visit again this week and get 50 bonus points.", "Your 2nd visit = a free add-on. See you soon!"],
    points_expiring: ["Some of your points expire soon — redeem a free cappuccino before they go!", "Don't lose your points! Use them on anything this week."],
    all: ["This weekend only: buy 2, get 1 free on all bakes.", "Happy hour 4–6 PM: 15% off everything."],
  };
  const pool = ideas[c.body.segment_key as SegmentKey] ?? ideas.all;
  const goal = String(c.body.goal ?? "").trim();
  return { suggestions: goal ? [`${goal.replace(/\.$/, "")} — only at ${s.name} this week.`, ...pool] : pool, model: "gpt-4o-mini (mock)" };
}
