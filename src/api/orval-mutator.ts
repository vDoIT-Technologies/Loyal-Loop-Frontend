// Bridges orval-generated hooks to our client (auth header, refresh, idempotency, mocks).
import { request } from "./client";

export const orvalFetch = <T>(cfg: { url: string; method: string; data?: unknown; headers?: Record<string, string>; params?: Record<string, string> }) =>
  request<T>(cfg.method.toUpperCase() as "GET", cfg.url, { body: cfg.data, query: cfg.params, idempotencyKey: cfg.headers?.["Idempotency-Key"] });
