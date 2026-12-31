import { useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { RotateCcw, Hourglass, Cake, ArrowLeft, AlertTriangle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { devApi, useDevInbox, type InboxMessage } from "@/api/hooks";
import { ApiError, devInboundFormSchema, type DevInboundForm } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/misc";
import { Logo } from "@/components/layout/Brand";
import { formatDate, formatPaise } from "@/lib/utils";
import { maskPhone } from "@/lib/phone";
import { applyFieldErrors, errMsg } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";

type BusyAction = "inbound" | "expire" | "birthdays" | "reset" | null;

export function InboxList({ messages, compact }: { messages: InboxMessage[]; compact?: boolean }) {
  if (!messages.length) {
    return <p className="py-10 text-center text-sm text-black/50">No messages yet. Add points or request an OTP.</p>;
  }
  return (
    <div className="space-y-2">
      {messages.map((m) => {
        const code = m.body.match(/\b\d{6}\b/)?.[0];
        const recipient = m.channel === "email" || !m.to.startsWith("+") ? m.to : maskPhone(m.to);
        const statusLabel =
          m.status === "failed" ? `✕ ${m.error ?? "failed"}` : m.status === "queued" ? "Queued" : "✓✓";
        return (
          <div key={m.id} className="max-w-[92%] rounded-lg rounded-tl-none bg-white p-2.5 text-sm shadow-sm">
            <div className="mb-1 flex justify-between gap-2 text-[11px] font-semibold text-[#075e54]">
              <span>
                {m.shop_name} → {recipient}
              </span>
              <span className="font-normal text-black/45">
                {m.channel === "email" ? `${m.template} (email)` : m.template}
              </span>
            </div>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {code && m.template.includes("otp") && (
              <p className="mt-1 font-mono text-lg font-bold tracking-widest text-[#075e54]">{code}</p>
            )}
            <div className="mt-1 flex justify-end gap-2 text-[10px] text-black/40">
              {!compact && <span>{formatPaise(m.cost_paise, { decimals: true })}</span>}
              <span>{statusLabel}</span>
              <span>{formatDate(m.created_at, true)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DevInbox() {
  const inboxQ = useDevInbox();
  const qc = useQueryClient();
  const pg = useClientPagination(inboxQ.data);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const f = useForm<DevInboundForm>({
    resolver: zodResolver(devInboundFormSchema),
    defaultValues: { from: "98765 43210", text: "STOP", shop_id: "" },
    mode: "onBlur",
    reValidateMode: "onChange",
  });

  const errors = f.formState.errors;
  const isProdDisabled = inboxQ.error instanceof ApiError && inboxQ.error.status === 404;

  const runAction = async <T,>(action: Exclude<BusyAction, null>, fn: () => Promise<T>, label: (r: T) => string) => {
    setBusy(action);
    try {
      const r = await fn();
      toast.success(label(r));
      await qc.invalidateQueries();
      return r;
    } catch (e) {
      if (action === "inbound") {
        applyFieldErrors(e, f.setError, ["from", "text", "shop_id"]);
      }
      toast.error(errMsg(e));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const submitInbound = f.handleSubmit(async (values) => {
    await runAction(
      "inbound",
      () => devApi.inbound(values),
      (r) =>
        r.action === "ignored" || r.opted_out == null
          ? "Reply ignored (send STOP to opt out)"
          : `Opted out of ${r.opted_out} shop(s)`,
    );
  });

  const confirmAndReset = async () => {
    const res = await runAction("reset", devApi.reset, () => "Demo data reset");
    if (res) setConfirmReset(false);
  };

  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="flex items-center gap-3 border-b bg-card px-4 py-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/workflow" aria-label="Back to workflow">
            <ArrowLeft />
          </Link>
        </Button>
        <Logo />
        <span className="text-sm text-muted-foreground">Developer tools</span>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden">
          <CardHeader className="bg-[#075e54] text-white">
            <CardTitle>Message inbox (ConsoleProvider)</CardTitle>
            <CardDescription className="text-white/75">
              Up to the last 100 WhatsApp and email messages logged by LoyalLoop in dev.
            </CardDescription>
          </CardHeader>
          <CardContent className="bg-[#e5ddd5] p-4">
            {inboxQ.isLoading ? (
              <div className="space-y-2 py-2">
                <Skeleton className="h-16 bg-white/70" />
                <Skeleton className="h-16 bg-white/70" />
              </div>
            ) : inboxQ.isError ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-white p-4 text-sm text-destructive">
                <span>
                  {isProdDisabled ? "Developer tools are unavailable in production." : errMsg(inboxQ.error)}
                </span>
                {!isProdDisabled && (
                  <Button type="button" size="sm" variant="outline" onClick={() => inboxQ.refetch()}>
                    Retry
                  </Button>
                )}
              </div>
            ) : (
              <>
                <InboxList messages={pg.pageItems} />
                <Pagination
                  className="mt-4 border-black/10 [&_p]:text-black/60"
                  page={pg.page}
                  totalPages={pg.totalPages}
                  total={pg.total}
                  onPageChange={pg.setPage}
                />
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Simulate customer reply</CardTitle>
              <CardDescription>Hits POST /dev/inbound. &quot;STOP&quot; opts out immediately.</CardDescription>
            </CardHeader>
            <CardContent>
              <form noValidate onSubmit={submitInbound} aria-label="Simulate customer reply" className="space-y-3">
                <div className="grid gap-1">
                  <label htmlFor="dev-inbound-from" className="text-xs font-medium">
                    Customer phone
                  </label>
                  <Input
                    id="dev-inbound-from"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="98765 43210 or +919876543210"
                    aria-invalid={Boolean(errors.from)}
                    aria-describedby={errors.from ? "dev-inbound-from-error" : undefined}
                    {...f.register("from")}
                  />
                  {errors.from && (
                    <p id="dev-inbound-from-error" className="flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.from.message}</span>
                    </p>
                  )}
                </div>

                <div className="grid gap-1">
                  <label htmlFor="dev-inbound-text" className="text-xs font-medium">
                    Reply text
                  </label>
                  <Input
                    id="dev-inbound-text"
                    placeholder="STOP"
                    aria-invalid={Boolean(errors.text)}
                    aria-describedby={errors.text ? "dev-inbound-text-error" : undefined}
                    {...f.register("text")}
                  />
                  {errors.text && (
                    <p id="dev-inbound-text-error" className="flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.text.message}</span>
                    </p>
                  )}
                </div>

                <div className="grid gap-1">
                  <label htmlFor="dev-inbound-shop" className="text-xs font-medium">
                    Shop ID (optional)
                  </label>
                  <Input
                    id="dev-inbound-shop"
                    placeholder="Leave blank for all shops"
                    aria-invalid={Boolean(errors.shop_id)}
                    aria-describedby={errors.shop_id ? "dev-inbound-shop-error" : undefined}
                    {...f.register("shop_id")}
                  />
                  {errors.shop_id && (
                    <p id="dev-inbound-shop-error" className="flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.shop_id.message}</span>
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" disabled={busy !== null}>
                  {busy === "inbound" ? "Sending…" : "Send inbound"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>BullMQ jobs</CardTitle>
              <CardDescription>Normally run on a schedule by the worker</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={busy !== null}
                onClick={() =>
                  runAction("expire", devApi.expire, (r) => `Expired ${r.expired_entries} entries`)
                }
              >
                <Hourglass aria-hidden="true" />
                {busy === "expire" ? "Running expiry…" : "Run points expiry"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={busy !== null}
                onClick={() =>
                  runAction("birthdays", devApi.birthdays, (r) => `${r.birthday_bonuses} birthday bonuses`)
                }
              >
                <Cake aria-hidden="true" />
                {busy === "birthdays" ? "Running birthdays…" : "Run birthday bonuses"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full text-destructive"
                disabled={busy !== null}
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw aria-hidden="true" />
                Reset demo data
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={confirmReset} onOpenChange={(open) => busy !== "reset" && setConfirmReset(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset demo database?</DialogTitle>
            <DialogDescription>
              This truncates local demo tables and re-seeds reference and demo data. Any custom shops, customers, or messages you created locally will be lost.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={busy === "reset"}
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy === "reset"}
              onClick={confirmAndReset}
            >
              {busy === "reset" ? "Resetting…" : "Reset database"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
