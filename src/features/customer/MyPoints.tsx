/**
 * Customer "My points". Mobile: single column (card → rewards → refer → history → offers toggle).
 * Web (lg+): wallet-style two columns — sticky points/referral/settings on the left, rewards grid + history on the right.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Gift, LogOut, Share2, BellRing, Copy, Store, ReceiptIndianRupee, CheckCircle2, Lock } from "lucide-react";
import { toast } from "sonner";
import { useMyMemberships, useSetOptIn } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton, EmptyState } from "@/components/ui/misc";
import { cn, formatDate, formatPaise } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { LEDGER_BADGE } from "@/features/owner/Customers";
import { joinUrl } from "@/features/owner/QrStandee";
import { errMsg, toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";

export default function MyPoints() {
  const { user, signOut } = useAuth(); const { data, isLoading, isError, error, refetch } = useMyMemberships(); const opt = useSetOptIn();
  const [idx, setIdx] = useState(0);
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const v = data?.[idx];
  const hist = useClientPagination(v?.ledger);
  useEffect(() => { hist.setPage(1); }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps -- new shop → first page
  const bal = v?.membership.points_balance ?? 0;
  const rewards = [...(v?.rewards ?? [])].sort((a, b) => a.points_cost - b.points_cost);
  const next = rewards.find((r) => r.points_cost > bal);
  const ready = rewards.filter((r) => r.points_cost <= bal).length;
  const share = v ? `Join ${v.shop.name} rewards with my code ${v.membership.referral_code}: ${joinUrl(v.shop.slug)}?ref=${v.membership.referral_code}` : "";
  const optedIn = !!v && v.membership.whatsapp_opt_in && !v.membership.opted_out_at;
  const totalPts = data?.reduce((s, d) => s + d.membership.points_balance, 0) ?? 0;

  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="sticky top-0 z-10 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:inline">{user?.phone ? formatPhone(user.phone) : ""}</span>
            <Button variant="ghost" size="sm" onClick={signOut}><LogOut /> Sign out</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-4 p-4 lg:max-w-6xl lg:space-y-6 lg:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground lg:text-base">Hi {firstName || "there"} 👋</p>
            <h1 className="hidden text-3xl font-extrabold tracking-tight lg:block">Your rewards</h1>
          </div>
          {data && data.length > 1 && <p className="hidden text-sm text-muted-foreground lg:block"><b className="text-foreground">{totalPts}</b> points across {data.length} shops</p>}
        </div>

        {isLoading ? (
          <Skeleton className="h-60" />
        ) : isError ? (
          <EmptyState
            title="Couldn't load your rewards"
            hint={errMsg(error)}
            action={<Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>}
          />
        ) : !data?.length ? (
          <EmptyState title="No memberships yet" hint="Scan a shop's QR code to join." />
        ) : <>
          {data.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {data.map((d, i) => (
                <button key={d.shop.id} onClick={() => setIdx(i)}
                  className={cn("flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition lg:rounded-xl lg:px-4 lg:py-2.5",
                    i === idx ? "border-primary bg-primary text-white" : "bg-card hover:border-primary/50")}>
                  <Store className="size-4" />{d.shop.name}
                  <span className={cn("rounded-full px-1.5 text-xs tabular-nums", i === idx ? "bg-white/20" : "bg-muted")}>{d.membership.points_balance}</span>
                </button>
              ))}
            </div>
          )}

          {v && (
            <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-6">
              {/* left column on web; items re-ordered on mobile via `contents` + order */}
              <div className="contents lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-4">
                <section className="order-1 overflow-hidden rounded-3xl bg-gradient-to-br from-[oklch(0.33_0.08_160)] to-[oklch(0.5_0.12_158)] p-6 text-white shadow-lg lg:order-none">
                  <div className="flex items-center justify-between text-sm text-white/80"><span className="font-semibold text-white">{v.shop.name}</span>{ready > 0 && <Badge className="bg-[var(--gold)] text-black">{ready} ready</Badge>}</div>
                  <div className="mt-4 text-5xl font-extrabold tabular-nums lg:text-6xl">{bal}<span className="ml-2 text-lg font-semibold text-white/80">points</span></div>
                  <div className="mt-1 text-sm text-white/80">{v.membership.visits} visits · {formatPaise(v.membership.total_spent_paise)} spent · member since {formatDate(v.membership.created_at)}</div>
                  {next && <div className="mt-5"><div className="mb-1 text-xs text-white/80">{next.points_cost - bal} more for <b>{next.title}</b></div><div className="h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${Math.min(100, (bal / next.points_cost) * 100)}%` }} /></div></div>}
                </section>

                <section className="order-3 rounded-2xl bg-card p-5 shadow-sm lg:order-none">
                  <h2 className="font-bold">Refer a friend</h2>
                  <p className="text-sm text-muted-foreground">You both get bonus points on their first purchase.</p>
                  <div className="my-3 rounded-xl bg-accent py-2.5 text-center font-mono text-2xl font-bold tracking-widest text-primary">{v.membership.referral_code}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" asChild><a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(share)}`}><Share2 /> WhatsApp</a></Button>
                    <Button variant="outline" onClick={() => navigator.clipboard?.writeText(share).then(() => toast.success("Invite copied"), () => toast.error("Copy blocked"))}><Copy /> Copy</Button>
                  </div>
                </section>

                <section className="order-5 flex items-center gap-3 rounded-2xl bg-card p-5 shadow-sm lg:order-none">
                  <BellRing className="size-5 text-primary" />
                  <div className="flex-1 text-sm"><div className="font-semibold">WhatsApp messages</div><div className="text-xs text-muted-foreground">Points receipts and offers from this shop</div></div>
                  <Switch aria-label="WhatsApp messages" checked={optedIn} disabled={opt.isPending} onCheckedChange={(c) => opt.mutate({ id: v.membership.id, whatsapp_opt_in: c }, { onSuccess: () => toast.success(c ? "Subscribed to messages" : "You won't get messages from this shop"), onError: toastError })} />
                </section>
              </div>

              <div className="contents lg:flex lg:flex-col lg:gap-6">
                <section className="order-2 rounded-2xl bg-card p-5 shadow-sm lg:order-none lg:p-6">
                  <div className="mb-4 flex items-end justify-between"><h2 className="font-bold lg:text-lg">Rewards</h2><span className="text-xs text-muted-foreground">Tell the staff at the counter — confirm with a WhatsApp code</span></div>
                  {rewards.length === 0 ? <p className="text-sm text-muted-foreground">No rewards yet.</p> : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:gap-3 xl:grid-cols-3">
                      {rewards.map((r) => {
                        const ok = bal >= r.points_cost;
                        return (
                          <div key={r.id} className={cn("flex items-center gap-3 rounded-xl border p-3 lg:flex-col lg:items-start lg:p-4", ok ? "border-primary/30 bg-accent/40" : "opacity-70")}>
                            <div className={cn("grid size-10 shrink-0 place-items-center rounded-lg", ok ? "bg-amber-100" : "bg-muted")}>{ok ? <Gift className="size-5 text-amber-600" /> : <Lock className="size-4 text-muted-foreground" />}</div>
                            <div className="min-w-0 flex-1 lg:w-full">
                              <div className="font-medium">{r.title}</div>
                              <div className="mt-0.5 hidden text-xs text-muted-foreground lg:block">{ok ? "Ready to redeem" : `${r.points_cost - bal} more points`}</div>
                              {!ok && <div className="mt-2 hidden h-1.5 overflow-hidden rounded-full bg-muted lg:block"><div className="h-full rounded-full bg-primary/60" style={{ width: `${(bal / r.points_cost) * 100}%` }} /></div>}
                            </div>
                            <Badge variant={ok ? "success" : "outline"} className="lg:self-start">{ok && <CheckCircle2 className="size-3" />}{r.points_cost} pts</Badge>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="order-4 rounded-2xl bg-card p-5 shadow-sm lg:order-none lg:p-6">
                  <h2 className="mb-3 font-bold lg:text-lg">History</h2>
                  {v.ledger.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : <>
                    {/* mobile list */}
                    <ul className="divide-y lg:hidden">{hist.pageItems.map((l) => (
                      <li key={l.id} className="flex items-center gap-3 py-2.5 text-sm">
                        <Badge variant={LEDGER_BADGE[l.type]} className="w-16 justify-center capitalize">{l.type}</Badge>
                        <div className="flex-1"><div>{l.bill_amount_paise ? `Bill ${formatPaise(l.bill_amount_paise)}` : l.note}</div><div className="text-xs text-muted-foreground">{formatDate(l.created_at, true)}</div></div>
                        <div className={cn("font-bold tabular-nums", l.points < 0 ? "text-red-600" : "text-emerald-700")}>{l.points > 0 ? "+" : ""}{l.points}</div>
                      </li>
                    ))}</ul>
                    {/* web table */}
                    <div className="hidden lg:block">
                      <table className="w-full text-sm">
                        <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground"><tr className="border-b"><th className="py-2 font-semibold">Date</th><th className="font-semibold">Activity</th><th className="font-semibold">Detail</th><th className="text-right font-semibold">Points</th></tr></thead>
                        <tbody className="divide-y">{hist.pageItems.map((l) => (
                          <tr key={l.id} className="hover:bg-muted/40">
                            <td className="py-3 whitespace-nowrap text-muted-foreground">{formatDate(l.created_at, true)}</td>
                            <td><Badge variant={LEDGER_BADGE[l.type]} className="capitalize">{l.type}</Badge></td>
                            <td>{l.bill_amount_paise ? <span className="inline-flex items-center gap-1.5"><ReceiptIndianRupee className="size-3.5 text-muted-foreground" />Bill {formatPaise(l.bill_amount_paise)}{l.bill_no && <span className="text-muted-foreground">· #{l.bill_no}</span>}</span> : l.note}</td>
                            <td className={cn("text-right font-bold tabular-nums", l.points < 0 ? "text-red-600" : "text-emerald-700")}>{l.points > 0 ? "+" : ""}{l.points}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <Pagination className="mt-3" page={hist.page} totalPages={hist.totalPages} total={hist.total} onPageChange={hist.setPage} />
                  </>}
                </section>
              </div>
            </div>
          )}
        </>}
        <p className="pt-2 text-center text-xs text-muted-foreground">Joined a new shop? Scan its QR code. <Link to="/" className="text-primary">About LoyalLoop</Link></p>
      </main>
    </div>
  );
}
