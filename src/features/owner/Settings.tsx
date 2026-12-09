import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useShop, useUpdateShop } from "@/api/hooks";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/ui/misc";
import { toastError } from "@/lib/errors";

export default function Settings() {
  const { data: shop } = useShop(); const upd = useUpdateShop();
  const [name, setName] = useState(""); const [gst, setGst] = useState("");
  useEffect(() => { if (shop) { setName(shop.name); setGst(shop.gst_number ?? ""); } }, [shop]);
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Business details</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Field label="Shop name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="GSTIN"><Input value={gst} onChange={(e) => setGst(e.target.value.toUpperCase())} /></Field>
            <Field label="Logo" hint="Uploaded to a private S3 bucket via presigned URL"><Input type="file" accept="image/*" onChange={() => toast.info("In production this uploads to S3 with a presigned PUT URL")} /></Field>
            <Button disabled={upd.isPending} onClick={() => upd.mutate({ name, gst_number: gst || null }, { onSuccess: () => toast.success("Saved"), onError: toastError })}>Save</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-[var(--gold)]" /> AI campaign writer</CardTitle><CardDescription>Optional. Drafts offer text for a segment; you always edit and approve. Everything works with this off.</CardDescription></CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-sm">{shop?.ai_enabled ? "Enabled" : "Disabled"} · monthly cap per shop</span>
            <Switch checked={!!shop?.ai_enabled} onCheckedChange={(v) => upd.mutate({ ai_enabled: v }, { onSuccess: () => toast.success(v ? "AI writer on" : "AI writer off"), onError: toastError })} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
