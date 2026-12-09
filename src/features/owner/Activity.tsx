import { useAudit, useMessages } from "@/api/hooks";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatPaise } from "@/lib/utils";
import { maskPhone } from "@/lib/phone";

const short = (v: unknown) => (v == null ? "—" : JSON.stringify(v).slice(0, 80));

export default function Activity() {
  const audit = useAudit(); const msgs = useMessages();
  return (
    <>
      <PageHeader title="Activity & audit" description="Who did what, and every message sent" />
      <Tabs defaultValue="audit">
        <TabsList><TabsTrigger value="audit">Audit log</TabsTrigger><TabsTrigger value="messages">Message log</TabsTrigger></TabsList>
        <TabsContent value="audit"><Card><CardContent className="px-2 pt-4">
          {!audit.data ? <Skeleton className="h-60" /> : audit.data.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No changes yet. Rule edits, adjustments, staff changes and exports appear here.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Before</TableHead><TableHead>After</TableHead></TableRow></TableHeader>
              <TableBody>{audit.data.map((a) => (
                <TableRow key={a.id}><TableCell className="text-xs">{formatDate(a.created_at, true)}</TableCell><TableCell>{a.user_name}</TableCell><TableCell><Badge variant={a.action.includes("large_bill") ? "warning" : "secondary"}>{a.action}</Badge></TableCell>
                  <TableCell className="max-w-48 truncate font-mono text-[11px] text-muted-foreground">{short(a.before)}</TableCell><TableCell className="max-w-48 truncate font-mono text-[11px]">{short(a.after)}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          )}
        </CardContent></Card></TabsContent>
        <TabsContent value="messages"><Card><CardContent className="px-2 pt-4">
          {!msgs.data ? <Skeleton className="h-60" /> : (
            <Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>To</TableHead><TableHead>Template</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Cost</TableHead></TableRow></TableHeader>
              <TableBody>{msgs.data.map((m) => (
                <TableRow key={m.id}><TableCell className="text-xs">{formatDate(m.created_at, true)}</TableCell><TableCell>{maskPhone(m.to)}</TableCell><TableCell>{m.template}</TableCell>
                  <TableCell><Badge variant={m.status === "failed" ? "destructive" : "success"}>{m.status}</Badge>{m.error && <span className="ml-1 text-xs text-destructive">{m.error}</span>}</TableCell><TableCell className="text-right tabular-nums">{formatPaise(m.cost_paise, { decimals: true })}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          )}
        </CardContent></Card></TabsContent>
      </Tabs>
    </>
  );
}
