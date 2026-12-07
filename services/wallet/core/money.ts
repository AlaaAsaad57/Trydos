/**
 * Wallet amounts are strings ("25.00000000"), and they stay strings: a float
 * can lose a digit. These helpers read and compare them as whole numbers of
 * the backend's smallest unit (8 decimals).
 */

const SCALE = 8;

/** An amount the shopper may type: digits, and at most 2 decimals, more than 0. */
export function isAmount(text: string): boolean {
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return false;
  return toUnits(text) > BigInt(0);
}

/** The amount in units of 10^-8. Not a number: 0. */
export function toUnits(text: string | null | undefined): bigint {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(String(text ?? "").trim());
  if (!match) return BigInt(0);
  const [, minus, whole, part = ""] = match;
  const units = BigInt(whole + part.slice(0, SCALE).padEnd(SCALE, "0"));
  return minus ? -units : units;
}

/** -1, 0 or 1, as `a` is less than, equal to or more than `b`. */
export function compareAmounts(a: string, b: string): -1 | 0 | 1 {
  const diff = toUnits(a) - toUnits(b);
  return diff < BigInt(0) ? -1 : diff > BigInt(0) ? 1 : 0;
}

/**
 * An amount to show: thousands with commas and `digits` decimals,
 * "1,234.50". The extra decimals are cut, not rounded, so the screen never
 * shows more money than there is.
 */
export function formatAmount(
  text: string | null | undefined,
  digits = 2,
): string {
  const units = toUnits(text);
  const minus = units < BigInt(0);
  const raw = (minus ? -units : units).toString().padStart(SCALE + 1, "0");
  const whole = raw.slice(0, raw.length - SCALE);
  const part = raw.slice(raw.length - SCALE, raw.length - SCALE + digits);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${minus ? "-" : ""}${grouped}${digits > 0 ? `.${part}` : ""}`;
}
