import { useEffect, useMemo, useState } from "react";
import { PAGE_SIZE } from "@/components/ui/pagination";

/** Client-side paging for small lists that arrive whole in one response. */
export function useClientPagination<T>(items: T[] | undefined, limit = PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const total = items?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]); // list shrank
  const pageItems = useMemo(() => (items ?? []).slice((page - 1) * limit, page * limit), [items, page, limit]);
  return { pageItems, page, setPage, total, totalPages, limit };
}

/** Page state for server-paged lists; resets to page 1 whenever a filter in `deps` changes. */
export function usePageState(deps: unknown[] = []) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [page, setPage] as const;
}
