import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { MessageCircle, ArrowLeft } from "lucide-react";
import { USE_MOCKS } from "@/api/client";
import { authApi } from "@/api/hooks";
import { customerOtpRequestSchema, customerOtpVerifySchema } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { toE164, formatPhone } from "@/lib/phone";
import { errMsg } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { CustomerShell } from "./CustomerShell";

export default function CustomerLogin() {
  const nav = useNavigate(); const { signIn, user } = useAuth();
  const [phone, setPhone] = useState(USE_MOCKS ? "98765 43210" : ""); const [otp, setOtp] = useState<{ id: string; dev?: string; to: string } | null>(null);
  const [code, setCode] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.role === "customer") nav("/me", { replace: true });
  }, [nav, user?.role]);

  const request = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    const target = otp?.to ?? phone;
    const check = customerOtpRequestSchema.safeParse({ phone: target });
    if (!check.success) return setErr(check.error.issues[0]?.message ?? "Enter a valid mobile number");
    const e164 = toE164(check.data.phone);
    if (!e164) return setErr("Enter a valid mobile number");
    setBusy(true); setErr("");
    try { const r = await authApi.otpRequest(e164); setOtp({ id: r.otp_id, dev: r.dev_code, to: e164 }); setCode(""); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy || !otp) return;
    const check = customerOtpVerifySchema.safeParse({ otp_id: otp.id, code });
    if (!check.success) return setErr(check.error.issues[0]?.message ?? "Enter the 6-digit code");
    setBusy(true); setErr("");
    try { const s = await authApi.otpVerify(check.data.otp_id, check.data.code); signIn(s); nav("/me", { replace: true }); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };

  return (
    <CustomerShell headline={<>All your rewards, <span className="text-[var(--gold)]">one login</span></>} sub="See points from every shop you've joined, your rewards, history and referral code — sign in with a code on WhatsApp.">
      <div className="space-y-6">
        <div className="text-center lg:text-left">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-[#25d366]/15 lg:mx-0"><MessageCircle className="size-6 text-[#128c4a]" /></div>
          <h1 className="text-2xl font-extrabold">{otp ? "Enter your code" : "My points"}</h1>
          <p className="text-sm text-muted-foreground">{otp ? <>Sent on WhatsApp to <b>{formatPhone(otp.to)}</b></> : "We'll send a 6-digit code to your WhatsApp"}</p>
        </div>
        {!otp ? (
          <form className="space-y-3" onSubmit={request}>
            <div className="flex overflow-hidden rounded-xl border-2 border-input focus-within:border-primary">
              <span className="grid place-items-center border-r bg-muted px-4 font-semibold text-muted-foreground">+91</span>
              <input value={phone} onChange={(e) => { setPhone(e.target.value); if (err) setErr(""); }} inputMode="tel" className="h-13 w-full bg-card px-4 text-lg font-semibold tracking-wide outline-none" placeholder="98765 43210" aria-label="Mobile number" />
            </div>
            <Button size="lg" className="h-12 w-full text-base" disabled={busy}><MessageCircle /> {busy ? "Sending…" : "Send code"}</Button>
          </form>
        ) : (
          <form className="space-y-4" onSubmit={verify}>
            <div className="relative" onClick={() => document.getElementById("cust-otp")?.focus()}>
              <input id="cust-otp" autoFocus value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); if (err) setErr(""); }} inputMode="numeric" autoComplete="one-time-code"
                placeholder="••••••" className="absolute inset-0 opacity-0" aria-label="6-digit code" />
              <div className="grid grid-cols-6 gap-2">{Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className={cn("grid aspect-[4/5] place-items-center rounded-xl border-2 bg-card font-mono text-2xl font-bold", i === code.length ? "border-primary ring-4 ring-primary/10" : "border-input")}>{code[i] ?? ""}</div>
              ))}</div>
            </div>
            {otp.dev && <p className="text-center text-xs text-muted-foreground">Dev: check the Dev inbox · code {otp.dev}</p>}
            <Button size="lg" className="h-12 w-full text-base" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Verify"}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" onClick={() => { setOtp(null); setCode(""); setErr(""); }} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Change number</button>
              <button type="button" onClick={() => request()} disabled={busy} className="font-semibold text-primary">Resend code</button>
            </div>
          </form>
        )}
        {err && <p className="text-center text-sm text-destructive">{err}</p>}
      </div>
    </CustomerShell>
  );
}
