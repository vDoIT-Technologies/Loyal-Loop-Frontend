import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Gift, PartyPopper, Share2, Copy, ArrowLeft, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { joinOtp, joinShop, usePublicShop } from "@/api/hooks";
import { joinSchema, otpCodeSchema, type JoinForm } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Skeleton } from "@/components/ui/misc";
import { formatPhone, toE164 } from "@/lib/phone";
import { cn, istToday } from "@/lib/utils";
import { applyFieldErrors, errMsg } from "@/lib/errors";
import { joinUrl } from "@/features/owner/QrStandee";
import { CustomerShell } from "./CustomerShell";

export default function Join() {
  const { slug = "" } = useParams(); const [sp] = useSearchParams();
  const shop = usePublicShop(slug);
  const f = useForm<JoinForm>({ resolver: zodResolver(joinSchema), defaultValues: { phone: "", name: "", referral_code: sp.get("ref") ?? "", consent: false as unknown as true } });
  const [phoneErr, setPhoneErr] = useState<string>();
  const [pending, setPending] = useState<{ phone_e164: string; name: string; birthday?: string; referral_code?: string } | null>(null);
  const [otp, setOtp] = useState<{ id: string; dev?: string; to: string } | null>(null);
  const [code, setCode] = useState("");
  const [otpErr, setOtpErr] = useState<string>();
  const requestOtp = useMutation({
    mutationFn: (phone_e164: string) => joinOtp(slug, phone_e164),
    onSuccess: (r, phone_e164) => {
      setOtp({ id: r.otp_id, dev: r.dev_code, to: phone_e164 });
      setCode("");
      setOtpErr(undefined);
    },
    onError: (err) => {
      applyFieldErrors(err, f.setError, ["name", "birthday", "referral_code", "consent"]);
    },
  });
  const join = useMutation({
    mutationFn: (v: { otp_id: string; code: string }) => {
      if (!pending) throw new Error("Missing join details");
      return joinShop(slug, { ...pending, consent: true, otp_id: v.otp_id, code: v.code });
    },
    onError: (err) => {
      applyFieldErrors(err, f.setError, ["name", "birthday", "referral_code", "consent"]);
    },
  });
  const e = f.formState.errors;
  const s = shop.data;
  const today = istToday();
  const shareText = join.data && s ? `Join ${s.name} rewards with my code ${join.data.referral_code}: ${joinUrl(slug)}?ref=${join.data.referral_code}` : "";

  const copyShare = () => {
    if (!navigator.clipboard) {
      toast.error("Copy not supported in this browser");
      return;
    }
    navigator.clipboard.writeText(shareText).then(() => toast.success("Invite copied"), () => toast.error("Copy blocked"));
  };

  return (
    <CustomerShell
      headline={s ? <>Earn rewards every time you visit <span className="text-[var(--gold)]">{s.name}</span></> : "Earn rewards every visit"}
      sub={s ? <>Get <b className="text-white">{s.welcome_bonus} points</b> free today, then {s.points_per_100_rupees} points on every ₹100 you spend.</> : "Points, offers and rewards — right on WhatsApp."}
      card={s ? { shop: s.name, points: join.data?.points_balance ?? s.welcome_bonus, caption: join.data ? "Your balance" : "Welcome bonus waiting for you" } : undefined}>
      {shop.isLoading ? <Skeleton className="h-96" /> : shop.isError ? <p className="py-10 text-center text-muted-foreground">{errMsg(shop.error)}</p> : join.data ? (
        <div className="space-y-5 py-2 text-center">
          <PartyPopper className="mx-auto size-12 text-[var(--gold)]" />
          <div>
            <h1 className="text-2xl font-extrabold">{join.data.enrolled ? "You're in!" : "Welcome back!"}</h1>
            <p className="mt-1 text-muted-foreground">{join.data.enrolled ? <>We've added <b className="text-primary">{join.data.points_balance} points</b> and sent you a WhatsApp message.</> : <>You're already a member with <b>{join.data.points_balance} points</b>.</>}</p>
          </div>
          <div className="rounded-2xl bg-accent p-4 text-sm">
            <div className="text-muted-foreground">Your referral code</div>
            <div className="my-1 font-mono text-3xl font-bold tracking-widest text-primary">{join.data.referral_code}</div>
            Friends get a bonus on their first purchase — and so do you.
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"><Share2 /> Share on WhatsApp</a></Button>
            <Button variant="outline" onClick={copyShare}><Copy /> Copy invite</Button>
          </div>
          <Button className="w-full" size="lg" asChild><Link to="/me/login">See my points</Link></Button>
        </div>
      ) : otp ? (
        <form
          className="space-y-4 rounded-xl border bg-card p-6"
          onSubmit={(ev) => {
            ev.preventDefault();
            const parsed = otpCodeSchema.safeParse(code);
            if (!parsed.success) {
              setOtpErr(parsed.error.issues[0]?.message ?? "Enter the 6-digit code");
              return;
            }
            setOtpErr(undefined);
            join.mutate({ otp_id: otp.id, code: parsed.data });
          }}
        >
          <button type="button" onClick={() => { setOtp(null); setCode(""); setOtpErr(undefined); join.reset(); requestOtp.reset(); }} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Change details
          </button>
          <div>
            <p className="text-sm font-medium">Enter the 6-digit code sent to</p>
            <p className="font-mono text-sm font-semibold">{formatPhone(otp.to)}</p>
          </div>
          {otp.dev && (
            <div className="flex items-center gap-2 rounded-lg border border-dashed bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <MessageCircle className="size-4 text-primary" /> Dev: check the Dev inbox · code <strong className="font-mono text-foreground">{otp.dev}</strong>
            </div>
          )}
          <Input
            placeholder="••••••"
            aria-label="6-digit verification code"
            value={code}
            onChange={(ev) => {
              setCode(ev.target.value.replace(/\D/g, "").slice(0, 6));
              if (otpErr) setOtpErr(undefined);
              if (join.isError) join.reset();
            }}
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
          />
          {(otpErr || join.isError) && <p className="text-sm text-destructive">{otpErr ?? errMsg(join.error)}</p>}
          {requestOtp.isError && <p className="text-sm text-destructive">{errMsg(requestOtp.error)}</p>}
          <Button size="lg" className={cn("h-12 w-full text-base")} disabled={code.length !== 6 || join.isPending}>
            {join.isPending ? "Verifying…" : "Confirm & join"}
          </Button>
          <button type="button" onClick={() => requestOtp.mutate(otp.to)} disabled={requestOtp.isPending || join.isPending} className="w-full text-center text-xs text-muted-foreground hover:text-foreground">
            {requestOtp.isPending ? "Sending…" : "Resend code"}
          </button>
        </form>
      ) : (
        <>
          <div className="mb-6 flex items-center gap-4 lg:block">
            {s?.logo_url ? (
              <img src={s.logo_url} alt={s.name} className="size-14 shrink-0 rounded-2xl border object-cover lg:mb-3" />
            ) : (
              <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-2xl font-extrabold text-primary lg:hidden">{s?.name[0]}</div>
            )}
            <div>
              <p className="hidden text-sm font-semibold text-primary lg:block">Join our rewards</p>
              <h2 className="text-xl font-extrabold lg:text-2xl">{s?.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground lg:hidden">Join our rewards — <b className="text-primary">{s?.welcome_bonus} points</b> free today. {s?.points_per_100_rupees} pts on every ₹100.</p>
              <p className="mt-1 hidden text-sm text-muted-foreground lg:block">Takes 20 seconds. We'll send your points to WhatsApp.</p>
            </div>
          </div>
          <form
            className="space-y-4"
            onSubmit={f.handleSubmit((v) => {
              const e164 = toE164(v.phone);
              if (!e164) { setPhoneErr("Enter a valid mobile number"); return; }
              setPhoneErr(undefined);
              const ref = v.referral_code?.trim().toUpperCase();
              setPending({
                phone_e164: e164,
                name: v.name.trim(),
                birthday: v.birthday?.trim() || undefined,
                referral_code: ref || undefined,
              });
              requestOtp.mutate(e164);
            })}
          >
            <Field label="WhatsApp number" htmlFor="join-phone" error={phoneErr ?? e.phone?.message}>
              <div className="flex overflow-hidden rounded-md border border-input focus-within:ring-[3px] focus-within:ring-ring/40">
                <span className="grid place-items-center border-r bg-muted px-3 text-sm font-semibold text-muted-foreground">+91</span>
                <input id="join-phone" inputMode="tel" placeholder="98765 43210" className="h-11 w-full bg-card px-3 text-base outline-none" {...f.register("phone")} />
              </div>
            </Field>
            <Field label="Your name" htmlFor="join-name" error={e.name?.message}><Input id="join-name" className="h-11 text-base" {...f.register("name")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Birthday" htmlFor="join-birthday" hint="For a birthday treat" error={e.birthday?.message}><Input id="join-birthday" type="date" max={today} className="h-11" {...f.register("birthday")} /></Field>
              <Field label="Referral code" htmlFor="join-ref" hint="Optional" error={e.referral_code?.message}><Input id="join-ref" className="h-11 uppercase" {...f.register("referral_code")} /></Field>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...f.register("consent")} />
              <span>I agree to receive my points and offers from {s?.name} on WhatsApp. I can reply STOP anytime.</span>
            </label>
            {e.consent && <p className="text-xs text-destructive">{e.consent.message}</p>}
            {requestOtp.isError && <p className="text-sm text-destructive">{errMsg(requestOtp.error)}</p>}
            <Button size="lg" className="h-12 w-full text-base" disabled={requestOtp.isPending}><Gift /> {requestOtp.isPending ? "Sending code…" : "Join & get points"}</Button>
            <p className="text-center text-sm text-muted-foreground">Already a member? <Link to="/me/login" className="font-semibold text-primary">Check your points</Link></p>
          </form>
        </>
      )}
    </CustomerShell>
  );
}
