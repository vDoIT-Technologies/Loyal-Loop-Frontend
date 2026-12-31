import { useDeferredValue, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Search, UserPlus, BellOff, Download, Lock } from "lucide-react";
import { toast } from "sonner";
import { useAdjust, useEnrol, useExportMembersCsv, useMember, useMembers, useSegments, useShop } from "@/api/hooks";
import { adjustPointsSchema, enrolMemberSchema, type AdjustPointsForm, type EnrolMemberForm, type LedgerType } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadTextFile, formatDate, formatPaise, istToday } from "@/lib/utils";
import { formatPhone, maskPhone, toE164 } from "@/lib/phone";
import { applyFieldErrors, errMsg, isNotImplementedError, toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination, usePageState } from "@/hooks/usePagination";

export const LEDGER_BADGE: Record<LedgerType, "success" | "warning" | "destructive" | "secondary" | "outline"> = {
  earn: "success", bonus: "success", referral: "success", redeem: "warning", expire: "destructive", adjust: "secondary", reverse: "destructive",
};

function MemberDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: m, error } = useMember(id);
  const ledger = useClientPagination(m?.ledger);
  const adjust = useAdjust();
  const af = useForm<AdjustPointsForm>({
    resolver: zodResolver(adjustPointsSchema),
    defaultValues: { points: undefined, reason: "" },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        {error ? (
          <p className="py-6 text-center text-sm text-destructive">{errMsg(error)}</p>
        ) : !m ? <Skeleton className="h-60" /> : <>
          <DialogHeader>
            <DialogTitle>{m.customer.name ?? "Unnamed customer"}</DialogTitle>
            <DialogDescription>{formatPhone(m.customer.phone_e164)} · member since {formatDate(m.created_at)} · referral code <b>{m.referral_code}</b>
              {" · "}{m.opted_out_at ? `opted out ${formatDate(m.opted_out_at)}` : m.consent_at ? `offers consent via ${m.consent_source?.replace("_", " ")} on ${formatDate(m.consent_at)}` : "no offers consent"}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-accent p-3"><div className="text-2xl font-bold">{m.points_balance}</div><div className="text-xs text-muted-foreground">points</div></div>
            <div className="rounded-lg bg-muted p-3"><div className="text-2xl font-bold">{m.visits}</div><div className="text-xs text-muted-foreground">visits</div></div>
            <div className="rounded-lg bg-muted p-3"><div className="text-2xl font-bold">{formatPaise(m.total_spent_paise)}</div><div className="text-xs text-muted-foreground">spent</div></div>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Type</TableHead><TableHead>Detail</TableHead><TableHead className="text-right">Points</TableHead></TableRow></TableHeader>
              <TableBody>{ledger.pageItems.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="text-xs">{formatDate(l.created_at, true)}</TableCell>
                  <TableCell><Badge variant={LEDGER_BADGE[l.type]} className="capitalize">{l.type}</Badge></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{l.bill_amount_paise ? `Bill ${l.bill_no ?? ""} · ${formatPaise(l.bill_amount_paise)}` : l.note}</TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${l.points < 0 ? "text-red-600" : "text-emerald-700"}`}>{l.points > 0 ? "+" : ""}{l.points}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
            <Pagination className="mx-3 mb-3" page={ledger.page} totalPages={ledger.totalPages} total={ledger.total} onPageChange={ledger.setPage} />
          </div>
          <form className="flex flex-wrap items-start gap-2 rounded-lg border border-dashed p-3" onSubmit={af.handleSubmit((v) => {
            const parsed = adjustPointsSchema.parse(v);
            if (m.points_balance + parsed.points < 0) {
              af.setError("points", { type: "manual", message: "Balance cannot go negative" });
              return;
            }
            adjust.mutate(
              { membership_id: m.id, points: parsed.points, reason: parsed.reason.trim() },
              {
                onSuccess: () => { toast.success("Adjustment recorded in ledger + audit log"); af.reset({ points: undefined, reason: "" }); },
                onError: (err) => { applyFieldErrors(err, af.setError, ["points", "reason"]); toastError(err); },
              },
            );
          })}>
            <div className="w-32"><Field label="Adjust ±pts" error={af.formState.errors.points?.message}><Input type="number" step={1} {...af.register("points")} placeholder="-20" inputMode="numeric" /></Field></div>
            <div className="min-w-48 flex-1"><Field label="Reason (audited)" error={af.formState.errors.reason?.message}><Input {...af.register("reason")} placeholder="Wrong bill amount entered" /></Field></div>
            <Button variant="outline" className="mt-6" disabled={adjust.isPending}>Apply</Button>
          </form>
        </>}
      </DialogContent>
    </Dialog>
  );
}

function EnrolDialog({ onClose }: { onClose: () => void }) {
  const enrol = useEnrol();
  const today = istToday();
  const f = useForm<EnrolMemberForm>({
    resolver: zodResolver(enrolMemberSchema),
    defaultValues: { phone: "", name: "", birthday: "" },
  });
  const e = f.formState.errors;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { f.reset(); onClose(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Enrol customer</DialogTitle><DialogDescription>They'll get a WhatsApp welcome message with their bonus.</DialogDescription></DialogHeader>
        <form className="space-y-3" onSubmit={f.handleSubmit((v) => {
          const e164 = toE164(v.phone);
          if (!e164) { f.setError("phone", { type: "manual", message: "Enter a valid mobile number" }); return; }
          enrol.mutate(
            { phone_e164: e164, name: v.name.trim(), birthday: v.birthday?.trim() || undefined },
            {
              onSuccess: () => { toast.success("Customer enrolled"); f.reset(); onClose(); },
              onError: (err) => { applyFieldErrors(err, f.setError, ["name", "birthday"]); toastError(err); },
            },
          );
        })}>
          <Field label="Mobile number" error={e.phone?.message}><Input {...f.register("phone")} placeholder="98765 43210" inputMode="tel" /></Field>
          <Field label="Name" error={e.name?.message}><Input {...f.register("name")} /></Field>
          <Field label="Birthday (optional)" error={e.birthday?.message}><Input type="date" max={today} {...f.register("birthday")} /></Field>
          <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">Enrolling here does not opt them in to WhatsApp offers. Offers need the customer's own consent — ask them to scan your QR standee.</p>
          <DialogFooter>
            <Button disabled={enrol.isPending}>{enrol.isPending ? "Enrolling…" : "Enrol"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Customers() {
  const [q, setQ] = useState(""); const [seg, setSeg] = useState("");
  const dq = useDeferredValue(q);
  const [page, setPage] = usePageState([dq, seg]); // new search / segment → back to page 1
  const { data: res, isLoading, isPlaceholderData, error } = useMembers(dq, seg, page);
  const data = res?.items;
  const segs = useSegments();
  const { data: shop } = useShop();
  const exportCsv = useExportMembersCsv();
  const csvLocked = shop?.plan === "basic";
  const [open, setOpen] = useState<string | null>(null); const [enrol, setEnrol] = useState(false);

  const onExport = () => {
    exportCsv.mutate(undefined, {
      onSuccess: (csv) => {
        downloadTextFile(`loyalloop-members-${shop?.slug ?? "export"}.csv`, csv);
        toast.success("Members CSV exported");
      },
      onError: toastError,
    });
  };

  return (
    <>
      <PageHeader
        title="Customers"
        description={res ? `${res.total} member${res.total === 1 ? "" : "s"}${dq || seg ? " match" : ""}` : "…"}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={exportCsv.isPending || csvLocked}
              title={csvLocked ? "CSV export requires Growth or Multi-outlet plan" : "Download members CSV"}
              onClick={onExport}
            >
              {csvLocked ? <Lock aria-hidden="true" /> : <Download aria-hidden="true" />}
              {exportCsv.isPending ? "Exporting…" : csvLocked ? "Export CSV (Growth+)" : "Export CSV"}
            </Button>
            <Button onClick={() => setEnrol(true)}><UserPlus /> Enrol customer</Button>
          </>
        }
      />
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-60 flex-1"><Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <NativeSelect className="w-60" value={seg} onChange={(e) => setSeg(e.target.value)}>
              <option value="">All members</option>
              {segs.data?.map((s) => <option key={s.key} value={s.key}>{s.label} ({s.count})</option>)}
            </NativeSelect>
          </div>
          {isLoading ? <Skeleton className="h-80" /> : isNotImplementedError(error) ? (
            <EmptyState title="Customer directory coming soon" hint="Customer list & search (BE-025) is pending on the backend — you can still enrol customers above." />
          ) : error ? (
            <EmptyState title="Could not load customers" hint={errMsg(error)} />
          ) : !data?.length ? <EmptyState title="No customers match" hint="Try another search, or add points on the billing screen to auto-enrol a customer." /> : (
            <Table>
              <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Points</TableHead><TableHead className="text-right">Visits</TableHead><TableHead className="text-right">Spent</TableHead><TableHead>Last visit</TableHead><TableHead>WhatsApp</TableHead></TableRow></TableHeader>
              <TableBody>{data.map((m) => (
                <TableRow key={m.id} className="cursor-pointer" onClick={() => setOpen(m.id)}>
                  <TableCell><div className="font-medium">{m.customer.name ?? "—"}</div><div className="text-xs text-muted-foreground">{maskPhone(m.customer.phone_e164)}</div></TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{m.points_balance}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.visits}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPaise(m.total_spent_paise)}</TableCell>
                  <TableCell className="text-muted-foreground">{m.last_visit_at ? formatDate(m.last_visit_at) : "—"}</TableCell>
                  <TableCell>{m.opted_out_at ? <Badge variant="outline"><BellOff className="size-3" /> Opted out</Badge> : m.whatsapp_opt_in ? <Badge variant="success" title={`Consent: ${m.consent_source?.replace("_", " ")}`}>Opted in</Badge> : <Badge variant="secondary">No consent</Badge>}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          )}
          {res && <Pagination page={res.page} totalPages={res.total_pages} total={res.total} limit={res.limit} onPageChange={setPage} loading={isPlaceholderData} />}
        </CardContent>
      </Card>
      {open && <MemberDialog id={open} onClose={() => setOpen(null)} />}
      {enrol && <EnrolDialog onClose={() => setEnrol(false)} />}
    </>
  );
}
