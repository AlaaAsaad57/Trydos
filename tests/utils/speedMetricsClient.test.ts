import { describe, expect, it, vi } from "vitest";
import { createSpeedQueue, sendSpeedBody } from "utils/speedMetricsClient";

function sentBodies(send: ReturnType<typeof vi.fn>) {
  return send.mock.calls.map(([body]) => JSON.parse(body as string));
}

describe("speed metrics queue (browser side)", () => {
  it("sends TTFB and FCP together as soon as both are known", () => {
    const send = vi.fn();
    const queue = createSpeedQueue("/sy-en", send);

    queue.add({ name: "TTFB", value: 300 });
    expect(send, "TTFB alone should wait for FCP").not.toHaveBeenCalled();

    queue.add({ name: "FCP", value: 900 });
    expect(sentBodies(send), "TTFB and FCP should go out in one early batch").toEqual([
      {
        path: "/sy-en",
        metrics: [
          { name: "TTFB", value: 300 },
          { name: "FCP", value: 900 },
        ],
      },
    ]);
  });

  it("keeps later points until flush", () => {
    const send = vi.fn();
    const queue = createSpeedQueue("/sy-en", send);
    queue.add({ name: "TTFB", value: 300 });
    queue.add({ name: "FCP", value: 900 });
    send.mockClear();

    queue.add({ name: "LCP", value: 2100 });
    expect(send, "LCP should wait for the page to be hidden").not.toHaveBeenCalled();

    queue.flush();
    expect(sentBodies(send), "flush should send only the LCP point").toEqual([
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2100 }] },
    ]);
  });

  it("flush sends whatever is queued", () => {
    const send = vi.fn();
    const queue = createSpeedQueue("/sy-en/products/x1", send);
    queue.add({ name: "LCP", value: 2100 });

    queue.flush();
    expect(
      sentBodies(send),
      "a fast tab switch should still send LCP, even with no TTFB and FCP",
    ).toEqual([{ path: "/sy-en/products/x1", metrics: [{ name: "LCP", value: 2100 }] }]);
  });

  it("flush with an empty queue sends nothing", () => {
    const send = vi.fn();
    createSpeedQueue("/sy-en", send).flush();
    expect(send, "an empty queue should not send a request").not.toHaveBeenCalled();
  });

  it("does not send early a second time", () => {
    const send = vi.fn();
    const queue = createSpeedQueue("/sy-en", send);
    queue.add({ name: "TTFB", value: 300 });
    queue.add({ name: "FCP", value: 900 });
    send.mockClear();

    queue.add({ name: "TTFB", value: 40 });
    queue.add({ name: "FCP", value: 60 });
    expect(
      send,
      "TTFB and FCP after a back-forward restore should wait for flush",
    ).not.toHaveBeenCalled();
  });
});

describe("speed metrics sender (browser side)", () => {
  it("sends the batch as a plain string with sendBeacon", () => {
    const beacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchSpy);

    sendSpeedBody("/vitals", '{"metrics":[]}');

    expect(
      beacon,
      "sendBeacon should get a plain string: some Chrome versions refuse a JSON Blob",
    ).toHaveBeenCalledWith("/vitals", '{"metrics":[]}');
    expect(fetchSpy, "fetch should not run when sendBeacon accepted the batch").not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("falls back to fetch with keepalive when sendBeacon refuses", () => {
    vi.stubGlobal("navigator", { sendBeacon: vi.fn(() => false) });
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchSpy);

    sendSpeedBody("/vitals", '{"metrics":[]}');

    expect(
      fetchSpy,
      "a refused beacon should be sent again with fetch keepalive",
    ).toHaveBeenCalledWith("/vitals", expect.objectContaining({ method: "POST", keepalive: true, body: '{"metrics":[]}' }));
    vi.unstubAllGlobals();
  });
});
