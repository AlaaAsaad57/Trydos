import { afterEach, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { renderHook, waitFor } from "@testing-library/react";
import { server } from "../../../msw/server";
import {
  clearHotspotsCache,
  fetchHotspotsJson,
  useProductHotspots,
} from "components/products/tactile/useProductHotspots";

afterEach(() => {
  clearHotspotsCache();
});

describe("useProductHotspots — lazy fetching, session caching, and deduplication", () => {
  it("makes zero network requests when disabled (modal closed)", async () => {
    let calls = 0;
    server.use(
      http.get("*/hotspots/json/product/lazy.json", () => {
        calls += 1;
        return HttpResponse.json({ version: 2, regions: [] });
      }),
    );

    const { result } = renderHook(() =>
      useProductHotspots({ file_path: "product/lazy.jpg" }, false),
    );

    expect(result.current.hasHotspots, "disabled hook should report no hotspots").toBe(false);
    expect(result.current.isLoading, "disabled hook must not show loading state").toBe(false);
    expect(calls, "hotspot JSON must not be fetched before the viewer opens").toBe(0);
  });

  it("fetches hotspots on enable and serves subsequent reads from session cache", async () => {
    let calls = 0;
    server.use(
      http.get("*/hotspots/json/product/coat.json", () => {
        calls += 1;
        return HttpResponse.json({
          version: 2,
          image: "product/coat.jpg",
          regions: [
            {
              id: "r_1",
              shape: "circle",
              x: 0.4,
              y: 0.4,
              radius: 0.08,
              i18n: { en: { title: "Wool Blend", material: "80% Wool", feel: "Warm", description: "" } },
            },
          ],
        });
      }),
    );

    const first = renderHook(() =>
      useProductHotspots({ file_path: "product/coat.jpg" }, true),
    );

    await waitFor(() => {
      expect(first.result.current.hasHotspots, "media hotspots JSON did not load").toBe(true);
    });
    expect(
      first.result.current.regions[0]?.id,
      "loaded region id should match media server payload",
    ).toBe("r_1");
    expect(calls, "first mount should fetch the JSON once").toBe(1);

    const second = renderHook(() =>
      useProductHotspots({ file_path: "product/coat.jpg" }, true),
    );
    expect(
      second.result.current.hasHotspots,
      "second mount should read hotspots synchronously from session cache",
    ).toBe(true);
    expect(calls, "cached hotspots must not trigger a second network request").toBe(1);
  });

  it("caches 404 misses so products without hotspots are never re-fetched", async () => {
    let calls = 0;
    server.use(
      http.get("*/hotspots/json/product/plain.json", () => {
        calls += 1;
        return new HttpResponse(null, { status: 404 });
      }),
    );

    const first = renderHook(() =>
      useProductHotspots({ file_path: "product/plain.jpg" }, true),
    );

    await waitFor(() => {
      expect(first.result.current.isLoading, "404 lookup did not settle").toBe(false);
    });
    expect(first.result.current.hasHotspots, "404 should resolve to no hotspots").toBe(false);
    expect(calls, "initial 404 check should fire once").toBe(1);

    const second = renderHook(() =>
      useProductHotspots({ file_path: "product/plain.jpg" }, true),
    );
    expect(second.result.current.hasHotspots, "cached 404 should remain false").toBe(false);
    expect(calls, "cached 404 must not trigger a repeat network call").toBe(1);
  });

  it("deduplicates concurrent requests for the same hotspot JSON URL", async () => {
    let calls = 0;
    server.use(
      http.get("*/hotspots/json/product/shared.json", async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return HttpResponse.json({
          version: 2,
          regions: [{ id: "r_shared", shape: "circle", x: 0.5, y: 0.5, radius: 0.1 }],
        });
      }),
    );

    const [a, b] = await Promise.all([
      fetchHotspotsJson("https://example.com/hotspots/json/product/shared.json"),
      fetchHotspotsJson("https://example.com/hotspots/json/product/shared.json"),
    ]);

    expect(calls, "two simultaneous callers must share one HTTP request").toBe(1);
    expect(a?.regions[0]?.id, "first caller should receive parsed region").toBe("r_shared");
    expect(b?.regions[0]?.id, "second caller should receive the same parsed region").toBe("r_shared");
  });
});
