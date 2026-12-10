/**
 * Low-level writes that keep the PDF invariants. Take the tables explicitly so seed + services share them.
 * - points: memberships.points_balance changes ONLY together with a points_ledger row (CHECK points ≠ 0, balance ≥ 0)
 * - wallet: shops.wallet_balance_paise changes ONLY together with a wallet_transactions row (balance_after_paise ≥ 0)
 */
import type { MembershipRow, PointsLedgerRow, ShopRow, Tables, WalletTransactionRow } from "@/types/db";
import { nowIso, uuid } from "./util";

export class DbError extends Error {
  constructor(public constraint: string, message: string) { super(message); }
}

export function appendLedger(tb: Tables, m: MembershipRow, e: Partial<PointsLedgerRow> & Pick<PointsLedgerRow, "type" | "points">): PointsLedgerRow {
  if (!Number.isInteger(e.points) || e.points === 0) throw new DbError("points_ledger_points_nonzero", "Points must be a non-zero integer");
  if (m.points_balance + e.points < 0) throw new DbError("memberships_points_nonneg", "Balance cannot go negative");
  if (e.idempotency_key && tb.points_ledger.some((l) => l.idempotency_key === e.idempotency_key)) throw new DbError("points_ledger_idempotency_key_key", "Duplicate idempotency key");
  const row: PointsLedgerRow = {
    id: uuid(), shop_id: m.shop_id, membership_id: m.id, bill_amount_paise: null, bill_no: null, outlet_id: null, staff_id: null,
    idempotency_key: null, rule_snapshot: null, expires_at: null, expired_at: null, reverse_of: null, note: null, created_at: nowIso(), ...e,
  };
  tb.points_ledger.push(row);
  m.points_balance += row.points;
  return row;
}

export function appendWallet(
  tb: Tables, shop: ShopRow, type: WalletTransactionRow["type"], amount: number,
  ref: { ref_type: WalletTransactionRow["ref_type"]; ref_id: string | null }, note: string, created_at = nowIso(),
): WalletTransactionRow {
  if (!Number.isInteger(amount) || amount === 0) throw new DbError("wallet_txn_amount_nonzero", "Amount must be non-zero paise");
  const after = shop.wallet_balance_paise + amount;
  if (after < 0) throw new DbError("wallet_txn_balance_nonneg", "Wallet balance cannot go negative");
  const row: WalletTransactionRow = { id: uuid(), shop_id: shop.id, type, amount_paise: amount, balance_after_paise: after, ...ref, note, created_at };
  tb.wallet_transactions.push(row);
  shop.wallet_balance_paise = after;
  shop.updated_at = nowIso();
  return row;
}
