// The real wallet's own pages (components/DemoApp1/screens/WalletLiveTools.tsx):
// the ways to pay, the cash-out history, the devices, the PIN change, the
// legal name, and the menu under the statement. The core backend's wallet
// calls are stubbed; the sheet frame and the code boxes are stubbed so a test
// can read the page and type a code.
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const boxes = vi.hoisted(() => ({ last: null as any }));

vi.mock("components/DemoApp1/Demo1Shell", () => ({
  useDemoNav: () => ({ t: (key: string) => key, locale: "sy-en" }),
}));
vi.mock("components/DemoApp1/ui", () => ({
  Txt: ({ children, "data-pw": pw }: any) => <span data-pw={pw}>{children}</span>,
  Box: ({ children, "data-pw": pw }: any) => <div data-pw={pw}>{children}</div>,
  Icon: () => null,
  Stroke: () => null,
  MenuRow: ({ label, onClick, testId }: any) => (
    <button data-pw={testId} onClick={onClick}>
      {label}
    </button>
  ),
}));
vi.mock("components/DemoApp1/screens/WalletCashOutSheet", async (importOriginal) => ({
  // The real one: it decides where the bank's name goes.
  WithBank: ((await importOriginal()) as any).WithBank,
  SheetButton: ({ label, onClick, testId }: any) => (
    <button data-pw={testId} onClick={onClick} disabled={!onClick}>
      {label}
    </button>
  ),
  Brand: () => null,
  Tab: ({ children, onClick, testId }: any) => (
    <button data-pw={testId} onClick={onClick}>
      {children}
    </button>
  ),
}));
vi.mock("components/DemoApp1/screens/WalletLiveSheets", () => ({
  FlowSheet: ({ open, children, testId }: any) =>
    open ? <section data-pw={testId}>{children}</section> : null,
  Para: ({ children, testId }: any) => <p data-pw={testId}>{children}</p>,
  Heading: ({ children }: any) => <h2>{children}</h2>,
  Problem: ({ text }: any) => (text ? <p data-pw="problem">{text}</p> : null),
  Actions: ({ children }: any) => <div>{children}</div>,
  InfoRow: ({ label, children, testId }: any) => (
    <div data-pw={testId}>
      {label}: {children}
    </div>
  ),
  Boxes: (p: any) => {
    boxes.last = p;
    return <div data-pw={`boxes-${p.id}`} />;
  },
  CASH_OUT_WORDS: {
    paid: "Sent to your {bank} account",
    rejected: "Not sent, the money is back in your wallet",
  },
  whenText: (iso: string) => (iso ? `when:${iso.slice(0, 10)}` : ""),
}));
vi.mock("services/wallet/core/api", () => ({
  getMethods: vi.fn(),
  getCashOuts: vi.fn(),
  getDevices: vi.fn(),
  removeDevice: vi.fn(),
  revealLegalName: vi.fn(),
  startPinReset: vi.fn(),
}));
vi.mock("services/wallet/core/stepUp", () => ({
  changePin: vi.fn(),
  resetPin: vi.fn(),
}));

import { reachEnd } from "./walletHarness";
import * as api from "services/wallet/core/api";
import * as stepUp from "services/wallet/core/stepUp";
import { WalletLiveCtx } from "components/DemoApp1/walletLiveContext";
import { WalletMenu, WalletTools, type WalletTool } from "components/DemoApp1/screens/WalletLiveTools";

const ok = (data: unknown) => ({ ok: true, status: 200, data });
const refused = (reason: string, message: string) => ({ ok: false, status: 422, reason, message, extra: {} });

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

function makeLive(over: Record<string, unknown> = {}) {
  return {
    deviceId: "dev-1",
    trusted: true,
    profile: {
      legal_name_masked: "S*** K***",
      legal_name_status: "self_declared",
      legal_name_script: "latin",
      legal_name_locked: true,
      client_number_display: "100-700",
    },
    openLink: vi.fn(),
    openTool: vi.fn(),
    showCashOut: vi.fn(),
    setupName: vi.fn(),
    ready: vi.fn(),
    reload: vi.fn(),
    ...over,
  } as any;
}

function open(tool: WalletTool, live = makeLive()) {
  render(
    <WalletLiveCtx.Provider value={live}>
      <WalletTools tool={tool} onClose={vi.fn()} />
    </WalletLiveCtx.Provider>,
  );
  return live;
}

/** Types a code into the stubbed boxes on show. */
const type = async (code: string) => {
  await act(async () => boxes.last.onComplete(code));
};

