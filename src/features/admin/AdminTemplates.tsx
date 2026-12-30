import { useMemo, useState, type FormEvent } from "react";
import { MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { useSetTemplateContentSid, useSetTemplateStatus, useTemplates } from "@/api/hooks";
import { templateContentSidSchema, templateStatusSchema, type TemplateStatus, type WhatsAppTemplate } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";
import { errMsg, toastError } from "@/lib/errors";

const BADGE: Record<TemplateStatus, "success" | "warning" | "destructive"> = {
  approved: "success",
  pending: "warning",
  rejected: "destructive",
};

const FILTERS: readonly ("all" | TemplateStatus)[] = ["all", "pending", "approved", "rejected"];

/** Twilio sends a template only when its Content SID is saved here (npm run twilio:templates fills them all). */
function ContentSidForm({ template }: { template: WhatsAppTemplate }) {
  const save = useSetTemplateContentSid();
  const saved = template.twilio_content_sid ?? "";
  const [sid, setSid] = useState(saved);
  const [error, setError] = useState<string>();
  const id = `tpl-sid-${template.id}`;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = templateContentSidSchema.safeParse(sid);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setError(undefined);
    save.mutate(
      { id: template.id, sid },
      {
        onSuccess: () => toast.success(`Twilio Content SID ${parsed.data ? "saved" : "removed"} for "${template.name}"`),
        onError: toastError,
      },
    );
  };

  return (
    <form onSubmit={onSubmit} className="space-y-1" noValidate>
      <label htmlFor={id} className="text-xs text-muted-foreground">
        Twilio Content SID
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
          placeholder="HX… (needed to send with Twilio)"
          aria-label={`Twilio Content SID for ${template.name}`}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          value={sid}
          onChange={(e) => setSid(e.target.value)}
        />
        <Button type="submit" size="sm" variant="outline" disabled={save.isPending || sid.trim() === saved}>
          Save
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

export default function AdminTemplates() {
  const { data, isLoading, isError, error } = useTemplates();
  const set = useSetTemplateStatus();
  const [filter, setFilter] = useState<"all" | TemplateStatus>("all");

  const counts = useMemo(() => {
    const c = { all: data?.length ?? 0, pending: 0, approved: 0, rejected: 0 };
    for (const t of data ?? []) c[t.status] += 1;
    return c;
  }, [data]);

  const filtered = useMemo(
    () => (filter === "all" ? data : data?.filter((t) => t.status === filter)),
    [data, filter],
  );
  const pg = useClientPagination(filtered);

  const onFilterChange = (next: "all" | TemplateStatus) => {
    setFilter(next);
    pg.setPage(1);
  };

  const onChangeStatus = (id: string, current: TemplateStatus, rawStatus: string) => {
    const parsed = templateStatusSchema.safeParse(rawStatus);
    if (!parsed.success || parsed.data === current) return;
    set.mutate(
      { id, status: parsed.data },
      {
        onSuccess: (updated) => {
          toast.success(`Template "${updated.name}" marked ${updated.status}`);
        },
        onError: toastError,
      },
    );
  };

  return (
    <>
      <PageHeader
        title="WhatsApp templates"
        description="Submitted to Meta early — approval delays are the #1 launch risk. Utility templates where possible."
        actions={
          data && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter templates by status">
              {FILTERS.map((f) => (
                <Button
                  key={f}
                  size="sm"
                  variant={filter === f ? "default" : "outline"}
                  className="capitalize"
                  onClick={() => onFilterChange(f)}
                >
                  {f} ({counts[f]})
                </Button>
              ))}
            </div>
          )
        }
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-60 md:col-span-2" />
        </div>
      ) : isError ? (
        <Card>
          <CardContent className="pt-5 text-sm text-destructive">{errMsg(error)}</CardContent>
        </Card>
      ) : !pg.pageItems.length ? (
        <EmptyState
          icon={<MessageSquareText />}
          title="No templates in this view"
          hint={filter === "all" ? "Seed platform WhatsApp templates on the backend to manage them here." : `No ${filter} templates right now.`}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {pg.pageItems.map((t) => {
            const busy = set.isPending && set.variables?.id === t.id;
            return (
              <Card key={t.id}>
                <CardContent className="space-y-3 pt-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{t.name}</span>
                    <Badge variant={t.category === "marketing" ? "outline" : "secondary"}>{t.category}</Badge>
                    <Badge variant="outline" className="uppercase">{t.language}</Badge>
                    <Badge variant={BADGE[t.status]} className="ml-auto capitalize">{t.status}</Badge>
                  </div>
                  <p className="rounded-lg bg-[#e5ddd5] p-3 text-sm">
                    <span className="block rounded-md bg-white p-2 shadow-sm">{t.body}</span>
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Vars: {t.variables.length > 0 ? t.variables.join(", ") : "none"}
                      {t.meta_template_id ? ` · Meta id ${t.meta_template_id}` : ""}
                    </span>
                    <div className="flex items-center gap-2">
                      <label htmlFor={`tpl-status-${t.id}`} className="sr-only">
                        Status for {t.name}
                      </label>
                      <NativeSelect
                        id={`tpl-status-${t.id}`}
                        aria-label={`Status for ${t.name}`}
                        className="h-8 w-32 text-xs capitalize"
                        value={t.status}
                        disabled={busy}
                        onChange={(e) => onChangeStatus(t.id, t.status, e.target.value)}
                      >
                        <option value="approved">approved</option>
                        <option value="pending">pending</option>
                        <option value="rejected">rejected</option>
                      </NativeSelect>
                    </div>
                  </div>
                  <ContentSidForm key={t.twilio_content_sid ?? ""} template={t} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Pagination className="mt-4" page={pg.page} totalPages={pg.totalPages} total={pg.total} onPageChange={pg.setPage} />
    </>
  );
}
