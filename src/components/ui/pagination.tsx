/**
 * Pagination bar used by every list (10 items per page).
 * Works for server-paged lists (pass the API's page/total) and client-paged lists (useClientPagination).
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const PAGE_SIZE = 10;

/** 1 … 4 5 [6] 7 8 … 20 */
function pageList(page: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, page - 1, page, page + 1].filter((p) => p >= 1 && p <= total));
  if (page <= 3) [2, 3, 4].forEach((p) => set.add(p));
  if (page >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => set.add(p));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  sorted.forEach((p, i) => { if (i && p - sorted[i - 1] > 1) out.push("…"); out.push(p); });
  return out;
}

export function Pagination({
  page, totalPages, total, limit = PAGE_SIZE, onPageChange, className, loading,
}: { page: number; totalPages: number; total: number; limit?: number; onPageChange: (p: number) => void; className?: string; loading?: boolean }) {
  if (total <= limit) return null; // a single page needs no controls
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const btn = "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition-colors duration-75 disabled:pointer-events-none disabled:opacity-40";
  return (
    <nav aria-label="Pagination" className={cn("flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm", loading && "opacity-60", className)}>
      <p className="text-muted-foreground">Showing <b className="text-foreground tabular-nums">{from}–{to}</b> of <b className="text-foreground tabular-nums">{total}</b></p>
      <div className="flex items-center gap-1">
        <button type="button" className={cn(btn, "border bg-card hover:bg-muted")} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
          <ChevronLeft className="size-4" /><span className="hidden sm:inline">Prev</span>
        </button>
        <div className="hidden items-center gap-1 sm:flex">
          {pageList(page, totalPages).map((p, i) => p === "…"
            ? <span key={`e${i}`} className="px-1 text-muted-foreground">…</span>
            : <button key={p} type="button" onClick={() => onPageChange(p)} aria-current={p === page ? "page" : undefined}
                className={cn(btn, p === page ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{p}</button>)}
        </div>
        <span className="px-2 text-muted-foreground tabular-nums sm:hidden">{page} / {totalPages}</span>
        <button type="button" className={cn(btn, "border bg-card hover:bg-muted")} disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Next page">
          <span className="hidden sm:inline">Next</span><ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}