beforeEach(() => {
  vi.clearAllMocks();
  boxes.last = null;
});

describe("a page that waits for the core backend", () => {
  const never = () => new Promise(() => {});

  it.each([
    ["methods", "getMethods"],
    ["history", "getCashOuts"],
    ["devices", "getDevices"],
  ] as const)("shows a skeleton on %s, and no words", async (tool, call) => {
    (api[call] as any).mockImplementation(never);
    open(tool);
    expect(q(`wallet-tool-${tool}-loading`), `the ${tool} page shows no skeleton while it loads`).not.toBeNull();
    expect(document.body.textContent, `the ${tool} page still says Please wait`).not.toContain("Please wait");
  });

  it("takes the skeleton away when the answer is there", async () => {
    (api.getDevices as any).mockResolvedValue(ok([]));
    open("devices");
    await waitFor(() =>
      expect(q("wallet-tool-devices-loading"), "the skeleton stays after the devices came").toBeNull(),
    );
  });
});

describe("the wallet settings rows", () => {
  it("opens the page of a row", () => {
    const live = makeLive();
    render(
      <WalletLiveCtx.Provider value={live}>
        <WalletMenu />
      </WalletLiveCtx.Provider>,
    );

    fireEvent.click(q("wallet-menu-devices")!);
    fireEvent.click(q("wallet-menu-link")!);

    expect(live.openTool, "the devices row did not open the devices page").toHaveBeenCalledWith("devices");
    expect(live.openLink, "the rdb account row did not open the link screen").toHaveBeenCalled();
  });
});

