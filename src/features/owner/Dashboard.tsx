import { Link } from "react-router";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Users, Repeat, Coins, Gift, Wallet, Download, CheckCircle2, Circle, ReceiptIndianRupee, AlertTriangle, Lock } from "lucide-react";
import { useDashboard, useExportMembersCsv, useMembers, useRewards, useShop, useStaff, useWallet } from "@/api/hooks";
import { PageHeader, Stat } from "@/components/layout/Brand";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadTextFile, formatPaise } from "@/lib/utils";
import { maskPhone } from "@/lib/phone";
import { errMsg, toastError } from "@/lib/errors";
import { toast } from "sonner";

function SetupChecklist() {
  const rewards = useRewards(); const staff = useStaff(); const wallet = useWallet(); const members = useMembers();
  const items = [
    { done: true, label: "Create shop & first outlet", to: "/app/team" },
    { done: (rewards.data?.length ?? 0) > 0, label: "Add at least one reward", to: "/app/loyalty" },
    { done: (staff.data?.length ?? 0) > 0, label: "Invite a staff member", to: "/app/team" },
    { done: (wallet.data?.balance_paise ?? 0) > 0, label: "Top up the message wallet", to: "/app/wallet" },
    { done: (members.data?.total ?? 0) > 0, label: "Add points for your first customer", to: "/staff" },
  ];
  const left = items.filter((i) => !i.done).length;
  if (left === 0) return null;
  return (
    <Card className="mb-6 border-primary/30 bg-accent/40">
      <CardHeader><CardTitle>Get set up — {items.length - left}/{items.length} done</CardTitle><CardDescription>Most shops finish this in under 10 minutes.</CardDescription></CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {items.map((i) => (
          <Link key={i.label} to={i.to} className="flex items-center gap-2 rounded-lg border bg-card p-3 text-sm font-medium hover:border-primary">
            {i.done ? <CheckCircle2 className="size-4 shrink-0 text-primary" /> : <Circle className="size-4 shrink-0 text-muted-foreground" />}
            <span className={i.done ? "text-muted-foreground line-through" : ""}>{i.label}</span>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { data: d, isLoading, isError, error, refetch } = useDashboard();
  const { data: shop } = useShop();
  const wallet = useWallet();
  const exportCsv = useExportMembersCsv();
  const csvLocked = shop?.plan === "basic";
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
      <PageHeader title="Dashboard" description="Last 30 days"
        actions={<>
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
          <Button asChild><Link to="/staff"><ReceiptIndianRupee /> Add points</Link></Button>
        </>} />
      <SetupChecklist />
      {csvLocked && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          <span>CSV member export is available on the Growth and Multi-outlet plans.</span>
          <Link to="/app/subscription" className="font-semibold text-primary hover:underline">
            Upgrade plan →
          </Link>
        </div>
      )}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : isError ? (
        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-6 text-sm text-destructive">
            <span>{errMsg(error)}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !d ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Members" value={d.members} hint={`${d.active_30d} visited in 30 days`} icon={<Users />} />
            <Stat label="Repeat rate" value={`${Math.round(d.repeat_rate * 100)}%`} hint="Members with 2+ visits" icon={<Repeat />} />
            <Stat label="Points issued" value={d.points_issued_30d.toLocaleString("en-IN")} hint={`on ${formatPaise(d.revenue_30d_paise)} billed`} icon={<Coins />} />
            <Stat label="Points redeemed" value={d.points_redeemed_30d.toLocaleString("en-IN")} hint={d.points_issued_30d ? `${Math.round((d.points_redeemed_30d / d.points_issued_30d) * 100)}% of issued` : "—"} icon={<Gift />} />
            <Stat
              label="Wallet"
              value={formatPaise(d.wallet_balance_paise)}
              hint={
                wallet.data?.low_balance ? (
                  <Link to="/app/wallet" className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline">
                    Low balance · Top up →
                  </Link>
                ) : (
                  <Link to="/app/wallet" className="text-primary">
                    Top up →
                  </Link>
                )
              }
              icon={
                wallet.data?.low_balance ? (
                  <AlertTriangle className="text-amber-600" aria-hidden="true" />
                ) : (
                  <Wallet />
                )
              }
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader><CardTitle>Points activity</CardTitle><CardDescription>Earned vs redeemed per day</CardDescription></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer>
                  <AreaChart data={d.daily} margin={{ left: -20, right: 8 }}>
                    <defs>
                      <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={11} interval={4} />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} />
                    <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                    <Area type="monotone" dataKey="earn" name="Earned" stroke="var(--primary)" strokeWidth={2} fill="url(#g1)" />
                    <Area type="monotone" dataKey="redeem" name="Redeemed" stroke="var(--gold)" strokeWidth={2} fill="transparent" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Visits per day</CardTitle><CardDescription>Bills with points added</CardDescription></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer>
                  <BarChart data={d.daily.slice(-14)} margin={{ left: -24, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={10} interval={2} />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} allowDecimals={false} />
                    <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="visits" name="Visits" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Top customers</CardTitle></CardHeader>
              <CardContent className="px-2">
                {d.top_customers.length === 0 ? (
                  <p className="px-3 text-sm text-muted-foreground">No customer visits recorded yet.</p>
                ) : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Visits</TableHead><TableHead className="text-right">Spent</TableHead></TableRow></TableHeader>
                    <TableBody>{d.top_customers.map((c) => (
                      <TableRow key={c.phone}><TableCell><div className="font-medium">{c.name}</div><div className="text-xs text-muted-foreground">{maskPhone(c.phone)}</div></TableCell><TableCell className="text-right tabular-nums">{c.visits}</TableCell><TableCell className="text-right tabular-nums">{formatPaise(c.spent_paise)}</TableCell></TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Campaign results</CardTitle><CardDescription>Who came back after each campaign</CardDescription></CardHeader>
              <CardContent className="px-2">
                {d.campaigns.length === 0 ? <p className="px-3 text-sm text-muted-foreground">No campaigns sent yet. <Link to="/app/campaigns" className="text-primary">Send one →</Link></p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Campaign</TableHead><TableHead className="text-right">Sent</TableHead><TableHead className="text-right">Came back</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader>
                    <TableBody>{d.campaigns.map((c, i) => (
                      <TableRow key={`${c.name}-${i}`}><TableCell className="font-medium">{c.name}</TableCell><TableCell className="text-right">{c.sent}</TableCell><TableCell className="text-right">{c.came_back}</TableCell><TableCell className="text-right">{formatPaise(c.revenue_paise)}</TableCell></TableRow>
                    ))}</TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
