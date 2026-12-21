/**
 * Mock backend HTTP layer: (url, RequestInit) → real `Response`, exactly like `fetch` against the Express API.
 * The API client swaps `fetch` for this function when VITE_USE_MOCKS is on — nothing else in the app changes.
 * Each request: parse → auth (Bearer JWT) → role check → handler in a DB transaction → JSON / CSV response.
 */
import { getDb, transaction } from "./db/store";
import { uuid } from "./db/util";
import { HttpError, Raw, type Ctx } from "./router";
import { verifyAccess } from "./services/auth";
import { DbError } from "./db/ops";
import { r } from "./routes";

const API_PREFIX = /^.*?\/api\/v1/;
const LATENCY: [number, number] = import.meta.env.MODE === "test" ? [0, 0] : [120, 320]; // feels like a network in the app

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...extra } });

export async function mockFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  await new Promise((res) => setTimeout(res, LATENCY[0] + Math.random() * (LATENCY[1] - LATENCY[0])));
  const req = input instanceof Request ? input : new Request(new URL(String(input), "http://mock.local"), init);
  const url = new URL(req.url);
  const path = url.pathname.replace(API_PREFIX, "") || "/";
  const request_id = uuid();
  const headers = { "X-Request-Id": request_id };

  const found = r.match(req.method, path);
  if (!found) return json(404, { code: "not_found", message: `${req.method} ${path} not found` }, headers);
  if (found === "method_not_allowed") return json(405, { code: "method_not_allowed", message: "Method not allowed" }, headers);

  const claims = verifyAccess(req.headers.get("Authorization"));
  if (found.route.access !== "public") {
    if (!claims) return json(401, { code: "unauthenticated", message: "Please sign in" }, headers);
    if (!found.route.access.includes(claims.role)) return json(403, { code: "forbidden", message: "You don't have access to this" }, headers);
  }

  let body: unknown = {};
  if (!(req.method === "PUT" && path.startsWith("/uploads/local/"))) {
    const text = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    if (text) { try { body = JSON.parse(text); } catch { return json(400, { code: "bad_json", message: "Body must be JSON" }, headers); } }
  }

  const ctx: Ctx = { claims, body: body ?? {}, params: found.params, query: url.searchParams, headers: req.headers, ip: "127.0.0.1", request_id };
  getDb();
  try {
    const out = transaction(() => found.route.handler(ctx));
    if (out instanceof Raw) return new Response(out.body, { status: out.status, headers: { "Content-Type": out.contentType, ...headers } });
    return json(out === undefined ? 204 : req.method === "POST" && /\/(signup|outlets|staff|rewards|members|campaigns)$/.test(path) ? 201 : 200, out === undefined ? undefined : structuredClone(out), headers);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { code: e.code, message: e.message }, headers);
    if (e instanceof DbError) return json(409, { code: e.constraint, message: e.message }, headers);
    console.error("[mock api]", e);
    return json(500, { code: "internal", message: (e as Error).message }, headers);
  }
}
