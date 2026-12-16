// The wallet page of the real wallet (components/DemoApp1/screens/WalletScreen.tsx,
// XD `Home Page – 11`, `– 17`): a card for every currency the core backend
// returns, and the receipt (`– 18`) from every statement line.
import React from "react";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("components/Login/Enhanced/ui/CustomQRCode", () => ({ default: () => null }));

import { fakeLive, inWallet, reachEnd } from "./walletHarness";
import WalletScreen from "components/DemoApp1/screens/WalletScreen";
import { MessageSheet } from "components/DemoApp1/screens/WalletLiveSheets";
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

beforeEach(() => localStorage.clear());

describe("the eye beside the total", () => {
  const usd = () => q("demo-wallet-card-usd")?.textContent;
  const eye = () => q("wallet-eye") as HTMLElement;
  const icon = () => eye().querySelector("img, svg, [data-icon]")?.outerHTML ?? "";
  const shown = async () => {
    const page = inWallet(<WalletScreen />, fakeLive({ cards: cards() }));
    await waitFor(() => expect(q("demo-wallet-card-usd"), "the USD card was not drawn").not.toBeNull());
    return page;
  };

  it("puts stars in place of every balance, and brings them back", async () => {
    await shown();
    expect(usd(), "the balance is not on the card at first").toContain("125.50");

    await act(async () => fireEvent.click(eye()));
    expect(usd(), "the balance still shows after a tap on the eye").not.toContain("125.50");
    expect(usd(), "the hidden balance shows no stars").toContain("*****");
    expect(q("demo-wallet-card-eur")?.textContent, "the EUR balance still shows").not.toContain("40.00");

    await act(async () => fireEvent.click(eye()));
    expect(usd(), "a second tap did not bring the balance back").toContain("125.50");
  });

  it("changes its picture and its name with the state", async () => {
    await shown();
    const before = icon();
    expect(before, "the eye has no picture").not.toBe("");
    expect(eye().getAttribute("aria-label"), "the eye does not say it hides the balance").toBe("Hide balance");

    await act(async () => fireEvent.click(eye()));
    expect(icon(), "the eye's picture did not change").not.toBe(before);
    expect(eye().getAttribute("aria-label"), "the eye does not say it shows the balance").toBe("Show balance");
  });

  it("remembers the choice after the page is opened again", async () => {
    const first = await shown();
    await act(async () => fireEvent.click(eye()));
    first.unmount();

    await shown();
    expect(usd(), "the balance shows again after a reload").not.toContain("125.50");
  });
});

describe("the list that loads on scroll", () => {
  it("loads the next page when the end of the list comes near, with no button", async () => {
    const loadMore = vi.fn(async () => {});
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [LINE], hasMore: () => true, loadMore }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());
    expect(q("wallet-statement-more"), "the Load more button is still there").toBeNull();
    expect(q("wallet-statement-legacy"), "the old-history button is still there").toBeNull();
    expect(loadMore, "the next page loaded before the shopper scrolled to the end").not.toHaveBeenCalled();

    await act(async () => reachEnd());
    expect(loadMore, "the end of the list did not load the next page").toHaveBeenCalledWith(null);
  });

  it("asks once while a page is on its way", async () => {
    const loadMore = vi.fn(() => new Promise<void>(() => {}));
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [LINE], hasMore: () => true, loadMore }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());
    await act(async () => reachEnd());
    await act(async () => reachEnd());
    expect(loadMore, "the same page was asked for twice").toHaveBeenCalledOnce();
    expect(q("wallet-statement-next"), "nothing shows that more lines are on their way").not.toBeNull();
  });

  it("loads nothing after the last page", async () => {
    const loadMore = vi.fn(async () => {});
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [LINE], loadMore }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());
    await act(async () => reachEnd());
    expect(loadMore, "a finished list asked for more").not.toHaveBeenCalled();
  });

  it("draws the wallet settings rows under the list, with no title", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [LINE] }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());
    const after = q("wallet-menu")!.compareDocumentPosition(q("demo-wallet-entry-9")!) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(after, "the settings rows do not come after the transactions").toBeFalsy();
    expect(document.body.textContent, "the settings rows have a title").not.toContain("Wallet settings");
  });
});

describe("a line of the list in Arabic", () => {
  it("keeps the order number apart from the day and the month", async () => {
    const line = { ...LINE, date: "16.ديسمبر", note: "#1246" };
    inWallet(<WalletScreen />, fakeLive({ cards: cards(), entriesFor: () => [line] }));
    await waitFor(() => expect(q("demo-wallet-entry-9"), "the real line was not drawn").not.toBeNull());

    const parts = [...q("demo-wallet-entry-9")!.querySelectorAll("bdi")];
    const whole = parts.find((part) => part.textContent === "16.ديسمبر | #1246");
    expect(whole, "the date line does not take its direction from the Arabic month, so the order number lands inside the date").toBeDefined();
    const order = parts.find((part) => part.textContent === "#1246");
    expect(order?.getAttribute("dir"), "the order number is not kept left to right, so its # moves to the end").toBe("ltr");
  });
});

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
    expect(q("wallet-statement-loading"), "the list shows no skeleton while the wallet loads").not.toBeNull();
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

