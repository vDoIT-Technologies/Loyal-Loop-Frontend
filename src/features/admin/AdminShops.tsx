import { useState } from "react";
import { Store } from "lucide-react";
import { toast } from "sonner";
import { useAdminShops, useAdminStats, useAdminUpdateShop, type AdminShop } from "@/api/hooks";
import { Pagination } from "@/components/ui/pagination";
import { usePageState } from "@/hooks/usePagination";
import type { ShopStatus } from "@/api/types";
import { PageHeader, Stat } from "@/components/layout/Brand";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errMsg, toastError } from "@/lib/errors";
import { formatDate, formatPaise } from "@/lib/utils";

const ST: Record<ShopStatus, "success" | "warning" | "destructive" | "secondary"> = {
  active: "success",
  trial: "warning",
  past_due: "destructive",
  suspended: "destructive",
};

export default function AdminShops() {
  const [page, setPage] = usePageState();
  const [suspendTarget, setSuspendTarget] = useState<AdminShop | null>(null);
  const shopsQ = useAdminShops(page);
  const statsQ = useAdminStats();
  const upd = useAdminUpdateShop();
  const res = shopsQ.data;
  const stats = statsQ.data;
  const data = res?.items;

  const confirmSuspend = () => {
    if (!suspendTarget) return;
    upd.mutate(
      { id: suspendTarget.id, status: "suspended" },
      {
        onSuccess: (updated) => {
          setSuspendTarget(null);
          toast.success(`${updated.name} suspended`);
        },
        onError: toastError,
      },
    );
  };

  return (
    <>
      <PageHeader title="Shops" description="All tenants on the platform" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {statsQ.isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)
        ) : statsQ.isError ? (
          <Card className="sm:col-span-4">
            <CardContent className="flex items-center justify-between gap-3 pt-5 text-sm text-destructive">
              <span>{errMsg(statsQ.error)}</span>
              <Button size="sm" variant="outline" onClick={() => statsQ.refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Stat label="Shops" value={stats?.shops ?? "—"} />
            <Stat label="On trial" value={stats?.on_trial ?? "—"} />
            <Stat label="MRR (ex-GST)" value={stats ? formatPaise(stats.mrr_paise) : "—"} />
            <Stat label="Messages / 30d" value={stats?.messages_30d ?? "—"} />
          </>
        )}
      </div>
      <Card>
        <CardContent className="px-2 pt-4">
          {shopsQ.isLoading ? (
            <Skeleton className="h-40" />
          ) : shopsQ.isError ? (
            <div className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
              <span>{errMsg(shopsQ.error)}</span>
              <Button size="sm" variant="outline" onClick={() => shopsQ.refetch()}>
                Retry
              </Button>
            </div>
          ) : !data || data.length === 0 ? (
            <EmptyState icon={<Store />} title="No shops yet" hint="New merchant signups will appear here." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shop</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Members</TableHead>
                  <TableHead className="text-right">Msgs / 30d</TableHead>
                  <TableHead className="text-right">Wallet</TableHead>
                  <TableHead>AI</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((s) => {
                  const busy = upd.isPending && upd.variables?.id === s.id;
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.owner ?? "No owner email"} · since {formatDate(s.created_at)}
                        </div>
                      </TableCell>
                      <TableCell className="capitalize">
                        {s.plan.replace("_", "-")} · {s.outlets} outlet{s.outlets === 1 ? "" : "s"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={ST[s.status]} className="capitalize">
                          {s.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{s.members}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.messages_30d}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPaise(s.wallet_balance_paise, { decimals: true })}
                      </TableCell>
                      <TableCell>
                        <Switch
                          aria-label={`Toggle AI writer for ${s.name}`}
                          checked={s.ai_enabled}
                          disabled={busy}
                          onCheckedChange={(v) =>
                            upd.mutate(
                              { id: s.id, ai_enabled: v },
                              {
                                onSuccess: (updated) =>
                                  toast.success(
                                    updated.ai_enabled
                                      ? `AI writer enabled for ${updated.name}`
                                      : `AI writer disabled for ${updated.name}`,
                                  ),
                                onError: toastError,
                              },
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        {s.status === "suspended" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              upd.mutate(
                                { id: s.id, status: "active" },
                                {
                                  onSuccess: (updated) =>
                                    toast.success(`${updated.name} reactivated (${updated.status.replace("_", " ")})`),
                                  onError: toastError,
                                },
                              )
                            }
                          >
                            Reactivate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive"
                            disabled={busy}
                            onClick={() => setSuspendTarget(s)}
                          >
                            Suspend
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
              className="mx-3 mt-2"
              page={res.page}
              totalPages={res.total_pages}
              total={res.total}
              limit={res.limit}
              onPageChange={setPage}
              loading={shopsQ.isPlaceholderData}
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(suspendTarget)}
        onOpenChange={(open) => {
          if (!open && !upd.isPending) setSuspendTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend {suspendTarget?.name}?</DialogTitle>
            <DialogDescription>
              Staff billing, customer QR join, and scheduled campaigns for this shop will be blocked (423) until you
              reactivate it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={upd.isPending} onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={upd.isPending} onClick={confirmSuspend}>
              {upd.isPending ? "Suspending…" : "Confirm suspend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
