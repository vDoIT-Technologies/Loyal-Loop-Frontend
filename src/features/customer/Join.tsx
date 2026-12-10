import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Gift, PartyPopper, Share2, Copy } from "lucide-react";
import { toast } from "sonner";
import { joinShop, usePublicShop } from "@/api/hooks";
import { joinSchema, type JoinForm } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Skeleton } from "@/components/ui/misc";
import { toE164 } from "@/lib/phone";
import { errMsg } from "@/lib/errors";
import { joinUrl } from "@/features/owner/QrStandee";
import { CustomerShell } from "./CustomerShell";

export default function Join() {
  const { slug = "" } = useParams(); const [sp] = useSearchParams();
  const shop = usePublicShop(slug);
  const f = useForm<JoinForm>({ resolver: zodResolver(joinSchema), defaultValues: { phone: "", name: "", referral_code: sp.get("ref") ?? "", consent: false as unknown as true } });
  const [phoneErr, setPhoneErr] = useState<string>();
  const join = useMutation({ mutationFn: (v: JoinForm) => joinShop(slug, { phone_e164: toE164(v.phone)!, name: v.name, birthday: v.birthday || undefined, referral_code: v.referral_code || undefined, consent: true }) });
  const e = f.formState.errors;
  const s = shop.data;
  const shareText = join.data && s ? `Join ${s.name} rewards with my code ${join.data.referral_code}: ${joinUrl(slug)}?ref=${join.data.referral_code}` : "";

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
            <Button variant="outline" onClick={() => navigator.clipboard?.writeText(shareText).then(() => toast.success("Invite copied"), () => toast.error("Copy blocked"))}><Copy /> Copy invite</Button>
          </div>
          <Button className="w-full" size="lg" asChild><Link to="/me/login">See my points</Link></Button>
        </div>
      ) : (
        <>
          <div className="mb-6 flex items-center gap-4 lg:block">
            <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-2xl font-extrabold text-primary lg:hidden">{s?.name[0]}</div>
            <div>
              <p className="hidden text-sm font-semibold text-primary lg:block">Join our rewards</p>
              <h2 className="text-xl font-extrabold lg:text-2xl">{s?.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground lg:hidden">Join our rewards — <b className="text-primary">{s?.welcome_bonus} points</b> free today. {s?.points_per_100_rupees} pts on every ₹100.</p>
              <p className="mt-1 hidden text-sm text-muted-foreground lg:block">Takes 20 seconds. We'll send your points to WhatsApp.</p>
            </div>
          </div>
          <form className="space-y-4" onSubmit={f.handleSubmit((v) => { if (!toE164(v.phone)) { setPhoneErr("Enter a valid mobile number"); return; } setPhoneErr(undefined); join.mutate(v); })}>
            <Field label="WhatsApp number" error={phoneErr ?? e.phone?.message}>
              <div className="flex overflow-hidden rounded-md border border-input focus-within:ring-[3px] focus-within:ring-ring/40">
                <span className="grid place-items-center border-r bg-muted px-3 text-sm font-semibold text-muted-foreground">+91</span>
                <input inputMode="tel" placeholder="98765 43210" className="h-11 w-full bg-card px-3 text-base outline-none" {...f.register("phone")} />
              </div>
            </Field>
            <Field label="Your name" error={e.name?.message}><Input className="h-11 text-base" {...f.register("name")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Birthday" hint="For a birthday treat"><Input type="date" className="h-11" {...f.register("birthday")} /></Field>
              <Field label="Referral code" hint="Optional"><Input className="h-11 uppercase" {...f.register("referral_code")} /></Field>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...f.register("consent")} />
              <span>I agree to receive my points and offers from {s?.name} on WhatsApp. I can reply STOP anytime.</span>
            </label>
            {e.consent && <p className="text-xs text-destructive">{e.consent.message}</p>}
            {join.isError && <p className="text-sm text-destructive">{errMsg(join.error)}</p>}
            <Button size="lg" className="h-12 w-full text-base" disabled={join.isPending}><Gift /> {join.isPending ? "Joining…" : "Join & get points"}</Button>
            <p className="text-center text-sm text-muted-foreground">Already a member? <Link to="/me/login" className="font-semibold text-primary">Check your points</Link></p>
          </form>
        </>
      )}
    </CustomerShell>
  );
}
