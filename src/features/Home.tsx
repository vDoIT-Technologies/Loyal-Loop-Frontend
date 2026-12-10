/**
 * Public landing page. Product-led: hero with a live-looking product preview, features, how it works,
 * pricing (from GET /plans), FAQ, closing CTA. No internal/demo navigation here.
 */
import { Link } from "react-router";
import {
  ArrowRight, Check, CheckCircle2, Gift, Megaphone, MessageCircle, QrCode, ReceiptIndianRupee, ShieldCheck, Store, BarChart3, ChevronDown,
} from "lucide-react";
import { usePlans } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/layout/Brand";
import { cn, formatPaise } from "@/lib/utils";

const NAV = [
  { href: "features", label: "Features" },
  { href: "how", label: "How it works" },
  { href: "pricing", label: "Pricing" },
  { href: "faq", label: "FAQ" },
];

const FEATURES = [
  { icon: ReceiptIndianRupee, title: "Points in under 10 seconds", body: "Staff type the customer's mobile number and the bill amount. Points are calculated from your rules — no cards, no app." },
  { icon: MessageCircle, title: "Receipts on WhatsApp", body: "Customers get their new balance on WhatsApp after every bill, so they always know how close they are to a reward." },
  { icon: QrCode, title: "QR self-enrolment", body: "Put a standee on the counter. Customers scan, enter their name and join with a welcome bonus in seconds." },
  { icon: ShieldCheck, title: "OTP-protected redemptions", body: "Rewards are only given after the customer confirms a one-time code. Fraud limits cap bill size and daily points per staff login." },
  { icon: Megaphone, title: "Campaigns that bring people back", body: "Send offers to ready-made groups like \"not visited in 30 days\" or \"birthday this week\" — only to customers who opted in." },
  { icon: BarChart3, title: "Know what's working", body: "Members, repeat rate, points issued and redeemed, and who came back after each campaign. Export to CSV anytime." },
];

const STEPS = [
  { n: "1", title: "Set your rules", body: "Points per ₹100, welcome and birthday bonuses, and a rewards menu. Takes about five minutes." },
  { n: "2", title: "Add points at billing", body: "Your staff log in on any phone, tablet or PC. Customers join by scanning your QR or at the counter." },
  { n: "3", title: "Bring customers back", body: "Pick a group, write an offer (or let AI draft it), and send. Track who returned and what they spent." },
];

const FAQ = [
  { q: "Do my customers need to install an app?", a: "No. Customers join by scanning a QR code and get their points on WhatsApp. They can check their balance anytime with a one-time code." },
  { q: "What does WhatsApp messaging cost?", a: "Messages are paid from a prepaid wallet you top up with Razorpay. Receipts cost a few paise each; campaign messages are priced separately and you see the cost before sending." },
  { q: "Can I use it across multiple branches?", a: "Yes. The Multi-outlet plan supports up to 10 outlets, each with its own staff logins, while customers share one points balance with your shop." },
  { q: "Is customer consent handled?", a: "Offers only go to customers who opted in. Anyone can reply STOP to opt out immediately, and nothing is sent between 9 PM and 9 AM." },
  { q: "Do I get GST invoices?", a: "Yes. Every subscription payment comes with a GST invoice you can download from your dashboard." },
];

