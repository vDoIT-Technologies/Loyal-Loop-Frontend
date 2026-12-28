/**
 * Typed fetch client for the Express API at VITE_API_URL (Vite proxies /api → 127.0.0.1:4000 in dev).
 * Handles JSON parsing, {code,message} errors, Bearer token, 401 → /auth/refresh retry and Idempotency-Key.
 */
import { ApiError } from "./types";

const BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

// ── access token: memory + sessionStorage (refresh token is an httpOnly cookie set by the API) ──
const TOKEN_KEY = "ll.token";
let accessToken: string | null = (() => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } })();
export function setAccessToken(t: string | null) {
  accessToken = t;
  try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}
export const getAccessToken = () => accessToken;

let onUnauthorized: (() => void) | null = null;
let allowRefresh = true;
export function setAuthLifecycleHooks(hooks: { onUnauthorized?: (() => void) | null; allowRefresh?: boolean }) {
  if ("onUnauthorized" in hooks) onUnauthorized = hooks.onUnauthorized ?? null;
  if (typeof hooks.allowRefresh === "boolean") allowRefresh = hooks.allowRefresh;
}

const NO_REFRESH_PREFIXES = [
  "/auth/login",
  "/auth/signup",
  "/auth/google",
  "/auth/refresh",
  "/auth/logout",
  "/auth/accept-invite",
  "/customer-auth/",
  "/public/",
];
const isProtectedPath = (path: string) =>
  !NO_REFRESH_PREFIXES.some((prefix) => path.startsWith(prefix));
const shouldAttemptRefresh = (path: string) => allowRefresh && isProtectedPath(path);

export function resolveUploadTarget(uploadUrl: string, apiBase = BASE): { url: string; isApiUpload: boolean } {
  const apiOrigin = /^https?:\/\//i.test(apiBase) ? new URL(apiBase).origin : null;
  if (uploadUrl.startsWith("/")) {
    return { url: apiOrigin ? `${apiOrigin}${uploadUrl}` : uploadUrl, isApiUpload: true };
  }
  const isApiUpload = apiOrigin !== null && uploadUrl.startsWith(`${apiOrigin}/`);
  return { url: uploadUrl, isApiUpload };
}

async function sendWithRetry(
  path: string,
  run: () => Promise<Response>,
  { refreshOn401 = shouldAttemptRefresh(path), notifyOn401 = isProtectedPath(path) } = {},
): Promise<Response> {
  let res = await run();
  if (res.status === 401) {
    if (refreshOn401 && (await tryRefresh())) {
      res = await run();
    }
    if (res.status === 401 && notifyOn401) {
      setAccessToken(null);
      onUnauthorized?.();
    }
  }
  return res;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export interface RequestOpts {
  body?: unknown;
  idempotencyKey?: string;
  query?: Record<string, string | number | undefined>;
  headers?: Record<string, string>;
}

export async function request<T>(method: Method, path: string, opts: RequestOpts = {}): Promise<T> {
  const qs = opts.query
    ? "?" + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString()
    : "";
  const build = (): RequestInit => {
    const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    return { method, headers, credentials: "include", body: opts.body === undefined ? undefined : JSON.stringify(opts.body) };
  };

  const res = await sendWithRetry(path, () => fetch(BASE + path + (qs === "?" ? "" : qs), build()));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get("content-type") ?? "";
  return (ct.includes("json") ? res.json() : res.text()) as Promise<T>;
}

/** One refresh at a time; concurrent 401s wait for the same promise. */
let refreshing: Promise<boolean> | null = null;
async function tryRefresh() {
  refreshing ??= fetch(BASE + "/auth/refresh", { method: "POST", credentials: "include", headers: { Accept: "application/json" } })
    .then(async (r) => {
      if (!r.ok) { setAccessToken(null); return false; }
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
  blob: async (p: string): Promise<Blob> => {
    const build = (): RequestInit => {
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      return { method: "GET", headers, credentials: "include" };
    };
    const res = await sendWithRetry(p, () => fetch(BASE + p, build()));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
    }
    return res.blob();
  },
  uploadPut: async (uploadUrl: string, file: File): Promise<void> => {
    const { url, isApiUpload } = resolveUploadTarget(uploadUrl);
    if (!isApiUpload) {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new ApiError(res.status, err.code ?? "upload_failed", err.message ?? res.statusText, err.details);
      }
      return;
    }
    const run = () => {
      const headers: Record<string, string> = { "Content-Type": file.type };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      return fetch(url, { method: "PUT", headers, credentials: "include", body: file });
    };
    const res = await sendWithRetry("/uploads/local", run, { refreshOn401: allowRefresh, notifyOn401: true });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.code ?? "upload_failed", err.message ?? res.statusText, err.details);
    }
  },
};
