// @vitest-environment node
//
// The value two search routes send in `x-search-meaning`: what search by
// meaning did for this request. The browser tests and the red note in the search
// box both read it, so each value must be on the right side of "busy" / "broken",
// and none may tell a client which technology is behind the search.
import { describe, expect, it, vi } from "vitest";

vi.mock("services/elastic/elasticsearch.config", () => ({ elasticSearchClient: {}, elasticSearchComment: {} }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("serverRequests/radis", () => ({}));

import { publicAnalysis } from "services/elastic/errorSummary";
import {
  isMeaningBusy,
  isMeaningUnavailable,
  MEANING_HEADER,
  MEANING_OUTCOMES,
} from "services/elastic/meaningOutcome";
import { meaningOutcomeOfError, TextVectorSkipped } from "services/elastic/semanticTextSearch";
import { EmbeddingError } from "utils/server/imageEmbedding";

const RAN = ["used", "used-none-close", "skipped-no-text"];
const BUSY = ["skipped-quota", "skipped-deadline", "skipped-limit", "skipped-recent-quota"];
const BROKEN = [
  "skipped-limiter-down",
  "skipped-recent-failure",
  "failed-no-key",
  "failed-refused",
  "failed-bad-vector",
  "failed-timeout",
  "failed-network",
  "failed-search",
];

describe("the x-search-meaning values", () => {
  it("no value names a model, vendor or database", () => {
    expect(
      [MEANING_HEADER, ...MEANING_OUTCOMES].filter((text) =>
        /gemini|google|elastic|redis|openai|vertex|lucene|knn|postgres|mongo/i.test(text),
      ),
      "a value sent to clients names the technology behind the search",
    ).toEqual([]);
  });

  it("every busy value and every failure is on the right list", () => {
    expect([...MEANING_OUTCOMES].sort(), "a value is missing, or is not in the spec's table (FR-6)").toEqual(
      [...RAN, ...BUSY, ...BROKEN].sort(),
    );
    expect(MEANING_OUTCOMES.filter(isMeaningBusy).sort(), "the busy list is wrong: a real break would only skip").toEqual(
      [...BUSY].sort(),
    );
    expect(
      MEANING_OUTCOMES.filter(isMeaningUnavailable).sort(),
      "the red note shows for the wrong values",
    ).toEqual([...BUSY, ...BROKEN].sort());
  });
});

describe("turning an error of the vector step into a value", () => {
  it.each([
    [new TextVectorSkipped("deadline"), "skipped-deadline"],
    [new TextVectorSkipped("limit"), "skipped-limit"],
    [new TextVectorSkipped("limiter-down"), "skipped-limiter-down"],
    [new TextVectorSkipped("recent-quota"), "skipped-recent-quota"],
    [new TextVectorSkipped("recent-failure"), "skipped-recent-failure"],
    [new EmbeddingError("quota", "x"), "skipped-quota"],
    [new EmbeddingError("no-key", "x"), "failed-no-key"],
    [new EmbeddingError("refused", "x"), "failed-refused"],
    [new EmbeddingError("bad-vector", "x"), "failed-bad-vector"],
    [new DOMException("slow", "TimeoutError"), "failed-timeout"],
    [new TypeError("fetch failed"), "failed-network"],
  ])("%s gives %s", (error, value) => {
    expect(meaningOutcomeOfError(error), `this error must give ${value}`).toBe(value);
  });

  it("an unknown error never puts its own text into the value", () => {
    const value = meaningOutcomeOfError({ kind: "secret host 10.0.0.1", name: "Odd", message: "secret" });
    expect(MEANING_OUTCOMES, "a value outside the fixed list could reach the header").toContain(value);
  });
});

describe("what `isAnalyzed` may tell a client (publicAnalysis)", () => {
  it("keeps the found name, colour and size, and drops the model", () => {
    expect(
      publicAnalysis({ name: "dress", color: ["#ff0000"], size: ["M"], model: "some-model", analyzeTime: 9, cached: true }),
      "the analyser's answer for the client is wrong",
    ).toEqual({ name: "dress", color: ["#ff0000"], size: ["M"] });
  });

  it("turns every failure into one sentence", () => {
    const sentence = "The text could not be analysed.";
    expect(publicAnalysis({ error: "Some AI: 500 at 10.0.0.1" }), "a raw error reached the client").toBe(sentence);
    expect(publicAnalysis("raw error text"), "a raw error text reached the client").toBe(sentence);
    expect(publicAnalysis(false), "a text that was not analysed must stay false").toBe(false);
  });
});
