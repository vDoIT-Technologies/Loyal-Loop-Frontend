import { useSetTemplateStatus, useTemplates } from "@/api/hooks";
import type { TemplateStatus } from "@/api/types";

const NEXT: Record<TemplateStatus, TemplateStatus> = { pending: "approved", approved: "rejected", rejected: "pending" };
const BADGE: Record<TemplateStatus, "success" | "warning" | "destructive"> = { approved: "success", pending: "warning", rejected: "destructive" };
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";


export default function AdminTemplates() {
  const { data } = useTemplates(); const set = useSetTemplateStatus();
  const pg = useClientPagination(data);
  return (
    <>
      <PageHeader title="WhatsApp templates" description="Submitted to Meta early — approval delays are the #1 launch risk. Utility templates where possible." />
      <div className="grid gap-4 md:grid-cols-2">
        {!data ? <Skeleton className="h-60 md:col-span-2" /> : pg.pageItems.map((t) => (
          <Card key={t.id}><CardContent className="space-y-3 pt-5">
            <div className="flex items-center gap-2"><span className="font-mono text-sm font-semibold">{t.name}</span><Badge variant={t.category === "marketing" ? "outline" : "secondary"}>{t.category}</Badge><Badge variant="outline" className="uppercase">{t.language}</Badge><Badge variant={BADGE[t.status]} className="ml-auto">{t.status}</Badge></div>
            <p className="rounded-lg bg-[#e5ddd5] p-3 text-sm"><span className="block rounded-md bg-white p-2 shadow-sm">{t.body}</span></p>
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Vars: {t.variables.join(", ")}{t.meta_template_id ? ` · Meta id ${t.meta_template_id}` : ""}</span>
              <Button size="sm" variant="ghost" onClick={() => set.mutate({ id: t.id, status: NEXT[t.status] }, { onError: toastError })}>Mark {NEXT[t.status]}</Button></div>
          </CardContent></Card>
        ))}
      </div>
      <Pagination className="mt-4" page={pg.page} totalPages={pg.totalPages} total={pg.total} onPageChange={pg.setPage} />
    </>
  );
}
