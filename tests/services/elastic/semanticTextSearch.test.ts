// @vitest-environment node
//
// The parts of search by meaning, which the listing and the search box share:
// the shopper's words become one vector (AI model), the products close to it
// become a list with a cut above the noise, and the same vector picks each
// card's photo. The search backend, the model call and the vector cache are
// replaced. The query builders are the real ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  search: vi.fn(),
  embed: vi.fn(),
  redisGet: vi.fn(),
  redisSet: vi.fn(),
  rateLimit: vi.fn(),
  logServerError: vi.fn(),
}));

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: { search: io.search },
  elasticSearchComment: {},
}));
vi.mock("utils/server/imageEmbedding", () => ({ embedSearchText: io.embed }));
// The vector cache. `redisGet` answers getCachedVector(key, 768) and `redisSet`
// records setCachedVector(key, vector, seconds); the byte form itself is tested
// in tests/serverRequests/radis/index.test.ts.
vi.mock("serverRequests/radis", () => ({
  getCachedVector: io.redisGet,
  setCachedVector: io.redisSet,
  fixedWindowRateLimit: io.rateLimit,
}));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: io.logServerError }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

import { errorSummary } from "services/elastic/errorSummary";
import { buildBaseConditions } from "services/elastic/helpers";
import { qaShopMustNot } from "services/elastic/qaFilter";
import {
  buildMeaningListQuery,
  buildPhotoPickQuery,
  buildSampleFloorQuery,
  buildSampleIdsQuery,
  cleanSearchText,
  forgetTextVectorCalls,
  idsOfHits,
  keptMeaningIds,
  listingTextVector,
  MeaningStepFailed,
  type MeaningStepPart,
  meaningStepFailureLog,
  noiseCut,
  noiseMargin,
  putMatchedPhotoFirst,
  runMeaningStep,
  type SampleFloor,
  searchTextVector,
} from "services/elastic/semanticTextSearch";

const vector = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

/** A hit of an id-only kNN (search backend): the id comes in `fields.id`, and
 *  there is no `_id`. A cosine field's `_score` is (1 + cosine) / 2. */
const idHit = (id: number, cosine: number) => ({ fields: { id: [id] }, _score: (1 + cosine) / 2 });

/** The sample step's answer: the sample request returned `size` ids; the
 *  sample kNN's hits end at `lastCosine`. */
const sampleOf = (size: number, lastCosine = 0.63, count = Math.ceil(size / 5)): SampleFloor => ({
  size,
  hits: Array.from({ length: count }, (_, i) => idHit(9000 + i, i === count - 1 ? lastCosine : 0.7)),
});

/** 30 close products (cosine 0.81 … 0.781), then 25 far ones (near 0.63). */
const close = Array.from({ length: 30 }, (_, i) => idHit(400 + i, 0.81 - 0.001 * i));
const far = Array.from({ length: 25 }, (_, i) => idHit(600 + i, 0.632 - 0.0001 * i));
const closeIds = Array.from({ length: 30 }, (_, i) => 400 + i);

/** The id-only keys every request of the meaning step must carry. */
const expectIdOnly = (query: any, request: string) => {
  expect(query.stored_fields, `${request} opened the stored product`).toBe("_none_");
  expect(query.docvalue_fields, `${request} did not ask for the id field`).toEqual(["id"]);
  expect("_source" in query, `${request} still carries a _source key`).toBe(false);
};

/** The photo of a product picked by the photo kNN (search backend). */
const photoHit = (id: number, image: string) => ({
  _id: String(id),
  inner_hits: { color_image_vectors: { hits: { hits: [{ _source: { image } }] } } },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  io.search.mockReset();
  io.embed.mockReset().mockResolvedValue(vector);
  io.redisGet.mockReset().mockResolvedValue(null);
  forgetTextVectorCalls();
});

describe("cleanSearchText", () => {
  it("trims, folds the spaces, cuts at 200 characters, and refuses less than 2", () => {
    expect(cleanSearchText("  red   dress "), "the text was not trimmed and folded").toBe("red dress");
    expect(cleanSearchText("x".repeat(250))?.length, "the text was not cut at 200 characters").toBe(200);
    expect(cleanSearchText(" a "), "a one-letter text was sent to the model").toBeNull();
    expect(cleanSearchText(undefined), "no text was sent to the model").toBeNull();
  });
});

