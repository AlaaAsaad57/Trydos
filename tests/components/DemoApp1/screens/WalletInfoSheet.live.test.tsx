// Wallet Info of the real wallet (components/DemoApp1/screens/WalletInfoSheet.tsx,
// XD `Home Page – 23`): the design's eye beside the name shows the full legal
// name from the core backend (GET wallet/profile/legal-name).
import React from "react";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("services/wallet/core/api", () => ({ revealLegalName: vi.fn() }));
vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));

import * as api from "services/wallet/core/api";
import { fakeLive, inWallet } from "./walletHarness";
import WalletInfoSheet from "components/DemoApp1/screens/WalletInfoSheet";
import { WALLET_BALANCES } from "components/DemoApp/demoWallet";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

async function openInfo() {
  inWallet(<WalletInfoSheet open onClose={() => {}} balance={WALLET_BALANCES[0]} />, fakeLive());
  await waitFor(() => expect(q("demo-wallet-info-name"), "the name field never showed").not.toBeNull());
}

beforeEach(() => vi.clearAllMocks());

describe("the eye on Wallet Info", () => {
  it("shows the full name after a tap on the eye", async () => {
    (api.revealLegalName as any).mockResolvedValue({
      ok: true,
      status: 200,
      data: { legal_name: "Alaa Asaad", legal_name_status: "self_declared" },
    });
    await openInfo();
    expect(q("demo-wallet-info-name-eye"), "the design's eye is not a button in the real wallet").not.toBeNull();
    await act(async () => fireEvent.click(q("demo-wallet-info-name-eye") as HTMLElement));
    await waitFor(() =>
      expect(q("demo-wallet-info-name")?.textContent, "the core backend's full name did not show").toContain("Alaa Asaad"),
    );
  });

  it("hides the full name again on a second tap", async () => {
    (api.revealLegalName as any).mockResolvedValue({
      ok: true,
      status: 200,
      data: { legal_name: "Alaa Asaad", legal_name_status: "self_declared" },
    });
    await openInfo();
    await act(async () => fireEvent.click(q("demo-wallet-info-name-eye") as HTMLElement));
    await waitFor(() => expect(q("demo-wallet-info-name")?.textContent).toContain("Alaa Asaad"));
    await act(async () => fireEvent.click(q("demo-wallet-info-name-eye") as HTMLElement));
    expect(q("demo-wallet-info-name")?.textContent, "the second tap did not mask the name again").toContain("Al** As***");
  });

  it("keeps the masked name when the core backend refuses the reveal", async () => {
    (api.revealLegalName as any).mockResolvedValue({ ok: false, status: 403, reason: "not_eligible", message: "", extra: {} });
    await openInfo();
    await act(async () => fireEvent.click(q("demo-wallet-info-name-eye") as HTMLElement));
    expect(q("demo-wallet-info-name")?.textContent, "a refused reveal must keep the masked name").toContain("Al** As***");
  });
});
