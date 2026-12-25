// @vitest-environment node
//
// The filter menu of a listing: each entry (a brand, a store, a category) has a
// count, and details (name, icon, slug). The details are stored inside product
// records. `searchWithFacetDetails` asks the search server which record to read
// for each entry, then reads those records once, and hands back the answer in
// the shape the one-request query gave.
//
// The search server is a stand-in here: `server` answers each request in turn
// and keeps what it was sent. Everything else is the real code.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { searchWithFacetDetails } from "services/elastic/facetDetails";

// The error reporter is the one other seam: the real one talks to Sentry.
const LogServerError = vi.fn(async (_payload?: any) => undefined);
vi.mock("utils/serverErrorReporter", () => ({
  LogServerError: (...args: any[]) => LogServerError(...(args as [any])),
}));
beforeEach(() => LogServerError.mockClear());

/** A search server that gives `replies` in order and keeps every request. */
function server(...replies: any[]) {
  const requests: any[] = [];
  const search = async (query: any) => {
    requests.push(structuredClone(query));
    const reply = replies[requests.length - 1];
    if (reply === undefined) {
      throw new Error(`the stand-in has no answer for request ${requests.length}`);
    }
    return structuredClone(reply);
  };
  return { search, requests };
}

/** Today's listing query, cut down to one brand lookup and one category lookup. */
const listingQuery = (over: Record<string, any> = {}) => ({
  index: "catalog",
  size: 10,
  query: { match_all: {} },
  aggs: {
    top_brands: {
      nested: { path: "custom_brands" },
      aggs: {
        brands_by_id: {
          terms: { field: "custom_brands.id", size: 50 },
          aggs: {
            brand_details: {
              top_hits: {
                _source: {
                  includes: ["custom_brands.name", "custom_brands.slug", "custom_brands.icon"],
                },
              },
            },
          },
        },
      },
    },
    top_categories: {
      nested: { path: "custom_categories" },
      aggs: {
        categories_by_id: {
          terms: { field: "custom_categories.category_id", size: 50 },
          aggs: {
            category_details: {
              top_hits: { size: 1, _source: { includes: ["custom_categories.name"] } },
            },
            to_product: {
              reverse_nested: {},
              aggs: {
                product_thumbnail: {
                  top_hits: { size: 1, _source: { includes: ["thumbnail"] } },
                },
              },
            },
          },
        },
      },
    },
  },
  ...over,
});

/** A lookup's answer for an entry stored inside record `id`, at `offset` of `field`. */
const pickInside = (name: string, id: string, field: string, offset: number) => ({
  [name]: { hits: { hits: [{ _index: "catalog", _nested: { field, offset }, _score: 1 }] } },
  [`${name}__record`]: {
    doc_count: 1,
    pick: { top: [{ sort: [1], metrics: { id: Number(id) } }] },
  },
});

/** The first answer: which record holds each entry's details. Nothing is read yet. */
const picksReply = () => ({
  pit_id: undefined as string | undefined,
  hits: { hits: [{ _id: "900", _source: { id: 900 } }] },
  aggregations: {
    top_brands: {
      doc_count: 3,
      brands_by_id: {
        buckets: [
          { key: 7, doc_count: 2, ...pickInside("brand_details", "41", "custom_brands", 1) },
          { key: 8, doc_count: 1, ...pickInside("brand_details", "42", "custom_brands", 0) },
        ],
      },
    },
    top_categories: {
      doc_count: 2,
      categories_by_id: {
        buckets: [
          {
            key: 3,
            doc_count: 2,
            ...pickInside("category_details", "41", "custom_categories", 0),
            to_product: {
              doc_count: 2,
              product_thumbnail: {
                hits: { hits: [{ _index: "catalog", _id: "42", _score: 1 }] },
              },
            },
          },
        ],
      },
    },
  },
});

/** The second answer: the picked records, with the fields the lookups use. */
const recordsReply = () => ({
  hits: {
    hits: [
      {
        _id: "41",
        _source: {
          thumbnail: "shirt.jpg",
          custom_brands: [
            { id: 70, language_code: "ar", name: "أكمي", slug: "acme-ar", icon: { file_path: "/a.svg" } },
            { id: 7, language_code: "en", name: "Acme", icon: { file_path: "/a.svg" }, slug: "acme" },
          ],
          custom_categories: [{ category_id: 3, name: "Shoes", position: 0 }],
        },
      },
      {
        _id: "42",
        _source: {
          thumbnail: null,
          custom_brands: [{ id: 8, language_code: "en", name: "Bolt", slug: "bolt", icon: null }],
          custom_categories: [],
        },
      },
    ],
  },
});