describe("the ways to pay", () => {
  const tiles = [
    {
      code: "rdb",
      name: "RDB",
      status: "active",
      tagline: "Easy . Fast",
      channels: [
        { code: "rdb_from_account", usable: true, min: "1", max: "2000", fee_type: "none", fee: null, currencies: ["USD"], whole_units_only: false },
        { code: "rdb_counter_deposit", usable: false, min: null, max: null, fee_type: "percent", fee: "1.5", currencies: ["USD"], whole_units_only: true },
      ],
    },
    { code: "crypto", name: "Crypto", status: "coming_soon", channels: [] },
  ];

  // The rule (owner, 2026-12-11): the design's parts first (XD `Home Page – 22`).
  // The rdb way is the trydos | rdb card: "Recommended" when the backend
  // recommends it, and its pill reads badge . limits . commission.
  it("draws the rdb way as the design's card, with Recommended and badge . limits . commission", async () => {
    (api.getMethods as any).mockResolvedValue(
      ok([{ ...tiles[0], is_recommended: true, badge: "Easy . Fast" }, tiles[1]]),
    );
    open("methods");

    await waitFor(() => expect(q("wallet-tool-method-rdb"), "the trydos | rdb card is missing").not.toBeNull());
    expect((api.getMethods as any).mock.calls[0], "the ways to cash in were not asked for in dollars").toEqual([
      "cash_in",
      "USD",
    ]);
    expect(q("wallet-tool-method-rdb-recommended"), "a recommended way has no Recommended tag").not.toBeNull();
    expect(q("wallet-tool-method-rdb-pill")?.textContent, "the pill does not read badge . limits . commission").toBe(
      "Easy . Fast . 1 – 2,000 USD . No commission",
    );
  });

  it("shows no Recommended for a way the backend does not recommend, and a pill without a badge", async () => {
    (api.getMethods as any).mockResolvedValue(
      ok([
        {
          code: "rdb",
          name: "RDB",
          status: "active",
          is_recommended: false,
          badge: null,
          channels: [
            { code: "rdb_to_account", usable: true, min: "1", max: "10", fee_type: "fixed", fee: "0.5", currencies: ["SYP", "USD"], whole_units_only: false },
          ],
        },
      ]),
    );
    open("methods");

    await waitFor(() => expect(q("wallet-tool-method-rdb"), "the trydos | rdb card is missing").not.toBeNull());
    expect(q("wallet-tool-method-rdb-recommended"), "a way that is not recommended has the Recommended tag").toBeNull();
    // The core backend answers min, max and fee in the currency asked for (USD),
    // even when the channel also serves SYP.
    expect(q("wallet-tool-method-rdb-pill")?.textContent, "the pill does not read limits . commission in USD").toBe(
      "1 – 10 USD . 0.50 USD Commission",
    );
  });

  it("reads a fee of 0 as No commission", async () => {
    (api.getMethods as any).mockResolvedValue(
      ok([
        {
          code: "rdb",
          name: "RDB",
          status: "active",
          channels: [{ code: "rdb_to_account", usable: true, min: "1", max: "10", fee_type: "fixed", fee: "0.00000000", currencies: ["USD"], whole_units_only: false }],
        },
      ]),
    );
    open("methods");

    await waitFor(() => expect(q("wallet-tool-method-rdb-pill"), "the pill is missing").not.toBeNull());
    expect(q("wallet-tool-method-rdb-pill")!.textContent, "a fee of 0 is not read as No commission").toBe(
      "1 – 10 USD . No commission",
    );
  });

  it("lists the chosen way's channels in the grey card, with Soon available on one that cannot be used", async () => {
    (api.getMethods as any).mockResolvedValue(ok(tiles));
    open("methods");

    await waitFor(() => expect(q("wallet-tool-channel-rdb_from_account"), "the rdb channel is missing").not.toBeNull());
    const usable = q("wallet-tool-channel-rdb_from_account")!;
    expect(usable.dataset.usable, "a usable channel is drawn as not usable").toBe("true");
    expect(usable.textContent, "the channel's limits or commission are missing").toContain(
      "rdb from account . 1 – 2,000 USD . No commission",
    );
    const closed = q("wallet-tool-channel-rdb_counter_deposit")!;
    expect(closed.dataset.usable, "a channel that cannot be used is drawn as usable").toBe("false");
    expect(closed.textContent, "a channel that cannot be used has no Soon available tag").toContain("Soon available");
    expect(closed.textContent, "the percent commission is missing").toContain("1.50% Commission");
  });

  it("draws the other ways as tiles, Soon available when not open, and a tap shows that way", async () => {
    (api.getMethods as any).mockResolvedValue(
      ok([
        tiles[0],
        {
          code: "crypto",
          name: "Crypto",
          status: "coming_soon",
          info_text: "Pay with USDT",
          channels: [{ code: "crypto_usdt", usable: false, min: "1", max: "500", fee_type: "none", fee: null, currencies: ["USD"], whole_units_only: true }],
        },
      ]),
    );
    open("methods");

    await waitFor(() => expect(q("wallet-tool-method-crypto"), "the crypto tile is missing").not.toBeNull());
    expect(q("wallet-tool-method-crypto-soon"), "a way that is not open has no Soon available tag").not.toBeNull();
    expect(q("wallet-tool-method-rdb-soon"), "an open way has the Soon available tag").toBeNull();
    fireEvent.click(q("wallet-tool-method-crypto")!);
    expect(q("wallet-tool-method-info")?.textContent, "a tap on the crypto tile did not show the crypto way").toContain(
      "Pay with USDT",
    );
    expect(q("wallet-tool-channel-crypto_usdt"), "the crypto way's channel is not listed").not.toBeNull();
  });

  // Seen on a desktop (owner, 2026-12-20): the row of ways has no scroll bar,
  // so a mouse could reach the last way only with the keyboard's Tab.
  it("scrolls the row of ways when a mouse drags it, and the drag chooses no way", async () => {
    (api.getMethods as any).mockResolvedValue(
      ok([
        tiles[0],
        { code: "crypto", name: "Crypto", status: "active", info_text: "Pay with USDT", channels: [] },
        { code: "cards", name: "Cards", status: "active", info_text: "Pay with a card", channels: [] },
      ]),
    );
    open("methods");

    await waitFor(() => expect(q("wallet-tool-methods-row"), "the row of ways is missing").not.toBeNull());
    const row = q("wallet-tool-methods-row")!;
    // jsdom does not scroll: keep the row's scrollLeft by hand.
    let left = 0;
    Object.defineProperty(row, "scrollLeft", { configurable: true, get: () => left, set: (v) => (left = v) });
    const mouse = (target: Element, type: string, x: number) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
      Object.defineProperty(e, "pointerType", { value: "mouse" });
      Object.defineProperty(e, "pointerId", { value: 1 });
      target.dispatchEvent(e);
    };

    const tile = q("wallet-tool-method-cards")!;
    mouse(tile, "pointerdown", 200);
    mouse(row, "pointermove", 150);
    mouse(row, "pointermove", 120);
    mouse(row, "pointerup", 120);
    fireEvent.click(tile);

    expect(left, "a mouse drag of 80 px to the left did not scroll the row 80 px").toBe(80);
    expect(q("wallet-tool-method-info")?.textContent, "the drag chose the way under the mouse").not.toContain(
      "Pay with a card",
    );
  });

  it("asks for the ways to cash out on the other tab", async () => {
    (api.getMethods as any).mockResolvedValue(ok([]));
    open("methods");

    fireEvent.click(q("wallet-tool-methods-out")!);

    await waitFor(() =>
      expect((api.getMethods as any).mock.calls.at(-1), "the ways to cash out were not asked for").toEqual([
        "cash_out",
        "USD",
      ]),
    );
  });
});

