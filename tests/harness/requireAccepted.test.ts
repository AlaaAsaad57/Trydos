// `requireAccepted` (tests/e2e/actions/productComments.ts) decides whether a
// comments write went through. A call that never came back has status 0.
//
// Seen in E2E run 50610856384 (CMT-07): no unlike left the browser at all (the
// comments service's log and the app's own proxy log both show none), but the
// case reported "the comments backend accepted the unlike", because 0 < 400.
// The real fault was hidden behind a message that blamed the page.
import { describe, expect, it } from "vitest";

import { requireAccepted, type CallOutcome } from "../e2e/actions/productComments";

const outcome = (status: number, said: string): CallOutcome => ({
  status,
  refusedByProxy: false,
  label: "",
  said,
});

describe("requireAccepted", () => {
  it("fails when no call came back at all, and says so", async () => {
    const noAnswer = outcome(
      0,
      "no call to /public_comment/likes/unlike reached the comments backend within 30 seconds",
    );
    await expect(
      requireAccepted(null as never, noAnswer, "unliking question cmt_x"),
      "a call that never came back (status 0) was reported as accepted",
    ).rejects.toThrow(/no call to \/public_comment\/likes\/unlike reached the comments backend/);
  });

  it("passes a call the backend answered with 200", async () => {
    await expect(
      requireAccepted(
        null as never,
        outcome(200, "the comments backend answered /public_comment/likes/unlike with 200"),
        "unliking question cmt_x",
      ),
      "a 200 answer must count as accepted",
    ).resolves.toBeUndefined();
  });
});
