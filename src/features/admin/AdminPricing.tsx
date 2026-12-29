import { useEffect, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useAdminPricing, useSaveAdminPricing } from "@/api/hooks";
import {
  adminMessagePricingFormSchema,
  adminPlansFormSchema,
  type AdminMessagePricingForm,
  type AdminPlansForm,
  type Plan,
} from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/misc";
import { applyFieldErrors, errMsg, toastError } from "@/lib/errors";
import { rupeesToPaise } from "@/lib/utils";

const paiseToRupeeString = (paise: number, alwaysDecimals = false) =>
  alwaysDecimals || paise % 100 !== 0 ? (paise / 100).toFixed(2) : String(paise / 100);

/** Keeps a fixed-height message row so showing or clearing an error never shifts submit buttons. */
function ReservedField({
  label,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      <p
        className={
          error
            ? "min-h-4 text-xs font-medium text-destructive"
            : "min-h-4 text-xs text-muted-foreground"
        }
      >
        {error ?? hint ?? "\u00A0"}
      </p>
    </div>
  );
}

function MessagePricingCard({
  pricing,
}: {
  pricing: { utility_paise: number; marketing_paise: number; authentication_paise: number };
}) {
  const save = useSaveAdminPricing();
  const f = useForm<AdminMessagePricingForm>({
    resolver: zodResolver(adminMessagePricingFormSchema),
    defaultValues: {
      utility_rupees: paiseToRupeeString(pricing.utility_paise, true),
      marketing_rupees: paiseToRupeeString(pricing.marketing_paise, true),
      authentication_rupees: paiseToRupeeString(pricing.authentication_paise, true),
    },
  });

  useEffect(() => {
    f.reset({
      utility_rupees: paiseToRupeeString(pricing.utility_paise, true),
      marketing_rupees: paiseToRupeeString(pricing.marketing_paise, true),
      authentication_rupees: paiseToRupeeString(pricing.authentication_paise, true),
    });
  }, [pricing, f]);

  const e = f.formState.errors;

  const onSubmit = f.handleSubmit((values) => {
    const parsed = adminMessagePricingFormSchema.parse(values);
    save.mutate(
      {
        pricing: {
          utility_paise: rupeesToPaise(parsed.utility_rupees),
          marketing_paise: rupeesToPaise(parsed.marketing_rupees),
          authentication_paise: rupeesToPaise(parsed.authentication_rupees),
        },
      },
      {
        onSuccess: () => toast.success("Pricing saved"),
        onError: (err) => {
          applyFieldErrors(err, f.setError, ["utility_rupees", "marketing_rupees", "authentication_rupees"]);
          toastError(err);
        },
      },
    );
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle id="admin-msg-pricing-heading">Message price (charged to shop wallet)</CardTitle>
        <CardDescription>Meta cost + margin. Applies to new messages immediately.</CardDescription>
      </CardHeader>
      <CardContent>
        <form aria-labelledby="admin-msg-pricing-heading" className="space-y-3" noValidate onSubmit={onSubmit}>
          <ReservedField
            htmlFor="pricing-utility"
            label="Utility (receipts, welcome) ₹"
            hint="e.g. 0.20 (20 paise)"
            error={e.utility_rupees?.message}
          >
            <Input
              id="pricing-utility"
              type="text"
              inputMode="decimal"
              aria-invalid={Boolean(e.utility_rupees)}
              {...f.register("utility_rupees")}
            />
          </ReservedField>
          <ReservedField
            htmlFor="pricing-marketing"
            label="Marketing (campaigns, birthdays) ₹"
            hint="e.g. 1.10 (110 paise)"
            error={e.marketing_rupees?.message}
          >
            <Input
              id="pricing-marketing"
              type="text"
              inputMode="decimal"
              aria-invalid={Boolean(e.marketing_rupees)}
              {...f.register("marketing_rupees")}
            />
          </ReservedField>
          <ReservedField
            htmlFor="pricing-authentication"
            label="Authentication (redemption OTPs — not active yet) ₹"
            hint="Not active yet — backend still charges utility pricing for OTPs"
            error={e.authentication_rupees?.message}
          >
            <Input
              id="pricing-authentication"
              type="text"
              inputMode="decimal"
              aria-invalid={Boolean(e.authentication_rupees)}
              {...f.register("authentication_rupees")}
            />
          </ReservedField>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save pricing"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PlansCard({ plans }: { plans: Plan[] }) {
  const save = useSaveAdminPricing();
  const toFormRows = (rows: Plan[]) =>
    rows.map((p) => ({
      code: p.code,
      name: p.name,
      price_rupees: paiseToRupeeString(p.price_paise),
      max_outlets: p.max_outlets,
      active: p.active,
    }));

  const f = useForm<AdminPlansForm>({
    resolver: zodResolver(adminPlansFormSchema),
    defaultValues: { plans: toFormRows(plans) },
  });

  useEffect(() => {
    f.reset({ plans: toFormRows(plans) });
  }, [plans, f]);

  const e = f.formState.errors;

  const onSubmit = f.handleSubmit((values) => {
    const parsed = adminPlansFormSchema.parse(values);
    save.mutate(
      {
        plans: parsed.plans.map((p) => ({
          code: p.code,
          name: p.name.trim(),
          price_paise: rupeesToPaise(p.price_rupees),
          max_outlets: p.max_outlets,
          active: p.active,
        })),
      },
      {
        onSuccess: () => toast.success("Plans saved"),
        onError: toastError,
      },
    );
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle id="admin-plans-heading">Plans</CardTitle>
        <CardDescription>Monthly price in ₹ (ex-GST), outlet limits, and visibility</CardDescription>
      </CardHeader>
      <CardContent>
        <form aria-labelledby="admin-plans-heading" className="space-y-4" noValidate onSubmit={onSubmit}>
          {plans.map((planMeta, i) => {
            const rowErr = e.plans?.[i];
            return (
              <fieldset key={planMeta.code} className="space-y-3 rounded-lg border p-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {planMeta.code.replace("_", " ")} · per {planMeta.per}
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ReservedField
                    htmlFor={`plan-${planMeta.code}-name`}
                    label="Plan name"
                    error={rowErr?.name?.message}
                  >
                    <Input
                      id={`plan-${planMeta.code}-name`}
                      type="text"
                      aria-invalid={Boolean(rowErr?.name)}
                      {...f.register(`plans.${i}.name`)}
                    />
                  </ReservedField>
                  <ReservedField
                    htmlFor={`plan-${planMeta.code}-price`}
                    label={`Monthly price (₹ / ${planMeta.per})`}
                    error={rowErr?.price_rupees?.message}
                  >
                    <Input
                      id={`plan-${planMeta.code}-price`}
                      type="text"
                      inputMode="decimal"
                      aria-invalid={Boolean(rowErr?.price_rupees)}
                      {...f.register(`plans.${i}.price_rupees`)}
                    />
                  </ReservedField>
                  <ReservedField
                    htmlFor={`plan-${planMeta.code}-outlets`}
                    label="Max outlets"
                    error={rowErr?.max_outlets?.message}
                  >
                    <Input
                      id={`plan-${planMeta.code}-outlets`}
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      aria-invalid={Boolean(rowErr?.max_outlets)}
                      {...f.register(`plans.${i}.max_outlets`)}
                    />
                  </ReservedField>
                  <div className="flex items-center justify-between self-start rounded-md border px-3 py-2 sm:mt-6">
                    <label htmlFor={`plan-${planMeta.code}-active`} className="text-sm font-medium">
                      Active for signup
                    </label>
                    <Controller
                      control={f.control}
                      name={`plans.${i}.active`}
                      render={({ field }) => (
                        <Switch
                          id={`plan-${planMeta.code}-active`}
                          aria-label={`Active status for ${planMeta.name}`}
                          checked={Boolean(field.value)}
                          onCheckedChange={field.onChange}
                        />
                      )}
                    />
                  </div>
                </div>
              </fieldset>
            );
          })}
          {e.plans?.root?.message && <p className="text-xs font-medium text-destructive">{e.plans.root.message}</p>}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save plans"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function AdminPricing() {
  const pricingQ = useAdminPricing();
  const data = pricingQ.data;

  return (
    <>
      <PageHeader title="Plans & message pricing" />
      {pricingQ.isLoading ? (
        <Skeleton className="h-80" />
      ) : pricingQ.isError ? (
        <Card>
          <CardContent className="flex items-center justify-between gap-3 pt-5 text-sm text-destructive">
            <span>{errMsg(pricingQ.error)}</span>
            <Button size="sm" variant="outline" onClick={() => pricingQ.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !data ? null : (
        <div className="grid gap-6 lg:grid-cols-2">
          <MessagePricingCard pricing={data.pricing} />
          <PlansCard plans={data.plans} />
        </div>
      )}
    </>
  );
}
