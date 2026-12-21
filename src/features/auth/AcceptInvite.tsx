import { Link, useNavigate, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { authApi } from "@/api/hooks";
import { acceptInviteSchema, ApiError, type AcceptInviteForm, type Session } from "@/api/types";
import { homeFor, useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/misc";
import { applyFieldErrors, errMsg } from "@/lib/errors";

export default function AcceptInvite() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { signIn } = useAuth();
  const token = sp.get("token")?.trim() ?? "";

  const f = useForm<AcceptInviteForm>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: { name: "", password: "", confirm_password: "" },
  });
  const e = f.formState.errors;

  const accept = useMutation({
    mutationFn: (v: AcceptInviteForm) =>
      authApi.acceptInvite({
        token,
        ...(v.name?.trim() ? { name: v.name.trim() } : {}),
        password: v.password,
      }),
    onSuccess: (res) => {
      if (res.access_token && res.user) {
        signIn(res as Session);
        toast.success("Account activated!");
        nav(homeFor(res.user.role), { replace: true });
        return;
      }
      toast.success("Password set! Please sign in with your email and new password.");
      nav("/login", { replace: true });
    },
    onError: (err) => {
      applyFieldErrors(err, f.setError, ["name", "password"]);
    },
  });

  const isTokenError =
    accept.error instanceof ApiError &&
    (accept.error.code === "invite_invalid" || accept.error.code === "invite_expired");

  return (
    <div className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-md space-y-6">
        <Link to="/" className="flex justify-center"><Logo className="text-xl" /></Link>
        <Card>
          <CardHeader>
            <div className="mb-1 flex items-center gap-2 text-primary">
              <ShieldCheck className="size-5" />
              <span className="text-xs font-semibold uppercase tracking-wide">Staff Invite</span>
            </div>
            <CardTitle className="text-xl">Set your password</CardTitle>
            <CardDescription>Activate your LoyalLoop account to access the billing screen</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!token ? (
              <div className="space-y-4">
                <p className="text-sm text-destructive">
                  This invite link is missing its token. Ask your shop owner to invite you again.
                </p>
                <Button asChild className="w-full" variant="outline">
                  <Link to="/login">Back to sign in</Link>
                </Button>
              </div>
            ) : (
              <form className="space-y-3" onSubmit={f.handleSubmit((v) => accept.mutate(v))}>
                <Field label="Your name (optional)" error={e.name?.message}>
                  <Input {...f.register("name")} placeholder="Ravi K" autoComplete="name" />
                </Field>
                <Field label="Password" error={e.password?.message} hint="Min 8 characters">
                  <Input type="password" {...f.register("password")} autoComplete="new-password" />
                </Field>
                <Field label="Confirm password" error={e.confirm_password?.message}>
                  <Input type="password" {...f.register("confirm_password")} autoComplete="new-password" />
                </Field>
                {accept.isError && (
                  <p className="text-sm font-medium text-destructive">
                    {errMsg(accept.error)}
                    {isTokenError ? " Ask your shop owner to send a fresh invite." : ""}
                  </p>
                )}
                <Button className="w-full" disabled={accept.isPending}>
                  {accept.isPending ? "Activating…" : "Activate account"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  Already activated? <Link to="/login" className="font-semibold text-primary">Sign in</Link>
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