describe("the noise cut", () => {
  it("the cut is the sample kNN's last cosine plus the margin", () => {
    expect(
      noiseCut(sampleOf(1000, 0.6).hits, 0.05),
      "with a sample of 1,000 the cut is not the last sample cosine + the margin",
    ).toBeCloseTo(0.65, 6);
    expect(
      noiseCut(sampleOf(116, 0.6).hits, 0.05),
      "with a sample of 116 the cut is not the last sample cosine + the margin",
    ).toBeCloseTo(0.65, 6);
    expect(noiseCut(sampleOf(1000, 0.6).hits), "the default margin is not 0.05").toBeCloseTo(0.65, 6);
  });

  it("gives no cut when the last sample hit has no number as its score", () => {
    const broken = [...sampleOf(1000).hits.slice(0, -1), { fields: { id: [1] } }];
    expect(noiseCut(broken, 0.05), "a cut was made from a hit with no score").toBeNull();
    expect(noiseCut([], 0.05), "a cut was made from an empty sample answer").toBeNull();
  });

  it("never asks for more than a cosine of 1", () => {
    expect(noiseCut(sampleOf(1000, 1).hits, 0.5), "the cut is above the highest cosine").toBe(1);
  });

  it("takes the margin from TEXT_SEARCH_NOISE_MARGIN, and 0.05 for an empty or wrong value", () => {
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "0.08");
    expect(noiseMargin(), "the env margin was ignored").toBe(0.08);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "");
    expect(noiseMargin(), "an empty env margin did not give 0.05").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "abc");
    expect(noiseMargin(), "a wrong env margin did not give 0.05").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "2");
    expect(noiseMargin(), "a margin above 1 was used").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "   ");
    expect(noiseMargin(), "an env margin of spaces only did not give 0.05").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", " 0.08 ");
    expect(noiseMargin(), "an env margin with spaces around it was ignored").toBe(0.08);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "0");
    expect(noiseMargin(), "an env margin of 0 was replaced").toBe(0);
  });
});

describe("the photo pick query", () => {
  const query = buildPhotoPickQuery(vector, [7, 3]) as any;

  it("compares the same vector with the photos of the found products only", () => {
    expect(query.knn.field, "the query does not search the photo vectors").toBe("color_image_vectors.vector");
    expect(query.knn.query_vector, "the text vector was not reused").toBe(vector);
    expect(query.knn.filter, "the photos of other products can come back").toEqual({ terms: { id: [7, 3] } });
    expect(query.knn.k, "every found product must get its photo").toBe(2);
    expect(
      query.knn.num_candidates,
      "the photo kNN must look at 1000 candidates, as the text kNN does",
    ).toBe(1000);
  });

  it("asks only for the photo name", () => {
    expect(query._source, "the photo search downloads the products again").toBe(false);
    expect(query.knn.inner_hits._source, "inner_hits must return the photo name only").toEqual(["color_image_vectors.image"]);
  });
});

// ===========================================================================
// The listing's parts (_specs/listing-search-by-meaning).
// ===========================================================================

describe("the listing's meaning list query", () => {
  it("asks for 1,000 products from 10,000 candidates, id only, with the visibility rules only, QA shops hidden", () => {
    const query: any = buildMeaningListQuery({ vector, country: "sy" });
    const visibility = buildBaseConditions({}, "sy");

    expect(
      [query.size, query.knn.k, query.knn.num_candidates],
      "the meaning kNN did not ask for 1,000 products from 10,000 candidates",
    ).toEqual([1000, 1000, 10000]);
    expectIdOnly(query, "the meaning kNN");
    expect(query.knn.field, "the meaning kNN did not search the product texts").toBe("text_vectors.vector");
    expect(query.knn.filter, "the meaning kNN used more than the listing's visibility rules").toEqual({
      bool: { must: visibility.must, must_not: visibility.must_not },
    });
    expect(JSON.stringify(query.knn.filter), "the meaning kNN showed QA shops").toContain(
      JSON.stringify(qaShopMustNot()),
    );
  });

  it("sees the QA shop only when it is told to", () => {
    expect(
      JSON.stringify(buildMeaningListQuery({ vector, country: "sy", qaView: true }).knn.filter),
      "in QA mode the meaning list still hides the QA shop",
    ).not.toContain(JSON.stringify(qaShopMustNot()));
  });
});

