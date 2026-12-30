import { Link } from "react-router";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/layout/Brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Actor = "Owner" | "Staff" | "Customer" | "System" | "Admin";
const ACTOR_STYLE: Record<Actor, string> = {
  Owner: "bg-emerald-100 text-emerald-800",
  Staff: "bg-amber-100 text-amber-800",
  Customer: "bg-sky-100 text-sky-800",
  System: "bg-violet-100 text-violet-800",
  Admin: "bg-rose-100 text-rose-800",
};

const STAGES: { stage: string; steps: { actor: Actor; title: string; body: string; rules?: string[]; to?: string; login?: string }[] }[] = [
  {
    stage: "1 · Onboard (target: first points in < 10 min)",
    steps: [
      { actor: "Owner", title: "Sign up & create shop", body: "Account → shop details (GSTIN, state) → first outlet. 14-day trial starts on Basic.", to: "/signup", rules: ["Google sign-in or email + argon2 password", "JWT access + refresh in httpOnly cookie"] },
      { actor: "Owner", title: "Set loyalty rules", body: "Points per ₹100, minimum bill, expiry, welcome / referral / birthday bonus, fraud limits.", to: "/app/loyalty", login: "owner", rules: ["Every change written to AuditLog"] },
      { actor: "Owner", title: "Build rewards catalogue", body: "Rewards with a point cost; toggle active/inactive.", to: "/app/loyalty", login: "owner" },
      { actor: "Owner", title: "Invite staff & add outlets", body: "Staff get an email invite (Nodemailer) and log in to the billing screen for their outlet.", to: "/app/team", login: "owner", rules: ["Extra outlets need Multi-outlet plan"] },
      { actor: "Owner", title: "Print QR standee", body: "Counter standee PDF (Puppeteer in worker) with the shop's join link.", to: "/app/qr", login: "owner" },
      { actor: "Owner", title: "Top up message wallet", body: "Razorpay Checkout (test mode) → signed webhook credits the prepaid wallet.", to: "/app/wallet", login: "owner", rules: ["Webhook verified + idempotent", "All money in integer paise"] },
    ],
  },
  {
    stage: "2 · Daily loop at the counter",
    steps: [
      { actor: "Customer", title: "Self-enrol via QR", body: "Scan → phone + name + consent tick → welcome bonus + WhatsApp welcome. Optional referral code.", to: "/c/brew-and-bake/join", rules: ["Consent recorded on Membership", "Customer is global; membership is per shop"] },
      { actor: "Staff", title: "Add points at billing", body: "Phone + bill amount → points calculated from rule → WhatsApp confirmation with new balance. Unknown phone auto-enrols.", to: "/staff", login: "staff", rules: ["Idempotency-Key per bill: retries never double-credit", "PointsLedger row + balance update in one DB transaction with row lock", "Min/max bill, duplicate bill no., staff daily limit"] },
      { actor: "System", title: "Referral bonus", body: "On the referred customer's first purchase, both members get the referral bonus.", rules: ["Ledger type = referral"] },
      { actor: "Customer", title: "Check points (OTP login)", body: "Phone → WhatsApp OTP → points across all shops, history, rewards, referral code, opt-out toggle.", to: "/me/login" },
      { actor: "Staff", title: "Redeem with OTP", body: "Pick member + reward → OTP sent to customer's WhatsApp → staff enters code → points deducted.", to: "/staff", login: "staff", rules: ["No redemption without customer OTP (prevents misuse)", "OTP in Redis, 5 min TTL, 5 attempts"] },
    ],
  },
  {
    stage: "3 · Bring customers back",
    steps: [
      { actor: "Owner", title: "Pick a ready-made segment", body: "Not visited in 30 days, birthday this week, top 20%, new this month, points expiring.", to: "/app/campaigns", login: "owner" },
      { actor: "Owner", title: "Write the offer (AI optional)", body: "Approved WhatsApp template + offer text. AI writer drafts suggestions; owner edits and approves.", to: "/app/campaigns", login: "owner", rules: ["AI behind feature flag + monthly cap", "Product works fully with AI off"] },
      { actor: "System", title: "Send safely", body: "Estimate cost → hold wallet → send via BullMQ → debit actual → release remainder. Results tracked per campaign.", rules: ["Opted-in only; STOP opts out immediately", "Max 2 campaigns / customer / shop / week", "Quiet hours 9 PM – 9 AM → auto-scheduled", "Blocked if wallet < estimated cost"] },
      { actor: "Customer", title: "Reply STOP", body: "Inbound webhook flips opt-in off; customer excluded from every future campaign.", to: "/dev/inbox" },
      { actor: "Owner", title: "Measure", body: "Dashboard: members, repeat rate, points issued/redeemed, campaign results, CSV export.", to: "/app", login: "owner" },
    ],
  },
  {
    stage: "4 · Billing, jobs & platform",
    steps: [
      { actor: "Owner", title: "Choose plan", body: "Basic ₹299, Growth ₹599, Multi-outlet ₹799/outlet. Razorpay subscription, GST invoice PDF.", to: "/app/subscription", login: "owner" },
      { actor: "System", title: "Scheduled jobs", body: "Nightly points expiry, birthday bonuses, weekly owner summary email (BullMQ repeatable jobs).", to: "/dev/inbox" },
      { actor: "Admin", title: "Run the platform", body: "Shops list, suspend/activate, plans, message pricing (cost + margin), WhatsApp template approval status.", to: "/admin", login: "admin" },
    ],
  },
];

export default function Workflow() {
  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between p-4">
          <Link to="/"><Logo /></Link>
          <Button size="sm" variant="outline" asChild><Link to="/login">Demo logins</Link></Button>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-3xl font-extrabold tracking-tight">End-to-end workflow</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Every step below is live in this build. Open the <b>Dev inbox</b> (bottom-right) to see the WhatsApp messages and OTPs the
          ConsoleProvider would send.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {(Object.keys(ACTOR_STYLE) as Actor[]).map((a) => <span key={a} className={`rounded-full px-2.5 py-1 font-semibold ${ACTOR_STYLE[a]}`}>{a}</span>)}
        </div>

        <div className="mt-10 space-y-12">
          {STAGES.map((s) => (
            <section key={s.stage}>
              <h2 className="mb-4 text-lg font-bold">{s.stage}</h2>
              <ol className="relative space-y-3 border-l-2 border-primary/20 pl-6">
                {s.steps.map((st) => (
                  <li key={st.title} className="relative rounded-xl border bg-card p-4 shadow-sm">
                    <span className="absolute top-5 -left-[33px] size-4 rounded-full border-4 border-background bg-primary" />
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ACTOR_STYLE[st.actor]}`}>{st.actor}</span>
                          <h3 className="font-semibold">{st.title}</h3>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{st.body}</p>
                        {st.rules && (
                          <ul className="mt-2 flex flex-wrap gap-1.5">
                            {st.rules.map((r) => <li key={r}><Badge variant="outline" className="font-medium whitespace-normal"><CheckCircle2 className="size-3 shrink-0 text-primary" />{r}</Badge></li>)}
                          </ul>
                        )}
                      </div>
                      {st.to && (
                        <Button size="sm" variant="secondary" asChild>
                          <Link to={st.login ? `/login?as=${st.login}&next=${encodeURIComponent(st.to)}` : st.to}>Try it <ArrowRight /></Link>
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
