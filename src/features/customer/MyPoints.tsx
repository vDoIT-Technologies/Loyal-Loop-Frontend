import { useState } from "react";
import { Gift, LogOut, Share2, BellRing } from "lucide-react";
import { toast } from "sonner";
import { useMyMemberships, useSetOptIn } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton, EmptyState } from "@/components/ui/misc";
import { cn, formatDate, formatPaise } from "@/lib/utils";
import { LEDGER_BADGE } from "@/features/owner/Customers";
import { joinUrl } from "@/features/owner/QrStandee";
import { toastError } from "@/lib/errors";

export default function MyPoints() {
  const { user, signOut } = useAuth(); const { data, isLoading } = useMyMemberships(); const opt = useSetOptIn();
  const [idx, setIdx] = useState(0);
  const v = data?.[idx];
  const next = v?.rewards.filter((r) => r.points_cost > v.membership.points_balance).sort((a, b) => a.points_cost - b.points_cost)[0];

  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="flex items-center justify-between bg-card px-4 py-3 shadow-sm"><Logo /><Button variant="ghost" size="sm" onClick={signOut}><LogOut /> Sign out</Button></header>
      <main className="mx-auto max-w-md space-y-4 p-4">
        <p className="text-sm text-muted-foreground">Hi {user?.name?.split(" ")[0]} 👋</p>
        {isLoading ? <Skeleton className="h-60" /> : !data?.length ? <EmptyState title="No memberships yet" hint="Scan a shop's QR code to join." /> : <>
          {data.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">{data.map((d, i) => <button key={d.shop.id} onClick={() => setIdx(i)} className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold whitespace-nowrap", i === idx ? "border-primary bg-primary text-white" : "bg-card")}>{d.shop.name}</button>)}</div>
          )}
          {v && <>
            <div className="rounded-3xl bg-gradient-to-br from-[oklch(0.35_0.08_160)] to-[oklch(0.5_0.12_158)] p-6 text-white shadow-lg">
              <div className="text-sm text-white/80">{v.shop.name}</div>
              <div className="mt-1 text-5xl font-extrabold tabular-nums">{v.membership.points_balance}<span className="ml-2 text-lg font-semibold text-white/80">points</span></div>
              <div className="mt-1 text-sm text-white/80">{v.membership.visits} visits · {formatPaise(v.membership.total_spent_paise)} spent</div>
              {next && <div className="mt-4"><div className="mb-1 text-xs text-white/80">{next.points_cost - v.membership.points_balance} more for <b>{next.title}</b></div><div className="h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${Math.min(100, (v.membership.points_balance / next.points_cost) * 100)}%` }} /></div></div>}
            </div>
            <section className="rounded-2xl bg-card p-4 shadow-sm">
              <h2 className="mb-3 font-bold">Rewards</h2>
              <div className="space-y-2">{v.rewards.map((r) => { const ok = v.membership.points_balance >= r.points_cost; return (
                <div key={r.id} className={cn("flex items-center gap-3 rounded-xl border p-3", !ok && "opacity-60")}><Gift className="size-5 text-amber-600" /><div className="flex-1 font-medium">{r.title}</div><Badge variant={ok ? "success" : "outline"}>{r.points_cost} pts</Badge></div>
              ); })}</div>
              <p className="mt-3 text-xs text-muted-foreground">To redeem, tell the staff at the counter — you'll get a code on WhatsApp to confirm.</p>
            </section>
            <section className="rounded-2xl bg-card p-4 shadow-sm">
              <h2 className="mb-1 font-bold">Refer a friend</h2>
              <p className="text-sm text-muted-foreground">You both get bonus points on their first purchase.</p>
              <div className="my-3 rounded-xl bg-accent py-2 text-center font-mono text-2xl font-bold tracking-widest text-primary">{v.membership.referral_code}</div>
              <Button variant="outline" className="w-full" asChild><a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Join ${v.shop.name} rewards with my code ${v.membership.referral_code}: ${joinUrl(v.shop.slug)}?ref=${v.membership.referral_code}`)}`}><Share2 /> Share on WhatsApp</a></Button>
            </section>
            <section className="rounded-2xl bg-card p-4 shadow-sm">
              <h2 className="mb-3 font-bold">History</h2>
              <ul className="divide-y">{v.ledger.map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <Badge variant={LEDGER_BADGE[l.type]} className="w-16 justify-center capitalize">{l.type}</Badge>
                  <div className="flex-1"><div>{l.bill_amount_paise ? `Bill ${formatPaise(l.bill_amount_paise)}` : l.note}</div><div className="text-xs text-muted-foreground">{formatDate(l.created_at, true)}</div></div>
                  <div className={cn("font-bold tabular-nums", l.points < 0 ? "text-red-600" : "text-emerald-700")}>{l.points > 0 ? "+" : ""}{l.points}</div>
                </li>
              ))}</ul>
            </section>
            <section className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-sm">
              <BellRing className="size-5 text-primary" /><div className="flex-1 text-sm"><div className="font-semibold">Offers on WhatsApp</div><div className="text-xs text-muted-foreground">Points receipts and offers from this shop</div></div>
              <Switch checked={v.membership.whatsapp_opt_in && !v.membership.opted_out_at} onCheckedChange={(c) => opt.mutate({ id: v.membership.id, whatsapp_opt_in: c }, { onSuccess: () => toast.success(c ? "Subscribed to offers" : "You won't get offers from this shop"), onError: toastError })} />
            </section>
          </>}
        </>}
      </main>
    </div>
  );
}
