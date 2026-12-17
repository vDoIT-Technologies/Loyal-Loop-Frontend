/** Shared service helpers: tenancy from token, serializers (row → API JSON), audit log, template filling. */
import type { Invoice, MemberRow, Paginated, Shop, User } from "@/api/types";
import type { InvoiceRow, LoyaltyRuleRow, MembershipRow, ShopRow, UserRow } from "@/types/db";
import { getDb, t } from "../db/store";
import { nowIso } from "../db/util";
import { fail, type Ctx } from "../router";

/** shop_id ALWAYS comes from the token, never from the body (PDF rule). */
export function shopOf(c: Ctx): ShopRow {
  const s = t().shops.find((x) => x.id === c.claims?.shop_id) ?? fail(403, "no_shop", "No shop on token");
  if (s.status === "suspended") fail(423, "suspended", "This shop is suspended. Contact support.");
  return s;
}
export const ruleOf = (shopId: string): LoyaltyRuleRow => t().loyalty_rules.find((r) => r.shop_id === shopId)!;
export const userOf = (c: Ctx): UserRow | undefined => t().users.find((u) => u.id === c.claims?.sub);

// signed-URL stand-ins (real API: S3 presigned GET)
const signed = (key: string | null) => (key ? `https://files.loyalloop.dev/${key}?X-Amz-Signature=mock` : null);

export const toShop = ({ logo_key, ...s }: ShopRow): Shop => ({ ...s, logo_url: signed(logo_key) });
export const toUser = ({ password_hash: _p, google_sub: _g, invite_token_hash: _i, ...u }: UserRow): User => u;
export const toInvoice = ({ pdf_key, ...i }: InvoiceRow): Invoice => ({ ...i, pdf_url: signed(pdf_key) });
export const toMemberRow = (m: MembershipRow): MemberRow => ({ ...m, customer: t().customers.find((c) => c.id === m.customer_id)! });

export function audit(c: Ctx, action: string, entity: string, entity_id: string, before: unknown, after: unknown, shop_id = c.claims?.shop_id ?? null) {
  const db = getDb();
  const u = userOf(c);
  db.tables.audit_logs.push({
    id: ++db.seq.audit_id, shop_id, user_id: u?.id ?? null, user_name: u?.name ?? "system", action, entity, entity_id,
    before: before ?? null, after: after ?? null, ip: c.ip, request_id: c.request_id, created_at: nowIso(),
  });
}

export const fillTemplate = (body: string, vars: Record<string, string | number>) => body.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));

/** IST helpers — PDF: times stored in UTC; quiet hours / birthdays / daily charts use Asia/Kolkata. */
const IST_OFFSET = 330 * 60_000;
export const istDate = (d = new Date()) => new Date(d.getTime() + IST_OFFSET);
export const istHour = (d = new Date()) => istDate(d).getUTCHours();
export const istDayKey = (d: Date | string) => istDate(new Date(d)).toISOString().slice(0, 10);
export const istStartOfDay = (d = new Date()) => { const k = istDayKey(d); return new Date(Date.parse(k + "T00:00:00Z") - IST_OFFSET); };

/** ?page=1&limit=10 (limit 1–100). Same contract as the Express API's paginate middleware. */
export function paginate<T>(c: Ctx, rows: T[]): Paginated<T> {
  const limit = Math.min(100, Math.max(1, Number.parseInt(c.query.get("limit") ?? "10", 10) || 10));
  const total = rows.length;
  const total_pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(total_pages, Math.max(1, Number.parseInt(c.query.get("page") ?? "1", 10) || 1));
  return { items: rows.slice((page - 1) * limit, page * limit), page, limit, total, total_pages };
}
