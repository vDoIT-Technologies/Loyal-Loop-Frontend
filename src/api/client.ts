/**
 * Typed fetch client.
 * - Access token (JWT) kept in memory (+ sessionStorage for reload); refresh token lives in an
 *   httpOnly cookie set by the backend (PDF §5 Auth) — we call /auth/refresh on 401 once.
 * - VITE_USE_MOCKS=true routes every call to the in-browser mock API so the UI runs with no backend.
 */
import { ApiError } from "./types";

const BASE = import.meta.env.VITE_API_URL ?? "/api/v1";
// Mock API is the default so `npm run dev` works with zero setup.
// Set VITE_USE_MOCKS=false (in .env) only when the Express backend is running on :4000.
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== "false" || import.meta.env.MODE === "preview";

const TOKEN_KEY = "ll.token";
let accessToken: string | null = safeGet(TOKEN_KEY);

function safeGet(k: string) {
  try { return sessionStorage.getItem(k); } catch { return null; }
}
export function setAccessToken(t: string | null) {
  accessToken = t;
  try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}
export const getAccessToken = () => accessToken;

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export interface RequestOpts { body?: unknown; idempotencyKey?: string; query?: Record<string, string | number | undefined> }

export async function request<T>(method: Method, path: string, opts: RequestOpts = {}): Promise<T> {
  const qs = opts.query
    ? "?" + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString()
    : "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;

  if (USE_MOCKS) {
    const { mockFetch } = await import("@/mocks/server");
    return mockFetch<T>(method, path + qs, opts.body, headers);
  }

  const doFetch = () =>
    fetch(BASE + path + qs, {
      method,
      headers,
      credentials: "include",
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });

  let res = await doFetch();
  if (res.status === 401 && path !== "/auth/refresh" && path !== "/auth/login") {
    const ok = await tryRefresh();
    if (ok) {
      headers.Authorization = `Bearer ${accessToken}`;
      res = await doFetch();
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get("content-type") ?? "";
  return (ct.includes("json") ? res.json() : res.text()) as Promise<T>;
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh() {
  refreshing ??= fetch(BASE + "/auth/refresh", { method: "POST", credentials: "include" })
    .then(async (r) => {
      if (!r.ok) return false;
      const { access_token } = await r.json();
      setAccessToken(access_token);
      return true;
    })
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export const api = {
  get: <T>(p: string, query?: RequestOpts["query"]) => request<T>("GET", p, { query }),
  post: <T>(p: string, body?: unknown, o: Omit<RequestOpts, "body"> = {}) => request<T>("POST", p, { ...o, body }),
  put: <T>(p: string, body?: unknown) => request<T>("PUT", p, { body }),
  patch: <T>(p: string, body?: unknown) => request<T>("PATCH", p, { body }),
  del: <T>(p: string) => request<T>("DELETE", p),
};
