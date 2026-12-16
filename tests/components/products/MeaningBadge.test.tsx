// @vitest-environment node
// The listing draws its cards on the server first, where there is no page
// address to read the language from. So this test renders with no `window`.
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import ar from "public/translations/translations.ar.js";
import MeaningBadge from "components/products/MeaningBadge";

describe("MeaningBadge on the server", () => {
  it("writes its label in the language of the card", async () => {
    const label = (ar as Record<string, string>)["Found by meaning"];

    // The Arabic file loads on the first use, so wait until it is ready.
    await vi.waitFor(() =>
      expect(
        renderToString(<MeaningBadge language="ar" />),
        "the server wrote the badge label in another language on an Arabic card",
      ).toContain(`aria-label="${label}"`),
    );
  });
});