describe("the sample requests of the noise floor", () => {
  const hasTextVector = { nested: { path: "text_vectors", query: { exists: { field: "text_vectors.vector" } } } };

  it("the sample request: 1,000 random products with a vector, same rules as the kNN, id only", () => {
    const query: any = buildSampleIdsQuery({ country: "sy" });
    const again: any = buildSampleIdsQuery({ country: "sy" });
    const visibility = buildBaseConditions({}, "sy");
    const sample = query.query.function_score;

    expect(query.size, "the sample is not 1,000 products").toBe(1000);
    expect(sample.random_score.field, "the random order is not tied to the product id").toBe("id");
    expect(typeof sample.random_score.seed, "the sample has no fixed seed").toBe("number");
    expect(
      again.query.function_score.random_score.seed,
      "two requests use different seeds, so two pages would get different samples",
    ).toBe(sample.random_score.seed);
    expect(sample.boost_mode, "the random score does not replace the query score").toBe("replace");
    expect(
      sample.query.bool.filter,
      "the sample does not hold exactly the visible products that have a text vector",
    ).toEqual([...visibility.must, hasTextVector]);
    expect(sample.query.bool.must_not, "the sample uses other hide rules than the meaning kNN").toEqual(
      visibility.must_not,
    );
    expect(JSON.stringify(query), "the sample showed QA shops").toContain(JSON.stringify(qaShopMustNot()));
    expect(query.track_total_hits, "the sample request counts every match").toBe(false);
    expectIdOnly(query, "the sample request");
  });

  it("in QA mode the sample sees the QA shop", () => {
    expect(
      JSON.stringify(buildSampleIdsQuery({ country: "sy", qaView: true })),
      "in QA mode the sample still hides the QA shop",
    ).not.toContain(JSON.stringify(qaShopMustNot()));
  });

  it("the sample kNN asks for the closest fifth of the sample, over the sample's ids only", () => {
    const ids = (count: number) => Array.from({ length: count }, (_, i) => 5000 + i);
    const query: any = buildSampleFloorQuery(vector, ids(1000));

    expect(
      [query.size, query.knn.k, query.knn.num_candidates],
      "for a sample of 1,000 the sample kNN did not ask for 200 from 1,000 candidates",
    ).toEqual([200, 200, 1000]);
    expect(
      (buildSampleFloorQuery(vector, ids(116)) as any).knn.k,
      "for a sample of 116 the sample kNN did not ask for 24",
    ).toBe(24);
    expect(
      (buildSampleFloorQuery(vector, ids(35)) as any).knn.k,
      "for a sample of 35 the sample kNN did not ask for 7",
    ).toBe(7);
    expect(query.knn.filter, "the sample kNN can return a product outside the sample").toEqual({
      terms: { id: ids(1000) },
    });
    expect(query.knn.field, "the sample kNN did not search the product texts").toBe("text_vectors.vector");
    expect(query.knn.query_vector, "the sample kNN did not use the search vector").toBe(vector);
    expectIdOnly(query, "the sample kNN");
  });
});

