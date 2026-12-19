// "To My rdb" of the real wallet (components/DemoApp1/screens/WalletCashOutSheet.tsx,
// XD `Home Page – 35`, `– 36`, `– 20`): the design's own form, with what can
// leave the wallet (`available_for_cash_out`) and the core backend's cash-out.
import React from "react";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WalletLive } from "components/DemoApp1/walletLiveContext";
import { fakeLive, inWallet } from "./walletHarness";
import WalletCashOutSheet from "components/DemoApp1/screens/WalletCashOutSheet";
import { WALLET_BALANCES } from "components/DemoApp/demoWallet";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

/** The USD card as the real wallet draws it: 125.50 can be spent. */
const usd = { ...WALLET_BALANCES[0], amount: "125.50" };

async function openToMyRdb(live: WalletLive) {
  inWallet(<WalletCashOutSheet open onClose={() => {}} balance={usd} />, live);
  await waitFor(() => expect(q("demo-wallet-way-rdb"), "the trydos | rdb card never showed").not.toBeNull());
  fireEvent.click(q("demo-wallet-way-rdb") as HTMLElement);
  await waitFor(() => expect(q("demo-wallet-amount-input"), "the design's amount field never showed").not.toBeNull());
}

async function type(amount: string) {
  const input = q("demo-wallet-amount-input") as HTMLInputElement;
  await act(async () => {
    input.focus();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: amount } });
  });
}

async function leave() {
  const input = q("demo-wallet-amount-input") as HTMLInputElement;
  await act(async () => {
    fireEvent.blur(input);
    input.blur();
  });
}

describe("To My rdb in the real wallet", () => {
  it("opens on To My rdb with the design rows", async () => {
    await openToMyRdb(fakeLive());
    expect(q("demo-wallet-tab-bank")?.getAttribute("aria-pressed"), "the real wallet must open on To My rdb (– 36)").toBe(
      "true",
    );
    expect(q("demo-wallet-bank-id")?.textContent, "the backend sends no rdb client ID, so the row shows only its label").toBe(
      "rdb client ID",
    );
    expect(q("wallet-cash-out-form-under"), "the hand-built cash-out form is still there").toBeNull();
  });

  it("shows Available with what can be cashed out", async () => {
    await openToMyRdb(fakeLive({ cashOutMax: () => "100.50" }));
    await type("");
    const field = q("demo-wallet-amount")?.textContent ?? "";
    expect(field, `the label line must offer 100.50 (available_for_cash_out), got "${field}"`).toContain("100.50");
    expect(field, "the label line offers the card's amount, which cannot all leave").not.toContain("125.50");
  });

  it("judges the amount against what can be cashed out", async () => {
    await openToMyRdb(fakeLive({ cashOutMax: () => "100.50" }));
    await type("110");
    expect(q("demo-wallet-amount-short"), "110 is more than the 100.50 that can leave the wallet (– 20)").not.toBeNull();
  });

  it("starts one cash-out on a double tap", async () => {
    const live = fakeLive();
    await openToMyRdb(live);
    await type("5");
    await leave();
    await waitFor(() => expect(q("demo-wallet-withdraw-bank"), "the Withdrawal To rdb button never showed (– 35)").not.toBeNull());
    const button = q("demo-wallet-withdraw-bank") as HTMLElement;
    fireEvent.click(button);
    fireEvent.click(button);
    expect(live.cashOut, "the button did not start the core backend's cash-out").toHaveBeenCalledWith("5", "usd");
    expect((live.cashOut as any).mock.calls.length === 1, "a double tap started two cash-outs").toBe(true);
  });

  it("shows Withdrawal To rdb grey and inactive until a valid amount is typed", async () => {
    const live = fakeLive({ cashOutMax: () => "100.50" });
    await openToMyRdb(live);
    const button = () => q("demo-wallet-withdraw-bank") as HTMLButtonElement | null;
    expect(button(), "with an empty amount, Withdrawal To rdb must already show").not.toBeNull();
    expect(button()?.disabled, "with an empty amount, Withdrawal To rdb must be inactive").toBe(true);
    await act(async () => fireEvent.click(button() as HTMLElement));
    expect(live.cashOut, "a tap with an empty amount must not ask the core backend for a cash-out").not.toHaveBeenCalled();
    await type("110");
    expect(button()?.disabled, "110 is more than the 100.50 that can leave the wallet, so the button stays inactive").toBe(true);
    await type("5");
    expect(button()?.disabled, "with 5 typed and the field still in use, Withdrawal To rdb must be active").toBe(false);
  });

  it("leaves the amount field on Enter", async () => {
    await openToMyRdb(fakeLive());
    await type("5");
    const input = q("demo-wallet-amount-input") as HTMLInputElement;
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(document.activeElement === input, "Enter must take the amount field out of use").toBe(false);
  });

  it("reads the core backend's 8-decimal amount, also above 1,000", async () => {
    await openToMyRdb(fakeLive({ cashOutMax: () => "1500.00000000" }));
    await type("1200");
    expect(q("demo-wallet-amount-short"), "1200 is less than 1500, so the amount is not too big").toBeNull();
    await type("");
    const field = q("demo-wallet-amount")?.textContent ?? "";
    expect(field, `Available must read 1500.00, got "${field}"`).toContain("1500.00");
    expect(field, "Available shows the backend's 8 decimals").not.toContain("1500.00000000");
  });
});
