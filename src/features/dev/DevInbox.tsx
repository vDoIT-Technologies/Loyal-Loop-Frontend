import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { RotateCcw, Hourglass, Cake, ArrowLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { devApi, useDevInbox, type InboxMessage } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/layout/Brand";
import { formatDate, formatPaise } from "@/lib/utils";
import { maskPhone, toE164 } from "@/lib/phone";
import { errMsg } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";

export function InboxList({ messages, compact }: { messages: InboxMessage[]; compact?: boolean }) {
  if (!messages.length) return <p className="py-10 text-center text-sm text-black/50">No messages yet. Add points or request an OTP.</p>;
  return (
    <div className="space-y-2">
      {messages.map((m) => {
        const code = m.body.match(/\b\d{6}\b/)?.[0];
        return (
          <div key={m.id} className="max-w-[92%] rounded-lg rounded-tl-none bg-white p-2.5 text-sm shadow-sm">
            <div className="mb-1 flex justify-between gap-2 text-[11px] font-semibold text-[#075e54]"><span>{m.shop_name} → {maskPhone(m.to)}</span><span className="font-normal text-black/40">{m.template}</span></div>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {code && m.template.includes("otp") && <p className="mt-1 font-mono text-lg font-bold tracking-widest text-[#075e54]">{code}</p>}
            <div className="mt-1 flex justify-end gap-2 text-[10px] text-black/40">{!compact && <span>{formatPaise(m.cost_paise, { decimals: true })}</span>}<span>{m.status === "failed" ? `✕ ${m.error}` : "✓✓"}</span><span>{formatDate(m.created_at, true)}</span></div>
          </div>
        );
      })}
    </div>
  );
}

export default function DevInbox() {
  const { data } = useDevInbox(); const qc = useQueryClient();
  const pg = useClientPagination(data);
  const [from, setFrom] = useState("98765 43210"); const [text, setText] = useState("STOP");
  const run = async (fn: () => Promise<unknown>, label: (r: any) => string) => {
    try { const r = await fn(); toast.success(label(r)); qc.invalidateQueries(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="flex items-center gap-3 border-b bg-card px-4 py-3"><Button variant="ghost" size="sm" asChild><Link to="/workflow"><ArrowLeft /></Link></Button><Logo /><span className="text-sm text-muted-foreground">Developer tools</span></header>
      <div className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden"><CardHeader className="bg-[#075e54] text-white"><CardTitle>Message inbox (ConsoleProvider)</CardTitle><CardDescription className="text-white/75">Every WhatsApp the MessageProvider would send. Swap to Meta Cloud API by config.</CardDescription></CardHeader>
          <CardContent className="bg-[#e5ddd5] p-4"><InboxList messages={pg.pageItems} />
            <Pagination className="mt-4 border-black/10 [&_p]:text-black/60" page={pg.page} totalPages={pg.totalPages} total={pg.total} onPageChange={pg.setPage} /></CardContent></Card>
        <div className="space-y-4">
          <Card><CardHeader><CardTitle>Simulate customer reply</CardTitle><CardDescription>Inbound Meta webhook. "STOP" opts out immediately.</CardDescription></CardHeader>
            <CardContent className="space-y-2"><Input value={from} onChange={(e) => setFrom(e.target.value)} /><Input value={text} onChange={(e) => setText(e.target.value)} />
              <Button className="w-full" onClick={() => run(() => devApi.inbound(toE164(from) ?? from, text), (r) => r.opted_out != null ? `Opted out of ${r.opted_out} shop(s)` : "Reply ignored")}>Send inbound</Button></CardContent></Card>
          <Card><CardHeader><CardTitle>BullMQ jobs</CardTitle><CardDescription>Normally run on a schedule by the worker</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" className="w-full" onClick={() => run(devApi.expire, (r) => `Expired ${r.expired_entries} entries`)}><Hourglass /> Run points expiry</Button>
              <Button variant="outline" className="w-full" onClick={() => run(devApi.birthdays, (r) => `${r.birthday_bonuses} birthday bonuses`)}><Cake /> Run birthday bonuses</Button>
              <Button variant="outline" className="w-full text-destructive" onClick={() => run(devApi.reset, () => "Demo data reset")}><RotateCcw /> Reset demo data</Button>
            </CardContent></Card>
        </div>
      </div>
    </div>
  );
}
