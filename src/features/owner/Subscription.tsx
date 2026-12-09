import { Check, FileText } from "lucide-react";
import { toast } from "sonner";
import { useChangePlan, usePlans, useSubscription } from "@/api/hooks";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise } from "@/lib/utils";
import { toastError } from "@/lib/errors";

export default function Subscription() {
  const plans = usePlans(); const sub = useSubscription(); const change = useChangePlan();
  const current = sub.data?.subscription.plan;
  return (
    <>
      <PageHeader title="Subscription" description={sub.data ? (sub.data.subscription.status === "trial" ? `Free trial until ${formatDate(sub.data.subscription.trial_ends_at)}` : `Renews ${formatDate(sub.data.subscription.current_period_end)} · Razorpay subscription`) : ""} />
      <div className="grid gap-4 md:grid-cols-3">
        {plans.data?.map((p) => {
          const isCur = p.code === current;
          return (
            <Card key={p.code} className={cn("flex flex-col", isCur && "border-primary ring-2 ring-primary/20", p.code === "growth" && "relative")}>
              {p.code === "growth" && <Badge className="absolute -top-2.5 right-4 bg-[var(--gold)] text-black">Most popular</Badge>}
              <CardHeader><CardTitle>{p.name}</CardTitle>
                <div className="mt-2"><span className="text-3xl font-extrabold">{formatPaise(p.price_paise)}</span><span className="text-sm text-muted-foreground">/month{p.per === "outlet" ? " per outlet" : ""}</span></div>
                <p className="text-xs text-muted-foreground">+ 18% GST</p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <ul className="flex-1 space-y-1.5 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}</ul>
                <Button variant={isCur ? "outline" : "default"} disabled={isCur || change.isPending}
                  onClick={() => change.mutate(p.code, { onSuccess: () => toast.success(`Switched to ${p.name}. GST invoice generated.`), onError: toastError })}>
                  {isCur ? "Current plan" : `Switch to ${p.name}`}
                </Button>
              </CardContent>
            </Card>
          );
        }) ?? <Skeleton className="h-72 md:col-span-3" />}
      </div>
      <Card className="mt-6">
        <CardHeader><CardTitle>GST invoices</CardTitle></CardHeader>
        <CardContent className="px-2">
          <Table>
            <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{sub.data?.invoices.map((i) => (
              <TableRow key={i.id}><TableCell className="font-medium">{i.invoice_no}</TableCell><TableCell>{formatDate(i.created_at)}</TableCell><TableCell className="text-right">{formatPaise(i.amount_paise, { decimals: true })}</TableCell><TableCell className="text-right">{formatPaise(i.gst_paise, { decimals: true })}</TableCell><TableCell className="text-right font-semibold">{formatPaise(i.amount_paise + i.gst_paise, { decimals: true })}</TableCell>
                <TableCell><Button size="sm" variant="ghost" onClick={() => toast.info("PDF is rendered by Puppeteer in the worker and served via an S3 signed URL")}><FileText /> PDF</Button></TableCell></TableRow>
            ))}</TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