describe("the cash-out history", () => {
  const item = (reference: string, status: string) => ({
    reference,
    status,
    amount: "1.00000000",
    currency_code: "USD",
    created_at: "2026-12-02T10:00:00Z",
  });

  it("lists the cash-outs, loads the next page, and opens one", async () => {
    (api.getCashOuts as any)
      .mockResolvedValueOnce(ok({ items: [item("CO-2", "paid")], total: 2, page: 1, limit: 1 }))
      .mockResolvedValueOnce(ok({ items: [item("CO-1", "rejected")], total: 2, page: 2, limit: 1 }));
    const live = open("history");

    await waitFor(() => expect(q("wallet-tool-history-CO-2"), "the first cash-out is missing").not.toBeNull());
    expect(q("wallet-tool-history-CO-2")!.textContent, "a paid cash-out does not say it was sent").toContain(
      "Sent to your rdb account",
    );
    await act(async () => reachEnd());
    await waitFor(() => expect(q("wallet-tool-history-CO-1"), "the second page's cash-out is missing").not.toBeNull());
    expect(
      q("wallet-tool-history-CO-1")!.textContent,
      "a refused cash-out's words got the bank's name added at their end",
    ).toMatch(/Not sent, the money is back in your wallet$/);
    expect((api.getCashOuts as any).mock.calls[1], "the second page was not asked for").toEqual([{ page: 2 }]);
    await act(async () => reachEnd());
    expect(api.getCashOuts, "the history asked for more after the last page").not.toHaveBeenCalledWith({ page: 3 });

    fireEvent.click(q("wallet-tool-history-CO-1")!);
    expect(live.showCashOut.mock.calls[0][0].reference, "a tap did not open that cash-out").toBe("CO-1");
  });

  it("says so when there is no cash-out", async () => {
    (api.getCashOuts as any).mockResolvedValue(ok({ items: [], total: 0, page: 1, limit: 20 }));
    open("history");

    await waitFor(() =>
      expect(q("wallet-tool-history-empty"), "an empty history shows nothing").not.toBeNull(),
    );
  });
});

describe("the devices", () => {
  const devices = [
    { id: "a", device_id: "dev-1", platform: "web", label: "Chrome on Windows", status: "active", registered_at: "2026-12-01T00:00:00Z", cooling_until: "2999-01-01T00:00:00Z" },
    { id: "b", device_id: "dev-2", platform: "ios", label: "iPhone", status: "revoked", registered_at: "2026-11-01T00:00:00Z", cooling_until: null },
  ];

  it("marks this browser, shows the wait, and removes a device", async () => {
    (api.getDevices as any).mockResolvedValue(ok(devices));
    (api.removeDevice as any).mockResolvedValue(ok({ id: "a", status: "revoked" }));
    const live = open("devices");

    await waitFor(() => expect(q("wallet-tool-device-a"), "this browser's device is missing").not.toBeNull());
    expect(q("wallet-tool-device-a")!.textContent, "this browser is not marked").toContain("This device");
    expect(q("wallet-tool-device-a")!.textContent, "the 72 h cash-out wait is not shown").toContain(
      "For your safety, cash out opens on {date}.".replace("{date}", "when:2999-01-01"),
    );
    expect(q("wallet-tool-device-b")!.textContent, "a removed device is not marked").toContain("Removed");
    expect(q("wallet-tool-device-remove-b"), "a removed device offers Remove again").toBeNull();

    fireEvent.click(q("wallet-tool-device-remove-a")!);
    expect(api.removeDevice, "a tap on Remove removed the device without asking first").not.toHaveBeenCalled();
    expect(q("wallet-tool-device-confirm-a"), "a tap on Remove did not ask to confirm").not.toBeNull();

    fireEvent.click(q("wallet-tool-device-confirm-a-yes")!);
    await waitFor(() =>
      expect(api.removeDevice, "the device was not removed by its id after Yes").toHaveBeenCalledWith("a"),
    );
    await waitFor(() => expect(live.reload, "the wallet did not read itself again").toHaveBeenCalled());
  });

  it("keeps the device when the shopper cancels the remove", async () => {
    (api.getDevices as any).mockResolvedValue(ok(devices));
    open("devices");

    await waitFor(() => expect(q("wallet-tool-device-remove-a"), "the Remove button is missing").not.toBeNull());
    fireEvent.click(q("wallet-tool-device-remove-a")!);
    fireEvent.click(q("wallet-tool-device-confirm-a-cancel")!);

    expect(q("wallet-tool-device-confirm-a"), "the question stays after Cancel").toBeNull();
    expect(q("wallet-tool-device-remove-a"), "the Remove button did not come back after Cancel").not.toBeNull();
    expect(api.removeDevice, "Cancel still removed the device").not.toHaveBeenCalled();
  });

  it("offers to trust this browser when it is not trusted", async () => {
    (api.getDevices as any).mockResolvedValue(ok([]));
    const live = open("devices", makeLive({ trusted: false }));

    await waitFor(() => expect(q("wallet-tool-devices-trust"), "no way to trust this browser").not.toBeNull());
    fireEvent.click(q("wallet-tool-devices-trust")!);

    expect(live.ready, "the trust button did not start the setup").toHaveBeenCalled();
  });
});

