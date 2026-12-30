import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router";
import { Plus, MapPin, Mail } from "lucide-react";
import { toast } from "sonner";
import { useCreateOutlet, useInviteStaff, useOutlets, useStaff, useToggleStaff } from "@/api/hooks";
import { outletSchema, staffSchema, type OutletForm, type StaffForm } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, Skeleton } from "@/components/ui/misc";
import { applyFieldErrors, toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";


export default function Team() {
  const staff = useStaff(); const outlets = useOutlets(); const invite = useInviteStaff(); const toggle = useToggleStaff(); const addOutlet = useCreateOutlet();
  const [inv, setInv] = useState(false); const [out, setOut] = useState(false);
  const f = useForm<StaffForm>({ resolver: zodResolver(staffSchema), defaultValues: { name: "", email: "", outlet_id: "" } });
  const of = useForm<OutletForm>({ resolver: zodResolver(outletSchema), defaultValues: { name: "", address: "" } });
  const staffPg = useClientPagination(staff.data); const outletPg = useClientPagination(outlets.data);
  const outletName = (id: string | null) => outlets.data?.find((o) => o.id === id)?.name ?? "—";

  return (
    <>
      <PageHeader title="Staff & outlets" description="Staff log in to the billing screen for their outlet" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between"><div><CardTitle>Staff</CardTitle><CardDescription>Can add points, redeem, enrol, view balances</CardDescription></div><Button size="sm" onClick={() => setInv(true)}><Plus /> Invite</Button></CardHeader>
          <CardContent className="space-y-2">
            {!staff.data ? <Skeleton className="h-32" /> : staff.data.length === 0 ? <EmptyState title="No staff yet" hint="Invite your cashier — they get an email with a login link." /> : staffPg.pageItems.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="grid size-9 place-items-center rounded-full bg-accent font-bold text-primary">{s.name[0]}</div>
                <div className="min-w-0 flex-1"><div className="font-medium">{s.name}</div><div className="text-xs wrap-anywhere text-muted-foreground">{s.email} · {outletName(s.outlet_id)}</div></div>
                {s.invite_expires_at && <Badge variant="warning">{Date.parse(s.invite_expires_at) > Date.now() ? "Invite pending" : "Invite expired"}</Badge>}
                {!s.active && <Badge variant="outline">Disabled</Badge>}
                <Switch aria-label={`${s.name} can sign in`} checked={s.active} onCheckedChange={(v) => toggle.mutate({ id: s.id, active: v }, { onError: toastError })} />
              </div>
            ))}
            <Pagination page={staffPg.page} totalPages={staffPg.totalPages} total={staffPg.total} onPageChange={staffPg.setPage} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-start justify-between"><div><CardTitle>Outlets</CardTitle><CardDescription>1 on Basic/Growth · up to 10 on Multi-outlet</CardDescription></div><Button size="sm" variant="outline" onClick={() => setOut(true)}><Plus /> Add outlet</Button></CardHeader>
          <CardContent className="space-y-2">
            {!outlets.data ? <Skeleton className="h-24" /> : outletPg.pageItems.map((o) => (
              <div key={o.id} className="flex items-start gap-3 rounded-lg border p-3"><MapPin className="mt-0.5 size-4 text-primary" /><div><div className="font-medium">{o.name}</div><div className="text-xs text-muted-foreground">{o.address}</div></div></div>
            ))}
            <Pagination page={outletPg.page} totalPages={outletPg.totalPages} total={outletPg.total} onPageChange={outletPg.setPage} />
          </CardContent>
        </Card>
      </div>

      <Dialog open={inv} onOpenChange={setInv}>
        <DialogContent>
          <DialogHeader><DialogTitle>Invite staff</DialogTitle><DialogDescription>We'll email an invite (Nodemailer) with a set-password link.</DialogDescription></DialogHeader>
          <form className="space-y-3" onSubmit={f.handleSubmit((v) => invite.mutate(
            { name: v.name.trim(), email: v.email.trim(), outlet_id: v.outlet_id },
            {
              onSuccess: (u) => {
                toast.success(`Invite sent to ${u.invite_sent_to}`, {
                  icon: <Mail className="size-4" />,
                  ...(u.dev_invite_link ? { description: <Link to={u.dev_invite_link} className="underline">Open dev invite link</Link>, duration: 10_000 } : {}),
                });
                f.reset();
                setInv(false);
              },
              onError: (err) => {
                applyFieldErrors(err, f.setError, ["name", "email", "outlet_id"]);
                toastError(err);
              },
            },
          ))}>
            <Field label="Name" error={f.formState.errors.name?.message}><Input {...f.register("name")} /></Field>
            <Field label="Email" error={f.formState.errors.email?.message}><Input type="email" {...f.register("email")} /></Field>
            <Field label="Outlet" error={f.formState.errors.outlet_id?.message}><NativeSelect {...f.register("outlet_id")}><option value="">Select…</option>{outlets.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect></Field>
            <DialogFooter><Button disabled={invite.isPending}>Send invite</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={out} onOpenChange={(open) => { setOut(open); if (!open) of.reset(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add outlet</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={of.handleSubmit((v) => addOutlet.mutate(
            { name: v.name.trim(), address: v.address.trim() },
            {
              onSuccess: () => { toast.success("Outlet added"); of.reset(); setOut(false); },
              onError: (err) => {
                applyFieldErrors(err, of.setError, ["name", "address"]);
                toastError(err);
              },
            },
          ))}>
            <Field label="Name" error={of.formState.errors.name?.message}><Input {...of.register("name")} placeholder="Koramangala" /></Field>
            <Field label="Address" error={of.formState.errors.address?.message}><Input {...of.register("address")} placeholder="5th Block, Bengaluru" /></Field>
            <DialogFooter><Button disabled={addOutlet.isPending}>{addOutlet.isPending ? "Adding…" : "Add"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
