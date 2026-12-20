// The real wallet's flows (components/DemoApp1/screens/WalletLiveSheets.tsx):
// the RDB link screen ("open the RDB website" for a pending link, and the
// rules before a link), the rules before the first use, and the top-up from
// RDB. They are drawn with the XD boards' parts (owner's rule, 2026-12-11).
// The sheet frame, the buttons, the QR and the receipt are stubbed so a test
// can read the page and press a button.
import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("components/DemoApp1/Demo1Shell", () => ({
  useDemoNav: () => ({ t: (key: string) => key, locale: "sy-en" }),
}));
vi.mock("components/DemoApp1/ui", () => ({
  Sheet: ({ open, children, testId }: any) => (open ? <section data-pw={testId}>{children}</section> : null),
  Txt: ({ children, "data-pw": pw }: any) => <span data-pw={pw}>{children}</span>,
  Box: ({ children, "data-pw": pw }: any) => <div data-pw={pw}>{children}</div>,
  Icon: () => null,
  Stroke: () => null,
  Under: ({ children }: any) => <div>{children}</div>,
  Field: ({ testId }: any) => <div data-pw={testId} />,
  FieldInput: () => null,
  fromCentre: () => 0,
  useCanvasEnd: () => 930,
}));
vi.mock("components/DemoApp1/screens/WalletCashOutSheet", async (importOriginal) => ({
  // The real one: it decides where the bank's name goes.
  WithBank: ((await importOriginal()) as any).WithBank,
  SheetButton: ({ label, onClick, testId }: any) => (
    <button data-pw={testId} data-part="sheet-button" onClick={onClick} disabled={!onClick}>
      {label}
    </button>
  ),
  SheetTitle: () => null,
  Brand: () => null,
  Tab: () => null,
  Recipient: () => null,
}));
vi.mock("components/DemoApp1/screens/WalletReceipt", () => ({
  default: ({ open, view }: any) =>
    open ? <section data-pw="demo-wallet-receipt">{view ? Object.values(view).join(" ; ") : ""}</section> : null,
}));
vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));
vi.mock("components/Login/Enhanced/ui/RdbPinInputs", () => ({ default: () => null }));
vi.mock("services/wallet/core/api", () => ({ startStepUp: vi.fn(() => new Promise(() => {})), removeRdbLink: vi.fn(), startDeviceRegistration: vi.fn(), getDevices: vi.fn(), removeDevice: vi.fn(), getCashIn: vi.fn(), cancelCashIn: vi.fn() }));
vi.mock("services/wallet/core/stepUp", () => ({}));

import { ApproveSheet, LinkSheet, SetupSheet, TopUpSheet } from "components/DemoApp1/screens/WalletLiveSheets";
import * as api from "services/wallet/core/api";
import type { CashIn, RdbLink } from "services/wallet/core/types";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

const PENDING: RdbLink = {
  link_id: "link-1",
  status: "pending",
  link_code: "483920",
  deep_link: "rdb://merchant-links/al.abc",
  qr_payload: "RDBLNK:al.abc",
  web_url: null,
  expires_at: "2999-01-01T00:00:00Z",
  masked_name: null,
  kyc_verified: null,
  phone_match: null,
  approved_at: null,
  first_payout_allowed_at: null,
  revoked_at: null,
};

function show(link: RdbLink) {
  render(
    <LinkSheet
      open
      link={link}
      onStart={vi.fn()}
      onPoll={vi.fn(async () => link)}
      onRemoved={vi.fn()}
      onClose={vi.fn()}
    />,
  );
}

let openSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
});
afterEach(() => {
  openSpy.mockRestore();
});

describe("the RDB link screen, while the link waits for approval", () => {
  it("opens the core backend's web_url, exactly as given, in a new tab", () => {
    const url = "https://rdb.example/consent/al.abc?x=1";
    show({ ...PENDING, web_url: url });

    const button = q("wallet-flow-link-open-web");
    expect(button, "a pending link with a web_url shows no 'open the website' button").not.toBeNull();
    fireEvent.click(button!);
    expect(openSpy.mock.calls, "the button did not open web_url as given, in a new tab").toEqual([
      [url, "_blank", "noopener,noreferrer"],
    ]);
  });

  it("opens a web deep_link of the RDB app in a new tab, on the design's button", () => {
    const url = "https://rdb.example/link/al.abc";
    show({ ...PENDING, deep_link: url });

    const button = q("wallet-flow-link-open-app");
    expect(button?.dataset.part, "'Open the rdb app' is not the design's 60 px button").toBe("sheet-button");
    fireEvent.click(button!);
    expect(openSpy.mock.calls, "the link's 'Open the rdb app' did not open a new tab").toEqual([
      [url, "_blank", "noopener,noreferrer"],
    ]);
  });

  it("opens no empty tab for an rdb:// deep_link", () => {
    show(PENDING);

    fireEvent.click(q("wallet-flow-link-open-app")!);
    expect(openSpy, "an rdb:// link opened a tab that would stay empty").not.toHaveBeenCalled();
  });

  it("shows no website button while web_url is null", () => {
    show(PENDING);

    expect(q("wallet-flow-link-open-app"), "the 'open the app' button is missing").not.toBeNull();
    expect(q("wallet-flow-link-open-web"), "a website button shows with no web_url").toBeNull();
  });

  it("shows no website button for a web_url that is not https", () => {
    show({ ...PENDING, web_url: "javascript:alert(1)" });

    expect(q("wallet-flow-link-open-web"), "a website button shows for a web_url that is not https").toBeNull();
  });
});

