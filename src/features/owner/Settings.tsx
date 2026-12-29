import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Sparkles, Upload, Trash2, Mail } from "lucide-react";
import { toast } from "sonner";
import {
  useShop,
  useUpdateShop,
  useUpdateWeeklySummarySubscription,
  useUploadLogo,
  useWeeklySummarySubscription,
} from "@/api/hooks";
import { shopSettingsSchema, type ShopSettingsForm } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, Skeleton } from "@/components/ui/misc";
import { applyFieldErrors, errMsg, toastError } from "@/lib/errors";

const CATEGORIES = ["cafe", "bakery", "salon", "gym", "clothing", "grocery", "other"] as const;
const STATES = ["Karnataka", "Maharashtra", "Tamil Nadu", "Delhi", "Telangana", "Gujarat", "Kerala", "West Bengal", "Uttar Pradesh", "Rajasthan", "Punjab", "Other"] as const;

export default function Settings() {
  const { data: shop } = useShop();
  const upd = useUpdateShop();
  const uploadLogo = useUploadLogo();
  const weeklyQ = useWeeklySummarySubscription();
  const updateWeekly = useUpdateWeeklySummarySubscription();
  const [logoErr, setLogoErr] = useState<string | null>(null);

  const f = useForm<ShopSettingsForm>({
    resolver: zodResolver(shopSettingsSchema),
    defaultValues: { name: "", category: "cafe", state: "Karnataka", gst_number: "" },
    mode: "onBlur",
    reValidateMode: "onChange",
  });
  const e = f.formState.errors;

  useEffect(() => {
    if (shop) {
      f.reset({
        name: shop.name,
        category: shop.category,
        state: shop.state,
        gst_number: shop.gst_number ?? "",
      });
    }
  }, [shop, f]);

  const onSaveDetails = (v: ShopSettingsForm) => {
    upd.mutate(
      {
        name: v.name.trim(),
        category: v.category,
        state: v.state.trim(),
        gst_number: v.gst_number?.trim().toUpperCase() || null,
      },
      {
        onSuccess: () => toast.success("Saved"),
        onError: (err) => {
          applyFieldErrors(err, f.setError, ["name", "category", "state", "gst_number"]);
          toastError(err);
        },
      },
    );
  };

  const onFileChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    setLogoErr(null);
    uploadLogo.mutate(file, {
      onSuccess: () => toast.success("Logo updated"),
      onError: (err) => {
        const msg = errMsg(err);
        setLogoErr(msg);
        toast.error(msg);
      },
    });
  };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Business details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!shop ? (
              <Skeleton className="h-64" />
            ) : (
              <>
                <form className="space-y-3" onSubmit={f.handleSubmit(onSaveDetails)}>
                  <Field label="Shop name" error={e.name?.message}>
                    <Input {...f.register("name")} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Type of shop" error={e.category?.message}>
                      <NativeSelect {...f.register("category")}>
                        {CATEGORIES.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}
                      </NativeSelect>
                    </Field>
                    <Field label="State" error={e.state?.message}>
                      <NativeSelect {...f.register("state")}>
                        {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                        {!STATES.includes(shop.state as (typeof STATES)[number]) && <option value={shop.state}>{shop.state}</option>}
                      </NativeSelect>
                    </Field>
                  </div>
                  <Field label="GSTIN" error={e.gst_number?.message}>
                    <Input {...f.register("gst_number")} placeholder="29ABCDE1234F1Z5" className="uppercase" />
                  </Field>
                  <Button disabled={upd.isPending}>{upd.isPending ? "Saving…" : "Save"}</Button>
                </form>

                <div className="border-t pt-4">
                  <Field label="Logo" hint="PNG, JPEG or WebP · max 2 MB" error={logoErr ?? undefined}>
                    <div className="flex flex-wrap items-center gap-3">
                      {shop.logo_url && (
                        <img src={shop.logo_url} alt={`${shop.name} logo`} className="size-12 rounded-lg border object-cover" />
                      )}
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-accent">
                        <Upload className="size-4" />
                        {uploadLogo.isPending ? "Uploading…" : shop.logo_url ? "Replace logo" : "Upload logo"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadLogo.isPending}
                          className="sr-only"
                          onChange={onFileChange}
                        />
                      </label>
                      {shop.logo_url && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={upd.isPending}
                          onClick={() => upd.mutate({ logo_key: null }, { onSuccess: () => toast.success("Logo removed"), onError: toastError })}
                        >
                          <Trash2 className="size-4" /> Remove
                        </Button>
                      )}
                    </div>
                  </Field>
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-[var(--gold)]" aria-hidden="true" /> AI campaign writer
              </CardTitle>
              <CardDescription>
                Optional. Drafts offer text for a segment; you always edit and approve. Everything works with this off.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-3">
              <label htmlFor="ai-writer-switch" className="text-sm">
                {shop?.ai_enabled ? "Enabled" : "Disabled"} · monthly cap per shop
              </label>
              <Switch
                id="ai-writer-switch"
                checked={!!shop?.ai_enabled}
                disabled={!shop || upd.isPending}
                onCheckedChange={(v) =>
                  upd.mutate(
                    { ai_enabled: v },
                    { onSuccess: () => toast.success(v ? "AI writer on" : "AI writer off"), onError: toastError },
                  )
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="size-4 text-primary" aria-hidden="true" /> Weekly summary email
              </CardTitle>
              <CardDescription>
                Sent every Monday at 09:00 IST with your past week&apos;s visits, points, best campaign, and wallet balance.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {weeklyQ.isLoading ? (
                <Skeleton className="h-9" />
              ) : weeklyQ.isError ? (
                <div className="flex items-center justify-between gap-2 text-sm text-destructive">
                  <span>{errMsg(weeklyQ.error)}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => weeklyQ.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="weekly-summary-switch" className="text-sm">
                    {weeklyQ.data?.subscribed
                      ? "Subscribed · Monday morning summary on"
                      : "Unsubscribed · no Monday emails"}
                  </label>
                  <Switch
                    id="weekly-summary-switch"
                    checked={Boolean(weeklyQ.data?.subscribed)}
                    disabled={!weeklyQ.data || updateWeekly.isPending}
                    onCheckedChange={(v) =>
                      updateWeekly.mutate(v, {
                        onSuccess: (res) =>
                          toast.success(
                            res.subscribed ? "Weekly summary emails turned on" : "Weekly summary emails turned off",
                          ),
                        onError: toastError,
                      })
                    }
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
