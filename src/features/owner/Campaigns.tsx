import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, Sparkles, Plus, AlertTriangle, Moon, RotateCw, Lock } from "lucide-react";
import { toast } from "sonner";
import { aiWrite, estimateCampaign, useCampaigns, useCreateCampaign, useRetryCampaign, useSegments, useShop, useTemplates } from "@/api/hooks";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import { campaignSchema, type CampaignForm, type CampaignStatus, type SegmentKey } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate, formatPaise } from "@/lib/utils";
import { errMsg, isNotImplementedError, toastError } from "@/lib/errors";

const STATUS: Record<CampaignStatus, "success" | "warning" | "destructive" | "secondary" | "outline"> = { draft: "outline", scheduled: "secondary", sending: "warning", sent: "success", failed: "destructive", blocked: "destructive" };

function NewCampaign({ onClose }: { onClose: () => void }) {
  const segs = useSegments(); const tpls = useTemplates(); const shop = useShop(); const create = useCreateCampaign();
  const f = useForm<CampaignForm>({ resolver: zodResolver(campaignSchema), defaultValues: { name: "", segment_key: "not_visited_30d", template_id: "", offer: "", schedule: "now" } });
  const [segment, templateId, offer, schedule] = useWatch({ control: f.control, name: ["segment_key", "template_id", "offer", "schedule"] });
  const est = useQuery({ queryKey: ["estimate", segment], queryFn: () => estimateCampaign(segment as SegmentKey) });
  const [ai, setAi] = useState<{ loading: boolean; items: string[] }>({ loading: false, items: [] });
  const marketing = useMemo(() => tpls.data?.filter((t) => t.category === "marketing") ?? [], [tpls.data]);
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

  useEffect(() => {
    if (marketing.length > 0 && !marketing.some((t) => t.id === templateId)) {
      const firstApproved = marketing.find((t) => t.status === "approved") ?? marketing[0];
      if (firstApproved) f.setValue("template_id", firstApproved.id, { shouldValidate: true });
    }
  }, [marketing, templateId, f]);

  useEffect(() => { const s = segs.data?.find((x) => x.key === segment); if (s && !f.getValues("name")) f.setValue("name", s.label); }, [segment, segs.data, f]);

  const runAi = async () => {
    setAi({ loading: true, items: [] });
    try { const r = await aiWrite(segment as SegmentKey, offer); setAi({ loading: false, items: r.suggestions }); }
    catch (e) { setAi({ loading: false, items: [] }); toastError(e); }
  };

  const submit = f.handleSubmit((v) => {
    const selected = marketing.find((t) => t.id === v.template_id);
    if (!selected || selected.status !== "approved") {
      f.setError("template_id", { type: "manual", message: "Pick an approved marketing template" });
      return;
    }
    create.mutate(
      { name: v.name, segment_key: v.segment_key, template_id: v.template_id, offer: v.offer, scheduled_at: v.schedule === "later" && v.scheduled_at ? new Date(v.scheduled_at).toISOString() : undefined },
      {
        onSuccess: (c) => {
          if (c.status === "sent") toast.success(`Sent to ${c.recipient_count} customers · ${formatPaise(c.actual_cost_paise, { decimals: true })} debited`);
          else if (c.status === "scheduled") toast.info(c.block_reason ?? `Scheduled for ${formatDate(c.scheduled_at!, true)}`);
          else toast.error(c.block_reason ?? "Campaign blocked");
          onClose();
        },
        onError: toastError,
      },
    );
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>New WhatsApp campaign</DialogTitle><DialogDescription>Only opted-in customers receive it. Max 2 campaigns per customer per week. Nothing goes out 9 PM – 9 AM.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="grid gap-5 md:grid-cols-[1fr_260px]">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">1. Who should get it?</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {segs.data?.map((s) => (
                  <button type="button" key={s.key} onClick={() => f.setValue("segment_key", s.key)}
                    className={cn("rounded-lg border p-3 text-left text-sm transition hover:border-primary", segment === s.key && "border-primary bg-accent ring-2 ring-primary/20")}>
                    <div className="flex justify-between font-semibold">{s.label}<span className="tabular-nums">{s.reachable}</span></div>
                    <div className="text-xs text-muted-foreground">{s.description}</div>
                  </button>
                )) ?? <Skeleton className="h-40 sm:col-span-2" />}
              </div>
            </div>
            <Field label="2. WhatsApp template (Meta-approved)" error={f.formState.errors.template_id?.message}>
              {tpls.isLoading ? (
                <Skeleton className="h-9" />
              ) : tpls.isError ? (
                <p className="text-xs text-destructive">{errMsg(tpls.error)}</p>
              ) : (
                <NativeSelect {...f.register("template_id")}>
                  {marketing.map((t) => (
                    <option key={t.id} value={t.id} disabled={t.status !== "approved"}>
                      {t.name}{t.status !== "approved" ? ` — ${t.status}` : ""}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">3. Offer text</label>
                {shop.data?.ai_enabled
                  ? <Button type="button" size="sm" variant="ghost" onClick={runAi} disabled={ai.loading}><Sparkles className="text-[var(--gold)]" /> {ai.loading ? "Writing…" : "Write with AI"}</Button>
                  : <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" /> AI writer off <Link to="/app/settings" className="text-primary">(settings)</Link></span>}
              </div>
              <Textarea rows={3} {...f.register("offer")} placeholder="Get 20% off your next coffee this week." />
              {f.formState.errors.offer && <p className="text-xs text-destructive">{f.formState.errors.offer.message}</p>}
              {ai.items.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-[var(--gold)]/40 bg-amber-50/60 p-2">
                  <p className="px-1 text-[11px] font-semibold uppercase text-amber-800">AI suggestions — pick one, then edit</p>
                  {ai.items.map((s) => <button type="button" key={s} onClick={() => f.setValue("offer", s, { shouldValidate: true })} className="block w-full rounded-md bg-card p-2 text-left text-sm hover:ring-2 hover:ring-[var(--gold)]/50">{s}</button>)}
                </div>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Campaign name" error={f.formState.errors.name?.message}><Input {...f.register("name")} /></Field>
              <Field label="When">
                <NativeSelect {...f.register("schedule")}><option value="now">Send now</option><option value="later">Schedule</option></NativeSelect>
              </Field>
              {schedule === "later" && <Field label="Send at"><Input type="datetime-local" {...f.register("scheduled_at")} /></Field>}
            </div>
          </div>

          <aside className="space-y-3">
            <div className="rounded-2xl bg-[#e5ddd5] p-3">
              <p className="mb-2 text-center text-[11px] font-semibold text-black/50">Preview</p>
              <div className="rounded-lg rounded-tl-none bg-white p-2.5 text-sm whitespace-pre-wrap shadow-sm">{preview}</div>
            </div>
            <div className="space-y-1.5 rounded-lg border p-3 text-sm">
              {est.isLoading || !est.data ? <Skeleton className="h-24" /> : <>
                <div className="flex justify-between"><span>In segment</span><b>{est.data.count}</b></div>
                <div className="flex justify-between text-muted-foreground"><span>Excluded (opt-out / weekly cap)</span><span>−{est.data.excluded}</span></div>
                <div className="flex justify-between"><span>Will receive</span><b>{est.data.reachable}</b></div>
                <div className="flex justify-between border-t pt-1.5"><span>Estimated cost</span><b>{formatPaise(est.data.estimated_cost_paise, { decimals: true })}</b></div>
                <div className="flex justify-between text-muted-foreground"><span>Wallet</span><span>{formatPaise(est.data.wallet_balance_paise, { decimals: true })}</span></div>
                {short && <p className="flex gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-700"><AlertTriangle className="size-4 shrink-0" />Wallet too low — campaign will be blocked. <Link to="/app/wallet" className="font-semibold underline">Top up</Link></p>}
                {est.data.quiet_hours && schedule === "now" && <p className="flex gap-1.5 rounded-md bg-indigo-50 p-2 text-xs text-indigo-700"><Moon className="size-4 shrink-0" />Quiet hours now — will auto-send at 9 AM.</p>}
              </>}
            </div>
            <Button className="w-full" disabled={create.isPending || !est.data?.reachable}>{create.isPending ? "Sending…" : schedule === "later" ? "Schedule campaign" : "Send campaign"}</Button>
            {create.isError && <p className="text-xs text-destructive">{errMsg(create.error)}</p>}
          </aside>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Campaigns() {
  const [page, setPage] = usePageState();
  const { data: res, isLoading, isError, error, isPlaceholderData } = useCampaigns(page); const tpls = useTemplates(); const shop = useShop(); const retry = useRetryCampaign();
  const data = res?.items;
  const [open, setOpen] = useState(false);
  const basic = shop.data?.plan === "basic";
  const campaignsUnavailable = isError && isNotImplementedError(error);
  const marketingTemplates = useMemo(() => tpls.data?.filter((t) => t.category === "marketing") ?? [], [tpls.data]);
  return (
    <>
      <PageHeader title="Campaigns" description="Targeted WhatsApp offers to ready-made groups"
        actions={<Button onClick={() => setOpen(true)} disabled={basic || campaignsUnavailable}><Plus /> New campaign</Button>} />
      {basic && <Card className="mb-4 border-amber-300 bg-amber-50"><CardContent className="pt-5 text-sm">Campaigns are on <b>Growth</b> and <b>Multi-outlet</b>. <Link to="/app/subscription" className="font-semibold text-primary">Upgrade →</Link></CardContent></Card>}
      <Card><CardContent className="pt-5">
        {isLoading ? <Skeleton className="h-40" /> : isError ? (
          isNotImplementedError(error) ? (
            <EmptyState icon={<Megaphone />} title="Campaigns API not enabled yet" hint="Campaign sending & segments (BE-041–BE-043) are pending on the backend. Marketing WhatsApp templates loaded below are live." />
          ) : (
            <p className="text-sm text-destructive">{errMsg(error)}</p>
          )
        ) : !data?.length ? <EmptyState icon={<Megaphone />} title="No campaigns yet" hint="Start with 'Not visited in 30 days' — it's the quickest win." /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Campaign</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Recipients</TableHead><TableHead className="text-right">Read</TableHead><TableHead className="text-right">Came back</TableHead><TableHead className="text-right">Cost</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{data.map((c) => (
              <TableRow key={c.id}>
                <TableCell><div className="font-medium">{c.name}</div><div className="max-w-xs truncate text-xs text-muted-foreground">{c.block_reason ?? `${c.variables.offer ?? ""}`}</div></TableCell>
                <TableCell><Badge variant={STATUS[c.status]} className="capitalize">{c.status}</Badge>{c.scheduled_at && c.status === "scheduled" && <div className="mt-1 text-xs text-muted-foreground">{formatDate(c.scheduled_at, true)}</div>}</TableCell>
                <TableCell className="text-right tabular-nums">{c.recipient_count}</TableCell>
                <TableCell className="text-right tabular-nums">{c.read}</TableCell>
                <TableCell className="text-right tabular-nums">{c.came_back}</TableCell>
                <TableCell className="text-right tabular-nums">{formatPaise(c.actual_cost_paise || c.estimated_cost_paise, { decimals: true })}</TableCell>
                <TableCell>{c.status === "blocked" && <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(c.id, { onSuccess: (r) => r.status === "sent" ? toast.success("Campaign sent") : toast.error(r.block_reason ?? "Still blocked"), onError: toastError })}><RotateCw /> Retry</Button>}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
        {res && <Pagination className="mt-2" page={res.page} totalPages={res.total_pages} total={res.total} limit={res.limit} onPageChange={setPage} loading={isPlaceholderData} />}
      </CardContent></Card>

      <Card className="mt-6">
        <CardContent className="pt-5">
          <div className="mb-3">
            <h2 className="font-semibold">Marketing WhatsApp templates</h2>
            <p className="text-xs text-muted-foreground">Live Meta-approved and pending marketing templates available for campaigns</p>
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
                    <Badge variant="outline" className="uppercase">{t.language}</Badge>
                    <Badge variant={t.status === "approved" ? "success" : t.status === "pending" ? "warning" : "destructive"} className="ml-auto capitalize">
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
