import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Gift, PartyPopper, Share2 } from "lucide-react";
import { joinShop, usePublicShop } from "@/api/hooks";
import { joinSchema, type JoinForm } from "@/api/types";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Skeleton } from "@/components/ui/misc";
import { toE164 } from "@/lib/phone";
import { errMsg } from "@/lib/errors";
import { joinUrl } from "@/features/owner/QrStandee";

export default function Join() {
  const { slug = "" } = useParams(); const [sp] = useSearchParams();
  const shop = usePublicShop(slug);
  const f = useForm<JoinForm>({ resolver: zodResolver(joinSchema), defaultValues: { phone: "", name: "", referral_code: sp.get("ref") ?? "", consent: false as unknown as true } });
  const [phoneErr, setPhoneErr] = useState<string>();
  const join = useMutation({ mutationFn: (v: JoinForm) => joinShop(slug, { phone_e164: toE164(v.phone)!, name: v.name, birthday: v.birthday || undefined, referral_code: v.referral_code || undefined, consent: true }) });
  const e = f.formState.errors;

  return (
    <div className="min-h-dvh bg-gradient-to-b from-[oklch(0.35_0.08_160)] to-[oklch(0.45_0.11_158)] p-4">
      <div className="mx-auto max-w-sm pt-6">
        <div className="mb-6 flex justify-center"><Logo light /></div>
        <div className="rounded-3xl bg-card p-6 shadow-2xl">
          {shop.isLoading ? <Skeleton className="h-80" /> : shop.isError ? <p className="py-10 text-center text-muted-foreground">{errMsg(shop.error)}</p> : join.data ? (
            <div className="space-y-4 py-4 text-center">
              <PartyPopper className="mx-auto size-12 text-[var(--gold)]" />
              <h1 className="text-2xl font-extrabold">{join.data.enrolled ? "You're in!" : "Welcome back!"}</h1>
              <p className="text-muted-foreground">{join.data.enrolled ? <>We've added <b className="text-primary">{join.data.points_balance} points</b> and sent a WhatsApp message.</> : <>You're already a member with <b>{join.data.points_balance} points</b>.</>}</p>
              <div className="rounded-xl bg-accent p-3 text-sm">Your referral code <div className="font-mono text-2xl font-bold tracking-widest text-primary">{join.data.referral_code}</div>Friends get a bonus on their first purchase — and so do you.</div>
              <Button variant="outline" className="w-full" asChild><a href={`https://wa.me/?text=${encodeURIComponent(`Join ${shop.data?.name} rewards with my code ${join.data.referral_code}: ${joinUrl(slug)}?ref=${join.data.referral_code}`)}`} target="_blank" rel="noreferrer"><Share2 /> Share on WhatsApp</a></Button>
              <Button className="w-full" asChild><Link to="/me/login">See my points</Link></Button>
            </div>
          ) : (
            <>
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-accent text-2xl font-extrabold text-primary">{shop.data?.name[0]}</div>
                <h1 className="text-xl font-extrabold">{shop.data?.name}</h1>
                <p className="mt-1 text-sm text-muted-foreground">Join our rewards — <b className="text-primary">{shop.data?.welcome_bonus} points</b> free today. {shop.data?.points_per_100_rupees} pts on every ₹100.</p>
              </div>
              <form className="space-y-3" onSubmit={f.handleSubmit((v) => { if (!toE164(v.phone)) { setPhoneErr("Enter a valid mobile number"); return; } setPhoneErr(undefined); join.mutate(v); })}>
                <Field label="WhatsApp number" error={phoneErr ?? e.phone?.message}><Input inputMode="tel" placeholder="98765 43210" className="h-11 text-base" {...f.register("phone")} /></Field>
                <Field label="Your name" error={e.name?.message}><Input className="h-11 text-base" {...f.register("name")} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Birthday" hint="Optional"><Input type="date" className="h-11" {...f.register("birthday")} /></Field>
                  <Field label="Referral code" hint="Optional"><Input className="h-11 uppercase" {...f.register("referral_code")} /></Field>
                </div>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4" {...f.register("consent")} />I agree to receive my points and offers from {shop.data?.name} on WhatsApp. I can reply STOP anytime.</label>
                {e.consent && <p className="text-xs text-destructive">{e.consent.message}</p>}
                {join.isError && <p className="text-sm text-destructive">{errMsg(join.error)}</p>}
                <Button size="lg" className="w-full" disabled={join.isPending}><Gift /> {join.isPending ? "Joining…" : "Join & get points"}</Button>
              </form>
            </>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-white/70">No app to install · Powered by LoyalLoop</p>
      </div>
    </div>
  );
}