describe("the kept meaning ids", () => {
  it("a big shop keeps every close product and drops every far one, named by id", () => {
    expect(
      keptMeaningIds([...close, ...far], sampleOf(1000), 0.05),
      "the 30 close products were not kept, or a far product was kept",
    ).toEqual(closeIds);
  });

  it("keeps a product exactly at the cut and drops the next one below it", () => {
    /** 25 hits; hit n (1-based) has cosine 0.90 - 0.01 * (n - 1). */
    const hits = Array.from({ length: 25 }, (_, i) => idHit(300 + i, 0.9 - 0.01 * i));
    // Sample floor 0.705, cut 0.755: hits 1..15 (cosine 0.90 … 0.76) stay.
    expect(keptMeaningIds(hits, sampleOf(1000, 0.705), 0.05), "the noise floor kept the wrong products").toEqual(
      Array.from({ length: 15 }, (_, i) => 300 + i),
    );
  });

  it("a search for a thing the shop does not sell keeps no id", () => {
    expect(keptMeaningIds(far, sampleOf(1000), 0.05), "a far product was kept").toEqual([]);
  });

  it("a margin of 1 keeps no product", () => {
    expect(
      keptMeaningIds([...close, ...far], sampleOf(1000), 1),
      "a margin of 1 did not turn the meaning list off",
    ).toEqual([]);
  });

  it("a kNN list under 20 products is kept whole, with no sample", () => {
    expect(keptMeaningIds(close.slice(0, 19), null), "with under 20 hits a product was cut").toEqual(
      closeIds.slice(0, 19),
    );
  });

  it("a full kNN list with a broken sample gives no list", () => {
    const full = [...close, ...far];
    const noLastScore: SampleFloor = {
      size: 1000,
      hits: [...sampleOf(1000).hits.slice(0, -1), { fields: { id: [1] } }],
    };

    expect(keptMeaningIds(full, null, 0.05), "a full list was kept with no sample").toBeNull();
    expect(keptMeaningIds(full, sampleOf(19), 0.05), "a sample of 19 products gave a cut").toBeNull();
    expect(
      keptMeaningIds(full, sampleOf(1000, 0.63, 199), 0.05),
      "a sample kNN answer that is one hit short gave a cut",
    ).toBeNull();
    expect(
      keptMeaningIds(full, noLastScore, 0.05),
      "a sample whose last hit has no score kept the whole list",
    ).toBeNull();
    expect(
      keptMeaningIds(close.slice(0, 20), null, 0.05),
      "a list of exactly 20 products was kept with no sample",
    ).toBeNull();
  });

  it("a sample of exactly 20 products gives a cut", () => {
    expect(
      keptMeaningIds([...close, ...far], sampleOf(20), 0.05),
      "a sample of 20 products did not keep the 30 close products only",
    ).toEqual(closeIds);
  });

  it("reads the id from the id field and drops a hit without one", () => {
    expect(
      keptMeaningIds([idHit(1, 0.9), { _score: 0.95 }], null),
      "a hit with no id field was kept, or the hit with one was lost",
    ).toEqual([1]);
    expect(idsOfHits([{ _id: "7", _score: 0.9 }]), "the id was read from _id, which the id-only answer does not have").toEqual([]);
  });
});

