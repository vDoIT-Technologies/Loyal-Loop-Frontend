import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { authApi } from "@/api/hooks";
import { ApiError, signupSchema, type SignupInput } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/misc";
import { Logo } from "@/components/layout/Brand";
import { applyFieldErrors, errMsg } from "@/lib/errors";
import { cn } from "@/lib/utils";

const STEPS = [
  { title: "Your account", fields: ["owner_name", "email", "password"] },
  { title: "Your shop", fields: ["shop_name", "category", "state", "gst_number"] },
  { title: "First outlet", fields: ["outlet_name", "outlet_address"] },
] as const;
const STATES = ["Karnataka", "Maharashtra", "Tamil Nadu", "Delhi", "Telangana", "Gujarat", "Kerala", "West Bengal", "Uttar Pradesh", "Rajasthan", "Punjab", "Other"];

interface SignupLocationState {
  email?: string;
  owner_name?: string;
  fromGoogle?: boolean;
}

export default function Signup() {
  const [step, setStep] = useState(0);
  const nav = useNavigate();
  const loc = useLocation();
  const prefill = (loc.state as SignupLocationState | null) ?? {};
  const { signIn } = useAuth();
  const f = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    mode: "onTouched",
    defaultValues: {
      owner_name: prefill.owner_name ?? "",
      email: prefill.email ?? "",
      password: "",
      shop_name: "",
      category: "cafe",
      state: "Karnataka",
      gst_number: "",
      outlet_name: "",
      outlet_address: "",
    },
  });
  const e = f.formState.errors;

  const signup = useMutation({
    mutationFn: (v: SignupInput) =>
      authApi.signup({
        owner_name: v.owner_name.trim(),
        email: v.email.trim(),
        password: v.password,
        shop_name: v.shop_name.trim(),
        category: v.category,
        state: v.state.trim(),
        gst_number: v.gst_number?.trim().toUpperCase() || undefined,
        outlet_name: v.outlet_name.trim(),
        outlet_address: v.outlet_address.trim(),
      }),
    onSuccess: (s) => { signIn(s); nav("/app?welcome=1", { replace: true }); },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "email_taken") {
        f.setError("email", { type: "server", message: err.message });
        setStep(0);
        return;
      }
      const mapped = applyFieldErrors(err, f.setError, [
        "owner_name", "email", "password", "shop_name", "category", "state", "gst_number", "outlet_name", "outlet_address",
      ]);
      const stepIdx = STEPS.findIndex((s) => (s.fields as readonly string[]).some((fld) => mapped.includes(fld)));
      if (stepIdx >= 0) setStep(stepIdx);
    },
  });

  const nextStep = async () => { if (await f.trigger(STEPS[step].fields as unknown as (keyof SignupInput)[])) setStep((s) => s + 1); };

  return (
    <div className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-lg space-y-6">
        <Link to="/" className="flex justify-center"><Logo className="text-xl" /></Link>
        <ol className="flex items-center justify-center gap-2 text-xs font-semibold">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex items-center gap-2">
              <span className={cn("grid size-6 place-items-center rounded-full border", i < step && "border-primary bg-primary text-white", i === step && "border-primary text-primary")}>{i < step ? <Check className="size-3.5" /> : i + 1}</span>
              <span className={i === step ? "text-foreground" : "text-muted-foreground"}>{s.title}</span>
              {i < STEPS.length - 1 && <span className="h-px w-6 bg-border" />}
            </li>
          ))}
        </ol>
        <Card>
          <CardContent className="pt-6">
            <form onSubmit={f.handleSubmit((v) => signup.mutate(v))} className="space-y-4">
              {step === 0 && <>
                {prefill.fromGoogle && (
                  <div className="rounded-lg border border-primary/25 bg-accent/60 p-3 text-xs text-accent-foreground">
                    No LoyalLoop account was linked to your Google email yet — finish creating your shop below.
                  </div>
                )}
                <Field label="Your name" error={e.owner_name?.message}><Input {...f.register("owner_name")} placeholder="Asha Rao" /></Field>
                <Field label="Email" error={e.email?.message}><Input type="email" {...f.register("email")} placeholder="you@shop.in" /></Field>
                <Field label="Password" error={e.password?.message} hint="Min 8 characters"><Input type="password" {...f.register("password")} /></Field>
              </>}
              {step === 1 && <>
                <Field label="Shop name" error={e.shop_name?.message}><Input {...f.register("shop_name")} placeholder="Sunrise Bakery" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Type of shop" error={e.category?.message}><NativeSelect {...f.register("category")}>{["cafe", "bakery", "salon", "gym", "clothing", "grocery", "other"].map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}</NativeSelect></Field>
                  <Field label="State" error={e.state?.message}><NativeSelect {...f.register("state")}>{STATES.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Field>
                </div>
                <Field label="GSTIN (optional)" error={e.gst_number?.message} hint="Used on your subscription invoices"><Input {...f.register("gst_number")} placeholder="29ABCDE1234F1Z5" className="uppercase" /></Field>
              </>}
              {step === 2 && <>
                <Field label="Outlet name" error={e.outlet_name?.message}><Input {...f.register("outlet_name")} placeholder="Main branch" /></Field>
                <Field label="Address" error={e.outlet_address?.message}><Input {...f.register("outlet_address")} placeholder="Street, area, city" /></Field>
                <div className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">14-day free trial on <b>Basic</b>. No card needed. Default rule: 5 points per ₹100, 50-point welcome bonus — change it any time.</div>
              </>}
              {signup.isError && <p className="text-sm font-medium text-destructive">{errMsg(signup.error)}</p>}
              <div className="flex justify-between gap-2 pt-2">
                {step > 0 ? <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}>Back</Button> : <Button type="button" variant="ghost" asChild><Link to="/login">I have an account</Link></Button>}
                {step < STEPS.length - 1
                  ? <Button type="button" onClick={nextStep}>Continue</Button>
                  : <Button disabled={signup.isPending}>{signup.isPending ? "Creating…" : "Create shop"}</Button>}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
