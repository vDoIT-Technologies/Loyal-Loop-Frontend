import { useState } from "react";
import { ScrollText, MessageSquare, Eye } from "lucide-react";
import { useAudit, useMessages } from "@/api/hooks";
import type { AuditLog, MessageStatus } from "@/api/types";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errMsg } from "@/lib/errors";
import { formatDate, formatPaise } from "@/lib/utils";
import { maskPhone } from "@/lib/phone";

const short = (v: unknown) => (v == null ? "—" : JSON.stringify(v).slice(0, 80));
const prettyJson = (v: unknown) => (v == null ? "—" : JSON.stringify(v, null, 2));

const MSG_STATUS_BADGE: Record<MessageStatus, "success" | "warning" | "destructive" | "secondary"> = {
  sent: "success",
  delivered: "success",
  read: "success",
  queued: "secondary",
  skipped: "warning",
  failed: "destructive",
};

function actionVariant(action: string): "warning" | "secondary" | "outline" {
  if (action.includes("large_bill")) return "warning";
  if (action.includes("adjust") || action.includes("reverse")) return "outline";
  return "secondary";
}

function maskRecipient(to: string) {
  const value = to.trim();
  if (value.includes("@")) {
    const [local, domain] = value.split("@");
    const visible = local.slice(0, 2);
    return `${visible}${"•".repeat(Math.max(2, local.length - visible.length))}@${domain}`;
  }
  return maskPhone(value);
}

export default function Activity() {
  const [tab, setTab] = useState("audit");
  const [auditPage, setAuditPage] = usePageState();
  const [msgPage, setMsgPage] = usePageState();
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const auditQ = useAudit(auditPage);
  const msgsQ = useMessages(msgPage);
  const audit = auditQ.data?.items;
  const msgs = msgsQ.data?.items;

  return (
    <>
      <PageHeader title="Activity & audit" description="Who did what, and every message sent" />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
          <TabsTrigger value="messages">Message log</TabsTrigger>
        </TabsList>

        <TabsContent value="audit">
          <Card>
            <CardContent className="px-2 pt-4">
              {auditQ.isLoading ? (
                <Skeleton className="h-60" />
              ) : auditQ.isError ? (
                <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
                  <span>{errMsg(auditQ.error)}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => auditQ.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : !audit || audit.length === 0 ? (
                <EmptyState
                  icon={<ScrollText />}
                  title="No activity logged yet"
                  hint="Rule edits, points adjustments, staff changes, campaigns, and exports appear here."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Before</TableHead>
                      <TableHead>After</TableHead>
                      <TableHead className="w-16" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {audit.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="text-xs whitespace-nowrap">{formatDate(a.created_at, true)}</TableCell>
                        <TableCell className="whitespace-nowrap">{a.user_name}</TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-0.5">
                            <Badge variant={actionVariant(a.action)}>{a.action}</Badge>
                            <span className="font-mono text-[10px] text-muted-foreground">{a.entity}</span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-48 truncate font-mono text-[11px] text-muted-foreground">
                          {short(a.before)}
                        </TableCell>
                        <TableCell className="max-w-48 truncate font-mono text-[11px]">
                          {short(a.after)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Inspect ${a.action} entry`}
                            onClick={() => setSelected(a)}
                          >
                            <Eye className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {auditQ.data && auditQ.data.total >= 200 && (
                <p className="px-3 pt-2 text-xs text-muted-foreground">
                  Showing up to the latest 200 audit log entries for your shop.
                </p>
              )}
              {auditQ.data && (
                <Pagination
                  className="mx-3 mt-2"
                  page={auditQ.data.page}
                  totalPages={auditQ.data.total_pages}
                  total={auditQ.data.total}
                  limit={auditQ.data.limit}
                  onPageChange={setAuditPage}
                  loading={auditQ.isPlaceholderData}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="messages">
          <Card>
            <CardContent className="px-2 pt-4">
              {msgsQ.isLoading ? (
                <Skeleton className="h-60" />
              ) : msgsQ.isError ? (
                <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
                  <span>{errMsg(msgsQ.error)}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => msgsQ.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : !msgs || msgs.length === 0 ? (
                <EmptyState
                  icon={<MessageSquare />}
                  title="No messages sent yet"
                  hint="WhatsApp welcome messages, receipts, and campaign deliveries for your shop appear here."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead>Template</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {msgs.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="text-xs whitespace-nowrap">{formatDate(m.created_at, true)}</TableCell>
                        <TableCell className="whitespace-nowrap">{maskRecipient(m.to)}</TableCell>
                        <TableCell className="max-w-72">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-medium">{m.template}</span>
                            <Badge variant="outline" className="text-[10px] uppercase">{m.channel}</Badge>
                          </div>
                          <p className="truncate text-xs text-muted-foreground">{m.body}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={MSG_STATUS_BADGE[m.status]} className="capitalize">{m.status}</Badge>
                          {m.error && <span className="ml-1.5 text-xs text-destructive">{m.error}</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatPaise(m.cost_paise, { decimals: true })}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {msgsQ.data && (
                <Pagination
                  className="mx-3 mt-2"
                  page={msgsQ.data.page}
                  totalPages={msgsQ.data.total_pages}
                  total={msgsQ.data.total}
                  limit={msgsQ.data.limit}
                  onPageChange={setMsgPage}
                  loading={msgsQ.isPlaceholderData}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Badge variant={selected ? actionVariant(selected.action) : "secondary"}>{selected?.action}</Badge>
              <span className="text-base font-semibold">Audit entry details</span>
            </DialogTitle>
            <DialogDescription>
              {selected ? `${selected.user_name} · ${formatDate(selected.created_at, true)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-xs">
              <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Entity: </span>
                  <span className="font-mono font-medium">
                    {selected.entity} ({selected.entity_id})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">IP: </span>
                  <span className="font-mono">{selected.ip ?? "—"}</span>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1 font-semibold text-muted-foreground">Before</p>
                  <pre className="max-h-60 overflow-auto rounded-md border bg-muted/40 p-2 font-mono text-[11px]">
                    {prettyJson(selected.before)}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 font-semibold text-muted-foreground">After</p>
                  <pre className="max-h-60 overflow-auto rounded-md border bg-muted/40 p-2 font-mono text-[11px]">
                    {prettyJson(selected.after)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