const lookupsOf = (aggs: any, found: any[] = []): any[] => {
  for (const [name, part] of Object.entries<any>(aggs || {})) {
    if (part.top_hits) found.push({ name, ...part.top_hits });
    lookupsOf(part.aggs, found);
  }
  return found;
};

describe("the filter menu's details are read once, not once per entry", () => {
  it("asks the search server to pick a record for each entry without opening it", async () => {
    const { search, requests } = server(picksReply(), recordsReply());

    await searchWithFacetDetails(search, listingQuery());

    for (const lookup of lookupsOf(requests[0].aggs)) {
      expect(
        lookup._source,
        `the lookup "${lookup.name}" still opens a product record in the first request`,
      ).toBe(false);
      expect(
        lookup.size,
        `the lookup "${lookup.name}" picks more than the one record the listing reads`,
      ).toBe(1);
    }
  });

  it("adds no lookup of its own to the first request", async () => {
    const { search, requests } = server(picksReply(), recordsReply());

    await searchWithFacetDetails(search, listingQuery());

    expect(
      lookupsOf(requests[0].aggs).map((lookup) => lookup.name),
      "each lookup costs the server time: the first request must hold only the three the query was built with",
    ).toEqual(["brand_details", "category_details", "product_thumbnail"]);
  });

  it("reads every picked record in one request, each record once", async () => {
    const { search, requests } = server(picksReply(), recordsReply());

    await searchWithFacetDetails(search, listingQuery());

    expect(
      [...requests[1].query.ids.values].sort(),
      "the second request must ask for records 41 and 42, each once",
    ).toEqual(["41", "42"]);
    expect(
      requests[1]._source,
      "the second request must read only the fields the lookups use",
    ).toEqual(["custom_brands", "custom_categories", "thumbnail"]);
    expect(requests[2], "a third request was sent; two are enough").toBeUndefined();
  });

  it("gives each brand the details of its own entry, with only the fields the lookup asks for", async () => {
    const { search } = server(picksReply(), recordsReply());

    const answer = await searchWithFacetDetails(search, listingQuery());

    const [acme, bolt] = answer.aggregations.top_brands.brands_by_id.buckets;
    expect(
      acme.brand_details.hits.hits[0]._source,
      "brand 7 is entry 1 of record 41: its English name, icon and slug, and no other field",
    ).toEqual({ name: "Acme", icon: { file_path: "/a.svg" }, slug: "acme" });
    expect(
      bolt.brand_details.hits.hits[0]._source,
      "brand 8 is entry 0 of record 42; an empty icon stays empty",
    ).toEqual({ name: "Bolt", slug: "bolt", icon: null });
    expect(
      acme.brand_details.hits.hits[0]._id,
      "the brand's lookup must name the record it came from",
    ).toBe("41");
  });

  it("gives a category its product picture from the record itself", async () => {
    const { search } = server(picksReply(), recordsReply());

    const answer = await searchWithFacetDetails(search, listingQuery());

    const [shoes] = answer.aggregations.top_categories.categories_by_id.buckets;
    expect(
      shoes.category_details.hits.hits[0]._source,
      "category 3 is entry 0 of record 41: only its name",
    ).toEqual({ name: "Shoes" });
    expect(
      shoes.to_product.product_thumbnail.hits.hits[0]._source,
      "the category's picture is the thumbnail of record 42, which is empty",
    ).toEqual({ thumbnail: null });
  });

  it("leaves no helper entry in the answer", async () => {
    const { search } = server(picksReply(), recordsReply());

    const answer = await searchWithFacetDetails(search, listingQuery());

    const [acme] = answer.aggregations.top_brands.brands_by_id.buckets;
    expect(
      Object.keys(acme).sort(),
      "a brand bucket holds its key, its count and its lookup, as before",
    ).toEqual(["brand_details", "doc_count", "key"]);
  });

  it("keeps the product cards and the rest of the first answer", async () => {
    const { search } = server(picksReply(), recordsReply());

    const answer = await searchWithFacetDetails(search, listingQuery());

    expect(
      answer.hits.hits[0]._source,
      "the product cards come from the first request, untouched",
    ).toEqual({ id: 900 });
    expect(
      answer.aggregations.top_brands.brands_by_id.buckets[0].doc_count,
      "the count of brand 7 comes from the first request, untouched",
    ).toBe(2);
  });

  it("reads the records in the same snapshot as the first request", async () => {
    const { search, requests } = server({ ...picksReply(), pit_id: "snapshot-2" }, recordsReply());
    const query: any = listingQuery({ pit: { id: "snapshot-1", keep_alive: "5m" } });
    delete query.index;

    await searchWithFacetDetails(search, query);

    expect(
      requests[1].pit,
      "the second request must use the snapshot id the first answer gave back",
    ).toEqual({ id: "snapshot-2", keep_alive: "5m" });
    expect(
      requests[1].index,
      "a request inside a snapshot must not name an index",
    ).toBeUndefined();
  });

  it("hands the caller the newest snapshot id", async () => {
    const { search } = server(
      { ...picksReply(), pit_id: "snapshot-2" },
      { ...recordsReply(), pit_id: "snapshot-3" },
    );
    const query: any = listingQuery({ pit: { id: "snapshot-1", keep_alive: "5m" } });
    delete query.index;

    const answer = await searchWithFacetDetails(search, query);

    expect(
      answer.pit_id,
      "the next page must continue from the id of the last request, snapshot-3",
    ).toBe("snapshot-3");
  });

  it("reads an entry that the record stores alone, not in a list", async () => {
    const records = recordsReply();
    (records.hits.hits[1]._source as any).custom_brands = {
      id: 8,
      name: "Bolt",
      slug: "bolt",
      icon: null,
    };
    const { search } = server(picksReply(), records);

    const answer = await searchWithFacetDetails(search, listingQuery());

    expect(
      answer.aggregations.top_brands.brands_by_id.buckets[1].brand_details.hits.hits[0]._source,
      "record 42 stores its one brand as a single object: that object is entry 0",
    ).toEqual({ name: "Bolt", slug: "bolt", icon: null });
  });

  it("reads the records from the same index when there is no snapshot", async () => {
    const { search, requests } = server(picksReply(), recordsReply());

    await searchWithFacetDetails(search, listingQuery());

    expect(requests[1].index, "the second request must read the listing's index").toBe("catalog");
  });

  it("does not change the query it was given", async () => {
    const { search } = server(picksReply(), recordsReply());
    const query = listingQuery();

    await searchWithFacetDetails(search, query);

    expect(query, "the caller's query must stay as it was built").toEqual(listingQuery());
  });

  it("sends a query with no lookups as it is, in one request", async () => {
    const reply = { hits: { hits: [] } };
    const { search, requests } = server(reply);
    const query = { index: "catalog", size: 10, query: { match_all: {} } };

    const answer = await searchWithFacetDetails(search, query);

    expect(requests[0], "a query with no lookups must reach the server unchanged").toEqual(query);
    expect(answer, "the server's answer must come back unchanged").toEqual(reply);
    expect(requests[1], "a second request was sent for a query with no lookups").toBeUndefined();
  });

  it("sends no second request when the menu has no entries", async () => {
    const empty = {
      hits: { hits: [] },
      aggregations: {
        top_brands: { doc_count: 0, brands_by_id: { buckets: [] } },
        top_categories: { doc_count: 0, categories_by_id: { buckets: [] } },
      },
    };
    const { search, requests } = server(empty);

    await searchWithFacetDetails(search, listingQuery());

    expect(requests[1], "there is no record to read, so one request is enough").toBeUndefined();
  });

  it("leaves a pick that already carries its details, and reads nothing for it", async () => {
    const filled = {
      hits: { hits: [] },
      aggregations: {
        top_brands: {
          doc_count: 1,
          brands_by_id: {
            buckets: [
              {
                key: 7,
                doc_count: 1,
                brand_details: { hits: { hits: [{ _id: "41", _source: { name: "Acme" } }] } },
              },
            ],
          },
        },
        top_categories: { doc_count: 0, categories_by_id: { buckets: [] } },
      },
    };
    const { search, requests } = server(filled);

    const answer = await searchWithFacetDetails(search, listingQuery());

    expect(
      answer.aggregations.top_brands.brands_by_id.buckets[0].brand_details.hits.hits[0]._source,
      "the details the server already gave for brand 7 must stay",
    ).toEqual({ name: "Acme" });
    expect(requests[1], "a second request was sent though no pick needs a record").toBeUndefined();
  });

  it("falls back to the one-request query when a picked record is gone", async () => {
    const onlyRecord41 = recordsReply();
    onlyRecord41.hits.hits.pop();
    const oneRequestAnswer = { hits: { hits: [] }, aggregations: { marker: "one-request" } };
    const { search, requests } = server(picksReply(), onlyRecord41, oneRequestAnswer);
    const query = listingQuery();

    const answer = await searchWithFacetDetails(search, query);

    expect(
      requests[2],
      "record 42 was deleted between the two requests: the third request must be the query as built",
    ).toEqual(query);
    expect(
      answer,
      "the answer must be the one-request answer, never a menu with a missing name",
    ).toEqual(oneRequestAnswer);
    expect(
      LogServerError.mock.calls[0]?.[0]?.scenario,
      "the slow path must be reported, or nobody knows the listing is slow again",
    ).toBe("facetDetails: a picked record could not be read, one-request query used");
  });
});
