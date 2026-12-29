import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, Sparkles, Plus, AlertTriangle, Moon, RotateCw, Lock } from "lucide-react";
import { toast } from "sonner";
import {
  aiWrite,
  estimateCampaign,
  useCampaigns,
  useCreateCampaign,
  useRetryCampaign,
  useSegments,
  useShop,
  useTemplates,
} from "@/api/hooks";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import {
  AI_GOAL_MAX_LENGTH,
  campaignSchema,
  MAX_CAMPAIGN_SCHEDULE_DAYS,
  type Campaign,
  type CampaignForm,
  type CampaignStatus,
  type SegmentKey,
  type WhatsAppTemplate,
} from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, FieldError, Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise, isQuietHoursIst } from "@/lib/utils";
import { applyFieldErrors, errMsg, toastError } from "@/lib/errors";

const STATUS: Record<CampaignStatus, "success" | "warning" | "destructive" | "secondary" | "outline"> = {
  draft: "outline",
  scheduled: "secondary",
  sending: "warning",
  sent: "success",
  failed: "destructive",
  blocked: "destructive",
};

function notifyCampaignOutcome(c: Campaign, action: "create" | "retry") {
  if (c.status === "sent") {
    toast.success(`Sent to ${c.recipient_count} customers · ${formatPaise(c.actual_cost_paise, { decimals: true })} debited`);
    return;
  }
  if (c.status === "sending") {
    toast.success(
      action === "retry"
        ? "Campaign re-queued — sending to customers shortly."
        : "Campaign queued — sending to customers shortly.",
    );
    return;
  }
  if (c.status === "scheduled") {
    toast.info(c.block_reason ?? `Scheduled for ${formatDate(c.scheduled_at!, true)}`);
    return;
  }
  toast.error(c.block_reason ?? (action === "retry" ? "Still blocked" : "Campaign blocked"));
}

const toLocalDatetimeInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const DEFAULT_TEMPLATE_BY_SEGMENT: Partial<Record<SegmentKey, string>> = {
  not_visited_30d: "we_miss_you",
  birthday_this_week: "birthday_treat",
};

function pickDefaultTemplate(marketing: WhatsAppTemplate[], segment: SegmentKey): WhatsAppTemplate | undefined {
  const preferredName = DEFAULT_TEMPLATE_BY_SEGMENT[segment] ?? "general_offer";
  const approved = marketing.filter((t) => t.status === "approved");
  return (
    approved.find((t) => t.name === preferredName) ??
    approved.find((t) => t.name === "general_offer") ??
    approved[0] ??
    marketing.find((t) => t.name === preferredName) ??
    marketing[0]
  );
}

