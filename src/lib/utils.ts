import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** All money is integer paise (PDF §8). Never floats in state. */
export function formatPaise(paise: number, opts: { decimals?: boolean } = {}) {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: opts.decimals ? 2 : 0,
    minimumFractionDigits: opts.decimals ? 2 : 0,
  }).format(rupees);
}

/** "349.50" -> 34950. Parses string input from forms into integer paise. */
export function rupeesToPaise(input: string | number): number {
  const s = String(input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const [r, p = ""] = s.split(".");
  return Number(r) * 100 + Number(p.padEnd(2, "0"));
}

export function formatDate(iso: string, withTime = false) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : { year: "numeric" }),
  });
}

export function istToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

/** True during 21:00–09:00 Asia/Kolkata (IST) quiet hours. */
export function isQuietHoursIst(date = new Date()): boolean {
  const istHour = new Date(date.getTime() + 330 * 60_000).getUTCHours();
  return istHour >= 21 || istHour < 9;
}

export function uuid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Triggers a client-side file download from a text payload (e.g. streamed CSV). */
export function downloadTextFile(filename: string, text: string, mimeType = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
