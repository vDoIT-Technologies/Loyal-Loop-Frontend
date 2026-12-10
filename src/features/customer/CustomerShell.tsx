/**
 * Layout for public customer pages (join, OTP login).
 * Mobile: single card on brand gradient (unchanged feel).
 * Web (lg+): split screen — brand story + live "loyalty card" on the left, form on the right.
 */
import type { ReactNode } from "react";
import { Link } from "react-router";
import { MessageCircle, ScanLine, Gift, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/layout/Brand";

const STEPS = [
  { icon: ScanLine, title: "Join in 20 seconds", body: "Scan the counter QR or open the link. Just your number and name." },
  { icon: MessageCircle, title: "Points on WhatsApp", body: "Every bill earns points. Your new balance arrives as a message." },
  { icon: Gift, title: "Redeem at the counter", body: "Pick a reward and confirm with a one-time code. No app needed." },
];

export function CustomerShell({ children, headline, sub, card }: { children: ReactNode; headline: ReactNode; sub: ReactNode; card?: { shop: string; points: number | string; caption: string } }) {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-[oklch(0.35_0.08_160)] to-[oklch(0.45_0.11_158)] lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:bg-none">
      {/* Brand side (web only) */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[oklch(0.27_0.06_162)] via-[oklch(0.36_0.09_160)] to-[oklch(0.48_0.12_156)] p-12 text-white lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -top-32 -right-32 size-[28rem] rounded-full bg-[var(--gold)]/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 size-[26rem] rounded-full bg-white/10 blur-3xl" />
        <Link to="/" className="relative w-fit"><Logo light className="text-lg" /></Link>

        <div className="relative my-auto max-w-xl py-10">
          <h1 className="text-4xl leading-[1.08] font-extrabold tracking-tight text-balance xl:text-5xl">{headline}</h1>
          <p className="mt-4 max-w-md text-lg text-white/80">{sub}</p>

          {card && (
            <div className="mt-10 w-full max-w-sm -rotate-2 rounded-3xl bg-white/10 p-6 shadow-2xl ring-1 ring-white/20 backdrop-blur transition hover:rotate-0">
              <div className="flex items-center justify-between text-sm text-white/75"><span className="font-semibold text-white">{card.shop}</span><span>Rewards card</span></div>
              <div className="mt-6 text-5xl font-extrabold tabular-nums">{card.points}<span className="ml-2 text-lg font-semibold text-white/70">pts</span></div>
              <div className="mt-1 text-sm text-white/70">{card.caption}</div>
              <div className="mt-5 flex gap-1.5">{Array.from({ length: 8 }).map((_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < 3 ? "bg-[var(--gold)]" : "bg-white/20"}`} />)}</div>
            </div>
          )}

          <ol className="mt-12 grid gap-5">
            {STEPS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15"><Icon className="size-5 text-[var(--gold)]" /></span>
                <div><div className="font-semibold">{title}</div><div className="text-sm text-white/70">{body}</div></div>
              </li>
            ))}
          </ol>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-white/60"><ShieldCheck className="size-4" /> Your number is only shared with the shop you join. Reply STOP anytime.</p>
      </aside>

      {/* Form side */}
      <main className="flex min-h-dvh flex-col p-4 lg:bg-muted/40 lg:p-12">
        <div className="mb-6 flex justify-center pt-6 lg:hidden"><Logo light /></div>
        <div className="mx-auto my-auto w-full max-w-sm lg:max-w-md">
          <div className="rounded-3xl bg-card p-6 shadow-2xl lg:p-8 lg:shadow-xl lg:ring-1 lg:ring-border">{children}</div>
          <p className="mt-4 text-center text-xs text-white/70 lg:text-muted-foreground">No app to install · Powered by LoyalLoop</p>
        </div>
      </main>
    </div>
  );
}
