/**
 * Schema conformance: the mock database must have exactly the tables, columns and enum values
 * of db/schema.prisma (which mirrors the schema PDF). Fails if either side drifts.
 */
import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { api, setAccessToken } from "@/api/client";
import type { Session } from "@/api/types";
import { getDb } from "./db/store";

const prisma = fs.readFileSync(path.resolve(process.cwd(), "db/schema.prisma"), "utf8");
const enums = new Map<string, string[]>();
for (const m of prisma.matchAll(/^enum (\w+) \{([\s\S]*?)^\}/gm)) enums.set(m[1], m[2].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//")));
const models = new Map<string, { name: string; type: string }[]>();
for (const m of prisma.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
  const fields = m[2].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//") && !l.startsWith("@@"))
    .map((l) => { const [name, type] = l.split(/\s+/); return { name, type: type.replace(/[?[\]]/g, "") }; });
  models.set(m[1], fields);
}
const modelNames = new Set(models.keys());
/** scalar (column) fields only — relation fields point at another model */
const columns = (model: string) => models.get(model)!.filter((f) => !modelNames.has(f.type));

beforeAll(async () => {
  await api.post("/dev/reset");
  // exercise flows so every table has at least one row (refresh_tokens, audit_logs, redemptions …)
  const s = await api.post<Session>("/auth/login", { email: "owner@demo.in", password: "demo1234" });
  setAccessToken(s.access_token);
  await api.post("/points/earn", { phone_e164: "+919876543210", bill_amount_paise: 25000 }, { idempotencyKey: "schema-test" }); // → message_logs
  await api.put("/loyalty-rule", { points_per_100_rupees: 5, min_bill_paise: 10000, expiry_days: 365, welcome_bonus: 50, referral_bonus: 100, birthday_bonus: 100, max_bill_paise: 2000000, staff_daily_points_limit: 5000 });
});

describe("db schema = schema PDF", () => {
  it("has the 21 PDF tables and 18 enums", () => {
    expect(models.size).toBe(21);
    expect(enums.size).toBe(18);
    expect(Object.keys(getDb().tables).sort()).toEqual([...modelNames].sort());
  });

  it.each([...modelNames])("table %s has exactly the PDF columns", (table) => {
    const rows = (getDb().tables as unknown as Record<string, Record<string, unknown>[]>)[table];
    expect(rows.length, `${table} should have seeded rows`).toBeGreaterThan(0);
    const expected = columns(table).map((f) => f.name).sort();
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(expected);
  });

  it.each([...modelNames])("table %s only uses valid enum values", (table) => {
    const rows = (getDb().tables as unknown as Record<string, Record<string, unknown>[]>)[table];
    for (const f of columns(table).filter((x) => enums.has(x.type))) {
      for (const row of rows) if (row[f.name] !== null) expect(enums.get(f.type), `${table}.${f.name}`).toContain(row[f.name]);
    }
  });

  it("keeps the money/points invariants", () => {
    const tb = getDb().tables;
    for (const m of tb.memberships) {
      expect(m.points_balance).toBeGreaterThanOrEqual(0);
      expect(m.points_balance).toBe(tb.points_ledger.filter((l) => l.membership_id === m.id).reduce((a, l) => a + l.points, 0)); // = SUM(ledger)
    }
    for (const s of tb.shops) {
      const txns = tb.wallet_transactions.filter((w) => w.shop_id === s.id);
      expect(s.wallet_balance_paise).toBe(txns.reduce((a, w) => a + w.amount_paise, 0));
      if (txns.length) expect(txns.at(-1)!.balance_after_paise).toBe(s.wallet_balance_paise);
    }
    expect(tb.points_ledger.every((l) => l.points !== 0 && Number.isInteger(l.points))).toBe(true);
    expect(tb.points_ledger.every((l) => l.shop_id === tb.memberships.find((m) => m.id === l.membership_id)!.shop_id)).toBe(true);
  });
});
