import { Check, FileText } from "lucide-react";
import { toast } from "sonner";
import { USE_MOCKS } from "@/api/client";
import { useChangePlan, useInvoicePdf, usePlans, useSubscription } from "@/api/hooks";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise } from "@/lib/utils";
import { toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";

import type { SubscriptionStatus, SubscriptionView } from "@/api/types";

const STATUS_TEXT: Record<SubscriptionStatus, (v: SubscriptionView) => string> = {
  trialing: (v) => v.shop_status === "past_due"
    ? `Your free trial ended on ${formatDate(v.trial_ends_at)}. Choose a plan to continue.`
    : `Free trial until ${formatDate(v.trial_ends_at)}`,
  active: (v) => `Renews ${formatDate(v.subscription.current_period_end)} · Razorpay subscription`,
  past_due: () => "Payment failed — we'll retry. Update your payment method in Razorpay.",
  halted: () => "Subscription halted after failed retries. Choose a plan to reactivate.",
  cancelled: (v) => `Cancelled${v.subscription.cancelled_at ? ` on ${formatDate(v.subscription.cancelled_at)}` : ""}. Choose a plan to reactivate.`,
};

export default function Subscription() {
  const plans = usePlans(); const sub = useSubscription(); const change = useChangePlan(); const pdf = useInvoicePdf();
  const inv = useClientPagination(sub.data?.invoices);
  const current = sub.data?.subscription.plan;
  // On trial, or after a halt/cancellation, the owner can still pay for the plan they're on.
  const isPaying = sub.data?.subscription.status === "active" || sub.data?.subscription.status === "past_due";
  return (
    <>
      <PageHeader title="Subscription" description={sub.data ? STATUS_TEXT[sub.data.subscription.status](sub.data) : ""} />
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
                <Button variant={isCur && isPaying ? "outline" : "default"} disabled={!sub.data || (isCur && isPaying) || change.isPending}
                  onClick={() => change.mutate(p.code, {
                    onSuccess: ({ active }) => active
                      ? toast.success(`You're on ${p.name} now. Your GST invoice is below.`)
                      : toast.info(`Payment received. ${p.name} will be active in a few minutes.`),
                    onError: toastError,
                  })}>
                  {change.isPending && change.variables === p.code ? "Waiting for payment…" : isCur ? (isPaying ? "Current plan" : `Subscribe to ${p.name}`) : `Switch to ${p.name}`}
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
            <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Period</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{inv.pageItems.map((i) => (
              <TableRow key={i.id}><TableCell className="font-medium">{i.invoice_no}</TableCell><TableCell className="text-muted-foreground">{formatDate(i.period_start)} – {formatDate(i.period_end)}</TableCell><TableCell className="text-right">{formatPaise(i.amount_paise, { decimals: true })}</TableCell><TableCell className="text-right">{formatPaise(i.gst_paise, { decimals: true })}</TableCell><TableCell className="text-right font-semibold">{formatPaise(i.total_paise, { decimals: true })}</TableCell>
                <TableCell><Button size="sm" variant="ghost" disabled={pdf.isPending} onClick={() => USE_MOCKS ? toast.info("Invoice PDFs need the real backend") : pdf.mutate(i.id, { onError: toastError })}><FileText /> PDF</Button></TableCell></TableRow>
            ))}</TableBody>
          </Table>
          {sub.data && sub.data.invoices.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">No invoices yet — your first one is issued when the trial converts to a paid plan.</p>}
          <Pagination className="mx-3 mt-2" page={inv.page} totalPages={inv.totalPages} total={inv.total} onPageChange={inv.setPage} />
        </CardContent>
      </Card>
    </>
  );
}
