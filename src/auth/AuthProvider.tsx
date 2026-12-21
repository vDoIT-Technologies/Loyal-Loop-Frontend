import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, getAccessToken, setAccessToken, setAuthLifecycleHooks, USE_MOCKS } from "@/api/client";
import type { Role, Session } from "@/api/types";

type User = Session["user"];
interface AuthCtx { user: User | null; signIn: (s: Session) => void; signOut: () => void }

const Ctx = createContext<AuthCtx | null>(null);
const USER_KEY = "ll.user";

function load(): User | null {
  try {
    if (!getAccessToken()) {
      sessionStorage.removeItem(USER_KEY);
      return null;
    }
    const v = sessionStorage.getItem(USER_KEY);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(load);
  const qc = useQueryClient();

  const clearLocalSession = useCallback(() => {
    setAccessToken(null);
    try { sessionStorage.removeItem(USER_KEY); } catch { /* blocked */ }
    qc.clear();
    setUser(null);
  }, [qc]);

  const signIn = useCallback((s: Session) => {
    setAccessToken(s.access_token);
    try { sessionStorage.setItem(USER_KEY, JSON.stringify(s.user)); } catch { /* blocked */ }
    qc.clear(); // never leak cached data across tenants
    setUser(s.user);
  }, [qc]);

  const signOut = useCallback(() => {
    api.post("/auth/logout").catch(() => {});
    clearLocalSession();
  }, [clearLocalSession]);

  useEffect(() => {
    setAuthLifecycleHooks({
      allowRefresh: user?.role !== "customer",
      onUnauthorized: clearLocalSession,
    });
    return () => setAuthLifecycleHooks({ onUnauthorized: null, allowRefresh: true });
  }, [clearLocalSession, user?.role]);

  // Verify persisted real-API sessions on boot; refreshes via cookie if access token expired.
  useEffect(() => {
    if (USE_MOCKS || !user || !getAccessToken()) return;
    let active = true;
    api.get<{ sub: string; role: Role }>("/auth/me")
      .then((claims) => {
        if (!active) return;
        if (claims.sub !== user.id || claims.role !== user.role) clearLocalSession();
      })
      .catch(() => { /* 401/refresh failure already triggers clearLocalSession via onUnauthorized */ });
    return () => { active = false; };
  }, [clearLocalSession, user]);

  const value = useMemo(() => ({ user, signIn, signOut }), [user, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}

export const homeFor = (role: Role) =>
  role === "owner" ? "/app" : role === "staff" ? "/staff" : role === "super_admin" ? "/admin" : "/me";

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (!user) return <Navigate to={roles.includes("customer") ? "/me/login" : "/login"} state={{ from: loc.pathname }} replace />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}