describe("the meaning step", () => {
  type Kind = "list" | "sampleIds" | "sampleFloor";
  /** A stand-in search backend for the step: it answers per kind of request
   *  and records each call. An Error is thrown; a function is called. */
  const sender = (answers: { list: any; sampleIds?: any; sampleFloor?: any }) => {
    const calls: { kind: Kind; query: any; limits?: any }[] = [];
    const send = async (query: any, limits?: any) => {
      const kind: Kind = query?.query?.function_score ? "sampleIds" : query?.knn?.filter?.terms ? "sampleFloor" : "list";
      calls.push({ kind, query, limits });
      const answer = answers[kind] ?? { hits: { hits: [] } };
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? answer() : answer;
    };
    return { send, calls, callOf: (kind: Kind) => calls.find((call) => call.kind === kind) };
  };
  const answerOf = (hits: any[]) => ({ hits: { hits } });
  /** The sample request's answer (search backend): `count` sample ids. */
  const sampleIdsOf = (count: number) =>
    answerOf(Array.from({ length: count }, (_, i) => ({ fields: { id: [5000 + i] } })));
  /** A full kNN list: 30 close products, then 25 far ones. */
  const full = answerOf([...close, ...far]);
  /** A sample of 1,000 that gives a floor of 0.63. */
  const working = { sampleIds: sampleIdsOf(1000), sampleFloor: answerOf(sampleOf(1000).hits) };
  const run = (send: any, qaView?: boolean) => runMeaningStep({ vector, country: "sy", qaView, send });
  /** The error the step rejected with, or the text "answered". */
  const failureOf = (step: Promise<any>) =>
    step.then(
      () => "answered" as any,
      (error) => error,
    );

  it("the step keeps the close products of a big shop and hands back the kNN's own answer", async () => {
    const step = await run(sender({ list: full, ...working }).send);

    expect(step.ids, "the step did not keep exactly the 30 close products").toEqual(closeIds);
    expect(step.answer, "the step did not hand back the meaning kNN's own answer (search backend)").toBe(full);
  });

  it("the sample kNN runs over the ids the sample request returned, each with its own limits", async () => {
    const { send, callOf } = sender({ list: full, ...working });
    await run(send);

    expect(
      callOf("sampleFloor")?.query.knn.filter.terms.id,
      "the sample kNN did not run over the ids of the sample request",
    ).toEqual(Array.from({ length: 1000 }, (_, i) => 5000 + i));
    expect(
      callOf("list")?.limits,
      "the step set limits for the meaning kNN; the caller must pick them",
    ).toBeUndefined();
    expect(callOf("sampleIds")?.limits, "the sample request does not get one try of 0.5 s").toEqual({
      requestTimeout: 500,
      maxRetries: 0,
    });
    expect(callOf("sampleFloor")?.limits, "the sample kNN does not get one try of 1 s").toEqual({
      requestTimeout: 1000,
      maxRetries: 0,
    });
  });

  it("the kNN and the sample request both hide the QA shop, and both see it in QA mode", async () => {
    const normal = sender({ list: full, ...working });
    await run(normal.send);
    const qa = sender({ list: full, ...working });
    await run(qa.send, true);
    const qaShop = JSON.stringify(qaShopMustNot());

    expect(JSON.stringify(normal.callOf("list")?.query), "the meaning kNN showed QA shops").toContain(qaShop);
    expect(JSON.stringify(normal.callOf("sampleIds")?.query), "the sample request showed QA shops").toContain(qaShop);
    expect(JSON.stringify(qa.callOf("list")?.query), "in QA mode the meaning kNN hides the QA shop").not.toContain(qaShop);
    expect(
      JSON.stringify(qa.callOf("sampleIds")?.query),
      "in QA mode the sample request hides the QA shop",
    ).not.toContain(qaShop);
  });

  it("the sample requests are sent while the kNN is still running", async () => {
    let answerList: (answer: any) => void = () => {};
    const { send, calls } = sender({ list: () => new Promise((resolve) => (answerList = resolve)), ...working });

    const step = run(send);
    await vi.waitFor(() =>
      expect(
        calls.map((call) => call.kind),
        "the sample kNN waited for the meaning kNN to answer",
      ).toContain("sampleFloor"),
    );
    answerList(full);

    expect((await step).ids, "the step did not keep the close products").toEqual(closeIds);
  });

  it("a list under 20 products is kept whole when the sample request fails", async () => {
    const { send } = sender({ list: answerOf(close.slice(0, 19)), sampleIds: new Error("down") });

    expect((await run(send)).ids, "a short list was lost because the sample failed").toEqual(closeIds.slice(0, 19));
  });

  it("a list under 20 products does not wait for the sample", async () => {
    // The sample request (search backend) never answers.
    const { send } = sender({ list: answerOf(close.slice(0, 19)), sampleIds: () => new Promise(() => {}) });

    const outcome = await Promise.race([
      run(send).then((step) => step.ids),
      new Promise((resolve) => setTimeout(() => resolve("still waiting for the sample"), 200)),
    ]);

    expect(outcome, "a short list waited for a sample it does not need").toEqual(closeIds.slice(0, 19));
  });

  it("a failed sample request fails the step with a full list", async () => {
    const down = new Error("down");
    const failure = await failureOf(run(sender({ list: full, sampleIds: down }).send));

    expect(failure?.part, "a failed sample request (search backend) did not fail the step as sample-ids").toBe(
      "sample-ids",
    );
    expect(failure?.cause, "the step lost the search backend's own error").toBe(down);
  });

  it("a failed sample kNN fails the step with a full list", async () => {
    const down = new Error("down");
    const failure = await failureOf(
      run(sender({ list: full, sampleIds: sampleIdsOf(1000), sampleFloor: down }).send),
    );

    expect(failure?.part, "a failed sample kNN (search backend) did not fail the step as sample-floor").toBe(
      "sample-floor",
    );
    expect(failure?.cause, "the step lost the search backend's own error").toBe(down);
  });

  it("no sample id sends no sample kNN", async () => {
    const { send, calls } = sender({ list: full, sampleIds: answerOf([]) });
    const failure = await failureOf(run(send));

    expect(failure?.part, "an empty sample did not fail the step as sample-broken").toBe("sample-broken");
    expect(
      calls.map((call) => call.kind).sort(),
      "a sample kNN was sent with no sample id",
    ).toEqual(["list", "sampleIds"]);
  });

  it("a sample under 20 products, or a short sample kNN answer, fails the step", async () => {
    const small = await failureOf(
      run(sender({ list: full, sampleIds: sampleIdsOf(19), sampleFloor: answerOf(sampleOf(19).hits) }).send),
    );
    expect(small?.part, "a sample of 19 products did not fail the step as sample-broken").toBe("sample-broken");

    const short = await failureOf(
      run(
        sender({ list: full, sampleIds: sampleIdsOf(1000), sampleFloor: answerOf(sampleOf(1000, 0.63, 199).hits) })
          .send,
      ),
    );
    expect(short?.part, "a sample kNN answer one hit short did not fail the step as sample-broken").toBe(
      "sample-broken",
    );
  });

  it("hits with no readable id fail the step, and no hit is an empty list", async () => {
    const noIds = answerOf([{ _score: 0.9 }, { _score: 0.8 }, { _score: 0.7 }]);
    const failure = await failureOf(run(sender({ list: noIds, ...working }).send));
    expect(failure?.part, "hits with no id field did not fail the step as unreadable-ids").toBe("unreadable-ids");

    const none = await run(sender({ list: answerOf([]), ...working }).send);
    expect(none.ids, "a kNN with no hit did not give an empty list").toEqual([]);
  });

  it("a failed kNN fails the step with the kNN's own error, also when the sample fails after it", async () => {
    const knnDown = new Error("kNN down");
    const sampleDown = new Error("sample down");
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const { send } = sender({
        list: knnDown,
        sampleIds: () => new Promise((_, reject) => setTimeout(() => reject(sampleDown), 0)),
      });

      expect(await failureOf(run(send)), "the step did not fail with the meaning kNN's own error").toBe(knnDown);
      // Give the late sample failure time to arrive.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled, "the late sample failure was left as an unhandled rejection").not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("the step's own error text holds no text of the cause", () => {
    expect(
      new MeaningStepFailed("sample-floor", new Error("zqx velvet")).message,
      "the step's error text quotes the cause, which can quote the request",
    ).not.toContain("zqx");
  });
});