/** In-page link that scrolls (works with both hash and browser routing). */
function Jump({ to, className, children }: { to: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={`#${to}`} className={className}
      onClick={(e) => { e.preventDefault(); document.getElementById(to)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
      {children}
    </a>
  );
}

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-primary/15 via-[var(--gold)]/10 to-transparent blur-2xl" />
      {/* billing card */}
      <div className="rounded-2xl border bg-card p-5 shadow-xl">
        <div className="flex items-center justify-between text-xs text-muted-foreground"><span className="font-semibold text-foreground">Add points</span><span>Indiranagar · Counter 1</span></div>
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-accent p-3">
          <div className="grid size-10 place-items-center rounded-full bg-primary font-bold text-white">P</div>
          <div className="flex-1"><div className="font-semibold">Priya Patel</div><div className="text-xs text-muted-foreground">+91 98450 •••21 · 9 visits</div></div>
          <div className="text-right"><div className="text-xl font-bold tabular-nums">248</div><div className="text-[11px] text-muted-foreground">points</div></div>
        </div>
        <div className="mt-3 flex items-center overflow-hidden rounded-xl border-2 border-primary">
          <span className="grid place-items-center self-stretch border-r bg-muted/60 px-3 text-lg font-semibold text-muted-foreground">₹</span>
          <span className="flex-1 px-3 py-3 text-2xl font-bold">640</span>
          <span className="border-l px-4 text-right"><span className="block text-xl font-extrabold text-primary">+32</span><span className="text-[10px] text-muted-foreground">points</span></span>
        </div>
        <div className="mt-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground"><ReceiptIndianRupee className="size-4" /> Add 32 points</div>
      </div>
      {/* whatsapp bubble */}
      <div className="relative -mt-6 ml-auto w-[85%] rounded-2xl bg-[#e5ddd5] p-3 shadow-xl sm:-mr-6 lg:-mr-10">
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-[#075e54]"><MessageCircle className="size-3.5" /> WhatsApp</div>
        <div className="rounded-lg rounded-tl-none bg-white p-2.5 text-sm shadow-sm">
          Hi Priya, you earned <b>32 points</b> at Brew & Bake Café! Balance: <b>280 pts</b>. Just 20 more for a free cappuccino ☕
          <div className="mt-1 text-right text-[10px] text-black/40">12:04 pm ✓✓</div>
        </div>
      </div>
      {/* reward chip */}
      <div className="absolute bottom-10 -left-3 hidden items-center gap-2 rounded-full border bg-card px-3 py-2 text-xs font-semibold shadow-lg sm:flex lg:-left-8">
        <span className="grid size-6 place-items-center rounded-full bg-amber-100"><Gift className="size-3.5 text-amber-600" /></span> Reward unlocked
      </div>
    </div>
  );
}

function Pricing() {
  const { data: plans } = usePlans();
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {(plans ?? []).map((p) => {
        const popular = p.code === "growth";
        return (
          <div key={p.code} className={cn("relative flex flex-col rounded-2xl border bg-card p-6 shadow-sm", popular && "border-primary shadow-lg ring-1 ring-primary/30 md:-translate-y-2")}>
            {popular && <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">Most popular</span>}
            <h3 className="text-lg font-bold">{p.name}</h3>
            <div className="mt-3"><span className="text-4xl font-extrabold tracking-tight">{formatPaise(p.price_paise)}</span><span className="text-sm text-muted-foreground"> /month{p.per === "outlet" ? " per outlet" : ""}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">+ 18% GST · 14-day free trial</p>
            <ul className="mt-6 flex-1 space-y-2.5 text-sm">
              {p.features.map((f) => <li key={f} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
            </ul>
            <Button className="mt-6 w-full" variant={popular ? "default" : "outline"} asChild><Link to="/signup">Start free trial</Link></Button>
          </div>
        );
      })}
      {!plans && Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-muted" />)}
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-dvh bg-background">
      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-transparent bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5">
          <Link to="/" aria-label="LoyalLoop home"><Logo /></Link>
          <nav className="hidden gap-6 text-sm font-medium text-muted-foreground md:flex">
            {NAV.map((n) => <Jump key={n.href} to={n.href} className="transition hover:text-foreground">{n.label}</Jump>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" asChild><Link to="/login">Sign in</Link></Button>
            <Button asChild><Link to="/signup">Start free trial</Link></Button>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,oklch(0.93_0.05_155),transparent_65%)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-14 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-20 lg:pb-28">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-semibold text-primary shadow-xs">
              <MessageCircle className="size-3.5" /> Loyalty on WhatsApp — no app to install
            </p>
            <h1 className="mt-5 text-4xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem]">
              Turn first-time buyers into <span className="text-primary">regulars</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              LoyalLoop replaces paper punch cards for cafés, salons, gyms and local stores. Add points with a phone number, send balances on
              WhatsApp, and win back customers with offers that actually get read.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" asChild><Link to="/signup">Start 14-day free trial <ArrowRight /></Link></Button>
              <Button size="lg" variant="outline" asChild><Jump to="how">See how it works</Jump></Button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {["No card required", "Set up in 10 minutes", "Cancel anytime"].map((t) => <li key={t} className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-primary" />{t}</li>)}
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      {/* built for */}
      <section className="border-y bg-muted/40">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 py-6 text-sm font-semibold text-muted-foreground">
          <span className="text-xs font-medium tracking-wide text-muted-foreground/80">Built for</span>
          {["Cafés", "Bakeries", "Salons", "Gyms", "Clothing stores", "Grocery stores"].map((x) => <span key={x} className="flex items-center gap-2"><Store className="size-4 text-primary/70" />{x}</span>)}
        </div>
      </section>

      {/* features */}
      <section id="features" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-5 py-20 lg:py-28">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Everything a local shop needs to keep customers coming back</h2>
            <p className="mt-3 text-lg text-muted-foreground">Simple at the counter, powerful in the back office.</p>
          </div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-card p-6 lg:p-8">
                <div className="grid size-11 place-items-center rounded-xl bg-accent text-primary"><Icon className="size-5" /></div>
                <h3 className="mt-5 font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="scroll-mt-20 bg-[oklch(0.27_0.06_162)] text-white">
        <div className="mx-auto max-w-6xl px-5 py-20 lg:py-24">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Live at your counter today</h2>
          <p className="mt-3 max-w-xl text-lg text-white/70">No hardware, no POS integration needed. If your staff have a phone, you're ready.</p>
          <ol className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="relative">
                <span className="grid size-10 place-items-center rounded-full bg-[var(--gold)] text-base font-extrabold text-[oklch(0.25_0.05_80)]">{s.n}</span>
                <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/70">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* pricing */}
      <section id="pricing" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-5 py-20 lg:py-28">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Simple monthly pricing</h2>
            <p className="mt-3 text-lg text-muted-foreground">Every plan starts with a 14-day free trial. WhatsApp messages are paid from a prepaid wallet.</p>
          </div>
          <div className="mt-14"><Pricing /></div>
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="scroll-mt-20 border-t bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.6fr] lg:py-24">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Questions, answered</h2>
            <p className="mt-3 text-muted-foreground">Still unsure? Start the free trial — it takes ten minutes to see your first points go out.</p>
          </div>
          <div className="divide-y rounded-2xl border bg-card">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {q}<ChevronDown className="size-5 shrink-0 text-muted-foreground transition group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* closing CTA */}
      <section className="px-5 py-20">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 rounded-3xl bg-gradient-to-br from-[oklch(0.33_0.08_160)] to-[oklch(0.47_0.11_158)] px-6 py-14 text-center text-white shadow-xl">
          <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Give your regulars a reason to come back this week</h2>
          <p className="max-w-xl text-white/80">Start free for 14 days. No card required.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" className="bg-white text-primary hover:bg-white/90" asChild><Link to="/signup">Start free trial <ArrowRight /></Link></Button>
            <Button size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" asChild><Link to="/login">Sign in</Link></Button>
          </div>
        </div>
      </section>

      {/* footer */}
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
          <div className="space-y-2"><Logo /><p>Loyalty & rewards for local shops in India.</p></div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2">
            {NAV.map((n) => <Jump key={n.href} to={n.href} className="hover:text-foreground">{n.label}</Jump>)}
            <Link to="/me/login" className="hover:text-foreground">Check my points</Link>
            <Link to="/login" className="hover:text-foreground">Sign in</Link>
          </nav>
          <p>© {new Date().getFullYear()} LoyalLoop</p>
        </div>
      </footer>
    </div>
  );
}
