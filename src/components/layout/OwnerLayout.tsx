import { Suspense, useState } from "react";
import { NavLink, Outlet, Link } from "react-router";
import {
  LayoutDashboard, Users, Megaphone, Gift, UserCog, Wallet, CreditCard, ScrollText, QrCode, Settings, ReceiptIndianRupee, LogOut, Menu, X, ShieldAlert, AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { useShop, useWallet } from "@/api/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Logo } from "./Brand";
import { errMsg, isForbiddenError, isSuspendedError } from "@/lib/errors";
import { cn, formatPaise } from "@/lib/utils";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/customers", label: "Customers", icon: Users },
  { to: "/app/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/app/loyalty", label: "Rules & Rewards", icon: Gift },
  { to: "/app/team", label: "Staff & Outlets", icon: UserCog },
  { to: "/app/qr", label: "QR Standee", icon: QrCode },
  { to: "/app/wallet", label: "Message Wallet", icon: Wallet },
  { to: "/app/subscription", label: "Subscription", icon: CreditCard },
  { to: "/app/activity", label: "Activity & Audit", icon: ScrollText },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

export default function OwnerLayout() {
  const { user, signOut } = useAuth();
  const { data: shop, error: shopError } = useShop();
  const [open, setOpen] = useState(false);
  const trialDays = shop?.status === "trial" ? Math.max(0, Math.ceil((+new Date(shop.trial_ends_at) - Date.now()) / 86_400_000)) : null;
  const suspended = isSuspendedError(shopError) || shop?.status === "suspended";
  const noShop = isForbiddenError(shopError);
  const { data: wallet } = useWallet(Boolean(shop && !suspended && !noShop && user?.role === "owner"));
  const displayBalance = wallet?.balance_paise ?? shop?.wallet_balance_paise;
  const lowBalance = wallet?.low_balance ?? (displayBalance !== undefined ? displayBalance < 10_000 : false);

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
          className={({ isActive }) => cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/75 transition hover:bg-white/10 hover:text-white", isActive && "bg-white/15 text-white")}>
          <Icon className="size-4" /> {label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[250px_1fr]">
      <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-[250px] flex-col gap-6 bg-[oklch(0.3_0.07_160)] p-4 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex items-center justify-between">
          <Logo light />
          <button className="text-white lg:hidden" onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
        <Button asChild className="bg-[var(--gold)] text-[oklch(0.25_0.05_80)] hover:bg-[var(--gold)]/90">
          <Link to="/staff"><ReceiptIndianRupee /> Open billing screen</Link>
        </Button>
        {nav}
        <div className="mt-auto rounded-lg bg-white/10 p-3 text-xs text-white/80">
          <div className="font-semibold text-white">{user?.name}</div>
          <div className="truncate">{user?.email}</div>
          <button onClick={signOut} className="mt-2 inline-flex items-center gap-1.5 text-white/90 hover:text-white"><LogOut className="size-3.5" /> Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur lg:px-8">
          <button className="lg:hidden" onClick={() => setOpen(true)}><Menu className="size-5" /></button>
          <div className="font-semibold">{shop?.name ?? "…"}</div>
          {shop && <Badge variant="secondary" className="capitalize">{shop.plan.replace("_", "-")}</Badge>}
          {trialDays !== null && <Badge variant="warning">Trial · {trialDays} days left</Badge>}
          {shop?.status === "past_due" && <Badge variant="destructive">Payment due</Badge>}
          {suspended && <Badge variant="destructive">Suspended</Badge>}
          <Link
            to="/app/wallet"
            aria-label={lowBalance ? "Message wallet balance low" : "Message wallet"}
            title={lowBalance ? "Low message wallet balance — top up" : "Message wallet"}
            className={cn(
              "ml-auto flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm font-semibold transition-colors",
              lowBalance && "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100",
            )}
          >
            {lowBalance ? (
              <AlertTriangle className="size-3.5 text-amber-700" aria-hidden="true" />
            ) : (
              <Wallet className="size-3.5 text-primary" aria-hidden="true" />
            )}
            <span className="tabular-nums">
              {displayBalance !== undefined ? formatPaise(displayBalance, { decimals: true }) : "—"}
            </span>
            {lowBalance && (
              <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                Low
              </Badge>
            )}
          </Link>
        </header>
        <main className="mx-auto max-w-6xl p-4 pb-24 lg:p-8">
          {suspended || noShop ? (
            <div className="mx-auto mt-12 max-w-md rounded-xl border border-destructive/30 bg-card p-6 text-center shadow-sm">
              <ShieldAlert className="mx-auto mb-3 size-10 text-destructive" />
              <h2 className="text-lg font-bold">{suspended ? "Shop suspended" : "Shop access unavailable"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {shopError ? errMsg(shopError) : "This shop is suspended. Contact support to reactivate."}
              </p>
              <Button className="mt-4" variant="outline" onClick={signOut}><LogOut /> Sign out</Button>
            </div>
          ) : (
            <>
              {shop?.status === "past_due" && (
                <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
                  <AlertTriangle className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span className="min-w-0 flex-1 basis-60">
                    Your trial or subscription has ended. Your data is safe, but campaigns stop 7 days after the end date.
                  </span>
                  <Button asChild size="sm"><Link to="/app/subscription">See plans</Link></Button>
                </div>
              )}
              <Suspense fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading…</div>}>
                <Outlet />
              </Suspense>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
