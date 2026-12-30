/**
 * Staff billing screen — POS-style.
 * Desktop/tablet: left = customer phone + action (Add points / Redeem / Enrol) with on-screen keypad,
 * right = live customer card + this-shift activity. Phone: same content stacked.
 * The customer lookup is shared across tabs, so staff can add points then redeem without re-typing.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2, Gift, LogOut, MessageCircle, ReceiptIndianRupee, UserPlus, LayoutDashboard, KeyRound, Sparkles,
  Delete, Clock, History, Phone, X, Store, Star, ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { lookupMember, redemptionApi, useEarn, useEnrol, useOutlets, useRewards, useRule, useShop } from "@/api/hooks";
import type { EarnResult, MemberRow, Outlet, Reward } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate, formatPaise, istToday, rupeesToPaise, uuid } from "@/lib/utils";
import { formatPhone, toE164 } from "@/lib/phone";
import { errMsg, isForbiddenError, isNotImplementedError, isSuspendedError, toastError } from "@/lib/errors";

type Tab = "earn" | "redeem" | "enrol";
type Field = "phone" | "amount";
interface Activity { id: string; kind: "earn" | "redeem" | "enrol"; name: string; detail: string; points: number; at: string }

// ------------------------------------------------------------------ shared pieces
function useMemberLookup(phone: string) {
  const e164 = toE164(phone);
  const q = useQuery({ queryKey: ["lookup", e164], queryFn: () => lookupMember(e164!), enabled: !!e164, staleTime: 5_000, retry: false });
  return { e164, member: q.data ?? null, error: q.error, loading: q.isFetching, refetch: q.refetch };
}

function Keypad({ onKey, className }: { onKey: (k: string) => void; className?: string }) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {keys.map((k) => (
        <button key={k} type="button" onClick={() => onKey(k)}
          className="h-14 rounded-xl border bg-card text-xl font-semibold shadow-xs transition active:scale-95 active:bg-accent hover:bg-muted">
          {k === "⌫" ? <Delete className="mx-auto size-5" /> : k}
        </button>
      ))}
    </div>
  );
}

function BigField({ prefix, value, placeholder, active, onFocus, onChange, inputMode, suffix, size = "lg", autoFocus, inputRef }: {
  prefix: string; value: string; placeholder: string; active: boolean; onFocus: () => void; onChange: (v: string) => void;
  inputMode: "tel" | "decimal"; suffix?: React.ReactNode; size?: "lg" | "xl"; autoFocus?: boolean; inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className={cn("flex items-center overflow-hidden rounded-2xl border-2 bg-card transition", active ? "border-primary ring-4 ring-primary/10" : "border-input")}>
      <span className="self-stretch border-r bg-muted/50 px-4 text-xl font-semibold text-muted-foreground grid place-items-center">{prefix}</span>
      <input ref={inputRef} autoFocus={autoFocus} value={value} onFocus={onFocus} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} placeholder={placeholder}
        className={cn("w-full bg-transparent px-4 font-bold tracking-wide outline-none placeholder:font-medium placeholder:text-muted-foreground/60", size === "xl" ? "h-20 text-4xl" : "h-16 text-2xl")} />
      {suffix}
    </div>
  );
}

const cleanPhone = (v: string) => v.replace(/[^\d]/g, "").slice(0, 10);
const cleanAmount = (v: string) => { const s = v.replace(/[^\d.]/g, ""); const [a, b] = s.split("."); return b === undefined ? a.slice(0, 7) : `${a.slice(0, 7)}.${b.slice(0, 2)}`; };

// ------------------------------------------------------------------ customer side panel
function CustomerCard({ member, e164, loading, error, rewards, onClear }: {
  member: MemberRow | null; e164: string | null; loading: boolean; error?: unknown; rewards: Reward[]; onClear: () => void;
}) {
  if (!e164) return (
    <div className="grid h-full min-h-48 place-items-center rounded-2xl border-2 border-dashed p-6 text-center text-muted-foreground">
      <div><Phone className="mx-auto mb-2 size-8 opacity-50" /><p className="font-medium">Enter the customer's mobile</p><p className="text-sm">Their balance and rewards show here</p></div>
    </div>
  );
  if (loading) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (error) return (
    <div className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-foreground">{formatPhone(e164)}</p>
        <button onClick={onClear} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
      <p className="mt-2">
        {isNotImplementedError(error)
          ? "Customer lookup is pending backend BE-025 — you can still add points or enrol below."
          : errMsg(error)}
      </p>
    </div>
  );
  if (!member) return (
    <div className="rounded-2xl border-2 border-dashed border-[var(--gold)]/60 bg-amber-50/50 p-5">
      <div className="flex items-start justify-between"><Sparkles className="size-7 text-[var(--gold)]" /><button onClick={onClear} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button></div>
      <p className="mt-3 text-lg font-bold">New customer</p>
      <p className="text-sm text-muted-foreground">{formatPhone(e164)} isn't a member yet. Adding points will enrol them with the welcome bonus.</p>
    </div>
  );
  const next = rewards.filter((r) => r.points_cost > member.points_balance).sort((a, b) => a.points_cost - b.points_cost)[0];
  const affordable = rewards.filter((r) => r.points_cost <= member.points_balance).length;
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="bg-gradient-to-br from-[oklch(0.33_0.08_160)] to-[oklch(0.47_0.11_158)] p-5 text-white">
        <div className="flex items-start gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-full bg-white/15 text-xl font-bold">{(member.customer.name ?? "?")[0]}</div>
          <div className="min-w-0 flex-1"><div className="truncate text-lg font-bold">{member.customer.name ?? "Member"}</div><div className="text-sm text-white/75">{formatPhone(member.customer.phone_e164)}</div></div>
          <button onClick={onClear} className="text-white/70 hover:text-white" aria-label="Clear customer"><X className="size-4" /></button>
        </div>
        <div className="mt-5 flex items-end justify-between">
          <div><div className="text-4xl font-extrabold tabular-nums">{member.points_balance}</div><div className="text-xs text-white/75">points balance</div></div>
          {affordable > 0 && <Badge className="bg-[var(--gold)] text-black"><Gift className="size-3" />{affordable} reward{affordable > 1 ? "s" : ""} ready</Badge>}
        </div>
        {next && <div className="mt-3"><div className="mb-1 text-xs text-white/75">{next.points_cost - member.points_balance} pts to {next.title}</div><div className="h-1.5 rounded-full bg-white/20"><div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${Math.min(100, (member.points_balance / next.points_cost) * 100)}%` }} /></div></div>}
      </div>
      <dl className="grid grid-cols-3 divide-x text-center">
        <div className="p-3"><dt className="text-[11px] text-muted-foreground">Visits</dt><dd className="font-bold tabular-nums">{member.visits}</dd></div>
        <div className="p-3"><dt className="text-[11px] text-muted-foreground">Spent</dt><dd className="font-bold tabular-nums">{formatPaise(member.total_spent_paise)}</dd></div>
        <div className="p-3"><dt className="text-[11px] text-muted-foreground">Last visit</dt><dd className="text-sm font-bold">{member.last_visit_at ? formatDate(member.last_visit_at).replace(/ \d{4}$/, "") : "—"}</dd></div>
      </dl>
      {member.opted_out_at ? <p className="border-t px-4 py-2 text-xs text-muted-foreground">Replied STOP — no WhatsApp receipts will be sent.</p>
        : !member.whatsapp_opt_in && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Gets receipts, not offers — ask them to scan the QR to opt in.</p>}
    </div>
  );
}

function ActivityList({ items }: { items: Activity[] }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold"><History className="size-4 text-primary" /> This shift</h3>
      {items.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Transactions you complete appear here.</p> : (
        <ul className="divide-y">
          {items.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", a.kind === "earn" ? "bg-emerald-100 text-emerald-700" : a.kind === "redeem" ? "bg-amber-100 text-amber-700" : "bg-sky-100 text-sky-700")}>
                {a.kind === "earn" ? <ReceiptIndianRupee className="size-4" /> : a.kind === "redeem" ? <Gift className="size-4" /> : <UserPlus className="size-4" />}
              </span>
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{a.name}</div><div className="truncate text-xs text-muted-foreground">{a.detail} · {new Date(a.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</div></div>
              {a.points !== 0 && <span className={cn("font-bold tabular-nums", a.points < 0 ? "text-amber-700" : "text-emerald-700")}>{a.points > 0 ? "+" : ""}{a.points}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SuccessView({ tone, icon, big, title, chips, action, onDone }: { tone: "green" | "gold"; icon: React.ReactNode; big?: string; title: React.ReactNode; chips?: React.ReactNode; action: string; onDone: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Enter") onDone(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onDone]);
  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <div className={cn("grid size-20 place-items-center rounded-full", tone === "green" ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600")}>{icon}</div>
      {big && <div className="text-6xl font-extrabold tabular-nums text-primary">{big}</div>}
      <div className="text-lg">{title}</div>
      {chips && <div className="flex flex-wrap justify-center gap-2">{chips}</div>}
      <Button size="xl" onClick={onDone} className="mt-2 w-full max-w-sm">{action} <kbd className="ml-1 rounded bg-white/20 px-1.5 text-xs font-medium">Enter</kbd></Button>
    </div>
  );
}

// ------------------------------------------------------------------ EARN
function EarnPanel({ phone, setPhone, e164, member, lookupError, outlets, userOutletId, focus, setFocus, onDone, log }: {
  phone: string; setPhone: (v: string) => void; e164: string | null; member: MemberRow | null; lookupError?: unknown;
  outlets?: Outlet[]; userOutletId?: string | null;
  focus: Field; setFocus: (f: Field) => void; onDone: () => void; log: (a: Activity) => void;
}) {
  const { data: rule } = useRule(); const earn = useEarn();
  const [amount, setAmount] = useState(""); const [billNo, setBillNo] = useState(""); const [name, setName] = useState("");
  const [selectedOutletId, setSelectedOutletId] = useState<string>("");
  const [done, setDone] = useState<EarnResult | null>(null);
  const idemKey = useRef(uuid()); // one key per bill: retries reuse it, next bill gets a fresh one
  const prevE164 = useRef<string | null>(e164);
  const amountRef = useRef<HTMLInputElement>(null);
  const paise = rupeesToPaise(amount);
  const points = rule && paise > 0 ? Math.floor((paise * rule.points_per_100_rupees) / 10000) : 0;
  const belowMin = !!rule && paise > 0 && paise < rule.min_bill_paise;
  const aboveMax = !!rule && paise > rule.max_bill_paise;
  const billTooSmall = !!rule && paise > 0 && !belowMin && !aboveMax && points <= 0;

  // jump to amount once a full 10-digit number is typed
  useEffect(() => { if (cleanPhone(phone).length === 10 && focus === "phone") { setFocus("amount"); amountRef.current?.focus(); } }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rotate idempotency key & clear customer name when changing customer phone
  useEffect(() => {
    if (prevE164.current !== e164) {
      prevE164.current = e164;
      idemKey.current = uuid();
      setName("");
      earn.reset();
    }
  }, [e164]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = (k: string) => {
    if (focus === "phone") setPhone(k === "⌫" ? phone.slice(0, -1) : k === "." ? phone : cleanPhone(phone + k));
    else setAmount(k === "⌫" ? amount.slice(0, -1) : cleanAmount(amount + k));
  };
  const reset = () => { setAmount(""); setBillNo(""); setName(""); setDone(null); idemKey.current = uuid(); earn.reset(); onDone(); };
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!e164) return toast.error("Enter a valid 10-digit mobile number");
    if (!(paise > 0)) return toast.error("Enter the bill amount");
    if (belowMin || aboveMax || billTooSmall) return;
    earn.mutate(
      {
        input: {
          phone_e164: e164,
          bill_amount_paise: paise,
          bill_no: billNo.trim() || undefined,
          name: name.trim() || undefined,
          ...(!userOutletId && selectedOutletId ? { outlet_id: selectedOutletId } : {}),
        },
        idempotencyKey: idemKey.current,
      },
      {
        onSuccess: (r) => {
          setDone(r);
          if (r.duplicate) toast.info("Already recorded — no double credit (idempotent retry)");
          else log({ id: r.ledger.id, kind: "earn", name: r.membership.customer.name ?? formatPhone(r.membership.customer.phone_e164), detail: `Bill ${formatPaise(paise)}`, points: r.ledger.points, at: r.ledger.created_at });
        },
        onError: toastError,
      },
    );
  };

  if (done) return (
    <SuccessView tone="green" icon={<CheckCircle2 className="size-11" />} big={`+${done.ledger.points}`} action="Next customer" onDone={reset}
      title={<>points to <b>{done.membership.customer.name ?? formatPhone(done.membership.customer.phone_e164)}</b></>}
      chips={<>
        <Badge variant="secondary" className="text-sm">New balance: {done.membership.points_balance}</Badge>
        {done.enrolled && <Badge variant="warning" className="text-sm">Enrolled + welcome bonus</Badge>}
        {done.message_id ? <Badge variant="success" className="text-sm"><MessageCircle className="size-3.5" /> WhatsApp sent</Badge> : <Badge variant="outline" className="text-sm">No message (opted out)</Badge>}
      </>} />
  );

  const showNameField = !!e164 && (!member || isNotImplementedError(lookupError));

  return (
    <form onSubmit={submit} className="grid gap-5 md:grid-cols-[1fr_220px]">
      <div className="space-y-4">
        <BigField prefix="₹" value={amount} placeholder="Bill amount" size="xl" inputMode="decimal" active={focus === "amount"} inputRef={amountRef}
          onFocus={() => setFocus("amount")} onChange={(v) => setAmount(cleanAmount(v))}
          suffix={<div className={cn("min-w-24 border-l px-4 text-right", (belowMin || aboveMax || billTooSmall) && "text-destructive")}><div className="text-3xl font-extrabold tabular-nums text-primary">{belowMin || aboveMax ? 0 : points}</div><div className="text-[11px] text-muted-foreground">points</div></div>} />
        <div className="flex flex-wrap gap-2">
          {[100, 250, 500, 1000].map((v) => <button type="button" key={v} onClick={() => { setAmount(String(v)); setFocus("amount"); }} className="rounded-full border bg-card px-3 py-1.5 text-sm font-semibold hover:border-primary hover:bg-accent">₹{v}</button>)}
        </div>
        {belowMin && <p className="text-sm font-medium text-destructive">Minimum bill for points is {formatPaise(rule!.min_bill_paise)}</p>}
        {aboveMax && <p className="text-sm font-medium text-destructive">Max bill for points is {formatPaise(rule!.max_bill_paise)}</p>}
        {billTooSmall && <p className="text-sm font-medium text-destructive">This bill is too small to earn points</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input value={billNo} maxLength={40} onChange={(e) => setBillNo(e.target.value)} placeholder="Bill no. (optional)" className="h-12 text-base" />
          {showNameField && <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New customer's name" className="h-12 text-base" />}
        </div>
        {!userOutletId && outlets && outlets.length > 0 && (
          <NativeSelect value={selectedOutletId} onChange={(e) => setSelectedOutletId(e.target.value)} aria-label="Outlet" className="h-11">
            <option value="">All outlets (no specific branch)</option>
            {outlets.map((o) => <option key={o.id} value={o.id}>Outlet: {o.name}</option>)}
          </NativeSelect>
        )}
        {rule && <p className="text-xs text-muted-foreground">{rule.points_per_100_rupees} pts per ₹100 · min {formatPaise(rule.min_bill_paise)} · max {formatPaise(rule.max_bill_paise)} · duplicate bills blocked</p>}
        {earn.isError && <p className="text-sm font-medium text-destructive">{errMsg(earn.error)}</p>}
        <Button size="xl" className="w-full" disabled={earn.isPending || !e164 || !(paise > 0) || belowMin || aboveMax || billTooSmall}>
          <ReceiptIndianRupee className="!size-5" /> {earn.isPending ? "Adding…" : points ? `Add ${points} points` : "Add points"}
        </Button>
      </div>
      <Keypad onKey={key} className="hidden content-start md:grid" />
    </form>
  );
}

// ------------------------------------------------------------------ REDEEM
function RedeemPanel({ member, e164, loading, error, onDone, log }: {
  member: MemberRow | null; e164: string | null; loading: boolean; error?: unknown; onDone: () => void; log: (a: Activity) => void;
}) {
  const { data: rewards } = useRewards();
  const [pending, setPending] = useState<{ otp_id: string; reward: Reward; sent_to: string; dev_code?: string } | null>(null);
  const [code, setCode] = useState(""); const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{ reward: Reward; balance: number } | null>(null);
  const active = useMemo(() => (rewards ?? []).filter((r) => r.active).sort((a, b) => a.points_cost - b.points_cost), [rewards]);

  const start = async (r: Reward) => {
    if (!member) return; setBusy(true);
    try { const res = await redemptionApi.start(member.id, r.id); setPending({ ...res, reward: r }); setCode(""); toast.success("OTP sent to the customer's WhatsApp"); }
    catch (e) { toast.error(isNotImplementedError(e) ? "Reward redemption (BE-028) is not yet built on the server." : errMsg(e)); } finally { setBusy(false); }
  };
  const verify = async () => {
    if (!pending || code.length !== 6) return; setBusy(true);
    try {
      const res = await redemptionApi.verify(pending.otp_id, code);
      setSuccess({ reward: pending.reward, balance: res.membership.points_balance });
      log({ id: uuid(), kind: "redeem", name: res.membership.customer.name ?? "Member", detail: pending.reward.title, points: -pending.reward.points_cost, at: new Date().toISOString() });
      setPending(null);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (success) return (
    <SuccessView tone="gold" icon={<Gift className="size-10" />} action="Done" onDone={() => { setSuccess(null); onDone(); }}
      title={<><div className="text-2xl font-bold">Hand over: {success.reward.title}</div><p className="mt-1 text-muted-foreground">OTP verified · {success.reward.points_cost} pts deducted · balance {success.balance}</p></>} />
  );

  if (pending) return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent"><KeyRound className="size-8 text-primary" /></div>
      <p className="text-lg">Ask the customer for the 6-digit code sent to <b>{formatPhone(pending.sent_to)}</b> on WhatsApp</p>
      <div className="relative mx-auto w-fit" onClick={() => document.getElementById("otp-input")?.focus()}>
        <input id="otp-input" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && verify()}
          inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" className="absolute inset-0 opacity-0" aria-label="OTP" />
        <div className="flex gap-2">{Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={cn("grid h-16 w-12 place-items-center rounded-xl border-2 bg-card font-mono text-3xl font-bold", i === code.length ? "border-primary ring-4 ring-primary/10" : "border-input")}>{code[i] ?? ""}</div>
        ))}</div>
      </div>
      {pending.dev_code && <p className="text-xs text-muted-foreground">Dev: code is in the Dev inbox ({pending.dev_code})</p>}
      <div className="flex justify-center gap-2">
        <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
        <Button size="lg" disabled={code.length !== 6 || busy} onClick={verify}>{busy ? "Checking…" : `Redeem ${pending.reward.title}`}</Button>
      </div>
    </div>
  );

  if (!e164) return <p className="py-10 text-center text-muted-foreground">Enter the customer's mobile number to see their rewards.</p>;
  if (loading) return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  if (isNotImplementedError(error)) return <p className="py-10 text-center text-muted-foreground">Customer lookup (BE-025) and redemption (BE-028) are pending on the backend.</p>;
  if (error) return <p className="py-10 text-center text-destructive">{errMsg(error)}</p>;
  if (!member) return <p className="py-10 text-center text-muted-foreground">Not a member yet — add points first.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {active.map((r) => {
        const ok = member.points_balance >= r.points_cost;
        return (
          <button key={r.id} disabled={!ok || busy} onClick={() => start(r)}
            className={cn("group flex flex-col gap-3 rounded-2xl border-2 p-4 text-left transition", ok ? "hover:-translate-y-0.5 hover:border-primary hover:shadow-md" : "cursor-not-allowed opacity-50")}>
            <div className="flex items-start justify-between"><div className="grid size-11 place-items-center rounded-xl bg-amber-100"><Gift className="size-6 text-amber-600" /></div><Badge variant={ok ? "success" : "outline"}>{r.points_cost} pts</Badge></div>
            <div><div className="font-semibold">{r.title}</div><div className="text-sm text-muted-foreground">{ok ? "Tap to send OTP" : `Needs ${r.points_cost - member.points_balance} more points`}</div></div>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ ENROL
function EnrolPanel({ e164, member, onDone, log }: { e164: string | null; member: MemberRow | null; onDone: () => void; log: (a: Activity) => void }) {
  const enrol = useEnrol();
  const [name, setName] = useState(""); const [bday, setBday] = useState(""); const [formErr, setFormErr] = useState<string | null>(null);
  const today = istToday();
  return (
    <form className="mx-auto max-w-lg space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (!e164) { setFormErr("Enter a valid mobile number above"); return toast.error("Enter a valid mobile number above"); }
      const trimmedName = name.trim();
      if (!trimmedName) { setFormErr("Enter the customer's name"); return toast.error("Enter the customer's name"); }
      if (bday && (!/^\d{4}-\d{2}-\d{2}$/.test(bday) || bday > today)) {
        setFormErr("Enter a valid birth date"); return toast.error("Enter a valid birth date");
      }
      setFormErr(null);
      enrol.mutate({ phone_e164: e164, name: trimmedName, birthday: bday || undefined }, {
        onSuccess: (m) => {
          toast.success(`${m.customer.name} enrolled with ${m.points_balance} welcome points`);
          log({ id: m.id, kind: "enrol", name: m.customer.name ?? "New member", detail: "Enrolled", points: m.points_balance, at: new Date().toISOString() });
          setName(""); setBday(""); onDone();
        },
        onError: (err) => { setFormErr(errMsg(err)); toastError(err); },
      });
    }}>
      {member && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Already a member: <b>{member.customer.name}</b> · {member.points_balance} pts</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">Name<Input value={name} onChange={(e) => { setName(e.target.value); if (formErr) setFormErr(null); }} className="h-12 text-base" /></label>
        <label className="grid gap-1.5 text-sm font-medium">Birthday <span className="sr-only">optional</span><Input type="date" max={today} value={bday} onChange={(e) => { setBday(e.target.value); if (formErr) setFormErr(null); }} className="h-12" /></label>
      </div>
      {formErr && <p className="text-sm font-medium text-destructive">{formErr}</p>}
      <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        They'll get points receipts on WhatsApp. For <b className="text-foreground">offers</b>, the customer must opt in themselves — point them to the QR standee.
      </p>
      <Button size="xl" className="w-full" disabled={enrol.isPending || !!member || !e164}><UserPlus className="!size-5" /> Enrol customer</Button>
    </form>
  );
}

// ------------------------------------------------------------------ SCREEN
function useIsDesktop() {
  const q = "(min-width: 1024px)";
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const h = () => setM(mq.matches); mq.addEventListener("change", h); return () => mq.removeEventListener("change", h); }, []);
  return m;
}

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return now;
}

const TABS: { id: Tab; label: string; icon: typeof Gift; key: string }[] = [
  { id: "earn", label: "Add points", icon: ReceiptIndianRupee, key: "F1" },
  { id: "redeem", label: "Redeem", icon: Gift, key: "F2" },
  { id: "enrol", label: "Enrol", icon: UserPlus, key: "F3" },
];

export default function StaffScreen() {
  const { user, signOut } = useAuth(); const { data: shop, error: shopError } = useShop(); const { data: outlets } = useOutlets(); const { data: rewards } = useRewards();
  const outlet = outlets?.find((o) => o.id === user?.outlet_id);
  const [tab, setTab] = useState<Tab>("earn");
  const [phone, setPhone] = useState(""); const [focus, setFocus] = useState<Field>("phone");
  const [activity, setActivity] = useState<Activity[]>([]);
  const phoneRef = useRef<HTMLInputElement>(null);
  const { e164, member, error: lookupError, loading, refetch } = useMemberLookup(phone);
  const now = useClock();
  const desktop = useIsDesktop();
  const shiftBills = activity.filter((a) => a.kind === "earn").length;
  const shiftPoints = activity.filter((a) => a.kind === "earn").reduce((s, a) => s + a.points, 0);
  const suspended = isSuspendedError(shopError) || shop?.status === "suspended";
  const noShop = isForbiddenError(shopError);

  useEffect(() => { document.title = "Billing · LoyalLoop"; }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { const t = TABS.find((x) => x.key === e.key); if (t) { e.preventDefault(); setTab(t.id); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  const log = (a: Activity) => { setActivity((xs) => [a, ...xs]); refetch(); };
  const clear = () => { setPhone(""); setFocus("phone"); setTimeout(() => phoneRef.current?.focus(), 0); };

  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="sticky top-0 z-20 border-b bg-[oklch(0.25_0.05_160)] text-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <Logo light />
          <div className="ml-2 hidden items-center gap-2 border-l border-white/15 pl-4 sm:flex">
            <Store className="size-4 text-white/60" />
            <div className="leading-tight"><div className="text-sm font-semibold">{shop?.name}</div><div className="text-xs text-white/65">{outlet?.name ?? "All outlets"} · {user?.name}</div></div>
          </div>
          <div className="ml-auto hidden items-center gap-4 text-sm md:flex">
            <span className="flex items-center gap-1.5 text-white/75"><Clock className="size-4" />{now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
            <span className="rounded-full bg-white/10 px-3 py-1"><b className="tabular-nums">{shiftBills}</b> bill{shiftBills === 1 ? "" : "s"} · <b className="tabular-nums">{shiftPoints}</b> pts</span>
          </div>
          <div className="ml-auto flex gap-1 md:ml-2">
            {user?.role === "owner" && <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" asChild><Link to="/app" aria-label="Dashboard"><LayoutDashboard /><span className="hidden sm:inline">Dashboard</span></Link></Button>}
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" aria-label="Sign out" onClick={signOut}><LogOut /><span className="hidden sm:inline">Sign out</span></Button>
          </div>
        </div>
      </header>

      {suspended || noShop ? (
        <main className="mx-auto max-w-md p-6 pt-16 text-center">
          <div className="rounded-2xl border border-destructive/30 bg-card p-6 shadow-sm">
            <ShieldAlert className="mx-auto mb-3 size-10 text-destructive" />
            <h2 className="text-lg font-bold">{suspended ? "Shop suspended" : "Shop access unavailable"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {shopError ? errMsg(shopError) : "This shop is suspended. Contact support to reactivate."}
            </p>
            <Button className="mt-4" variant="outline" onClick={signOut}><LogOut /> Sign out</Button>
          </div>
        </main>
      ) : (
        <main className="mx-auto grid max-w-7xl gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:p-6">
          <section className="space-y-4">
            <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer mobile</label>
              <BigField prefix="+91" value={phone} placeholder="Customer mobile" inputMode="tel" autoFocus inputRef={phoneRef} active={focus === "phone"}
                onFocus={() => setFocus("phone")} onChange={(v) => setPhone(cleanPhone(v))}
                suffix={phone && <button type="button" onClick={clear} className="px-4 text-muted-foreground hover:text-foreground" aria-label="Clear"><X className="size-5" /></button>} />
              {!desktop && <div className="mt-3"><CustomerCard member={member} e164={e164} loading={loading} error={lookupError} rewards={rewards ?? []} onClear={clear} /></div>}
            </div>

            <div className="rounded-2xl border bg-card shadow-sm">
              <div role="tablist" className="grid grid-cols-3 border-b">
                {TABS.map(({ id, label, icon: Icon, key }) => (
                  <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={cn("relative flex items-center justify-center gap-2 py-4 text-sm font-semibold transition sm:text-base", tab === id ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                    <Icon className="size-5" /> {label}
                    <kbd className="hidden rounded border px-1 text-[10px] font-medium text-muted-foreground xl:inline">{key}</kbd>
                    {tab === id && <span className="absolute inset-x-6 -bottom-px h-0.5 rounded-full bg-primary" />}
                  </button>
                ))}
              </div>
              <div className="p-4 sm:p-6">
                {tab === "earn" && <EarnPanel phone={phone} setPhone={setPhone} e164={e164} member={member} lookupError={lookupError} outlets={outlets} userOutletId={user?.outlet_id} focus={focus} setFocus={setFocus} onDone={clear} log={log} />}
                {tab === "redeem" && <RedeemPanel member={member} e164={e164} loading={loading} error={lookupError} onDone={clear} log={log} />}
                {tab === "enrol" && <EnrolPanel e164={e164} member={member} onDone={clear} log={log} />}
              </div>
            </div>
            <p className="text-center text-xs text-muted-foreground">Tip: try <b>98765 43210</b> (Aarav, existing member) · <Star className="inline size-3" /> F1/F2/F3 switch tabs</p>
          </section>

          {desktop ? (
            <aside className="sticky top-20 space-y-4 self-start">
              <CustomerCard member={member} e164={e164} loading={loading} error={lookupError} rewards={rewards ?? []} onClear={clear} />
              <ActivityList items={activity} />
            </aside>
          ) : <ActivityList items={activity} />}
        </main>
      )}
    </div>
  );
}
