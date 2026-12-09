import { parsePhoneNumberFromString } from "libphonenumber-js";

/** Normalise any Indian-style input to E.164 (+91XXXXXXXXXX). Returns null if invalid. */
export function toE164(input: string): string | null {
  const p = parsePhoneNumberFromString(input, "IN");
  return p && p.isValid() ? p.number : null;
}

export function formatPhone(e164: string) {
  const p = parsePhoneNumberFromString(e164);
  return p ? p.formatInternational() : e164;
}

export function maskPhone(e164: string) {
  return e164.replace(/(\+\d{2})(\d{2})\d{5}(\d{3})/, "$1 $2•••••$3");
}
