import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Gift, Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useSaveReward, useSaveRule, useRewards, useRule } from "@/api/hooks";
import { rewardSchema, ruleSchema, type Reward, type RewardForm, type RuleForm } from "@/api/types";
import { PageHeader } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, Skeleton } from "@/components/ui/misc";
import { applyFieldErrors, toastError } from "@/lib/errors";
import { Pagination } from "@/components/ui/pagination";
import { useClientPagination } from "@/hooks/usePagination";


function RulesCard() {
  const { data: rule } = useRule(); const save = useSaveRule();
  const f = useForm<RuleForm>({ resolver: zodResolver(ruleSchema) });
  useEffect(() => {
    if (rule) f.reset({
      points_per_100_rupees: rule.points_per_100_rupees, min_bill_rupees: rule.min_bill_paise / 100, expiry_days: rule.expiry_days,
      welcome_bonus: rule.welcome_bonus, referral_bonus: rule.referral_bonus, birthday_bonus: rule.birthday_bonus,
      max_bill_rupees: rule.max_bill_paise / 100, staff_daily_points_limit: rule.staff_daily_points_limit,
    });
  }, [rule, f]);
  const per = Number(useWatch({ control: f.control, name: "points_per_100_rupees" }) ?? 0);
  const e = f.formState.errors;
  if (!rule) return <Skeleton className="h-96" />;

  return (
    <Card>
      <CardHeader><CardTitle>Earning rules</CardTitle><CardDescription>Example: a ₹500 bill earns <b className="text-primary">{Math.floor(5 * per)} points</b>. Old points keep the rule they were earned under (rule snapshot).</CardDescription></CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={f.handleSubmit((v) => {
          const p = ruleSchema.parse(v);
          save.mutate({
            points_per_100_rupees: p.points_per_100_rupees, min_bill_paise: Math.round(p.min_bill_rupees * 100), expiry_days: p.expiry_days,
            welcome_bonus: p.welcome_bonus, referral_bonus: p.referral_bonus, birthday_bonus: p.birthday_bonus,
            max_bill_paise: Math.round(p.max_bill_rupees * 100), staff_daily_points_limit: p.staff_daily_points_limit,
          }, {
            onSuccess: () => toast.success("Rules saved"),
            onError: (err) => {
              applyFieldErrors(err, f.setError, [
                "points_per_100_rupees", "expiry_days", "welcome_bonus", "referral_bonus", "birthday_bonus", "staff_daily_points_limit",
              ]);
              toastError(err);
            },
          });
        })}>
          <Field label="Points per ₹100" error={e.points_per_100_rupees?.message}><Input type="number" min={1} max={100} {...f.register("points_per_100_rupees")} /></Field>
          <Field label="Minimum bill (₹)" error={e.min_bill_rupees?.message}><Input type="number" min={0} step="0.01" {...f.register("min_bill_rupees")} /></Field>
          <Field label="Points expire after (days)" hint="0 = never" error={e.expiry_days?.message}><Input type="number" min={0} max={1095} {...f.register("expiry_days")} /></Field>
          <Field label="Welcome bonus (pts)" error={e.welcome_bonus?.message}><Input type="number" min={0} {...f.register("welcome_bonus")} /></Field>
          <Field label="Referral bonus (pts, both get it)" error={e.referral_bonus?.message}><Input type="number" min={0} {...f.register("referral_bonus")} /></Field>
          <Field label="Birthday bonus (pts)" error={e.birthday_bonus?.message}><Input type="number" min={0} {...f.register("birthday_bonus")} /></Field>
          <div className="col-span-full mt-2 rounded-lg border border-dashed p-4">
            <p className="mb-3 text-sm font-semibold">Fraud guards</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Max bill amount (₹)" hint="Larger bills are rejected at the counter" error={e.max_bill_rupees?.message}><Input type="number" min={1} step="0.01" {...f.register("max_bill_rupees")} /></Field>
              <Field label="Daily points limit per staff" error={e.staff_daily_points_limit?.message}><Input type="number" min={1} {...f.register("staff_daily_points_limit")} /></Field>
            </div>
          </div>
          <div className="col-span-full flex justify-end"><Button disabled={save.isPending || !f.formState.isDirty}>{save.isPending ? "Saving…" : "Save rules"}</Button></div>
        </form>
      </CardContent>
    </Card>
  );
}

function RewardDialog({ reward, onClose }: { reward: Partial<Reward> | null; onClose: () => void }) {
  const save = useSaveReward();
  const rf = useForm<RewardForm>({
    resolver: zodResolver(rewardSchema),
    defaultValues: {
      title: reward?.title ?? "",
      points_cost: reward?.points_cost ?? 100,
      active: reward?.active ?? true,
    },
  });
  const e = rf.formState.errors;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{reward?.id ? "Edit reward" : "New reward"}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={rf.handleSubmit((v) => {
          const parsed = rewardSchema.parse(v);
          save.mutate(
            { id: reward?.id, title: parsed.title.trim(), points_cost: parsed.points_cost, active: parsed.active },
            {
              onSuccess: () => { toast.success("Reward saved"); onClose(); },
              onError: (err) => {
                applyFieldErrors(err, rf.setError, ["title", "points_cost", "active"]);
                toastError(err);
              },
            },
          );
        })}>
          <Field label="Reward" error={e.title?.message}><Input {...rf.register("title")} placeholder="Free cappuccino" /></Field>
          <Field label="Points needed" error={e.points_cost?.message}><Input type="number" min={1} step={1} {...rf.register("points_cost")} /></Field>
          <DialogFooter><Button disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RewardsCard() {
  const { data } = useRewards(); const save = useSaveReward();
  const pg = useClientPagination(data);
  const [edit, setEdit] = useState<Partial<Reward> | null | false>(false);
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between">
        <div><CardTitle>Rewards catalogue</CardTitle><CardDescription>Customers redeem with a WhatsApp OTP at the counter.</CardDescription></div>
        <Button size="sm" onClick={() => setEdit(null)}><Plus /> Add</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {!data ? <Skeleton className="h-40" /> : data.length === 0 ? <EmptyState icon={<Gift />} title="No rewards yet" hint="Add something simple like a free drink." /> :
          pg.pageItems.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-lg border p-3">
              <div className="grid size-10 place-items-center rounded-lg bg-amber-100 text-sm font-bold text-amber-800">{r.points_cost}</div>
              <div className="flex-1"><div className={`font-medium ${r.active ? "" : "text-muted-foreground line-through"}`}>{r.title}</div><div className="text-xs text-muted-foreground">{r.points_cost} points</div></div>
              <Button size="icon" variant="ghost" aria-label={`Edit ${r.title}`} onClick={() => setEdit(r)}><Pencil /></Button>
              <Switch aria-label={`${r.title} is active`} checked={r.active} onCheckedChange={(v) => save.mutate({ ...r, active: v }, { onError: toastError })} />
            </div>
          ))}
        <Pagination page={pg.page} totalPages={pg.totalPages} total={pg.total} onPageChange={pg.setPage} />
      </CardContent>
      {edit !== false && <RewardDialog reward={edit} onClose={() => setEdit(false)} />}
    </Card>
  );
}

export default function Loyalty() {
  return (
    <>
      <PageHeader title="Rules & rewards" description="How customers earn and what they can claim" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]"><RulesCard /><RewardsCard /></div>
    </>
  );
}
