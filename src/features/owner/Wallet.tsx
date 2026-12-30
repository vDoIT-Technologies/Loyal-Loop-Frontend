import { Wallet as WalletIcon, ShieldCheck, AlertTriangle } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useTopup, useWallet, useWalletTransactions } from "@/api/hooks";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import { walletTopupFormSchema, type WalletTopupForm, type WalletTxnType } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise, rupeesToPaise } from "@/lib/utils";
import { applyFieldErrors, errMsg, toastError } from "@/lib/errors";

const TXN: Record<WalletTxnType, "success" | "secondary" | "warning" | "outline"> = {
  topup: "success",
  debit: "secondary",
  refund: "success",
  hold: "warning",
  release: "outline",
};

const PRESET_AMOUNTS = ["200", "500", "1000", "2000"] as const;

export default function Wallet() {
  const walletQ = useWallet();
  const { data } = walletQ;
  const topup = useTopup();
  const [page, setPage] = usePageState();
  const txns = useWalletTransactions(page);

  const f = useForm<WalletTopupForm>({
    resolver: zodResolver(walletTopupFormSchema),
    defaultValues: { amount: "500" },
    mode: "onBlur",
    reValidateMode: "onChange",
  });

  const amountVal = useWatch({ control: f.control, name: "amount" });
  const amountError = f.formState.errors.amount?.message;

  const submit = f.handleSubmit((values) => {
    const p = rupeesToPaise(values.amount);
    topup.mutate(p, {
      onSuccess: ({ credited }) => {
        if (credited) {
          toast.success(`${formatPaise(p, { decimals: true })} added via Razorpay (test mode)`);
        } else {
          toast.info("Payment received. Your wallet balance will update once Razorpay confirms.");
        }
      },
      onError: (err) => {
        applyFieldErrors(err, f.setError, ["amount"]);
        toastError(err);
      },
    });
  });

  const selectPreset = (value: string) => {
    f.setValue("amount", value, { shouldValidate: true, shouldTouch: true });
    f.clearErrors("amount");
  };

  return (
    <>
      <PageHeader title="Message wallet" description="Prepaid balance for WhatsApp messages (cost + margin)" />
      {data?.low_balance && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Low message wallet balance</p>
              <p className="text-xs text-amber-900">
                Your balance ({formatPaise(data.balance_paise, { decimals: true })}) is below your alert threshold (₹100.00 or 1 day&apos;s average send). Top up to keep WhatsApp receipts and campaigns running.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-amber-400 bg-white hover:bg-amber-100"
            onClick={() => {
              selectPreset("500");
              f.setFocus("amount");
            }}
          >
            Top up ₹500
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-[oklch(0.35_0.08_160)] to-[oklch(0.45_0.11_158)] p-6 text-white">
              <div className="flex items-center justify-between gap-2 text-sm text-white/80">
                <span className="flex items-center gap-2">
                  <WalletIcon className="size-4" aria-hidden="true" /> Balance
                </span>
                {data?.low_balance && (
                  <Badge variant="warning" className="gap-1">
                    <AlertTriangle className="size-3" aria-hidden="true" /> Low balance
                  </Badge>
                )}
              </div>
              {walletQ.isLoading ? (
                <Skeleton className="mt-3 h-10 w-36 bg-white/20" />
              ) : walletQ.isError ? (
                <div className="mt-3 space-y-2">
                  <p className="text-sm text-red-100">{errMsg(walletQ.error)}</p>
                  <Button type="button" size="sm" variant="secondary" onClick={() => walletQ.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  <div className="mt-2 text-4xl font-extrabold tabular-nums">
                    {data ? formatPaise(data.balance_paise, { decimals: true }) : "—"}
                  </div>
                  {data && (
                    <div className="mt-1 text-sm text-white/80">
                      ≈ {Math.floor(data.balance_paise / data.pricing.marketing_paise)} campaign messages or{" "}
                      {Math.floor(data.balance_paise / data.pricing.utility_paise)} receipts
                    </div>
                  )}
                </>
              )}
            </div>
            <CardContent className="pt-5">
              <form noValidate onSubmit={submit} aria-label="Wallet top-up" className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {PRESET_AMOUNTS.map((v) => (
                    <Button
                      key={v}
                      type="button"
                      size="sm"
                      variant={amountVal.trim() === v ? "default" : "outline"}
                      onClick={() => selectPreset(v)}
                    >
                      ₹{v}
                    </Button>
                  ))}
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="topup-amount" className="text-sm font-medium">
                    Top-up amount (₹)
                  </label>
                  <p id="topup-amount-hint" className="text-xs text-muted-foreground">
                    Minimum ₹100 · Maximum ₹5,00,000 · up to 2 decimal places
                  </p>
                  <div className="flex gap-2">
                    <Input
                      id="topup-amount"
                      inputMode="decimal"
                      enterKeyHint="done"
                      autoComplete="off"
                      aria-invalid={Boolean(amountError)}
                      aria-describedby={amountError ? "topup-amount-hint topup-amount-error" : "topup-amount-hint"}
                      {...f.register("amount")}
                    />
                    <Button type="submit" disabled={topup.isPending || walletQ.isLoading}>
                      {topup.isPending
                        ? topup.phase === "confirming"
                          ? "Confirming payment..."
                          : "Opening Razorpay..."
                        : "Top up"}
                    </Button>
                  </div>
                  {amountError && (
                    <p id="topup-amount-error" className="flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{amountError}</span>
                    </p>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5" aria-hidden="true" /> Credited only after the signed Razorpay webhook is verified.
                </p>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Price per message</CardTitle>
              <CardDescription>Set by the platform</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Receipts &amp; welcome (utility)</span>
                <b>{data ? formatPaise(data.pricing.utility_paise, { decimals: true }) : "—"}</b>
              </div>
              <div className="flex justify-between">
                <span>Campaign offers (marketing)</span>
                <b>{data ? formatPaise(data.pricing.marketing_paise, { decimals: true }) : "—"}</b>
              </div>
              <div className="flex justify-between">
                <span>Redemption codes (authentication)</span>
                <b>{data ? formatPaise(data.pricing.authentication_paise, { decimals: true }) : "—"}</b>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Transactions</CardTitle>
            <CardDescription>Append-only wallet ledger</CardDescription>
          </CardHeader>
          <CardContent className="px-2">
            {txns.isLoading ? (
              <Skeleton className="h-60" />
            ) : txns.isError ? (
              <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
                <span>{errMsg(txns.error)}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => txns.refetch()}>
                  Retry
                </Button>
              </div>
            ) : !txns.data || txns.data.items.length === 0 ? (
              <EmptyState
                icon={<WalletIcon />}
                title="No wallet transactions yet"
                hint="Top-ups, campaign debits, and refunds appear here."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {txns.data.items.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="text-xs">{formatDate(t.created_at, true)}</TableCell>
                      <TableCell>
                        <Badge variant={TXN[t.type]} className="capitalize">
                          {t.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-xs text-muted-foreground">{t.note}</TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-semibold tabular-nums",
                          t.amount_paise < 0 ? "text-red-600" : "text-emerald-700",
                        )}
                      >
                        {t.amount_paise > 0 ? "+" : ""}
                        {formatPaise(t.amount_paise, { decimals: true })}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {formatPaise(t.balance_after_paise, { decimals: true })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {txns.data && (
              <Pagination
                className="mx-3 mt-2"
                page={txns.data.page}
                totalPages={txns.data.total_pages}
                total={txns.data.total}
                limit={txns.data.limit}
                onPageChange={setPage}
                loading={txns.isPlaceholderData}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