function NewCampaign({ onClose }: { onClose: () => void }) {
  const segs = useSegments();
  const tpls = useTemplates();
  const shop = useShop();
  const create = useCreateCampaign();

  const f = useForm<CampaignForm>({
    resolver: zodResolver(campaignSchema),
    defaultValues: {
      name: "",
      segment_key: "not_visited_30d",
      template_id: "",
      offer: "",
      schedule: "now",
      scheduled_at: "",
    },
  });

  const [segment, templateId, offer, schedule, scheduledAtRaw] = useWatch({
    control: f.control,
    name: ["segment_key", "template_id", "offer", "schedule", "scheduled_at"],
  });

  const est = useQuery({
    queryKey: ["estimate", segment],
    queryFn: () => estimateCampaign(segment as SegmentKey),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const [templatePickedByUser, setTemplatePickedByUser] = useState(false);

  const [ai, setAi] = useState<{ loading: boolean; items: string[]; error: string | null }>({
    loading: false,
    items: [],
    error: null,
  });

  const marketing = useMemo(() => tpls.data?.filter((t) => t.category === "marketing") ?? [], [tpls.data]);
  const hasApprovedMarketing = useMemo(() => marketing.some((t) => t.status === "approved"), [marketing]);
  const tpl = marketing.find((t) => t.id === templateId);

  const preview = useMemo(
    () =>
      (tpl?.body ?? "")
        .replaceAll("{{name}}", "Priya")
        .replaceAll("{{shop}}", shop.data?.name ?? "")
        .replaceAll("{{offer}}", offer || "…your offer…"),
    [tpl, offer, shop.data],
  );

  const short = est.data ? est.data.estimated_cost_paise > est.data.wallet_balance_paise : false;
  const scheduledQuietHours = useMemo(() => {
    if (schedule !== "later" || !scheduledAtRaw?.trim()) return false;
    const dt = new Date(scheduledAtRaw);
    return !Number.isNaN(dt.getTime()) && isQuietHoursIst(dt);
  }, [schedule, scheduledAtRaw]);

  useEffect(() => {
    if (marketing.length === 0) return;
    const currentApproved = marketing.some((t) => t.id === templateId && t.status === "approved");
    if (templatePickedByUser && currentApproved) return;

    const preferred = pickDefaultTemplate(marketing, segment as SegmentKey);
    if (preferred && preferred.id !== templateId) {
      f.setValue("template_id", preferred.id, { shouldValidate: true });
    }
  }, [marketing, segment, templateId, templatePickedByUser, f]);

  useEffect(() => {
    const s = segs.data?.find((x) => x.key === segment);
    if (!s) return;
    const currentName = f.getValues("name").trim();
    const isAutoLabel = !currentName || segs.data?.some((x) => x.label === currentName);
    if (isAutoLabel) {
      f.setValue("name", s.label);
    }
  }, [segment, segs.data, f]);

  const runAi = async () => {
    setAi({ loading: true, items: [], error: null });
    try {
      const goal = offer.trim().slice(0, AI_GOAL_MAX_LENGTH) || undefined;
      const r = await aiWrite(segment as SegmentKey, goal);
      setAi({ loading: false, items: r.suggestions, error: null });
    } catch (e) {
      const msg = errMsg(e);
      setAi({ loading: false, items: [], error: msg });
      toast.error(msg);
    }
  };

  const submit = f.handleSubmit((values) => {
    const parsed = campaignSchema.parse(values);
    const selected = marketing.find((t) => t.id === parsed.template_id);
    if (!selected || selected.status !== "approved") {
      f.setError("template_id", { type: "manual", message: "Pick an approved marketing template" });
      return;
    }

    create.mutate(
      {
        name: parsed.name,
        segment_key: parsed.segment_key,
        template_id: parsed.template_id,
        offer: parsed.offer,
        scheduled_at:
          parsed.schedule === "later" && parsed.scheduled_at
            ? new Date(parsed.scheduled_at).toISOString()
            : undefined,
      },
      {
        onSuccess: (c) => {
          notifyCampaignOutcome(c, "create");
          onClose();
        },
        onError: (err) => {
          applyFieldErrors(err, f.setError, ["name", "segment_key", "template_id", "offer", "scheduled_at"]);
          toastError(err);
        },
      },
    );
  });

  const minScheduleInput = toLocalDatetimeInput(new Date(Date.now() + 60_000));
  const maxScheduleInput = toLocalDatetimeInput(new Date(Date.now() + MAX_CAMPAIGN_SCHEDULE_DAYS * 86_400_000));
  const e = f.formState.errors;

  return (
    <Dialog open onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New WhatsApp campaign</DialogTitle>
          <DialogDescription>
            Only opted-in customers receive it. Max 2 campaigns per customer per week. Nothing goes out 9 PM – 9 AM IST.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-5 md:grid-cols-[1fr_260px]">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">1. Who should get it?</p>
              {segs.isLoading ? (
                <Skeleton className="h-40" />
              ) : segs.isError ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border p-3 text-xs text-destructive">
                  <span>{errMsg(segs.error)}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => segs.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {segs.data?.map((s) => (
                    <button
                      type="button"
                      key={s.key}
                      onClick={() => f.setValue("segment_key", s.key, { shouldValidate: true })}
                      className={cn(
                        "rounded-lg border p-3 text-left text-sm transition hover:border-primary",
                        segment === s.key && "border-primary bg-accent ring-2 ring-primary/20",
                      )}
                    >
                      <div className="flex justify-between font-semibold">
                        <span>{s.label}</span>
                        <span className="tabular-nums">{s.reachable}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{s.description}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Field htmlFor="campaign-template" label="2. WhatsApp template (Meta-approved)" error={e.template_id?.message}>
              {tpls.isLoading ? (
                <Skeleton className="h-9" />
              ) : tpls.isError ? (
                <div className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs text-destructive">
                  <span>{errMsg(tpls.error)}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => tpls.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : !marketing.length ? (
                <p className="text-xs text-destructive">No marketing templates configured.</p>
              ) : (
                <>
                  <NativeSelect
                    id="campaign-template"
                    {...f.register("template_id", {
                      onChange: () => setTemplatePickedByUser(true),
                    })}
                  >
                    {marketing.map((t) => (
                      <option key={t.id} value={t.id} disabled={t.status !== "approved"}>
                        {t.name}
                        {t.status !== "approved" ? ` — ${t.status}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                  {!hasApprovedMarketing && (
                    <p className="text-xs text-amber-700">
                      No approved marketing template available — ask Super Admin to approve one.
                    </p>
                  )}
                </>
              )}
            </Field>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="campaign-offer" className="text-sm font-medium">
                  3. Offer text
                </label>
                {shop.data?.ai_enabled ? (
                  <Button type="button" size="sm" variant="ghost" onClick={runAi} disabled={ai.loading}>
                    <Sparkles className="text-[var(--gold)]" /> {ai.loading ? "Writing…" : "Write with AI"}
                  </Button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="size-3" /> AI writer off{" "}
                    <Link to="/app/settings" className="text-primary">
                      (settings)
                    </Link>
                  </span>
                )}
              </div>
              <Textarea
                id="campaign-offer"
                rows={3}
                aria-invalid={Boolean(e.offer)}
                {...f.register("offer")}
                placeholder="Get 20% off your next coffee this week."
              />
              <FieldError message={e.offer?.message} />
              {ai.error && <p className="text-xs text-amber-700">{ai.error}</p>}
              {ai.items.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-[var(--gold)]/40 bg-amber-50/60 p-2">
                  <p className="px-1 text-[11px] font-semibold uppercase text-amber-800">
                    AI suggestions — pick one, then edit
                  </p>
                  {ai.items.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => f.setValue("offer", s, { shouldValidate: true })}
                      className="block w-full rounded-md bg-card p-2 text-left text-sm hover:ring-2 hover:ring-[var(--gold)]/50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field htmlFor="campaign-name" label="Campaign name" error={e.name?.message}>
                <Input id="campaign-name" aria-invalid={Boolean(e.name)} {...f.register("name")} />
              </Field>
              <Field htmlFor="campaign-schedule" label="When" error={e.schedule?.message}>
                <NativeSelect id="campaign-schedule" {...f.register("schedule")}>
                  <option value="now">Send now</option>
                  <option value="later">Schedule</option>
                </NativeSelect>
              </Field>
              {schedule === "later" && (
                <Field
                  htmlFor="campaign-scheduled-at"
                  label="Send at"
                  hint={`Future date within ${MAX_CAMPAIGN_SCHEDULE_DAYS} days`}
                  error={e.scheduled_at?.message}
                >
                  <Input
                    id="campaign-scheduled-at"
                    type="datetime-local"
                    min={minScheduleInput}
                    max={maxScheduleInput}
                    aria-invalid={Boolean(e.scheduled_at)}
                    {...f.register("scheduled_at")}
                  />
                </Field>
              )}
            </div>
          </div>

          <aside className="space-y-3">
            <div className="rounded-2xl bg-[#e5ddd5] p-3">
              <p className="mb-2 text-center text-[11px] font-semibold text-black/50">Preview</p>
              <div className="whitespace-pre-wrap rounded-lg rounded-tl-none bg-white p-2.5 text-sm shadow-sm">
                {preview || "Select a template to preview your message."}
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border p-3 text-sm">
              {est.isLoading ? (
                <Skeleton className="h-24" />
              ) : est.isError ? (
                <div className="space-y-2 text-xs text-destructive">
                  <p>{errMsg(est.error)}</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => est.refetch()}>
                    Retry estimate
                  </Button>
                </div>
              ) : !est.data ? (
                <Skeleton className="h-24" />
              ) : (
                <>
                  <div className="flex justify-between">
                    <span>In segment</span>
                    <b>{est.data.count}</b>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Excluded (opt-out / weekly cap)</span>
                    <span>−{est.data.excluded}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Will receive</span>
                    <b>{est.data.reachable}</b>
                  </div>
                  <div className="flex justify-between border-t pt-1.5">
                    <span>Estimated cost</span>
                    <b>{formatPaise(est.data.estimated_cost_paise, { decimals: true })}</b>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Wallet</span>
                    <span>{formatPaise(est.data.wallet_balance_paise, { decimals: true })}</span>
                  </div>
                  {est.data.reachable === 0 && (
                    <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                      No reachable customers in this segment right now.
                    </p>
                  )}
                  {short && (
                    <p className="flex gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-700">
                      <AlertTriangle className="size-4 shrink-0" />
                      Wallet too low — campaign will be blocked.{" "}
                      <Link to="/app/wallet" className="font-semibold underline">
                        Top up
                      </Link>
                    </p>
                  )}
                  {((est.data.quiet_hours && schedule === "now") || scheduledQuietHours) && (
                    <p className="flex gap-1.5 rounded-md bg-indigo-50 p-2 text-xs text-indigo-700">
                      <Moon className="size-4 shrink-0" />
                      Quiet hours (9 PM – 9 AM IST) — will send at 09:00 IST.
                    </p>
                  )}
                </>
              )}
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={create.isPending || est.isLoading || est.isError || !est.data?.reachable || !hasApprovedMarketing}
            >
              {create.isPending ? "Sending…" : schedule === "later" ? "Schedule campaign" : "Send campaign"}
            </Button>
            {create.isError && <p className="text-xs text-destructive">{errMsg(create.error)}</p>}
          </aside>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Campaigns() {
  const [page, setPage] = usePageState();
  const campaignsQ = useCampaigns(page);
  const tpls = useTemplates();
  const shop = useShop();
  const retry = useRetryCampaign();
  const res = campaignsQ.data;
  const data = res?.items;
  const [open, setOpen] = useState(false);

  const basic = shop.data?.plan === "basic";
  const suspended = shop.data?.status === "suspended";
  const marketingTemplates = useMemo(() => tpls.data?.filter((t) => t.category === "marketing") ?? [], [tpls.data]);

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Targeted WhatsApp offers to ready-made groups"
        actions={
          <Button onClick={() => setOpen(true)} disabled={!shop.data || basic || suspended}>
            <Plus /> New campaign
          </Button>
        }
      />
      {basic && (
        <Card className="mb-4 border-amber-300 bg-amber-50">
          <CardContent className="pt-5 text-sm">
            Campaigns are on <b>Growth</b> and <b>Multi-outlet</b>.{" "}
            <Link to="/app/subscription" className="font-semibold text-primary">
              Upgrade →
            </Link>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="pt-5">
          {campaignsQ.isLoading ? (
            <Skeleton className="h-40" />
          ) : campaignsQ.isError ? (
            <div className="flex items-center justify-between gap-3 py-4 text-sm text-destructive">
              <span>{errMsg(campaignsQ.error)}</span>
              <Button size="sm" variant="outline" onClick={() => campaignsQ.refetch()}>
                Retry
              </Button>
            </div>
          ) : !data?.length ? (
            <EmptyState
              icon={<Megaphone />}
              title="No campaigns yet"
              hint="Start with 'Not visited in 30 days' — it's the quickest win."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Recipients</TableHead>
                  <TableHead className="text-right">Read</TableHead>
                  <TableHead className="text-right">Came back</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((c) => {
                  const retrying = retry.isPending && retry.variables === c.id;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        <div className="max-w-xs truncate text-xs text-muted-foreground">
                          {c.block_reason ?? `${c.variables.offer ?? ""}`}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS[c.status]} className="capitalize">
                          {c.status}
                        </Badge>
                        {c.scheduled_at && c.status === "scheduled" && (
                          <div className="mt-1 text-xs text-muted-foreground">{formatDate(c.scheduled_at, true)}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.status === "sending" ? "Sending…" : c.recipient_count}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.read}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.came_back}
                        {c.revenue_paise > 0 && (
                          <div className="text-xs text-muted-foreground">{formatPaise(c.revenue_paise)}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPaise(c.actual_cost_paise || c.estimated_cost_paise, { decimals: true })}
                      </TableCell>
                      <TableCell>
                        {c.status === "blocked" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={retrying || suspended}
                            onClick={() =>
                              retry.mutate(c.id, {
                                onSuccess: (r) => notifyCampaignOutcome(r, "retry"),
                                onError: toastError,
                              })
                            }
                          >
                            <RotateCw className={retrying ? "animate-spin" : ""} /> {retrying ? "Retrying…" : "Retry"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {res && (
            <Pagination
              className="mt-2"
              page={res.page}
              totalPages={res.total_pages}
              total={res.total}
              limit={res.limit}
              onPageChange={setPage}
              loading={campaignsQ.isPlaceholderData}
            />
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardContent className="pt-5">
          <div className="mb-3">
            <h2 className="font-semibold">Marketing WhatsApp templates</h2>
            <p className="text-xs text-muted-foreground">
              Live Meta-approved and pending marketing templates available for campaigns
            </p>
          </div>
          {tpls.isLoading ? (
            <Skeleton className="h-32" />
          ) : tpls.isError ? (
            <p className="text-sm text-destructive">{errMsg(tpls.error)}</p>
          ) : !marketingTemplates.length ? (
            <p className="text-sm text-muted-foreground">No marketing templates configured.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {marketingTemplates.map((t) => (
                <div key={t.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold">{t.name}</span>
                    <Badge variant={t.category === "marketing" ? "outline" : "secondary"}>{t.category}</Badge>
                    <Badge variant="outline" className="uppercase">
                      {t.language}
                    </Badge>
                    <Badge
                      variant={t.status === "approved" ? "success" : t.status === "pending" ? "warning" : "destructive"}
                      className="ml-auto capitalize"
                    >
                      {t.status}
                    </Badge>
                  </div>
                  <p className="rounded bg-muted/60 p-2 text-xs text-muted-foreground">{t.body}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {open && <NewCampaign onClose={() => setOpen(false)} />}
    </>
  );
}
