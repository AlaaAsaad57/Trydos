// The real wallet's provider (components/DemoApp1/walletLive.tsx): the order
// of the steps before a top-up, a link and a cash-out. The core backend's
// wallet calls and the flows' sheets are stubbed; each sheet's props say what
// the shopper would see.
import React, { useLayoutEffect } from "react";
import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sheets = vi.hoisted(() => ({ props: {} as Record<string, any> }));

vi.mock("components/DemoApp1/screens/WalletLiveSheets", () => {
  const stub = (name: string) => (p: any) => {
    sheets.props[name] = p;
    return null;
  };
  return {
    SetupSheet: stub("setup"),
    ApproveSheet: stub("approve"),
    TopUpSheet: stub("topUp"),
    LinkSheet: stub("link"),
    CashOutStatusSheet: stub("cashOut"),
    MessageSheet: stub("message"),
    whenText: () => "5 December",
  };
});

vi.mock("components/DemoApp1/screens/WalletLiveTools", () => ({
  WalletTools: (p: any) => {
    sheets.props.tools = p;
    return null;
  },
}));

vi.mock("services/wallet/core/deviceKey", () => ({
  readDeviceKey: vi.fn(async () => ({ deviceId: "dev-1" })),
}));

vi.mock("services/wallet/core/api", () => ({
  getProfile: vi.fn(),
  getBalances: vi.fn(),
  getBalance: vi.fn(),
  getStatement: vi.fn(),
  getRdbLink: vi.fn(),
  getDevices: vi.fn(),
  createCashIn: vi.fn(),
  createRdbLink: vi.fn(),
  createRdbCashOut: vi.fn(),
  newIdempotencyKey: vi.fn(() => "key-aaaa-0001"),
}));

import * as api from "services/wallet/core/api";
import { NavCtx } from "components/DemoApp1/screenNav";
import { WalletLiveProvider } from "components/DemoApp1/walletLive";
import { useWalletLive, type WalletLive } from "components/DemoApp1/walletLiveContext";
import { MARKET_NOTIFICATION_RECEIVED_EVENT } from "utils/notificationEvents";

const ok = (data: unknown, status = 200) => ({ ok: true, status, data });
const refused = (reason: string, message = "") => ({
  ok: false,
  status: 409,
  reason,
  message,
  extra: {},
});

const LINK = {
  link_id: "link-1",
  status: "active",
  masked_name: "S*** K***",
  first_payout_allowed_at: "2026-01-01T00:00:00Z",
};

/** The wallet as the core backend answers it, ready for a cash-out. */
function backendAnswers({
  link = LINK as any,
  devices = [{ id: "d1", device_id: "dev-1", status: "active" }],
  nameLocked = true,
} = {}) {
  (api.getProfile as any).mockResolvedValue(
    ok({ legal_name_locked: nameLocked, client_number_display: "100-700" }),
  );
  (api.getBalances as any).mockResolvedValue(
    ok([{ currency_code: "USD", available_for_spend: "50", available_for_cash_out: "40" }]),
  );
  (api.getStatement as any).mockResolvedValue(ok({ transactions: [] }));
  (api.getRdbLink as any).mockResolvedValue(link ? ok(link) : refused("not_found"));
  (api.getDevices as any).mockResolvedValue(ok(devices));
}

let live: WalletLive | null = null;
function Probe() {
  const value = useWalletLive();
  // Every drawing hands over the newest value, before `act` ends.
  useLayoutEffect(() => {
    live = value;
  });
  return null;
}

async function mount() {
  render(
    <NavCtx.Provider
      value={{
        shown: null,
        navigate: vi.fn(),
        back: vi.fn(),
        locale: "sy-en",
        t: (key: string) => key,
        barShrink: {} as any,
      }}
    >
      <WalletLiveProvider>
        <Probe />
      </WalletLiveProvider>
    </NavCtx.Provider>,
  );
  await waitFor(() =>
    expect(live?.loading, "the wallet's first load (core backend) never ended").toBe(false),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  live = null;
  for (const key of Object.keys(sheets.props)) delete sheets.props[key];
  backendAnswers();
});

