// "From My rdb" of the real wallet (components/DemoApp1/screens/WalletCashInSheet.tsx,
// XD `Home Page – 32`): the design's rows, filled from the core backend's
// profile. The rdb client ID is not sent, so its row stays and shows empty.
import React from "react";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WalletLive } from "components/DemoApp1/walletLiveContext";
import { fakeLive, inWallet } from "./walletHarness";
import WalletCashInSheet from "components/DemoApp1/screens/WalletCashInSheet";
import { WALLET_BALANCES, type WalletBalance } from "components/DemoApp/demoWallet";
import { toCards } from "components/DemoApp1/useWalletData";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

const usd = WALLET_BALANCES[0];

async function openFromMyRdb(live: WalletLive, balance: WalletBalance = usd) {
  inWallet(<WalletCashInSheet open onClose={() => {}} balance={balance} />, live);
  await waitFor(() => expect(q("demo-wallet-way-rdb"), "the trydos | rdb card never showed").not.toBeNull());
  fireEvent.click(q("demo-wallet-way-rdb") as HTMLElement);
  await waitFor(() =>
    expect(q("demo-wallet-cash-in-bank-phone"), "the From My rdb rows never showed").not.toBeNull(),
  );
}

describe("From My rdb in the real wallet", () => {
  it("shows the design rows, with an empty rdb client ID", async () => {
    await openFromMyRdb(fakeLive());
    const id = q("demo-wallet-cash-in-bank-id");
    expect(id, "the rdb client ID row of the design is missing").not.toBeNull();
    expect(id?.textContent, "the backend sends no rdb client ID, so the row shows only its label").toBe(
      "rdb client ID",
    );
    expect(q("demo-wallet-cash-in-bank-phone")?.textContent, "the phone row does not show the masked phone").toContain(
      "963 9** *** 512",
    );
    expect(q("demo-wallet-cash-in-bank-name")?.textContent, "the name row does not show the masked name").toContain(
      "Al** As***",
    );
    expect(q("wallet-cash-in-bank-account"), "the hand-built rdb Account row is still there").toBeNull();
  });

  it("keeps Connect & Request inactive until an amount is typed", async () => {
    const live = fakeLive();
    await openFromMyRdb(live);
    const button = () => q("demo-wallet-cash-in-connect") as HTMLButtonElement;
    expect(button().disabled, "with an empty amount, Connect & Request must be inactive").toBe(true);
    await act(async () => fireEvent.click(button()));
    expect(live.topUp, "a tap with an empty amount must not ask the core backend for a top-up").not.toHaveBeenCalled();
    const input = q("demo-wallet-cash-in-amount-input") as HTMLInputElement;
    await act(async () => fireEvent.change(input, { target: { value: "5" } }));
    expect(button().disabled, "once an amount is typed, Connect & Request must be active").toBe(false);
  });

  it("tops up the EUR card in EUR", async () => {
    const [eur] = toCards(
      [
        {
          currency_code: "EUR",
          balance: "40",
          held: "0",
          uncleared: "0",
          available_for_spend: "40",
          available_for_cash_out: "40",
          status: "active",
          client_number: null,
          client_number_display: null,
          legal_name_masked: null,
          legal_name_status: null,
        },
      ],
      "en",
      (k) => k,
    );
    const live = fakeLive();
    await openFromMyRdb(live, eur);
    const input = q("demo-wallet-cash-in-amount-input") as HTMLInputElement;
    await act(async () => fireEvent.change(input, { target: { value: "5" } }));
    await act(async () => fireEvent.click(q("demo-wallet-cash-in-connect") as HTMLElement));
    expect(live.topUp, "a top-up on the EUR card must go to the core backend in EUR").toHaveBeenCalledWith("5", "eur");
  });
});
