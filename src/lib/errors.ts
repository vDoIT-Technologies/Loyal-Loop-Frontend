import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import { ApiError } from "@/api/types";

export interface ValidationDetail {
  path?: string;
  message?: string;
}

export function errMsg(e: unknown) {
  if (e instanceof ApiError) {
    if (e.code === "validation_failed" && Array.isArray(e.details) && e.details.length > 0) {
      const msgs = e.details
        .map((d) => (d && typeof d === "object" && "message" in d ? String((d as ValidationDetail).message ?? "") : ""))
        .filter(Boolean);
      if (msgs.length > 0) return Array.from(new Set(msgs)).join(". ");
    }
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

export function applyFieldErrors<T extends FieldValues>(
  e: unknown,
  setError: UseFormSetError<T>,
  allowedFields?: readonly (keyof T & string)[],
): string[] {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return [];
  const applied: string[] = [];
  for (const item of e.details) {
    if (!item || typeof item !== "object") continue;
    const rawPath = String((item as ValidationDetail).path ?? "");
    const message = String((item as ValidationDetail).message ?? "").trim();
    if (!rawPath || !message) continue;
    if (allowedFields && !allowedFields.includes(rawPath as keyof T & string)) continue;
    setError(rawPath as Path<T>, { type: "server", message });
    applied.push(rawPath);
  }
  return applied;
}

export const isSuspendedError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.status === 423 || e.code === "suspended");

export const isNotImplementedError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.status === 501 || e.code === "not_implemented");

export const isForbiddenError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.status === 403 || e.code === "forbidden" || e.code === "no_shop");

export const toastError = (e: unknown) => toast.error(errMsg(e));