describe("the RDB link screen, before a link", () => {
  it("shows the rules of Home Page – 39, and I Agree starts the link", () => {
    const onStart = vi.fn();
    const onClose = vi.fn();
    render(
      <LinkSheet open link={null} onStart={onStart} onPoll={vi.fn()} onRemoved={vi.fn()} onClose={onClose} />,
    );

    expect(q("wallet-flow-link-rules"), "the link's rules (– 39) are missing").not.toBeNull();
    fireEvent.click(q("wallet-flow-link-start")!);
    expect(onStart, "I Agree did not start the link").toHaveBeenCalled();
    fireEvent.click(q("wallet-flow-link-start-cancel")!);
    expect(onClose, "I Disagree & Cancel did not close the link screen").toHaveBeenCalled();
  });
});

describe("the first use", () => {
  function setup(needName: boolean, onClose = vi.fn()) {
    render(
      <SetupSheet
        open
        needName={needName}
        needDevice
        devices={[]}
        onProfile={vi.fn()}
        onDone={vi.fn()}
        onClose={onClose}
      />,
    );
    return onClose;
  }

  it("opens on the rules of Home Page – 39, and I Agree goes on to the legal name", () => {
    setup(true);

    expect(q("wallet-flow-setup-rules"), "the first use does not start with its rules (– 39)").not.toBeNull();
    expect(q("wallet-flow-legal-name"), "the name field shows before the shopper agreed").toBeNull();
    fireEvent.click(q("wallet-flow-setup-agree")!);
    expect(q("wallet-flow-legal-name"), "I Agree did not go on to the legal name").not.toBeNull();
  });

  it("goes on to this device after I Agree when the name is already set", () => {
    setup(false);

    fireEvent.click(q("wallet-flow-setup-agree")!);
    expect(q("wallet-flow-device-send"), "I Agree did not go on to trusting this device").not.toBeNull();
  });

  it("closes on I Disagree & Cancel", () => {
    const onClose = setup(true);

    fireEvent.click(q("wallet-flow-setup-agree-cancel")!);
    expect(onClose, "I Disagree & Cancel did not close the first use").toHaveBeenCalled();
  });

  it("asks before it removes a device when this one is over the limit", async () => {
    const device = { id: "a", device_id: "dev-9", platform: "web", label: "Chrome on Android", status: "active", registered_at: "2026-12-18T00:00:00Z", cooling_until: null };
    (api.startDeviceRegistration as any).mockResolvedValue({ ok: false, status: 422, reason: "device_limit", message: "You can trust 2 devices.", extra: {} });
    (api.getDevices as any).mockResolvedValue({ ok: true, status: 200, data: [device] });
    (api.removeDevice as any).mockResolvedValue({ ok: true, status: 200, data: { id: "a", status: "revoked" } });
    setup(false);

    fireEvent.click(q("wallet-flow-setup-agree")!);
    fireEvent.click(q("wallet-flow-device-send")!);
    await waitFor(() => expect(q("wallet-flow-device-remove-a"), "the device list (over the limit) did not show").not.toBeNull());
    fireEvent.click(q("wallet-flow-device-remove-a")!);
    expect(api.removeDevice, "a tap on Remove removed the device without asking first").not.toHaveBeenCalled();
    expect(q("wallet-flow-device-confirm-a"), "a tap on Remove did not ask to confirm").not.toBeNull();

    fireEvent.click(q("wallet-flow-device-confirm-a-yes")!);
    await waitFor(() =>
      expect(api.removeDevice, "the device was not removed by its id after Yes").toHaveBeenCalledWith("a"),
    );
  });
});

