import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAdminPricing, useSaveAdminPricing } from "@/api/hooks";
import type { Plan } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Skeleton } from "@/components/ui/misc";
import { rupeesToPaise } from "@/lib/utils";
import { toastError } from "@/lib/errors";

export default function AdminPricing() {
  const { data } = useAdminPricing(); const save = useSaveAdminPricing();
  const [util, setUtil] = useState(""); const [mkt, setMkt] = useState(""); const [plans, setPlans] = useState<Plan[]>([]);
  useEffect(() => { if (data) { setUtil((data.pricing.utility_paise / 100).toFixed(2)); setMkt((data.pricing.marketing_paise / 100).toFixed(2)); setPlans(data.plans); } }, [data]);
  if (!data) return <Skeleton className="h-80" />;
  return (
    <>
      <PageHeader title="Plans & message pricing" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Message price (charged to shop wallet)</CardTitle><CardDescription>Meta cost + margin. Applies to new messages immediately.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Field label="Utility (receipts, OTP, welcome) ₹"><Input value={util} onChange={(e) => setUtil(e.target.value)} /></Field>
            <Field label="Marketing (campaigns) ₹"><Input value={mkt} onChange={(e) => setMkt(e.target.value)} /></Field>
            <Button onClick={() => save.mutate({ pricing: { utility_paise: rupeesToPaise(util), marketing_paise: rupeesToPaise(mkt) } }, { onSuccess: () => toast.success("Pricing saved"), onError: toastError })}>Save pricing</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Plans</CardTitle><CardDescription>Monthly price in ₹ (ex-GST)</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {plans.map((p, i) => (
              <Field key={p.code} label={`${p.name} (per ${p.per})`}><Input value={p.price_paise / 100} onChange={(e) => setPlans(plans.map((x, j) => j === i ? { ...x, price_paise: rupeesToPaise(e.target.value) || 0 } : x))} /></Field>
            ))}
            <Button onClick={() => save.mutate({ plans }, { onSuccess: () => toast.success("Plans saved"), onError: toastError })}>Save plans</Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
