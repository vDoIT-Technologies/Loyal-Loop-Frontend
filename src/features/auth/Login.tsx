import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { USE_MOCKS } from "@/api/client";
import { authApi } from "@/api/hooks";
import { ApiError, loginSchema, type LoginInput } from "@/api/types";
import { homeFor, useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Separator } from "@/components/ui/misc";
import { Logo } from "@/components/layout/Brand";
import { applyFieldErrors, errMsg } from "@/lib/errors";
import { decodeGoogleIdToken, loadGoogleIdentity } from "@/lib/googleAuth";

const DEMO = {
  owner: { email: "owner@demo.in", password: "demo1234", label: "Owner · Brew & Bake" },
  staff: { email: "staff@demo.in", password: "demo1234", label: "Staff · Indiranagar" },
  admin: { email: "admin@loyalloop.in", password: "admin1234", label: "Super admin" },
  glow: { email: "glow@demo.in", password: "demo1234", label: "Owner · Glow Salon (2nd tenant)" },
} as const;

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

const safeNext = (next: string | null) => (next && next.startsWith("/") && !next.startsWith("//") ? next : null);

export default function Login() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { signIn, user } = useAuth();
  const as = sp.get("as") as keyof typeof DEMO | null;
  const next = safeNext(sp.get("next"));
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const [googleSetupErr, setGoogleSetupErr] = useState<string | null>(null);

  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: as && DEMO[as] ? DEMO[as] : { email: "", password: "" } });

  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: (s) => { signIn(s); nav(next ?? homeFor(s.user.role), { replace: true }); },
    onError: (err) => { applyFieldErrors(err, form.setError, ["email", "password"]); },
  });

  const google = useMutation({
    mutationFn: (idToken?: string) => authApi.google(idToken),
    onSuccess: (s) => { signIn(s); nav(next ?? homeFor(s.user.role), { replace: true }); },
    onError: (err, idToken) => {
      if (err instanceof ApiError && err.code === "no_account") {
        const claims = idToken ? decodeGoogleIdToken(idToken) : {};
        toast.info("No LoyalLoop account found for this Google email — create your shop below.");
        nav("/signup", { state: { email: claims.email, owner_name: claims.name, fromGoogle: true } });
      }
    },
  });

  // Redirect already authenticated visitors (unless switching demo accounts via ?as=)
  useEffect(() => {
    if (user && !as) {
      nav(next ?? homeFor(user.role), { replace: true });
    }
  }, [as, nav, next, user]);

  // Deep links from the workflow page: auto sign in with the demo account
  useEffect(() => {
    if (as && DEMO[as] && !login.isPending) {
      if (user && next) { const want = as === "admin" ? "super_admin" : as === "glow" ? "owner" : as; if (user.role === want) { nav(next, { replace: true }); return; } }
      login.mutate(DEMO[as]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [as]);

  // Initialize official Google Sign-In button when running against real Express API with VITE_GOOGLE_CLIENT_ID
  useEffect(() => {
    if (USE_MOCKS || !GOOGLE_CLIENT_ID || !googleBtnRef.current) return;
    let active = true;
    loadGoogleIdentity()
      .then((gsi) => {
        if (!active || !googleBtnRef.current) return;
        setGoogleSetupErr(null);
        googleBtnRef.current.innerHTML = "";
        gsi.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (res) => {
            if (res.credential) google.mutate(res.credential);
            else setGoogleSetupErr("Google did not return a credential");
          },
        });
        gsi.renderButton(googleBtnRef.current, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          width: Math.min(380, googleBtnRef.current.offsetWidth || 360),
        });
      })
      .catch((err) => {
        if (active) setGoogleSetupErr(errMsg(err));
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFallbackGoogleClick = () => {
    if (!USE_MOCKS && !GOOGLE_CLIENT_ID) {
      setGoogleSetupErr("Google sign-in is not configured (set VITE_GOOGLE_CLIENT_ID)");
      return;
    }
    setGoogleSetupErr(null);
    google.mutate(undefined);
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-md space-y-6">
        <Link to="/" className="flex justify-center"><Logo className="text-xl" /></Link>
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Sign in</CardTitle>
            <CardDescription>Owners, staff and platform admins</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!USE_MOCKS && GOOGLE_CLIENT_ID ? (
              <div ref={googleBtnRef} className="flex min-h-10 w-full justify-center" />
            ) : (
              <Button type="button" variant="outline" className="w-full" onClick={handleFallbackGoogleClick} disabled={google.isPending}>
                <svg viewBox="0 0 24 24" className="size-4"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.2-4.7 3.2-8Z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.8 14a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 9.9L5.8 14Z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4Z"/></svg>
                {google.isPending ? "Signing in with Google…" : "Continue with Google"}
              </Button>
            )}
            {(google.isError || googleSetupErr) && (
              <p className="text-sm font-medium text-destructive">{googleSetupErr ?? errMsg(google.error)}</p>
            )}
            <div className="flex items-center gap-3 text-xs text-muted-foreground"><Separator className="flex-1" />or<Separator className="flex-1" /></div>
            <form onSubmit={form.handleSubmit((v) => login.mutate({ email: v.email.trim(), password: v.password }))} className="space-y-3">
              <Field label="Email" error={form.formState.errors.email?.message}><Input type="email" autoComplete="email" {...form.register("email")} /></Field>
              <Field label="Password" error={form.formState.errors.password?.message}><Input type="password" autoComplete="current-password" {...form.register("password")} /></Field>
              {login.isError && <p className="text-sm font-medium text-destructive">{errMsg(login.error)}</p>}
              <Button className="w-full" disabled={login.isPending}>{login.isPending ? "Signing in…" : "Sign in"}</Button>
            </form>
            <p className="text-center text-sm text-muted-foreground">New shop? <Link to="/signup" className="font-semibold text-primary">Start free trial</Link> · Customer? <Link to="/me/login" className="font-semibold text-primary">Check points</Link></p>
          </CardContent>
        </Card>
        {USE_MOCKS && (
          <Card className="border-dashed bg-transparent shadow-none">
            <CardContent className="space-y-2 pt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Demo accounts</p>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(DEMO).map(([k, d]) => (
                  <Button key={k} type="button" size="sm" variant="secondary" className="h-auto justify-start py-2 text-left whitespace-normal" onClick={() => login.mutate(d)}>{d.label}</Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
