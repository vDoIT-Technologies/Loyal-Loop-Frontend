import { Link } from "react-router";
import { ArrowRight, Store, ReceiptIndianRupee, Smartphone, ShieldCheck, Workflow as FlowIcon, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/layout/Brand";

const ROLES = [
  { icon: Store, title: "Shop owner", body: "Rules, rewards, staff, campaigns, wallet, reports.", to: "/login?as=owner", cta: "Owner dashboard" },
  { icon: ReceiptIndianRupee, title: "Staff / cashier", body: "Phone + bill amount → points in under 10 seconds.", to: "/login?as=staff", cta: "Billing screen" },
  { icon: Smartphone, title: "Customer", body: "Scan QR to join. See points, redeem, refer — no app.", to: "/c/brew-and-bake/join", cta: "Join via QR" },
  { icon: ShieldCheck, title: "Super admin", body: "Shops, plans, message pricing, templates, suspend.", to: "/login?as=admin", cta: "Admin panel" },
];

export default function Home() {
  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,oklch(0.93_0.05_155),transparent_60%)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between p-5">
        <Logo />
        <div className="flex gap-2">
          <Button variant="ghost" asChild><Link to="/login">Sign in</Link></Button>
          <Button asChild><Link to="/signup">Start 14-day trial</Link></Button>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-5 pt-10 pb-14 text-center">
        <p className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-semibold text-primary">
          <MessageCircle className="size-3.5" /> Points on WhatsApp · No app to install
        </p>
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight sm:text-6xl">
          Loyalty & rewards for <span className="text-primary">local shops</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
          Replace paper punch cards. Staff add points with just the customer's phone number, customers see their balance on WhatsApp,
          and you send offers that bring people back.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button size="lg" asChild><Link to="/workflow"><FlowIcon /> Walk through the full workflow</Link></Button>
          <Button size="lg" variant="outline" asChild><Link to="/signup">Set up a shop <ArrowRight /></Link></Button>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-5 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map(({ icon: Icon, title, body, to, cta }) => (
          <Link key={title} to={to} className="group rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-4 grid size-10 place-items-center rounded-xl bg-accent text-primary"><Icon className="size-5" /></div>
            <h3 className="font-bold">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            <p className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">{cta} <ArrowRight className="size-4 transition group-hover:translate-x-0.5" /></p>
          </Link>
        ))}
      </section>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">Basic ₹299 · Growth ₹599 · Multi-outlet ₹799/outlet per month · 14-day free trial</footer>
    </div>
  );
}
