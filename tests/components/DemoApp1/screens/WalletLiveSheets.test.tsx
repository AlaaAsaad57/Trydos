// The real wallet's RDB link screen (LinkSheet in
// components/DemoApp1/screens/WalletLiveSheets.tsx): the "open the RDB
// website" button for a pending link. The sheet frame, the buttons and the QR
// are stubbed so a test can read the page and press a button.
import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("components/DemoApp1/Demo1Shell", () => ({
  useDemoNav: () => ({ t: (key: string) => key, locale: "sy-en" }),
}));
vi.mock("components/DemoApp1/ui", () => ({
  Sheet: ({ open, children, testId }: any) => (open ? <section data-pw={testId}>{children}</section> : null),
  Txt: ({ children, "data-pw": pw }: any) => <span data-pw={pw}>{children}</span>,
  Under: ({ children }: any) => <div>{children}</div>,
  Field: () => null,
  FieldInput: () => null,
  fromCentre: () => 0,
  useCanvasEnd: () => 930,
}));
vi.mock("components/DemoApp1/screens/WalletCashOutSheet", async (importOriginal) => ({
  // The real one: it decides where the bank's name goes.
  WithBank: ((await importOriginal()) as any).WithBank,
  SheetButton: ({ label, onClick, testId }: any) => (
    <button data-pw={testId} onClick={onClick} disabled={!onClick}>
      {label}
    </button>
  ),
  SheetTitle: () => null,
  Brand: () => null,
  Tab: () => null,
  Recipient: () => null,
}));
vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));
vi.mock("components/Login/Enhanced/ui/RdbPinInputs", () => ({ default: () => null }));
vi.mock("services/wallet/core/api", () => ({ removeRdbLink: vi.fn() }));
vi.mock("services/wallet/core/stepUp", () => ({}));

import { LinkSheet } from "components/DemoApp1/screens/WalletLiveSheets";
import type { RdbLink } from "services/wallet/core/types";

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