describe("the meaning step's log line", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const refused = Object.assign(new Error("refused"), { name: "ResponseError", meta: { statusCode: 503 } });
  const timedOut = Object.assign(new Error("slow"), { name: "TimeoutError" });

  it("each broken part has its own fixed log text", () => {
    const cases: [MeaningStepPart, unknown, string][] = [
      ["sample-ids", refused, "elasticSearch: the meaning sample request failed, words search only"],
      ["sample-floor", refused, "elasticSearch: the meaning sample kNN failed, words search only"],
      ["sample-broken", undefined, "elasticSearch: the meaning sample gave no floor, words search only"],
      ["unreadable-ids", undefined, "elasticSearch: the meaning kNN gave no readable product id, words search only"],
    ];
    for (const [part, cause, scenario] of cases) {
      const line = meaningStepFailureLog("elasticSearch", new MeaningStepFailed(part, cause));
      expect(line?.scenario, `the log text of a ${part} failure is not its fixed text`).toBe(scenario);
      expect(line?.error, `the log of a ${part} failure does not carry the short summary of its cause`).toEqual(
        errorSummary(cause),
      );
    }
    expect(
      meaningStepFailureLog("GetSearchData", new MeaningStepFailed("sample-ids", refused))?.scenario,
      "the log text does not start with the caller's own name",
    ).toBe("GetSearchData: the meaning sample request failed, words search only");
  });

  it("two sample time-outs within a minute give one log line, and the next minute logs again", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
    const line = () => meaningStepFailureLog("elasticSearch", new MeaningStepFailed("sample-floor", timedOut));

    expect(line()?.scenario, "the first sample time-out was not logged").toBe(
      "elasticSearch: the meaning sample kNN failed, words search only",
    );
    vi.setSystemTime(new Date("2026-12-23T10:00:30Z"));
    expect(line(), "a second sample time-out 30 s later was logged again").toBeNull();
    vi.setSystemTime(new Date("2026-12-23T10:01:01Z"));
    expect(line()?.scenario, "a sample time-out 61 s after the first was not logged").toBe(
      "elasticSearch: the meaning sample kNN failed, words search only",
    );
  });

  it("a sample failure that is not a time-out is logged every time", () => {
    const line = () => meaningStepFailureLog("elasticSearch", new MeaningStepFailed("sample-ids", refused));

    expect(line()?.error, "the first refused sample request was not logged").toEqual(errorSummary(refused));
    expect(line()?.error, "the second refused sample request was not logged").toEqual(errorSummary(refused));
  });

  it("a broken sample is logged once per minute", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
    const line = () => meaningStepFailureLog("elasticSearch", new MeaningStepFailed("sample-broken"));

    expect(line()?.scenario, "the first broken sample was not logged").toBe(
      "elasticSearch: the meaning sample gave no floor, words search only",
    );
    vi.setSystemTime(new Date("2026-12-23T10:00:10Z"));
    expect(line(), "a second broken sample 10 s later was logged again").toBeNull();
  });
});

