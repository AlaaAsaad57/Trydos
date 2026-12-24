// `bagLineCount` (tests/e2e/actions/cart.ts) reads the number on the bag. The
// app removes the badge when the bag becomes empty, also in the middle of a
// read.
//
// Seen in E2E run 51635389871 (BUY-04): the badge was counted, the app removed
// it, and the read then waited 20 seconds for its text and failed. The bag was
// empty, as the case wanted.
import type { Page } from "@playwright/test";
import { describe, expect, it } from "vitest";

import { bagLineCount } from "../e2e/actions/cart";

/** A page whose badge shows `texts[n]` at the n-th question; null is no badge. */
const pageWithBadge = (texts: (string | null)[]): Page => {
  let asked = 0;
  const now = () => texts[Math.min(asked++, texts.length - 1)];
  const badge = {
    or: () => badge,
    first: () => badge,
    count: async () => (now() === null ? 0 : 1),
    allTextContents: async () => [now()].filter((text) => text !== null),
    textContent: async () => {
      const text = now();
      if (text === null) throw new Error("locator.textContent: Timeout 20000ms exceeded.");
      return text;
    },
  };
  return { getByTestId: () => badge } as unknown as Page;
};

describe("bagLineCount", () => {
  it("survives a badge that goes away during the read", async () => {
    const page = pageWithBadge(["1", null]);
    await bagLineCount(page).catch((error) => {
      throw new Error(`reading the bag failed because its badge went away: ${error}`);
    });
    expect(await bagLineCount(page), "a bag with no badge is empty").toBe(0);
  });

  it("reads the number on the badge", async () => {
    expect(
      await bagLineCount(pageWithBadge([" 3 "])),
      "the badge says 3 and another number was read",
    ).toBe(3);
  });
});
