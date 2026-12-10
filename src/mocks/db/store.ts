/**
 * Mock database store: the 21 PDF tables + Redis keys, kept in memory and persisted to localStorage
 * (wrapped in try/catch — storage can be blocked). Each request runs as a "transaction":
 * the handler works on the live tables and is rolled back if it throws (like BEGIN/ROLLBACK).
 */
import type { Database, Tables } from "@/types/db";
import { seed } from "./seed";

const KEY = "ll.mockdb.v5"; // bump when the schema changes so old browsers reseed

let db: Database | null = null;

export function getDb(): Database {
  if (db) return db;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) db = JSON.parse(raw) as Database;
  } catch { /* storage blocked */ }
  if (!db) { db = seed(); persist(); }
  return db;
}
export const t = (): Tables => getDb().tables;

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* quota or blocked */ }
}
export function resetDb() { db = seed(); persist(); }

/**
 * BEGIN … COMMIT / ROLLBACK. Mock handlers are synchronous, so there is no interleaving.
 * An error with `commit: true` (e.g. a wrong OTP attempt that must still be counted) keeps the changes.
 */
export function transaction<T>(fn: () => T): T {
  const d = getDb();
  const snapshot = JSON.stringify(d);
  try {
    const out = fn();
    persist();
    return out;
  } catch (e) {
    if ((e as { commit?: boolean }).commit) persist();
    else Object.assign(d, JSON.parse(snapshot));
    throw e;
  }
}

export { nowIso, DAY, uuid, sha256 } from "./util";
