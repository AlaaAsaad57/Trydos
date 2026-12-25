// @vitest-environment node
//
// The address reads (services/elastic/addresses.ts). Elasticsearch is replaced:
// what matters is that each query stays inside one country, that an Arabic word
// is written the way the index keeps it, and that a row reaches the browser in
// the shape the pickers read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({ search: vi.fn(), get: vi.fn() }));
vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: { search: io.search, get: io.get },
}));

import { listNextPlaces, listProvinces, readCountryBorder, searchAddresses } from "services/elastic/addresses";

const ROW = {
  country: "iraq",
  country_iso: "IQ",
  province: "Baghdad",
  province_ar: "بغداد",
  city: "Baghdad",
  town: "Karrada",
  street: "Abu Nuwas Street",
  building: "No. 1",
  coordinates: { lat: 33.309, lon: 44.417 },
  coordinate_key: "33.309:44.417",
};

const query = () => io.search.mock.calls[0][0];
/** The words the search asked for, in order. */
const words = () => query().query.bool.must.map((part: any) => part.multi_match.query);

beforeEach(() => {
  vi.clearAllMocks();
  io.search.mockResolvedValue({ hits: { hits: [{ _source: ROW }] } });
});

describe("listProvinces", () => {
  it("answers the province names of the asked country", async () => {
    io.search.mockResolvedValue({ aggregations: { names: { buckets: [{ key: "Baghdad" }, { key: "Basra" }] } } });

    expect(await listProvinces("iq"), "the province names were not answered").toEqual(["Baghdad", "Basra"]);
    expect(query().query.bool.filter, "the provinces were not limited to Iraq (IQ)").toContainEqual({
      term: { country_iso: "IQ" },
    });
  });
});

describe("listNextPlaces (one step of the place picker)", () => {
  const answers = (names: string[]) =>
    io.search.mockResolvedValue({
      aggregations: { names: { buckets: names.map((key) => ({ key })) } },
      hits: { hits: [{ _source: ROW }] },
    });

  it("lists the towns of the picked district, inside the picked province", async () => {
    answers(["Karrada"]);
    expect(await listNextPlaces("iq", ["Baghdad", "Baghdad"]), "the towns were not answered").toEqual({
      names: ["Karrada"],
      place: null,
    });
    expect(query().query.bool.filter, "the towns were not limited to the picked names").toEqual([
      { term: { country_iso: "IQ" } },
      { term: { "province.keyword": "Baghdad" } },
      { term: { "city.keyword": "Baghdad" } },
    ]);
    expect(query().aggs.names.terms.field, "the step after a district is the towns").toBe("town.keyword");
  });

  it("answers the place itself once the street is picked, without a building nobody chose", async () => {
    answers([]);
    const { names, place } = await listNextPlaces("iq", ["Baghdad", "Baghdad", "Karrada", "Abu Nuwas Street"]);
    expect(names, "there is no step after the street").toEqual([]);
    expect(place, "the picked place is wrong").toEqual({
      country: "iraq",
      province: "Baghdad",
      city: "Baghdad",
      town: "Karrada",
      street: "Abu Nuwas Street",
      building: undefined,
      coordinates: [{ lat: 33.309, lon: 44.417 }],
    });
  });

  it("answers the place early when nothing is known below it", async () => {
    answers([]);
    const { place } = await listNextPlaces("iq", ["Baghdad", "Baghdad", "Karrada"]);
    expect(place?.town, "a town with no street must be a place the shopper can use").toBe("Karrada");
  });

  it("answers no place for a country with no rows", async () => {
    io.search.mockResolvedValue({ aggregations: { names: { buckets: [] } }, hits: { hits: [] } });
    expect(await listNextPlaces("lb", []), "nothing was picked, so there is no place").toEqual({ names: [], place: null });
  });
});

describe("searchAddresses", () => {
  it("looks inside the asked country only", async () => {
    await searchAddresses("iq", "Baghdad");
    expect(query().query.bool.filter, "the search was not limited to Iraq (IQ)").toContainEqual({
      term: { country_iso: "IQ" },
    });
  });

  it("answers a row in the shape the pickers read, with its point in a list", async () => {
    expect(await searchAddresses("iq", "Baghdad"), "the row lost its shape on the way").toEqual([
      {
        country: "iraq",
        province: "Baghdad",
        city: "Baghdad",
        town: "Karrada",
        street: "Abu Nuwas Street",
        building: "No. 1",
        coordinates: [{ lat: 33.309, lon: 44.417 }],
      },
    ]);
  });

  it("gives a row with no point an empty list of points", async () => {
    io.search.mockResolvedValue({ hits: { hits: [{ _source: { ...ROW, coordinates: undefined } }] } });
    const [row] = await searchAddresses("iq", "Baghdad");
    expect(row.coordinates, "a row with no point must still have a list").toEqual([]);
  });

  // The index drops these marks when it stores a word, but not when it searches one.
  it.each([
    ["المزة", "المزه"],
    ["أنقرة", "انقره"],
    ["إربد", "اربد"],
    ["مصطفى", "مصطفي"],
    ["دِمَشق", "دمشق"],
  ])("writes %s as %s, the way the index keeps it", async (typed, kept) => {
    await searchAddresses("sy", typed);
    expect(words(), `"${typed}" would not match its own row`).toEqual([kept]);
  });

  it("asks for every word, and skips a single letter the index does not keep", async () => {
    await searchAddresses("iq", "Baghdad, Abu N");
    expect(words(), "the words asked for are wrong").toEqual(["Baghdad", "Abu"]);
  });

  it("does not ask Elasticsearch when no word is long enough", async () => {
    expect(await searchAddresses("iq", " a "), "one letter must find nothing").toEqual([]);
    expect(io.search, "Elasticsearch was asked for nothing").not.toHaveBeenCalled();
  });
});

describe("readCountryBorder", () => {
  it("turns the stored [longitude, latitude] pairs into points", async () => {
    io.get.mockResolvedValue({
      _source: { boundary: { type: "Polygon", coordinates: [[[26.04, 41.01], [27.24, 40.95]]] } },
    });
    expect(await readCountryBorder("tr"), "latitude and longitude were mixed up").toEqual([
      { lat: 41.01, lon: 26.04 },
      { lat: 40.95, lon: 27.24 },
    ]);
    expect(io.get.mock.calls[0][0].id, "the border of another country was read").toBe("TR");
  });

  it("answers null for a country with no stored border", async () => {
    io.get.mockRejectedValue({ meta: { statusCode: 404 } });
    expect(await readCountryBorder("iq"), "no border is an answer, not a fault").toBeNull();
  });

  it("passes on any other failure of Elasticsearch", async () => {
    io.get.mockRejectedValue({ meta: { statusCode: 503 } });
    await expect(readCountryBorder("iq"), "a broken Elasticsearch must not look like 'no border'").rejects.toEqual({
      meta: { statusCode: 503 },
    });
  });
});
