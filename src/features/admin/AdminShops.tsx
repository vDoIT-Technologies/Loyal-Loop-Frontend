import { toast } from "sonner";
import { useAdminShops, useAdminUpdateShop } from "@/api/hooks";
import type { ShopStatus } from "@/api/types";
import { PageHeader, Stat } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatPaise } from "@/lib/utils";
import { toastError } from "@/lib/errors";

const ST: Record<ShopStatus, "success" | "warning" | "destructive" | "secondary"> = { active: "success", trial: "warning", past_due: "destructive", suspended: "destructive" };

export default function AdminShops() {
  const { data } = useAdminShops(); const upd = useAdminUpdateShop();
  const mrr = data?.filter((s) => s.status === "active").reduce((a, s) => a + (s.plan === "basic" ? 29900 : s.plan === "growth" ? 59900 : 79900 * s.outlets), 0) ?? 0;
  return (
    <>
      <PageHeader title="Shops" description="All tenants on the platform" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Shops" value={data?.length ?? "—"} />
        <Stat label="On trial" value={data?.filter((s) => s.status === "trial").length ?? "—"} />
        <Stat label="MRR (ex-GST)" value={formatPaise(mrr)} />
        <Stat label="Messages / 30d" value={data?.reduce((a, s) => a + s.messages_30d, 0) ?? "—"} />
      </div>
      <Card><CardContent className="px-2 pt-4">
        {!data ? <Skeleton className="h-40" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Shop</TableHead><TableHead>Plan</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Members</TableHead><TableHead className="text-right">Wallet</TableHead><TableHead>AI</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{data.map((s) => (
              <TableRow key={s.id}>
                <TableCell><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{s.owner} · since {formatDate(s.created_at)}</div></TableCell>
                <TableCell className="capitalize">{s.plan.replace("_", "-")} · {s.outlets} outlet{s.outlets > 1 ? "s" : ""}</TableCell>
                <TableCell><Badge variant={ST[s.status]} className="capitalize">{s.status.replace("_", " ")}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{s.members}</TableCell>
                <TableCell className="text-right tabular-nums">{formatPaise(s.wallet_balance_paise, { decimals: true })}</TableCell>
                <TableCell><Switch checked={s.ai_enabled} onCheckedChange={(v) => upd.mutate({ id: s.id, ai_enabled: v }, { onError: toastError })} /></TableCell>
                <TableCell>{s.status === "suspended"
                  ? <Button size="sm" variant="outline" onClick={() => upd.mutate({ id: s.id, status: "active" }, { onSuccess: () => toast.success("Reactivated"), onError: toastError })}>Reactivate</Button>
                  : <Button size="sm" variant="outline" className="text-destructive" onClick={() => upd.mutate({ id: s.id, status: "suspended" }, { onSuccess: () => toast.success(`${s.name} suspended`), onError: toastError })}>Suspend</Button>}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        )}
      </CardContent></Card>
    </>
  );
}