describe("putMatchedPhotoFirst", () => {
  it("moves the matched colour group and photo to the front, and leaves unmatched products alone", () => {
    const dress = {
      product_id: 7,
      colors: [{ name: "Black" }, { name: "Red" }],
      sync_color_images: JSON.stringify([
        { color_name: "Black", images: ["black-1.jpg"] },
        { color_name: "Red", images: ["red-1.jpg", "red-2.jpg"] },
      ]),
    };
    const cup = { product_id: 8, colors: [{ name: "Pink" }], sync_color_images: [] };

    const [movedDress, sameCup] = putMatchedPhotoFirst([dress, cup], [photoHit(7, "red-2.jpg")]);

    expect(movedDress.sync_color_images[0], "the matched colour group and photo are not first").toEqual({
      color_name: "Red",
      images: ["red-2.jpg", "red-1.jpg"],
    });
    expect(movedDress.colors[0], "the matched colour is not first in the colour list").toEqual({ name: "Red" });
    expect(sameCup, "a product with no photo match was changed").toBe(cup);
  });
});

describe("the vector step", () => {
  beforeEach(() => {
    io.rateLimit.mockReset().mockResolvedValue({ allowed: true, remaining: 19, ttl: 60 });
    io.redisSet.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("over the limit and a limiter that is down give different reasons, and both skip the model", async () => {
    io.rateLimit.mockResolvedValue({ allowed: false, remaining: 0, ttl: 30 });
    await expect(listingTextVector("red dress", "1.2.3.4"), "a caller over the limit reached the model").rejects.toMatchObject({
      reason: "limit",
    });
    expect(io.rateLimit.mock.calls[0]?.slice(1), "the limit is not 20 new texts per 60 s").toEqual([20, 60]);
    expect(io.rateLimit.mock.calls[0]?.[0], "the limiter key holds the raw address").not.toContain("1.2.3.4");

    io.rateLimit.mockResolvedValue({ allowed: true, remaining: 20, ttl: 0 });
    await expect(listingTextVector("blue dress", "1.2.3.4"), "with Redis missing the model was called uncapped, or the reason hides the outage").rejects.toMatchObject({
      reason: "limiter-down",
    });
    expect(io.embed, "a skipped text reached the model").not.toHaveBeenCalled();
  });

  it("a cached text is never counted against the limit", async () => {
    io.redisGet.mockResolvedValue(vector);
    await expect(listingTextVector("red dress", "1.2.3.4"), "the cached vector was not returned").resolves.toEqual(vector);
    expect(io.rateLimit, "a cached text was counted against the per-caller limit").not.toHaveBeenCalled();
  });

  it("two calls for one new text share one model call", async () => {
    let answer: (v: number[]) => void = () => {};
    io.embed.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    const first = searchTextVector("red dress");
    const second = searchTextVector("red dress");
    await vi.waitFor(() => expect(io.embed, "the model was not called").toHaveBeenCalled());
    answer(vector);

    expect(await Promise.all([first, second]), "the two calls did not both get the vector").toEqual([vector, vector]);
    expect(io.embed, "two requests for one new text made two model calls").toHaveBeenCalledTimes(1);
  });

  it("a repeat within 60 s says if the first failure was a 429", async () => {
    io.embed.mockRejectedValueOnce(Object.assign(new Error("busy"), { kind: "quota" }));
    await searchTextVector("red dress").catch(() => undefined);
    await expect(searchTextVector("red dress"), "a repeat after a 429 (AI model) hides that it was a 429").rejects.toMatchObject({
      reason: "recent-quota",
    });

    io.embed.mockRejectedValueOnce(Object.assign(new Error("no"), { kind: "refused" }));
    await searchTextVector("blue dress").catch(() => undefined);
    await expect(searchTextVector("blue dress"), "a repeat after a real failure looks like a busy model").rejects.toMatchObject({
      reason: "recent-failure",
    });
  });

  it("the same words in capitals make one AI call", async () => {
    let answer: (v: number[]) => void = () => {};
    io.embed.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    const both = [searchTextVector("Red DRESS"), searchTextVector("red dress")];
    await vi.waitFor(() => expect(io.embed, "the model was not called").toHaveBeenCalled());
    answer(vector);
    await Promise.all(both);

    expect(io.embed.mock.calls, "capital letters made a second AI call, or reached the model").toEqual([["red dress"]]);
  });

  it("after a model failure the same text skips the model for 60 s", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    io.embed.mockRejectedValue(new Error("quota"));

    await expect(searchTextVector("red dress"), "the model failure was hidden").rejects.toThrow("quota");
    await expect(searchTextVector("red dress"), "a text that just failed was sent to the model again").rejects.toMatchObject({
      reason: "recent-failure",
    });
    expect(io.embed, "a text that just failed was sent to the model again").toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-13T10:01:01Z"));
    io.embed.mockResolvedValue(vector);
    await expect(searchTextVector("red dress"), "after 60 s the text did not reach the model again").resolves.toEqual(vector);
  });

  it("the vector is saved without waiting for the Redis write", async () => {
    io.redisSet.mockImplementation(() => new Promise(() => {}));
    await expect(searchTextVector("red dress"), "the shopper waited for the Redis write").resolves.toEqual(vector);
    expect(io.redisSet, "the vector was not saved for 24 hours (Redis)").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v2:/),
      vector,
      86400,
    );
  });

  it("the vector step gives up after 1.5 s in total, a slow cache included", async () => {
    vi.useFakeTimers();
    io.redisGet.mockImplementation(() => new Promise(() => {}));
    const step = searchTextVector("red dress");
    const outcome = step.then(
      () => "answered",
      (error) => error?.reason,
    );

    await vi.advanceTimersByTimeAsync(1499);
    await vi.advanceTimersByTimeAsync(1);

    expect(await outcome, "the vector step did not give up at 1.5 s with a slow cache").toBe("deadline");
  });

  it("a vector that arrives after the deadline is still saved for the next request", async () => {
    vi.useFakeTimers();
    io.embed.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(vector), 2000)));

    const step = searchTextVector("red dress").catch((error) => error?.reason);
    await vi.advanceTimersByTimeAsync(1500);
    expect(await step, "the vector step did not give up at 1.5 s").toBe("deadline");
    expect(io.redisSet, "the vector was saved before the model answered").not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);
    expect(io.redisSet, "a vector that arrived after the deadline was not saved (Redis)").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v2:/),
      vector,
      86400,
    );
  });
});
