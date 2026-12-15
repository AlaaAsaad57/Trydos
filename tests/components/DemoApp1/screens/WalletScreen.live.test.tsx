// The wallet page of the real wallet (components/DemoApp1/screens/WalletScreen.tsx,
// XD `Home Page – 11`, `– 17`): a card for every currency the core backend
// returns, and the receipt (`– 18`) from every statement line.
import React from "react";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));

import { fakeLive, inWallet } from "./walletHarness";
import WalletScreen from "components/DemoApp1/screens/WalletScreen";
import { toCards } from "components/DemoApp1/useWalletData";
import type { WalletEntry } from "components/DemoApp/demoWallet";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

const balance = (code: string, spend: string) => ({
  currency_code: code,
  balance: spend,
  held: "0",
  uncleared: "0",
  available_for_spend: spend,
  available_for_cash_out: spend,
  status: "active" as const,
  client_number: "1000708",
  client_number_display: "100-0708",
  legal_name_masked: "Al** As***",
  legal_name_status: "self_declared" as const,
});

const t = (key: string) => key;
const cards = () => toCards([balance("USD", "125.50"), balance("EUR", "40")], "en", t);

const LINE: WalletEntry = {
  id: "9",
  icon: "txDeposit",
  arrow: "arrowDown",
  title: "Cash In",
  date: "10.december",
  note: "",
  amount: "25.00",
  unit: "$",
  latest: true,
  receipt: true,
  statusX: 366,
};

describe("the cards of the real wallet", () => {
  it("shows a skeleton card in the card's shape while balances are loading", async () => {
    inWallet(<WalletScreen />, fakeLive({ loading: true, cards: [] }));
    await waitFor(() =>
      expect(q("wallet-card-skeleton"), "no skeleton card was shown while loading").not.toBeNull(),
    );
    const skeleton = q("wallet-card-skeleton") as HTMLElement;
    expect(skeleton.style.height, "the skeleton card does not match the balance card height").toBe("103px");
    expect(skeleton.style.borderRadius, "the skeleton card does not match the balance card radius").toBe("15px");
    expect(skeleton.className, "the skeleton card does not pulse").toContain("animate-pulse");
    expect(q("demo-wallet-cards")?.getAttribute("aria-busy"), "the card row is not marked busy while loading").toBe("true");
    expect(q("demo-wallet-card-usd"), "a real card was drawn while still loading").toBeNull();
  });

  it("draws an EUR card with its symbol", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: cards() }));
    await waitFor(() => expect(q("demo-wallet-card-eur"), "the backend returned EUR, but no EUR card was drawn").not.toBeNull());
    expect(q("wallet-card-skeleton"), "the skeleton card stayed visible after loading ended").toBeNull();
    expect(q("demo-wallet-card-eur")?.textContent, "the EUR card does not show the euro sign").toContain("€");
    expect(q("demo-wallet-card-eur")?.textContent, "the EUR card does not show its name").toContain("Euro");
    expect(q("demo-wallet-card-usd"), "the USD card went missing next to EUR").not.toBeNull();
  });

  it("grows the EUR card and names EUR over the list", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: cards() }));
    await waitFor(() => expect(q("demo-wallet-card-eur")).not.toBeNull());
    await act(async () => fireEvent.click(q("demo-wallet-card-eur") as HTMLElement));
    await waitFor(() =>
      expect(q("demo-wallet-list-title")?.textContent, "the list title does not name EUR once its card is grown").toBe(
        "All EUR Transactions",
      ),
    );
    expect(q("demo-wallet-total")?.textContent, "the line above the cards does not name EUR").toContain(
      "your total EUR balance",
    );
    expect(q("demo-wallet-cash-in-eur"), "the grown EUR card has no Cash In").not.toBeNull();
  });
});

describe("the statement of the real wallet", () => {
  it("opens the receipt from a real line", async () => {
    const receiptFor = vi.fn(() => ({
      number: "",
      date: "10.december | 17:55",
      reference: "",
      amount: "25.00",
      code: "USD",
      type: "receive | Cash In",
      status: "",
      sender: "",
      receiver: "",
    }));
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [LINE], receiptFor }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());
    await act(async () => fireEvent.click(q("demo-wallet-entry-9") as HTMLElement));
    await waitFor(() => expect(q("demo-wallet-receipt"), "a tap on a real line did not open the receipt").not.toBeNull());
    expect(receiptFor, "the receipt was not built from the tapped line").toHaveBeenCalledWith("9", expect.any(Function), "en");
    expect(q("demo-wallet-receipt-type")?.textContent, "the receipt does not show the tapped line").toContain(
      "receive | Cash In",
    );
  });
});
