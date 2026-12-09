/**
 * Staff billing screen (tablet / phone / PC). Goal from PDF: phone + amount → points in under 10 seconds.
 * Big touch targets, Enter-to-submit, auto-focus back on the phone field for the next customer.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Gift, LogOut, MessageCircle, ReceiptIndianRupee, UserPlus, LayoutDashboard, KeyRound, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { lookupMember, redemptionApi, useEarn, useEnrol, useOutlets, useRewards, useRule, useShop } from "@/api/hooks";
import type { EarnResult, MemberRow, Reward } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatPaise, rupeesToPaise, uuid } from "@/lib/utils";
import { formatPhone, toE164 } from "@/lib/phone";
import { errMsg, toastError } from "@/lib/errors";

function useMemberLookup(phone: string) {
  const e164 = toE164(phone);
  const q = useQuery({ queryKey: ["lookup", e164], queryFn: () => lookupMember(e164!), enabled: !!e164, staleTime: 5_000 });
  return { e164, member: q.data ?? null, loading: q.isFetching };
}

function PhoneInput({ value, onChange, inputRef }: { value: string; onChange: (v: string) => void; inputRef?: React.Ref<HTMLInputElement> }) {
  return (
    <div className="flex items-center overflow-hidden rounded-xl border-2 border-input bg-card focus-within:border-primary">
      <span className="border-r px-4 text-xl font-semibold text-muted-foreground">+91</span>
      <input ref={inputRef} autoFocus value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, "").slice(0, 11))}
        inputMode="tel" placeholder="Customer mobile" className="h-16 w-full bg-transparent px-4 text-2xl font-semibold tracking-wider outline-none" />
    </div>
  );
}

function MemberChip({ member, e164, loading }: { member: MemberRow | null; e164: string | null; loading: boolean }) {
  if (!e164) return <div className="h-14" />;
  if (loading) return <div className="h-14 animate-pulse rounded-xl bg-muted" />;
  return member ? (
    <div className="flex h-14 items-center gap-3 rounded-xl bg-accent px-4">
      <div className="grid size-9 place-items-center rounded-full bg-primary font-bold text-white">{(member.customer.name ?? "?")[0]}</div>
      <div className="flex-1"><div className="font-semibold">{member.customer.name ?? "Member"}</div><div className="text-xs text-muted-foreground">{member.visits} visits</div></div>
      <div className="text-right"><div className="text-xl font-bold tabular-nums">{member.points_balance}</div><div className="text-[11px] text-muted-foreground">points</div></div>
    </div>
  ) : (
    <div className="flex h-14 items-center gap-2 rounded-xl border border-dashed border-primary/40 px-4 text-sm"><Sparkles className="size-4 text-[var(--gold)]" /> New customer — will be enrolled with the welcome bonus</div>
  );
}

// ------------------------------------------------------------------ EARN
function EarnPanel() {
  const { data: rule } = useRule(); const earn = useEarn();
  const [phone, setPhone] = useState(""); const [amount, setAmount] = useState(""); const [billNo, setBillNo] = useState(""); const [name, setName] = useState("");
  const [done, setDone] = useState<EarnResult | null>(null);
  const idemKey = useRef(uuid()); // one key per bill: retries reuse it, next bill gets a fresh one
  const phoneRef = useRef<HTMLInputElement>(null);
  const { e164, member, loading } = useMemberLookup(phone);
  const paise = rupeesToPaise(amount);
  const points = rule && paise > 0 ? Math.floor((paise * rule.points_per_100_rupees) / 10000) : 0;
  const belowMin = rule && paise > 0 && paise < rule.min_bill_paise;

  const reset = () => { setPhone(""); setAmount(""); setBillNo(""); setName(""); setDone(null); idemKey.current = uuid(); setTimeout(() => phoneRef.current?.focus(), 0); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!e164) return toast.error("Enter a valid 10-digit mobile number");
    if (!(paise > 0)) return toast.error("Enter the bill amount");
    earn.mutate({ input: { phone_e164: e164, bill_amount_paise: paise, bill_no: billNo || undefined, name: name || undefined }, idempotencyKey: idemKey.current }, {
      onSuccess: (r) => { setDone(r); if (r.duplicate) toast.info("Already recorded — no double credit (idempotent retry)"); },
      onError: toastError,
    });
  };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <div className="grid size-20 place-items-center rounded-full bg-emerald-100"><CheckCircle2 className="size-11 text-emerald-600" /></div>
        <div className="text-5xl font-extrabold text-primary">+{done.ledger.points}</div>
        <div className="text-lg">points to <b>{done.membership.customer.name ?? formatPhone(done.membership.customer.phone_e164)}</b></div>
        <div className="flex flex-wrap justify-center gap-2">
          <Badge variant="secondary" className="text-sm">New balance: {done.membership.points_balance}</Badge>
          {done.enrolled && <Badge variant="warning" className="text-sm">Enrolled + welcome bonus</Badge>}
          {done.message_id ? <Badge variant="success" className="text-sm"><MessageCircle className="size-3.5" /> WhatsApp sent</Badge> : <Badge variant="outline" className="text-sm">No message (opted out)</Badge>}
        </div>
        <Button size="xl" autoFocus onClick={reset} className="mt-2 w-full max-w-sm">Next customer</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PhoneInput value={phone} onChange={setPhone} inputRef={phoneRef} />
      <MemberChip member={member} e164={e164} loading={loading} />
      {e164 && !member && !loading && <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name (optional)" className="h-12 text-base" />}
      <div className="flex items-center overflow-hidden rounded-xl border-2 border-input bg-card focus-within:border-primary">
        <span className="border-r px-4 text-2xl font-semibold text-muted-foreground">₹</span>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="Bill amount" className="h-16 w-full bg-transparent px-4 text-3xl font-bold outline-none" />
        <div className={cn("px-4 text-right", belowMin && "text-destructive")}>
          <div className="text-2xl font-extrabold tabular-nums text-primary">{belowMin ? 0 : points}</div><div className="text-[11px] text-muted-foreground">points</div>
        </div>
      </div>
      {belowMin && <p className="text-sm text-destructive">Minimum bill for points is {formatPaise(rule!.min_bill_paise)}</p>}
      <Input value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="Bill no. (optional — blocks duplicates)" className="h-11" />
      <Button size="xl" className="w-full" disabled={earn.isPending || !e164 || !(paise > 0) || !!belowMin}>
        <ReceiptIndianRupee className="!size-5" /> {earn.isPending ? "Adding…" : `Add ${points || ""} points`}
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ REDEEM
function RedeemPanel() {
  const { data: rewards } = useRewards();
  const [phone, setPhone] = useState("");
  const { e164, member, loading } = useMemberLookup(phone);
  const [pending, setPending] = useState<{ otp_id: string; reward: Reward; sent_to: string; dev_code?: string } | null>(null);
  const [code, setCode] = useState(""); const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{ reward: Reward; balance: number } | null>(null);
  const active = useMemo(() => rewards?.filter((r) => r.active) ?? [], [rewards]);

  const start = async (r: Reward) => {
    if (!member) return; setBusy(true);
    try { const res = await redemptionApi.start(member.id, r.id); setPending({ ...res, reward: r }); setCode(""); toast.success("OTP sent to the customer's WhatsApp"); }
    catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const verify = async () => {
    if (!pending) return; setBusy(true);
    try { const res = await redemptionApi.verify(pending.otp_id, code); setSuccess({ reward: pending.reward, balance: res.membership.points_balance }); setPending(null); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const reset = () => { setPhone(""); setPending(null); setSuccess(null); setCode(""); };

  if (success) return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-amber-100"><Gift className="size-10 text-amber-600" /></div>
      <div className="text-2xl font-bold">Give: {success.reward.title}</div>
      <p className="text-muted-foreground">OTP verified · {success.reward.points_cost} points deducted · balance {success.balance}</p>
      <Button size="xl" autoFocus onClick={reset} className="mt-2 w-full max-w-sm">Done</Button>
    </div>
  );

  if (pending) return (
    <div className="space-y-4 py-2 text-center">
      <KeyRound className="mx-auto size-10 text-primary" />
      <p className="text-lg">Ask the customer for the 6-digit code sent to<br /><b>{formatPhone(pending.sent_to)}</b> on WhatsApp</p>
      <input autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && code.length === 6 && verify()}
        inputMode="numeric" className="mx-auto block h-16 w-64 rounded-xl border-2 border-input bg-card text-center font-mono text-4xl tracking-[0.4em] outline-none focus:border-primary" placeholder="••••••" />
      {pending.dev_code && <p className="text-xs text-muted-foreground">Dev: code is in the Dev inbox ({pending.dev_code})</p>}
      <div className="flex justify-center gap-2">
        <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
        <Button size="lg" disabled={code.length !== 6 || busy} onClick={verify}>{busy ? "Checking…" : `Redeem ${pending.reward.title}`}</Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <PhoneInput value={phone} onChange={setPhone} />
      <MemberChip member={member} e164={e164} loading={loading} />
      {e164 && !loading && !member && <p className="text-sm text-muted-foreground">Not a member yet — add points first.</p>}
      {member && (
        <div className="grid gap-2 sm:grid-cols-2">
          {active.map((r) => {
            const ok = member.points_balance >= r.points_cost;
            return (
              <button key={r.id} disabled={!ok || busy} onClick={() => start(r)}
                className={cn("flex items-center gap-3 rounded-xl border-2 p-4 text-left transition", ok ? "hover:border-primary hover:bg-accent" : "cursor-not-allowed opacity-50")}>
                <Gift className="size-6 text-amber-600" />
                <div className="flex-1"><div className="font-semibold">{r.title}</div><div className="text-sm text-muted-foreground">{r.points_cost} pts{!ok && ` · needs ${r.points_cost - member.points_balance} more`}</div></div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ ENROL
function EnrolPanel() {
  const enrol = useEnrol();
  const [phone, setPhone] = useState(""); const [name, setName] = useState(""); const [bday, setBday] = useState(""); const [consent, setConsent] = useState(false);
  const { e164, member } = useMemberLookup(phone);
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (!e164) return toast.error("Enter a valid mobile number");
      if (!name.trim()) return toast.error("Enter the customer's name");
      enrol.mutate({ phone_e164: e164, name, birthday: bday || undefined, consent }, { onSuccess: (m) => { toast.success(`${m.customer.name} enrolled with ${m.points_balance} welcome points`); setPhone(""); setName(""); setBday(""); setConsent(false); }, onError: toastError });
    }}>
      <PhoneInput value={phone} onChange={setPhone} />
      {member && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Already a member: {member.customer.name} · {member.points_balance} pts</p>}
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="h-12 text-base" />
      <label className="grid gap-1 text-sm text-muted-foreground">Birthday (optional — for birthday bonus)<Input type="date" value={bday} onChange={(e) => setBday(e.target.value)} className="h-12" /></label>
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4" />Customer agrees to receive points updates and offers on WhatsApp. They can reply STOP anytime.</label>
      <Button size="xl" className="w-full" disabled={enrol.isPending || !!member}><UserPlus className="!size-5" /> Enrol customer</Button>
    </form>
  );
}

export default function StaffScreen() {
  const { user, signOut } = useAuth(); const { data: shop } = useShop(); const { data: outlets } = useOutlets();
  const outlet = outlets?.find((o) => o.id === user?.outlet_id);
  const [tab, setTab] = useState("earn");
  useEffect(() => { document.title = "Billing · LoyalLoop"; }, []);
  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="flex items-center gap-3 border-b bg-card px-4 py-3">
        <Logo />
        <div className="ml-2 hidden border-l pl-3 sm:block"><div className="text-sm font-semibold">{shop?.name}</div><div className="text-xs text-muted-foreground">{outlet?.name ?? "All outlets"} · {user?.name}</div></div>
        <div className="ml-auto flex gap-1">
          {user?.role === "owner" && <Button variant="ghost" size="sm" asChild><Link to="/app"><LayoutDashboard /> Dashboard</Link></Button>}
          <Button variant="ghost" size="sm" onClick={signOut}><LogOut /> Sign out</Button>
        </div>
      </header>
      <main className="mx-auto max-w-xl p-4 pt-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid h-12 w-full grid-cols-3">
            <TabsTrigger value="earn" className="h-10 text-base"><ReceiptIndianRupee className="size-4" /> Add points</TabsTrigger>
            <TabsTrigger value="redeem" className="h-10 text-base"><Gift className="size-4" /> Redeem</TabsTrigger>
            <TabsTrigger value="enrol" className="h-10 text-base"><UserPlus className="size-4" /> Enrol</TabsTrigger>
          </TabsList>
          <div className="mt-4 rounded-2xl border bg-card p-5 shadow-sm">
            <TabsContent value="earn" className="mt-0"><EarnPanel /></TabsContent>
            <TabsContent value="redeem" className="mt-0"><RedeemPanel /></TabsContent>
            <TabsContent value="enrol" className="mt-0"><EnrolPanel /></TabsContent>
          </div>
        </Tabs>
        <p className="mt-4 text-center text-xs text-muted-foreground">Tip: try <b>98765 43210</b> (Aarav, existing member)</p>
      </main>
    </div>
  );
}