describe("the PIN change", () => {
  it("sends the current PIN and the new one", async () => {
    (stepUp.changePin as any).mockResolvedValue(ok({ pin_set: true }));
    open("pin");

    await type("135792");
    await type("482915");
    await type("482915");

    expect((stepUp.changePin as any).mock.calls[0], "the change did not carry the old and new PIN").toEqual([
      "135792",
      "482915",
    ]);
    expect(q("wallet-tool-pin-done"), "the change did not end in success").not.toBeNull();
  });

  it("asks for the new PIN again when the two do not match", async () => {
    open("pin");

    await type("135792");
    await type("482915");
    await type("999999");

    expect(stepUp.changePin, "a change went out with two different new PINs").not.toHaveBeenCalled();
    expect(q("problem")?.textContent, "the mismatch was not explained").toBe("The two PINs are not the same");
    expect(q("boxes-pin-new"), "the new PIN was not asked for again").not.toBeNull();
  });

  it("asks for a new PIN again when the backend finds it too simple", async () => {
    (stepUp.changePin as any).mockResolvedValue(refused("pin_too_simple", "Choose another PIN"));
    open("pin");

    await type("135792");
    await type("123456");
    await type("123456");

    expect(q("problem")?.textContent, "the backend's words were not shown").toBe("Choose another PIN");
    expect(q("boxes-pin-new"), "a too-simple PIN did not go back to the new PIN").not.toBeNull();
  });

  it("resets a forgotten PIN with a WhatsApp code", async () => {
    const reset = { step_up_id: "r1", challenge: "c", payload_hash: "h", requires: ["device", "otp"], expires_at: "" };
    (api.startPinReset as any).mockResolvedValue(ok(reset));
    (stepUp.resetPin as any).mockResolvedValue(ok({ pin_set: true }));
    open("pin");

    fireEvent.click(q("wallet-tool-pin-forgot")!);
    await waitFor(() => expect(q("boxes-pin-resetCode"), "the code was not asked for").not.toBeNull());
    await type("555111");
    await type("918273");

    expect((stepUp.resetPin as any).mock.calls[0], "the reset did not carry its step-up, code and new PIN").toEqual([
      reset,
      "555111",
      "918273",
    ]);
  });
});

describe("the legal name", () => {
  it("shows the masked name, then the full one on request", async () => {
    (api.revealLegalName as any).mockResolvedValue(ok({ legal_name: "Sara Khalil", legal_name_status: "self_declared" }));
    open("name");

    expect(q("wallet-tool-name-value")!.textContent, "the masked name is not shown").toContain("S*** K***");
    expect(q("wallet-tool-name-status")!.textContent, "the name's state is not shown").toContain("Written by you");
    fireEvent.click(q("wallet-tool-name-reveal")!);

    await waitFor(() =>
      expect(q("wallet-tool-name-value")!.textContent, "the full name was not shown").toContain("Sara Khalil"),
    );
  });

  it("offers to add the name when none is set", () => {
    const live = open(
      "name",
      makeLive({ profile: { legal_name_masked: null, legal_name_status: "none", legal_name_locked: false } }),
    );

    expect(q("wallet-tool-name-reveal"), "a name that is not set can be revealed").toBeNull();
    fireEvent.click(q("wallet-tool-name-add")!);
    expect(live.setupName, "the add button did not open the name step").toHaveBeenCalled();
  });
});
