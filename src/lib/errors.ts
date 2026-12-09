import { toast } from "sonner";
import { ApiError } from "@/api/types";

export function errMsg(e: unknown) {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong";
}
export const toastError = (e: unknown) => toast.error(errMsg(e));
