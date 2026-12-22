import { useState } from "react";
import { ScrollText, MessageSquare } from "lucide-react";
import { useAudit, useMessages } from "@/api/hooks";
import type { MessageStatus } from "@/api/types";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errMsg, isNotImplementedError } from "@/lib/errors";
import { formatDate, formatPaise } from "@/lib/utils";
import { maskPhone } from "@/lib/phone";

const short = (v: unknown) => (v == null ? "—" : JSON.stringify(v).slice(0, 80));

const MSG_STATUS_BADGE: Record<MessageStatus, "success" | "warning" | "destructive" | "secondary"> = {
  sent: "success",
  delivered: "success",
  read: "success",
  queued: "secondary",
  skipped: "warning",
  failed: "destructive",
};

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
                isNotImplementedError(auditQ.error) ? (
                  <EmptyState
                    icon={<ScrollText />}
                    title="Audit log API not enabled yet"
                    hint="Shop actions are recorded in the backend database, and the audit-log endpoint (BE-046) is pending. Live WhatsApp & SMS delivery logs are available in the Message log tab."
                    action={<Button variant="outline" size="sm" onClick={() => setTab("messages")}>Open Message log</Button>}
                  />
                ) : (
                  <p className="p-4 text-sm text-destructive">{errMsg(auditQ.error)}</p>
                )
              ) : !audit || audit.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No changes yet. Rule edits, adjustments, staff changes and exports appear here.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Before</TableHead>
                      <TableHead>After</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {audit.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="text-xs">{formatDate(a.created_at, true)}</TableCell>
                        <TableCell>{a.user_name}</TableCell>
                        <TableCell>
                          <Badge variant={a.action.includes("large_bill") ? "warning" : "secondary"}>{a.action}</Badge>
                        </TableCell>
                        <TableCell className="max-w-48 truncate font-mono text-[11px] text-muted-foreground">{short(a.before)}</TableCell>
                        <TableCell className="max-w-48 truncate font-mono text-[11px]">{short(a.after)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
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
                <p className="p-4 text-sm text-destructive">{errMsg(msgsQ.error)}</p>
              ) : !msgs || msgs.length === 0 ? (
                <EmptyState
                  icon={<MessageSquare />}
                  title="No messages sent yet"
                  hint="WhatsApp receipts, OTP logins, welcome messages, and campaign deliveries for your shop appear here."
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
    </>
  );
}
