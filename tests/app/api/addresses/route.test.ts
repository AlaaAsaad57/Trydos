// @vitest-environment node
//
// The address routes: which country is read, and what each failure answers.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  provinces: vi.fn(),
  search: vi.fn(),
  border: vi.fn(),
  next: vi.fn(),
  logServerError: vi.fn(),
}));
vi.mock("services/elastic/addresses", () => ({
  listProvinces: io.provinces,
  searchAddresses: io.search,
  readCountryBorder: io.border,
  listNextPlaces: io.next,
  PLACE_LEVELS: ["province", "city", "town", "street"],
}));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: io.logServerError }));

import { GET as getBorder } from "app/api/addresses/border/route";
import { GET as getPlaces } from "app/api/addresses/places/route";
import { GET as getProvinces } from "app/api/addresses/provinces/route";
import { POST as search } from "app/api/addresses/search/route";

const iraq = { "x-country": "iq" };
const get = (path: string, headers: Record<string, string> = iraq) =>
  new NextRequest(`https://trydos.test/api/addresses/${path}`, { headers });
const post = (body: string) =>
  new NextRequest("https://trydos.test/api/addresses/search", { method: "POST", headers: iraq, body });

beforeEach(() => {
  vi.clearAllMocks();
  io.provinces.mockResolvedValue(["Baghdad"]);
  io.search.mockResolvedValue([{ province: "Baghdad" }]);
  io.border.mockResolvedValue([{ lat: 1, lon: 2 }]);
});

describe("the address routes", () => {
  it("lists the provinces of the page's country", async () => {
    const response = await getProvinces(get("provinces"));
    expect(await response.json(), "the provinces were not answered").toEqual({ success: true, data: ["Baghdad"] });
    expect(io.provinces, "another country than the page's was read").toHaveBeenCalledWith("iq");
  });

  it("answers the places a text finds", async () => {
    const response = await search(post(JSON.stringify({ query: "Baghdad" })));
    expect(await response.json(), "the places were not answered").toEqual({
      success: true,
      results: [{ province: "Baghdad" }],
    });
    expect(io.search, "the typed text did not reach the search").toHaveBeenCalledWith("iq", "Baghdad");
  });

  it.each([["no text", "{}"], ["a text that is not a word", '{"query":{"a":1}}'], ["a body that is not JSON", "x"], ["a text over 100 characters", JSON.stringify({ query: "a".repeat(101) })]])(
    "refuses %s",
    async (_name, body) => {
      expect((await search(post(body))).status, "a bad search must answer 400").toBe(400);
      expect(io.search, "a bad search reached Elasticsearch").not.toHaveBeenCalled();
    },
  );

  it("answers the next step of the picker for the names picked so far", async () => {
    io.next.mockResolvedValue({ names: ["Karrada"], place: null });
    const response = await getPlaces(get("places?in=Baghdad&in=Al%20Rusafa"));
    expect(await response.json(), "the next names were not answered").toEqual({
      success: true,
      names: ["Karrada"],
      place: null,
    });
    expect(io.next, "the picked names did not arrive in order").toHaveBeenCalledWith("iq", ["Baghdad", "Al Rusafa"]);
  });

  it("refuses more names than a place has levels", async () => {
    expect((await getPlaces(get("places?in=a&in=b&in=c&in=d&in=e"))).status, "five names must answer 400").toBe(400);
  });

  it("answers the country's border", async () => {
    const response = await getBorder(get("border"));
    expect(await response.json(), "the border was not answered").toEqual({
      success: true,
      country: { boundary: { coordinates: [{ lat: 1, lon: 2 }] } },
    });
  });

  it("answers 404 for a country with no border, so the map opens without one", async () => {
    io.border.mockResolvedValue(null);
    expect((await getBorder(get("border"))).status, "no border must answer 404, not a server fault").toBe(404);
  });

  it("refuses a call that names no country", async () => {
    expect((await getProvinces(get("provinces", {}))).status, "a call with no country must answer 400").toBe(400);
  });

  it("hides the cause when Elasticsearch fails, and logs it", async () => {
    io.provinces.mockRejectedValue(new Error("connect 10.0.0.1:9200"));
    const response = await getProvinces(get("provinces"));
    expect(response.status, "a failed read must answer 503").toBe(503);
    expect(await response.text(), "the server's address reached the browser").not.toContain("10.0.0.1");
    expect(io.logServerError, "the failure was not logged").toHaveBeenCalled();
  });
});
