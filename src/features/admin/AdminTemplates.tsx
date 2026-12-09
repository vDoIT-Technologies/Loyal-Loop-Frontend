import { useSetTemplateStatus, useTemplates } from "@/api/hooks";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { toastError } from "@/lib/errors";

export default function AdminTemplates() {
  const { data } = useTemplates(); const set = useSetTemplateStatus();
  return (
    <>
      <PageHeader title="WhatsApp templates" description="Submitted to Meta early — approval delays are the #1 launch risk. Utility templates where possible." />
      <div className="grid gap-4 md:grid-cols-2">
        {!data ? <Skeleton className="h-60 md:col-span-2" /> : data.map((t) => (
          <Card key={t.id}><CardContent className="space-y-3 pt-5">
            <div className="flex items-center gap-2"><span className="font-mono text-sm font-semibold">{t.name}</span><Badge variant={t.category === "utility" ? "secondary" : "outline"}>{t.category}</Badge><Badge variant={t.status === "approved" ? "success" : "warning"} className="ml-auto">{t.status}</Badge></div>
            <p className="rounded-lg bg-[#e5ddd5] p-3 text-sm"><span className="block rounded-md bg-white p-2 shadow-sm">{t.body}</span></p>
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Vars: {t.variables.join(", ")}</span>
              <Button size="sm" variant="ghost" onClick={() => set.mutate({ id: t.id, status: t.status === "approved" ? "pending" : "approved" }, { onError: toastError })}>Mark {t.status === "approved" ? "pending" : "approved"}</Button></div>
          </CardContent></Card>
        ))}
      </div>
    </>
  );
}