describe("a cash-out to RDB", () => {
  it("opens the link screen first when there is no RDB link", async () => {
    backendAnswers({ link: null });
    await mount();

    act(() => live!.cashOut("1", "usd"));

    expect(sheets.props.link?.open, "a cash-out with no link did not open the link screen").toBe(true);
    expect(sheets.props.approve?.request, "a PIN was asked for with no link to send to").toBeNull();
  });

  it("says when the link's first cash-out opens, and asks for no PIN before then", async () => {
    backendAnswers({ link: { ...LINK, first_payout_allowed_at: "2999-01-01T00:00:00Z" } });
    await mount();

    act(() => live!.cashOut("1", "usd"));

    expect(sheets.props.message?.open, "the 24 h wait after the link was not explained").toBe(true);
    expect(sheets.props.message?.text, "the wait's message does not name the day").toContain(
      "5 December",
    );
    expect(sheets.props.approve?.request, "a PIN was asked for during the link's wait").toBeNull();
  });

  it("asks this browser to be trusted first when it is not a trusted device", async () => {
    backendAnswers({ devices: [] });
    await mount();

    act(() => live!.cashOut("1", "usd"));

    expect(sheets.props.setup?.open, "an untrusted browser went on without the setup").toBe(true);
    expect(sheets.props.setup?.needDevice, "the setup did not ask to trust this device").toBe(true);
    expect(sheets.props.setup?.needName, "the setup asked again for a locked legal name").toBe(false);
  });

  it("approves the exact cash-out, then sends it with that step-up and a key", async () => {
    await mount();

    act(() => live!.cashOut("1", "usd"));

    expect(sheets.props.approve?.request, "the PIN approval did not carry the exact cash-out").toEqual({
      action: "cash_out",
      title: "Cash Out",
      payload: {
        amount: "1",
        currency_code: "USD",
        channel: "rdb_to_account",
        destination: "link-1",
      },
    });

    (api.createRdbCashOut as any).mockResolvedValue(
      ok({ reference: "CO-1", status: "submitting", amount: "1", currency_code: "USD" }, 202),
    );
    await act(async () => sheets.props.approve.onApproved("su-9"));

    expect(
      (api.createRdbCashOut as any).mock.calls[0],
      "the cash-out was not sent to the core backend with its step-up and key",
    ).toEqual([{ amount: "1", currency: "USD", stepUpId: "su-9" }, "key-aaaa-0001"]);
    expect(sheets.props.cashOut?.cashOut?.reference, "the cash-out's state screen did not open").toBe(
      "CO-1",
    );
  });

  it("shows the backend's words when it refuses the cash-out", async () => {
    await mount();
    act(() => live!.cashOut("1", "usd"));
    (api.createRdbCashOut as any).mockResolvedValue(
      refused("cash_out_blocked", "Available on 5 December"),
    );

    await act(async () => sheets.props.approve.onApproved("su-9"));

    expect(sheets.props.message?.text, "the refusal's own words were not shown").toBe(
      "Available on 5 December",
    );
    expect(sheets.props.cashOut?.cashOut, "a refused cash-out opened its state screen").toBeNull();
  });
});