describe("the message sheet", () => {
  it("lets a long message go to a second line", async () => {
    inWallet(<MessageSheet open text="A long message of the core backend" onClose={() => {}} />, fakeLive());
    await waitFor(() =>
      expect(q("wallet-flow-message-text")?.textContent, "the message sheet does not show its message").toContain("A long message"),
    );
    expect(
      q("wallet-flow-message-text")?.querySelector(".whitespace-nowrap"),
      "the message is held on one line, so the screen's edges cut a long one",
    ).toBeNull();
  });
});

describe("a frozen wallet", () => {
  const FROZEN =
    "Your USD wallet is frozen. You can add money, but you cannot pay or cash out. Please contact support.";
  const frozenUsd = () =>
    toCards(
      [{ ...balance("USD", "0"), balance: "125.50", status: "frozen" as const }, balance("EUR", "40")],
      "en",
      t,
    );
  const open = async (currency: string) => {
    await waitFor(() =>
      expect(q(`demo-wallet-card-${currency}`), `the ${currency} card was not drawn`).not.toBeNull(),
    );
    await act(async () => fireEvent.click(q(`demo-wallet-card-${currency}`) as HTMLElement));
    await waitFor(() =>
      expect(q(`demo-wallet-cash-out-${currency}`), `the grown ${currency} card has no Cash Out`).not.toBeNull(),
    );
  };

  it("keeps the balance on the card and says why under the cards", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: frozenUsd() }));
    await waitFor(() =>
      expect(q("wallet-frozen-note")?.textContent, "the page does not say what frozen means").toBe(FROZEN),
    );
    expect(q("demo-wallet-card-usd")?.textContent, "the frozen card hides the money that is kept").toContain("125.50");
    expect(q("demo-wallet-card-usd")?.textContent, "the card has a Frozen label: the grey says it").not.toContain("Frozen");
  });

  it("draws the frozen card grey, and leaves the other card purple", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: frozenUsd() }));
    await waitFor(() => expect(q("demo-wallet-card-usd"), "the USD card was not drawn").not.toBeNull());
    expect(q("demo-wallet-card-usd")?.style.background, "the frozen card is not grey").toBe("rgb(112, 112, 112)");
    expect(q("demo-wallet-card-eur")?.style.background, "the card that works lost its purple").toBe("rgb(74, 49, 231)");
  });

  it("draws a dashed line round the note, in the colour of its words", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: frozenUsd() }));
    await waitFor(() => expect(q("wallet-frozen-note"), "the frozen note was not drawn").not.toBeNull());
    const line = q("wallet-frozen-note")?.querySelector("rect[stroke-dasharray]");
    expect(line, "the note has no dashed line").toBeTruthy();
    expect(line?.getAttribute("stroke"), "the line is not in the warning's colour").toBe("#F4780E");
    expect(line?.getAttribute("stroke-dasharray"), "the dashes are not the design's 3 on 3").toBe("3 3");
    // `Stroke` draws twice the width and cuts the outer half: 1 here is the design's 0.5 px.
    expect(line?.getAttribute("stroke-width"), "the line is not the design's 0.5 px").toBe("1");
  });

  it("hides the note while another currency's card is grown", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: frozenUsd() }));
    await open("eur");
    expect(q("wallet-frozen-note"), "the EUR card shows the note of the frozen USD wallet").toBeNull();
  });

  it("answers Cash Out with the reason, and opens no cash-out form", async () => {
    const live = fakeLive({ cards: frozenUsd() });
    inWallet(<WalletScreen />, live);
    await open("usd");
    await act(async () => fireEvent.click(q("demo-wallet-cash-out-usd") as HTMLElement));
    expect(live.say, "a tap on Cash Out did not say why it is not possible").toHaveBeenCalledWith(FROZEN);
    expect(q("demo-wallet-cash-out-sheet"), "the cash-out form opened for a frozen wallet").toBeNull();
  });

  it("still opens Cash In: a frozen wallet receives money", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: frozenUsd() }));
    await open("usd");
    await act(async () => fireEvent.click(q("demo-wallet-cash-in-usd") as HTMLElement));
    await waitFor(() =>
      expect(q("demo-wallet-cash-in-sheet"), "Cash In did not open for a frozen wallet").not.toBeNull(),
    );
  });

  it("shows no note when nothing is frozen", async () => {
    inWallet(<WalletScreen />, fakeLive({ cards: cards() }));
    await waitFor(() => expect(q("demo-wallet-card-usd"), "the USD card was not drawn").not.toBeNull());
    expect(q("wallet-frozen-note"), "an active wallet shows the frozen note").toBeNull();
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