describe("the PIN page", () => {
  it("shows a skeleton of the code page until the core backend answers", () => {
    render(
      <ApproveSheet
        request={{ action: "link_rdb", title: "Link your {bank} account" } as any}
        onApproved={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(q("wallet-flow-approve-loading"), "no skeleton stands where the PIN boxes will be").not.toBeNull();
    expect(document.body.textContent, "the PIN page still says Please wait").not.toContain("Please wait");
  });
});

describe("the top-up from RDB", () => {
  const WAITING: CashIn = {
    reference: "CI-55F02A",
    status: "awaiting_payment",
    channel: "rdb_from_account",
    pay_mode: "code",
    currency_code: "USD",
    amount: "5.00000000",
    fee: "0.00000000",
    net: "5.00000000",
    client_payload: {
      request_code: "4821397705",
      short_code: "4821397705",
      qr_payload: "rdb://pay/4821397705",
      deep_link: "rdb://pay/4821397705",
    },
    expires_at: new Date(Date.now() + 14 * 60e3).toISOString(),
    paid_at: null,
    clearing_at: null,
    late_payment: false,
    failure_reason: null,
  };

  it("shows the code in a field of the design, with its time left", () => {
    render(<TopUpSheet cashIn={WAITING} onChange={vi.fn()} onClose={vi.fn()} />);

    expect(q("wallet-flow-topup-code")?.textContent, "the code to type in the rdb app is missing").toContain(
      "4821397705",
    );
    expect(q("wallet-flow-topup-left")?.textContent, "the time left is not written as – 37 writes it").toMatch(
      /^Within \d\d:\d\d minutes$/,
    );
    expect(q("demo-wallet-receipt"), "a top-up that waits shows a receipt").toBeNull();
  });

  it("opens the RDB app in a new tab, on the design's button", () => {
    const url = "https://rdb.example/pay/4821397705";
    render(
      <TopUpSheet
        cashIn={{ ...WAITING, client_payload: { ...WAITING.client_payload!, deep_link: url } }}
        onChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const button = q("wallet-flow-topup-open-app");
    expect(button?.dataset.part, "'Open the rdb app' is not the design's 60 px button").toBe("sheet-button");
    fireEvent.click(button!);
    expect(openSpy.mock.calls, "the top-up's 'Open the rdb app' did not open a new tab").toEqual([
      [url, "_blank", "noopener,noreferrer"],
    ]);
  });

  // Seen on staging (owner, 2026-12-20): the core backend sends deep_link as an
  // https link that opens this payment in RDB. Copied, it can be sent to the phone.
  describe("copy and copy link", () => {
    const writeText = vi.fn(() => Promise.resolve());
    beforeEach(() => {
      writeText.mockClear();
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    });

    it("copies the code on copy, and the https link on copy link", () => {
      const url = "https://rdb.example/home?mrcpay=mp.abc";
      render(
        <TopUpSheet
          cashIn={{ ...WAITING, client_payload: { ...WAITING.client_payload!, deep_link: url } }}
          onChange={vi.fn()}
          onClose={vi.fn()}
        />,
      );

      fireEvent.click(q("wallet-flow-topup-copy")!);
      expect(writeText, "copy did not copy the code to type in the rdb app").toHaveBeenLastCalledWith("4821397705");
      expect(q("wallet-flow-topup-copy-link"), "an https link has no copy link button").not.toBeNull();
      fireEvent.click(q("wallet-flow-topup-copy-link")!);
      expect(writeText, "copy link did not copy the rdb link").toHaveBeenLastCalledWith(url);
    });

    it("offers no copy link for an rdb:// link, which a chat cannot open", () => {
      render(<TopUpSheet cashIn={WAITING} onChange={vi.fn()} onClose={vi.fn()} />);

      expect(q("wallet-flow-topup-copy"), "the copy button of the code is missing").not.toBeNull();
      expect(q("wallet-flow-topup-copy-link"), "an rdb:// link has a copy link button").toBeNull();
    });
  });

  it("shows a skeleton of the code while the code is on its way", () => {
    render(<TopUpSheet cashIn={{ ...WAITING, client_payload: null } as any} onChange={vi.fn()} onClose={vi.fn()} />);

    expect(q("wallet-flow-topup-loading"), "no skeleton stands where the code will be").not.toBeNull();
    expect(document.body.textContent, "the top-up still says Please wait").not.toContain("Please wait");
  });

  it("shows an added top-up on the design's receipt (Home Page – 18)", () => {
    render(
      <TopUpSheet
        cashIn={{ ...WAITING, status: "credited", paid_at: "2026-12-10T14:20:00Z" }}
        onChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const receipt = q("demo-wallet-receipt")?.textContent ?? "";
    expect(receipt, "an added top-up is not on the receipt").toContain("CI-55F02A");
    expect(receipt, "the receipt of an added top-up does not read succeeded").toContain("succeeded");
    expect(q("wallet-flow-topup"), "the top-up sheet stays open over the receipt").toBeNull();
  });
});