describe("a top-up from RDB", () => {
  it("is paid by the linked account when the link is active", async () => {
    (api.createCashIn as any).mockResolvedValue(
      ok({ reference: "CI-1", status: "awaiting_payment" }, 201),
    );
    await mount();

    await act(async () => live!.topUp("25", "usd"));

    expect((api.createCashIn as any).mock.calls[0], "the top-up was not sent as a linked one").toEqual([
      { amount: "25", currency: "USD", payMode: "linked" },
      "key-aaaa-0001",
    ]);
    expect(sheets.props.topUp?.cashIn?.reference, "the top-up's code screen did not open").toBe("CI-1");
  });

  it("is paid by code when there is no link", async () => {
    backendAnswers({ link: null });
    (api.createCashIn as any).mockResolvedValue(ok({ reference: "CI-2", status: "awaiting_payment" }));
    await mount();

    await act(async () => live!.topUp("25", "usd"));

    expect((api.createCashIn as any).mock.calls[0][0].payMode, "a top-up with no link was not a code one").toBe(
      "code",
    );
  });

  it("sends the same key again when the backend asks to retry", async () => {
    (api.createCashIn as any)
      .mockResolvedValueOnce({ ok: false, status: 503, reason: "try_again", message: "", extra: {} })
      .mockResolvedValueOnce(ok({ reference: "CI-3", status: "awaiting_payment" }));
    await mount();

    await act(async () => live!.topUp("25", "usd"));

    const keys = (api.createCashIn as any).mock.calls.map((c: any[]) => c[1]);
    expect(keys, "the retry used another key, so RDB could get two top-ups").toEqual([
      "key-aaaa-0001",
      "key-aaaa-0001",
    ]);
    expect(sheets.props.topUp?.cashIn?.reference, "the retried top-up did not open its code screen").toBe(
      "CI-3",
    );
  }, 10000);
});

describe("the RDB link", () => {
  it("approves link_rdb with no payload, then makes the link", async () => {
    backendAnswers({ link: null });
    (api.createRdbLink as any).mockResolvedValue(ok({ link_id: "link-2", status: "pending" }));
    await mount();
    act(() => live!.openLink());

    act(() => sheets.props.link.onStart());

    expect(sheets.props.approve?.request, "the link was not approved as link_rdb with no payload").toEqual({
      action: "link_rdb",
      title: "Wallet",
    });
    await act(async () => sheets.props.approve.onApproved("su-3"));
    expect((api.createRdbLink as any).mock.calls[0], "the link was not made with its step-up").toEqual([
      "su-3",
    ]);
  });
});

describe("a wallet push while the wallet is open", () => {
  it("reads the wallet again from the core backend", async () => {
    await mount();
    const before = (api.getBalances as any).mock.calls.length;

    await act(async () => {
      window.dispatchEvent(new Event(MARKET_NOTIFICATION_RECEIVED_EVENT));
    });

    await waitFor(() =>
      expect(
        (api.getBalances as any).mock.calls.length,
        "a push did not make the open wallet read its balance again",
      ).toBeGreaterThan(before),
    );
  });
});

describe("the wallet's own pages", () => {
  it("opens a page from the menu", async () => {
    await mount();

    act(() => live!.openTool("methods"));

    expect(sheets.props.tools?.tool, "the ways-to-pay page did not open").toBe("methods");
  });

  it("asks to trust this browser before the PIN change", async () => {
    backendAnswers({ devices: [] });
    await mount();

    act(() => live!.openTool("pin"));

    expect(sheets.props.setup?.open, "the PIN change opened on a browser that cannot sign").toBe(true);
    expect(sheets.props.tools?.tool, "the PIN change opened before the setup").toBeNull();
  });

  it("opens the PIN change at once on a trusted browser", async () => {
    await mount();

    act(() => live!.openTool("pin"));

    expect(sheets.props.tools?.tool, "the PIN change did not open").toBe("pin");
  });

  it("opens a cash-out of the history on its state screen", async () => {
    await mount();
    act(() => live!.openTool("history"));

    act(() => live!.showCashOut({ reference: "CO-7", status: "paid" } as any));

    expect(sheets.props.cashOut?.cashOut?.reference, "the chosen cash-out did not open").toBe("CO-7");
    expect(sheets.props.tools?.tool, "the history stayed over the cash-out").toBeNull();
  });

  it("opens only the legal-name step for a name that is not set", async () => {
    await mount();

    act(() => live!.setupName());

    expect(sheets.props.setup?.needName, "the legal-name step was not asked for").toBe(true);
    expect(sheets.props.setup?.needDevice, "the device step came with the name step").toBe(false);
  });
});
