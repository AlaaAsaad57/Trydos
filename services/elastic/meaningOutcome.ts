// What search by meaning did for one request, in one fixed word. The two
// product search routes send it in the `x-search-meaning` header, and the
// search box uses it to decide on its red note.
//
// No server import here: the search box (a client component) and the browser
// tests read this file too.

export const MEANING_HEADER = "x-search-meaning";

/** Every value. None may name a model, a vendor or a database: clients see it. */
export const MEANING_OUTCOMES = [
  /** Meaning ran, and products of its list are in the answer. */
  "used",
  /** Meaning ran, but no product was close enough. */
  "used-none-close",
  /** No search text, or under 2 characters. */
  "skipped-no-text",
  /** The AI model answered 429 on every key it tried. */
  "skipped-quota",
  /** The step took longer than 1.5 s. */
  "skipped-deadline",
  /** This caller asked for too many new texts in a minute. */
  "skipped-limit",
  /** The store that counts the per-caller limit did not answer. */
  "skipped-limiter-down",
  /** The same text got a 429 less than 60 s ago. */
  "skipped-recent-quota",
  /** The same text failed less than 60 s ago, and not with a 429. */
  "skipped-recent-failure",
  /** No AI key is set on this server. */
  "failed-no-key",
  /** The AI model refused, and not with a 429. */
  "failed-refused",
  /** The AI model answered, but not with a usable vector. */
  "failed-bad-vector",
  /** The AI call itself timed out. */
  "failed-timeout",
  /** The AI model could not be reached. */
  "failed-network",
  /** The vector was fine, but the search in the index failed. */
  "failed-search",
] as const;

export type MeaningOutcome = (typeof MEANING_OUTCOMES)[number];

/** The value before the search has answered. An answer that fails keeps it, so
 *  a failed search never says "used". The 2-character limit is the one of
 *  `cleanSearchText` (semanticTextSearch.ts). */
export const meaningBeforeAnswer = (searchText: unknown): MeaningOutcome =>
  typeof searchText === "string" && searchText.trim().length >= 2
    ? "failed-search"
    : "skipped-no-text";

/** Expected on a busy day: a browser test skips its meaning part. Every other
 *  `skipped-*` (but "no text") and every `failed-*` is a real break. */
const BUSY: readonly string[] = [
  "skipped-quota",
  "skipped-deadline",
  "skipped-limit",
  "skipped-recent-quota",
];

export const isMeaningBusy = (value: string | null | undefined): boolean =>
  BUSY.includes(value ?? "");

/** Search by meaning could not run, so the shopper sees word results only. */
export const isMeaningUnavailable = (value: string | null | undefined): boolean =>
  (MEANING_OUTCOMES as readonly string[]).includes(value ?? "") &&
  value !== "used" &&
  value !== "used-none-close" &&
  value !== "skipped-no-text";
