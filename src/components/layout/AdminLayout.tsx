import { Suspense } from "react";
import { NavLink, Outlet } from "react-router";
import { Store, IndianRupee, MessageSquareText, LogOut } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Logo } from "./Brand";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/admin", label: "Shops", icon: Store, end: true },
  { to: "/admin/pricing", label: "Plans & message pricing", icon: IndianRupee },
  { to: "/admin/templates", label: "WhatsApp templates", icon: MessageSquareText },
];

export default function AdminLayout() {
  const { signOut } = useAuth();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b bg-[oklch(0.22_0.03_260)] text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Logo light /> <Badge className="bg-red-500/90">Super admin</Badge>
          <nav className="ml-4 hidden gap-1 md:flex">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cn("flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-white/75 hover:text-white", isActive && "bg-white/15 text-white")}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
          </nav>
          <button onClick={signOut} className="ml-auto inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white"><LogOut className="size-4" /> Sign out</button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
          {NAV.map(({ to, label, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn("rounded-md px-3 py-1 text-sm whitespace-nowrap text-white/75", isActive && "bg-white/15 text-white")}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4 lg:p-8">
        <Suspense fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading…</div>}><Outlet /></Suspense>
      </main>
    </div>
  );
}
