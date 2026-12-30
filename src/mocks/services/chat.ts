import type { ChatReply } from "@/features/owner/chat/types";
import { t } from "../db/store";
import { DAY } from "../db/util";
import { fail, type Ctx } from "../router";
import { audit, shopOf } from "./common";

const CAP = 300;

/**
 * Test-only stand-in for POST /ai/chat. The real backend (aiChat.service.js) answers from the
 * shop's data with Gemini/OpenAI; here we only mirror its gating and its response shape.
 */
export function chat(c: Ctx): ChatReply & { remaining: number; model: string } {
  const s = shopOf(c);
  if (!s.ai_enabled) fail(403, "feature_disabled", "AI is switched off for this shop");
  const message = String(c.body.message ?? "").trim();
  if (!message || message.length > 500) fail(400, "validation_failed", "Ask a question of up to 500 characters");
  const monthAgo = new Date(Date.now() - 30 * DAY).toISOString();
  const used = t().audit_logs.filter((a) => a.shop_id === s.id && a.action === "ai.chat" && a.created_at > monthAgo).length;
  if (used >= CAP) fail(429, "ai_monthly_cap", "Monthly AI question limit reached");
  audit(c, "ai.chat", "chat", "-", null, { length: message.length });
  const remaining = CAP - used - 1;
  const q = message.toLowerCase();
  if (q === "simulate ai down") fail(503, "ai_unavailable", "The AI is busy right now. Please try again in a minute.");

  if (/profit|loss|report|sales|revenue/.test(q)) {
    return {
      text: "Revenue on bills in the last 30 days was ₹42,000, up 12% from ₹37,500 before. True profit needs your product costs, which LoyalLoop doesn't have.",
      blocks: [{ type: "table", columns: ["Last 30 days", "Now", "Before", "Change"], rows: [["Revenue on bills", "₹42,000", "₹37,500", "+12%"]] }],
      actions: [{ label: "Open dashboard", to: "/app" }],
      sources: ["Bills, wallet, invoices & campaigns · last 30 days"],
      remaining, model: "mock",
    };
  }
  if (/repeat/.test(q)) {
    return {
      text: "In the last 30 days, 24 customers visited and 9 of them came back more than once (38%).",
      blocks: [{ type: "stat", label: "Repeat rate · last 30 days", value: "38%" }],
      actions: [{ label: "Open dashboard", to: "/app" }],
      sources: ["Bills & points · last 30 days"],
      remaining, model: "mock",
    };
  }
  if (/top|best/.test(q)) {
    return {
      text: "Here are your top customers by visits.",
      blocks: [{ type: "table", columns: ["Customer", "Visits", "Spent", "Points"], rows: [["Asha ••1234", "9", "₹4,200", "420"]] }],
      actions: [{ label: "Open customers", to: "/app/customers" }],
      sources: ["Members · all time"],
      remaining, model: "mock",
    };
  }
  return {
    text: "I can answer questions about your sales report, visits, repeat customers, top customers and campaigns.",
    blocks: [{ type: "list", items: ["Show my sales report for this month", "Who are my top customers?"] }],
    remaining, model: "mock",
  };
}
