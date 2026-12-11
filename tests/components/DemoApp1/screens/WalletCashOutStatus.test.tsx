// The state of a cash-out to rdb (CashOutStatusSheet in
// components/DemoApp1/screens/WalletLiveSheets.tsx). A paid cash-out is shown on
// the design's receipt (XD `Home Page – 18`); the other states use the
// design's parts (walletLiveParts.tsx). The sheet frame and the receipt are
// stubbed so a test can read what the shopper would see.
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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
  Field: () => null,
  FieldInput: () => null,
  fromCentre: () => 0,
  useCanvasEnd: () => 930,
}));
vi.mock("components/DemoApp1/screens/WalletCashOutSheet", async (importOriginal) => ({
  WithBank: ((await importOriginal()) as any).WithBank,
  SheetButton: ({ label, onClick, testId }: any) => (
    <button data-pw={testId} onClick={onClick}>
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
    open ? (
      <section data-pw="demo-wallet-receipt">
        {view ? Object.values(view).join(" ; ") : "the demo receipt"}
      </section>
    ) : null,
}));
vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));
vi.mock("components/Login/Enhanced/ui/RdbPinInputs", () => ({ default: () => null }));
vi.mock("services/wallet/core/api", () => ({ getCashOut: vi.fn(), cancelCashOut: vi.fn() }));
vi.mock("services/wallet/core/stepUp", () => ({}));

import { CashOutStatusSheet } from "components/DemoApp1/screens/WalletLiveSheets";
import type { CashOut, RdbLink } from "services/wallet/core/types";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

const PAID: CashOut = {
  reference: "CO-24A8C2",
  channel: "rdb_to_account",
  status: "paid",
  currency_code: "USD",
  amount: "2.00000000",
  fee: "0.50000000",
  receipt_number: "RDB-7781204",
  refusal_code: null,
  expires_at: null,
  paid_at: "2026-12-09T10:20:00Z",
  created_at: "2026-12-09T10:19:00Z",
};
const LINK = { link_id: "lnk-1", status: "active", masked_name: "AL** AS***" } as RdbLink;

const show = (cashOut: CashOut) =>
  render(<CashOutStatusSheet cashOut={cashOut} link={LINK} onChange={vi.fn()} onClose={vi.fn()} />);

describe("the state of a cash-out to rdb", () => {
  it("shows a paid cash-out on the design receipt", () => {
    show(PAID);
    const receipt = q("demo-wallet-receipt")?.textContent ?? "";
    expect(receipt, "a paid cash-out must open the – 18 receipt").not.toBe("");
    expect(receipt, "the receipt lost rdb's receipt number").toContain("RDB-7781204");
    expect(receipt, "the receipt lost the cash-out reference").toContain("CO-24A8C2");
    expect(receipt, "the receipt does not name the linked rdb account").toContain("AL** AS***");
    expect(q("wallet-flow-cash-out"), "the hand-built sheet is still open over the receipt").toBeNull();
  });

  it("keeps the state screen, not the receipt, while the cash-out is sending", () => {
    show({ ...PAID, status: "submitting", receipt_number: null, paid_at: null });
    expect(q("wallet-flow-cash-out-status")?.textContent, "a sending cash-out lost its state line").toBe("Sending…");
    expect(q("demo-wallet-receipt"), "a cash-out still sending has no receipt yet").toBeNull();
  });
});
