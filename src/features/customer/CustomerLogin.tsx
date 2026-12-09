import { useState } from "react";
import { useNavigate } from "react-router";
import { MessageCircle } from "lucide-react";
import { authApi } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toE164 } from "@/lib/phone";
import { errMsg } from "@/lib/errors";

export default function CustomerLogin() {
  const nav = useNavigate(); const { signIn } = useAuth();
  const [phone, setPhone] = useState("98765 43210"); const [otp, setOtp] = useState<{ id: string; dev?: string } | null>(null);
  const [code, setCode] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  const request = async () => {
    const e164 = toE164(phone); if (!e164) return setErr("Enter a valid mobile number");
    setBusy(true); setErr("");
    try { const r = await authApi.otpRequest(e164); setOtp({ id: r.otp_id, dev: r.dev_code }); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setErr("");
    try { const s = await authApi.otpVerify(otp!.id, code); signIn(s); nav("/me", { replace: true }); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-muted/50 p-4">
      <div className="w-full max-w-sm space-y-6 rounded-3xl bg-card p-6 shadow-lg">
        <div className="flex justify-center"><Logo /></div>
        <div className="text-center"><h1 className="text-xl font-extrabold">My points</h1><p className="text-sm text-muted-foreground">We'll send a code to your WhatsApp</p></div>
        {!otp ? (
          <div className="space-y-3">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className="h-12 text-center text-lg" placeholder="Mobile number" />
            <Button size="lg" className="w-full" onClick={request} disabled={busy}><MessageCircle /> Send code</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <input autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && code.length === 6 && verify()} inputMode="numeric" placeholder="••••••"
              className="block h-14 w-full rounded-xl border-2 border-input text-center font-mono text-3xl tracking-[0.4em] outline-none focus:border-primary" />
            {otp.dev && <p className="text-center text-xs text-muted-foreground">Dev: check the Dev inbox · code {otp.dev}</p>}
            <Button size="lg" className="w-full" onClick={verify} disabled={busy || code.length !== 6}>Verify</Button>
            <Button variant="ghost" className="w-full" onClick={() => { setOtp(null); setCode(""); }}>Change number</Button>
          </div>
        )}
        {err && <p className="text-center text-sm text-destructive">{err}</p>}
      </div>
    </div>
  );
}
