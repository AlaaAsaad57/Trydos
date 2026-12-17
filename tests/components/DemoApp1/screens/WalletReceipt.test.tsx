// The receipt (components/DemoApp1/screens/WalletReceipt.tsx, XD `Home Page – 18`).
// /demo draws the design's own receipt; the real wallet passes a `view` whose
// missing fields are empty strings. Every cell of the design stays on the card.
// The layer, the boxes and the texts are stubbed so a test can read the card.
import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("components/DemoApp1/Demo1Shell", () => ({
  useDemoNav: () => ({ t: (key: string) => key, locale: "sy-en" }),
}));
vi.mock("components/DemoApp1/ui", () => ({
  Layer: ({ children, testId }: any) => <section data-pw={testId}>{children}</section>,
  Box: ({ children, "data-pw": pw }: any) => <div data-pw={pw}>{children}</div>,
  Txt: ({ children }: any) => <span>{children}</span>,
  Icon: ({ name }: any) => <i data-icon={name} />,
  fromCentre: () => 0,
}));
vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({
  default: ({ value }: any) => <i data-pw="qr" data-value={value} />,
}));

import WalletReceipt from "components/DemoApp1/screens/WalletReceipt";
import type { ReceiptView } from "components/DemoApp1/walletView";

const cell = (name: string) =>
  document.querySelector(`[data-pw="demo-wallet-receipt-${name}"]`) as HTMLElement | null;

const EMPTY: ReceiptView = {
  number: "",
  date: "10.december | 17:55",
  reference: "",
  amount: "25.00",
  code: "USD",
  type: "receive | Cash In",
  status: "",
  sender: "",
  receiver: "",
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("the receipt on /demo", () => {
  it("draws the design's receipt unchanged with no view", () => {
    render(<WalletReceipt open onClose={() => {}} />);
    const card = document.querySelector('[data-pw="demo-wallet-receipt"]')?.textContent ?? "";
    expect(card, "the demo receipt lost its number").toContain("200192");
    expect(card, "the demo receipt lost its reference").toContain("TSCR10012");
    expect(card, "the demo receipt lost its status").toContain("succeeded");
    expect(card, "the demo receipt lost its type").toContain("receive | Cash Deposit");
    expect(document.querySelector('[data-icon="receiptQr"]'), "the demo receipt lost its drawn QR").not.toBeNull();
  });

  it("keeps the receiver's phone number left to right, so its + stays in front in RTL", () => {
    render(<WalletReceipt open onClose={() => {}} />);
    const receiver = cell("receiver")?.textContent ?? "";
    // U+2066 (LRI) … U+2069 (PDI): the number is its own left-to-right run.
    expect(receiver, "the receiver's phone number is not isolated left to right, so RTL puts its + at the end").toMatch(
      /⁦\+\d+⁩/,
    );
  });
});

describe("the receipt of the real wallet", () => {
  it("keeps every cell when the view's fields are empty", () => {
    render(<WalletReceipt open onClose={() => {}} view={EMPTY} />);
    for (const [name, label] of [
      ["reference", "reference"],
      ["status", "Status"],
      ["sender", "Sender"],
      ["receiver", "Receiver"],
    ]) {
      expect(cell(name), `the ${name} cell must stay on the receipt`).not.toBeNull();
      expect(cell(name)?.textContent, `the ${name} cell must show an empty value`).toBe(label);
    }
    const card = document.querySelector('[data-pw="demo-wallet-receipt"]')?.textContent ?? "";
    expect(card, "an empty field printed undefined").not.toContain("undefined");
    expect(card, "an empty receiver printed the wallet words alone").not.toContain(" wallet ");
  });

  it("keeps the time apart from the day and the month in Arabic", () => {
    render(<WalletReceipt open onClose={() => {}} view={{ ...EMPTY, date: "16.ديسمبر | 14:55" }} />);
    expect(
      cell("date")?.querySelector("bdi")?.textContent,
      "the receipt's date does not take its direction from the Arabic month, so the time lands inside the date",
    ).toBe("16.ديسمبر | 14:55");
  });

  it("fills the cells the view has", () => {
    render(<WalletReceipt open onClose={() => {}} view={EMPTY} />);
    expect(cell("date")?.textContent, "the date is not the line's").toContain("10.december | 17:55");
    expect(cell("amount")?.textContent, "the amount is not the line's").toContain("25.00 USD");
    expect(cell("type")?.textContent, "the type is not the line's").toContain("receive | Cash In");
  });

  it("draws no QR and no number when the receipt has no number", () => {
    render(<WalletReceipt open onClose={() => {}} view={EMPTY} />);
    expect(document.querySelector('[data-icon="receiptQr"]'), "the design's drawn QR is not the real receipt's").toBeNull();
    expect(document.querySelector('[data-pw="qr"]'), "a QR was drawn for a receipt with no number").toBeNull();
    expect(document.querySelector('[data-pw="demo-wallet-receipt-qr-room"]'), "the QR's room is gone, so the card moved").not.toBeNull();
  });

  it("draws a real QR of the receipt number", () => {
    render(<WalletReceipt open onClose={() => {}} view={{ ...EMPTY, number: "RDB-7781204" }} />);
    expect(document.querySelector('[data-pw="qr"]')?.getAttribute("data-value"), "the QR does not hold the receipt number").toBe("RDB-7781204");
  });

  it("shares nothing when the receipt has no number", () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, share });
    render(<WalletReceipt open onClose={() => {}} view={EMPTY} />);
    fireEvent.click(document.querySelector('[data-pw="demo-wallet-receipt-share"]') as HTMLElement);
    expect(share, "share sent an empty receipt").not.toHaveBeenCalled();
  });
});
