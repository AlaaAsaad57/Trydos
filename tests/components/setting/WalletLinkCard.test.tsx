// The wallet card on the settings page (components/setting/WalletLinkCard.tsx).
//
// It shows the wallet icon and label, and opens the wallet page on tap for a
// signed-in shopper (a guest gets sign-in). It shows no balance: the balance
// came from the old wallet service, which is gone (remove-old-wallet-service
// AC-8). The wallet page itself reads the core wallet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import WalletLinkCard from "components/setting/WalletLinkCard";
import { routerSpies } from "../../mocks/nextNavigation";
import { buildUser } from "../../fixtures/user";
import { renderWithProviders, screen, userEvent } from "../../render";

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function renderCard(store: any = { userProfile: buildUser() }, isRtl = false) {
  return renderWithProviders(<WalletLinkCard isRtl={isRtl} language="en" country="sy" />, { store });
}

describe("what the card shows", () => {
  it("shows the icon and label, and no balance, spinner or retry", async () => {
    const { container } = await renderCard();

    expect(screen.getByText("Trydos Wallet"), "the card does not read \"Trydos Wallet\"").toBeInTheDocument();
    expect(
      container.querySelector('img[src="/icons/TryDosWalletIcon.svg"]'),
      "the wallet icon is missing",
    ).not.toBeNull();
    expect(
      document.querySelector('[data-pw="user-wallet-amount"]'),
      "the card still shows a balance line",
    ).toBeNull();
    expect(screen.queryByText("Your Balance"), "the card still shows the balance label").toBeNull();
    expect(screen.queryByText("Retry"), "the card still shows a retry button").toBeNull();
  });

  it("makes no wallet call when it opens", async () => {
    await renderCard();

    expect(fetchSpy, "the card still calls a wallet backend on mount").not.toHaveBeenCalled();
  });
});

describe("tapping the card", () => {
  it("opens the wallet page for a signed-in shopper", async () => {
    await renderCard({ userProfile: null, user: buildUser() }, true);

    await userEvent.setup().click(screen.getByText("Trydos Wallet"));

    expect(routerSpies.push, "a tap did not open the wallet page").toHaveBeenCalledWith(
      "/sy-en/settings/wallet",
    );
  });

  it.each([null, { phone: "0" }, { phone: 0 }, { phone: null }, { phone: undefined }, { phone: " " }, { phone: "12" }])(
    "a guest (%o) is sent to sign-in instead",
    async (profile) => {
      const setLoginOpen = vi.fn();
      const { container } = await renderCard({ userProfile: profile, user: null, setLoginOpen });
      await userEvent.setup().click(screen.getByText("Trydos Wallet"));
      expect(setLoginOpen, "a guest tap did not open sign-in").toHaveBeenCalledWith(true);
      expect(routerSpies.push, "a guest was sent to the wallet page").not.toHaveBeenCalled();
      expect((container.firstChild as HTMLElement).className, "the guest card is not faded").toContain("opacity-65");
    },
  );
});
