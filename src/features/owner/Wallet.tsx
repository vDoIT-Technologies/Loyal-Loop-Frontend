import { useState } from "react";
import { Wallet as WalletIcon, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useTopup, useWallet, useWalletTransactions } from "@/api/hooks";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import type { WalletTxnType } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise, rupeesToPaise } from "@/lib/utils";
import { toastError } from "@/lib/errors";

const TXN: Record<WalletTxnType, "success" | "secondary" | "warning" | "outline"> = { topup: "success", debit: "secondary", refund: "success", hold: "warning", release: "outline" };

export default function Wallet() {
  const { data } = useWallet(); const topup = useTopup();
  const [page, setPage] = usePageState();
  const txns = useWalletTransactions(page);
  const [amt, setAmt] = useState("500");
  const go = () => {
    const p = rupeesToPaise(amt); if (!(p >= 10000)) return toast.error("Minimum top-up is ₹100");
    topup.mutate(p, { onSuccess: () => toast.success(`${formatPaise(p)} added via Razorpay (test mode)`), onError: toastError });
  };
  return (
    <>
      <PageHeader title="Message wallet" description="Prepaid balance for WhatsApp messages (cost + margin)" />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-[oklch(0.35_0.08_160)] to-[oklch(0.45_0.11_158)] p-6 text-white">
              <div className="flex items-center gap-2 text-sm text-white/80"><WalletIcon className="size-4" /> Balance</div>
              <div className="mt-2 text-4xl font-extrabold tabular-nums">{data ? formatPaise(data.balance_paise, { decimals: true }) : "—"}</div>
              {data && <div className="mt-1 text-sm text-white/80">≈ {Math.floor(data.balance_paise / data.pricing.marketing_paise)} campaign messages or {Math.floor(data.balance_paise / data.pricing.utility_paise)} receipts</div>}
            </div>
            <CardContent className="space-y-3 pt-5">
              <div className="flex gap-2">{["200", "500", "1000", "2000"].map((v) => <Button key={v} size="sm" variant={amt === v ? "default" : "outline"} onClick={() => setAmt(v)}>₹{v}</Button>)}</div>
              <div className="flex gap-2"><Input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" /><Button onClick={go} disabled={topup.isPending}>{topup.isPending ? "Opening Razorpay…" : "Top up"}</Button></div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Credited only after the signed Razorpay webhook is verified.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Price per message</CardTitle><CardDescription>Set by the platform</CardDescription></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between"><span>Receipts & welcome (utility)</span><b>{data ? formatPaise(data.pricing.utility_paise, { decimals: true }) : "—"}</b></div>
              <div className="flex justify-between"><span>Campaign offers (marketing)</span><b>{data ? formatPaise(data.pricing.marketing_paise, { decimals: true }) : "—"}</b></div>
              <div className="flex justify-between"><span>Redemption codes (authentication)</span><b>{data ? formatPaise(data.pricing.authentication_paise, { decimals: true }) : "—"}</b></div>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Transactions</CardTitle><CardDescription>Append-only wallet ledger</CardDescription></CardHeader>
          <CardContent className="px-2">
            {!txns.data ? <Skeleton className="h-60" /> : (
              <Table>
                <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Type</TableHead><TableHead>Note</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
                <TableBody>{txns.data.items.map((t) => (
                  <TableRow key={t.id}><TableCell className="text-xs">{formatDate(t.created_at, true)}</TableCell><TableCell><Badge variant={TXN[t.type]} className="capitalize">{t.type}</Badge></TableCell><TableCell className="max-w-56 truncate text-xs text-muted-foreground">{t.note}</TableCell>
                    <TableCell className={cn("text-right font-semibold tabular-nums", t.amount_paise < 0 ? "text-red-600" : "text-emerald-700")}>{t.amount_paise > 0 ? "+" : ""}{formatPaise(t.amount_paise, { decimals: true })}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">{formatPaise(t.balance_after_paise, { decimals: true })}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            )}
            {txns.data && <Pagination className="mx-3 mt-2" page={txns.data.page} totalPages={txns.data.total_pages} total={txns.data.total} limit={txns.data.limit} onPageChange={setPage} loading={txns.isPlaceholderData} />}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
