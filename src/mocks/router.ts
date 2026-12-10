/**
 * Minimal Express-style router for the mock backend.
 * Same contract as the real API: /api/v1 paths, JSON bodies, {code, message} errors, Bearer JWT.
 */
import type { Role } from "@/api/types";

export interface Claims { sub: string; role: Role; shop_id: string | null; outlet_id?: string | null; customer_id?: string; exp: number }

export interface Ctx {
  claims: Claims | null;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  params: Record<string, string>;
  query: URLSearchParams;
  headers: Headers;
  ip: string;
  request_id: string;
}

/** Return a Raw value to send a non-JSON body (e.g. CSV) or custom status. */
export class Raw { constructor(public body: string, public contentType: string, public status = 200) {} }

export class HttpError extends Error {
  /** commit = keep DB changes made before the error (e.g. counting a wrong OTP attempt). Default: roll back. */
  constructor(public status: number, public code: string, message: string, public commit = false) { super(message); }
}
export const fail = (status: number, code: string, message: string): never => { throw new HttpError(status, code, message); };

type Access = Role[] | "public";
type Handler = (c: Ctx) => unknown;
interface Route { method: string; re: RegExp; keys: string[]; access: Access; handler: Handler }

export class Router {
  routes: Route[] = [];
  private add(method: string, path: string, access: Access, handler: Handler) {
    const keys: string[] = [];
    const re = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
    this.routes.push({ method, re, keys, access, handler });
  }
  get = (p: string, a: Access, h: Handler) => this.add("GET", p, a, h);
  post = (p: string, a: Access, h: Handler) => this.add("POST", p, a, h);
  put = (p: string, a: Access, h: Handler) => this.add("PUT", p, a, h);
  patch = (p: string, a: Access, h: Handler) => this.add("PATCH", p, a, h);
  del = (p: string, a: Access, h: Handler) => this.add("DELETE", p, a, h);

  match(method: string, path: string) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = path.match(r.re);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return pathMatched ? "method_not_allowed" as const : null;
  }
}
