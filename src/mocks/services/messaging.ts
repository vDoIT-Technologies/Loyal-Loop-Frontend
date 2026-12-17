/**
 * MessageProvider = ConsoleProvider (PDF: dev sends nothing; messages land in the Dev inbox).
 * Writes message_logs, prices by template category from platform_pricing, debits the shop wallet.
 * Also the Redis OTP store: otp:{otp_id} with code_hash (raw codes are never stored), TTL 300 s.
 */
import type { MessageLogRow, ShopRow } from "@/types/db";
import { getDb, t } from "../db/store";
import { appendWallet } from "../db/ops";
import { nowIso, sha256, uuid } from "../db/util";
import { fail, HttpError } from "../router";
import { fillTemplate } from "./common";

export function sendTemplate(
  shop: ShopRow | null,
  customerId: string | null,
  templateName: string,
  vars: Record<string, string | number>,
  campaignId: string | null = null,
  toOverride?: string,
): MessageLogRow {
  const tb = t();
  const tpl = tb.whatsapp_templates.find((x) => x.name === templateName) ?? fail(500, "no_template", `Template ${templateName} missing`);
  const cust = customerId ? tb.customers.find((c) => c.id === customerId) : undefined;
  const to = toOverride ?? cust?.phone_e164 ?? "";
  const pricing = tb.platform_pricing[0];
  const price = tpl.category === "marketing" ? pricing.marketing_paise : tpl.category === "authentication" ? pricing.authentication_paise : pricing.utility_paise;
  const now = nowIso();
  const msg: MessageLogRow = {
    id: uuid(), shop_id: shop?.id ?? null, customer_id: cust?.id ?? null, campaign_id: campaignId, template: tpl.name, channel: "whatsapp",
    to, body: fillTemplate(tpl.body, vars), status: "queued", provider_message_id: null, cost_paise: 0, error: null, created_at: now, updated_at: now,
  };
  if (tpl.status !== "approved") { msg.status = "skipped"; msg.error = "template_not_approved"; }
  else if (shop && !campaignId && shop.wallet_balance_paise < price) { msg.status = "failed"; msg.error = "wallet_insufficient"; }
  else {
    msg.status = "delivered";
    msg.provider_message_id = "wamid.console." + uuid().slice(0, 12);
    msg.cost_paise = shop ? price : 0; // platform messages (customer login OTP) are not charged to a shop
    // utility/auth messages are debited one by one; campaign messages are covered by the campaign hold
    if (shop && !campaignId) appendWallet(tb, shop, "debit", -price, { ref_type: "message", ref_id: msg.id }, `WhatsApp: ${tpl.name}`);
  }
  tb.message_logs.push(msg);
  return msg;
}

/** Utility receipts respect STOP (opted_out_at); auth codes (OTPs) always go out. */
export const canReceiveUtility = (m: { opted_out_at: string | null }) => !m.opted_out_at;
/** Marketing needs recorded consent and no STOP (PDF consent rule). */
export const canReceiveMarketing = (m: { whatsapp_opt_in: boolean; opted_out_at: string | null }) => m.whatsapp_opt_in && !m.opted_out_at;

// ─── Redis OTP store ───
export function issueOtp(purpose: "redeem" | "login" | "join", phone: string, payload: Record<string, string> = {}) {
  const r = getDb().redis;
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const otp_id = uuid();
  const lastKey = `${purpose}:${phone}`;
  const prev = r.otp_last[lastKey];
  if (prev) delete r.otp[prev]; // a new code replaces the old one
  r.otp[otp_id] = { purpose, phone, code_hash: sha256(code), attempts: 0, payload, expires_at: Date.now() + 300_000 };
  r.otp_last[lastKey] = otp_id;
  console.info(`[dev] OTP ${purpose} for ${phone}: ${code}`); // PDF: OTP printed to server logs in dev
  return { otp_id, code };
}

export function verifyOtp(otp_id: string, code: string, purpose: "redeem" | "login" | "join") {
  const r = getDb().redis;
  const o = r.otp[otp_id];
  if (!o || o.purpose !== purpose) fail(400, "otp_invalid", "Code expired. Request a new one.");
  if (Date.now() > o!.expires_at) { delete r.otp[otp_id]; fail(400, "otp_expired", "Code expired. Request a new one."); }
  if (o!.attempts >= 5) fail(429, "otp_locked", "Too many attempts. Request a new code.");
  if (o!.code_hash !== sha256(String(code))) {
    o!.attempts++;
    throw new HttpError(400, "otp_wrong", "Wrong code", true); // commit=true keeps the attempt count

  }
  delete r.otp[otp_id];
  delete r.otp_last[`${purpose}:${o!.phone}`];
  return o!;
}
