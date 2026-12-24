/**
 * The small rules of the phone change on the client Information screen
 * (item 8.7 of UI-MIGRATION-MISSING-FEATURES.md). The flow itself is
 * `screens/ChangePhoneFlow.tsx`.
 *
 * The profile keeps the phone as "+963…". The code screens keep it as digits
 * only. So both sides are compared as digits.
 */

/** The digits of a phone: no "+", no spaces, no leading "00". */
export function phoneDigits(phone: unknown): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

/**
 * True when the typed number is the number the account already has. The old
 * form sent no code for an unchanged phone; here the flow stops on the phone
 * step and says so.
 */
export function isSamePhone(typed: unknown, current: unknown): boolean {
  const digits = phoneDigits(typed);
  return digits !== "" && digits === phoneDigits(current);
}

/** The phone as the profile save sends it: "+" and the digits (as the old form). */
export const phoneForSave = (phone: unknown): string => `+${phoneDigits(phone)}`;
