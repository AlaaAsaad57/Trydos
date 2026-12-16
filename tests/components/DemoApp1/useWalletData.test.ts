import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("services/wallet/core/deviceKey", () => ({ readDeviceKey: vi.fn(async () => null) }));
vi.mock("services/wallet/core/api", () => ({
  getProfile: vi.fn(),
  getBalances: vi.fn(),
  getBalance: vi.fn(),
  getStatement: vi.fn(),
  getRdbLink: vi.fn(),
  getDevices: vi.fn(),
}));
vi.mock("utils/tinyUtils", () => ({
  getCurrency: vi.fn(),
}));

import * as api from "services/wallet/core/api";
import { useAppStore } from "store";
import { getCurrency } from "utils/tinyUtils";
import {
  toCards,
  toEntries,
  useWalletData,
} from "components/DemoApp1/useWalletData";

const balance = (code: string, spend: string) => ({
  currency_code: code,
  balance: spend,
  held: "0.00000000",
  uncleared: "0.00000000",
  available_for_spend: spend,
  available_for_cash_out: spend,
  status: "active" as const,
  client_number: "100700",
  client_number_display: "100-700",
  legal_name_masked: "S*** K***",
  legal_name_status: "self_declared" as const,
});

const line = (over: Record<string, unknown> = {}) => ({
  id: 7,
  seq: 1,
  legacy: false,
  currency_code: "USD",
  direction: "credit" as const,
  entry_type: "cash_in",
  amount: "25.00000000",
  balance_before: "0",
  balance_after: "25",
  order_id: null,
  return_request_id: null,
  clearing_at: null,
  created_at: "2026-03-03T10:00:00Z",
  ...over,
});

describe("the wallet's balance cards", () => {
  it("shows the design's card for each currency with what can be spent", () => {
    const cards = toCards([balance("USD", "1234.56789000"), balance("SYP", "5000")]);

    expect(cards.map((c) => c.currency), "a currency card is missing or out of order").toEqual([
      "usd",
      "syp",
    ]);
    expect(cards[0].amount, "the dollar card does not show what can be spent").toBe("1,234.56");
    expect(cards[0].code, "the dollar card lost its currency code").toBe("USD");
  });

  // The owner's rule (2026-12-10): every currency the backend returns is shown.
  it("gives a card to every currency the backend returns", () => {
    const cards = toCards([balance("USD", "1"), balance("SYP", "2"), balance("EUR", "3")]);
    const codes = cards.map((c) => c.code);
    expect(codes, "the backend returned USD, so USD needs a card").toContain("USD");
    expect(codes, "the backend returned SYP, so SYP needs a card").toContain("SYP");
    expect(codes, "the backend returned EUR, so EUR needs a card").toContain("EUR");
  });

  it("keeps the backend's order", () => {
    const cards = toCards([balance("EUR", "3"), balance("USD", "1")]);
    expect(cards[0]?.code, "the first card is not the backend's first currency").toBe("EUR");
    expect(cards[1]?.code, "the second card is not the backend's second currency").toBe("USD");
  });

  it("keeps the design card for a currency the design draws", () => {
    const [usd] = toCards([balance("USD", "1")]);
    expect(usd.icon, "the dollar card lost the design's dollar picture").toBe("dollarWhite");
    expect(usd.symbol, "a design card must not get a text symbol").toBeUndefined();
    expect(usd.text, "a design card must keep the design's own words").toBeUndefined();
  });

  it("names a currency with no design card from Intl", () => {
    const [eur] = toCards([balance("EUR", "3")], "en", (k) => k);
    expect(eur.currency, "the card's currency id is the code in small letters").toBe("eur");
    expect(eur.symbol, "the EUR card shows the euro sign in place of a picture").toBe("€");
    expect(eur.text?.name, "the EUR card is named by Intl").toBe("Euro");
    expect(eur.text?.total, "the line above the cards names EUR").toBe("your total EUR balance");
    expect(eur.text?.list, "the list title names EUR").toBe("All EUR Transactions");
  });

  it("never names a currency in Latin Kurdish", () => {
    const [eur] = toCards([balance("EUR", "3")], "ku", (k) => k);
    expect(eur.text?.name, "the app's Kurdish is Sorani; Intl's ku is Latin Kurmanji").not.toBe("ewro");
    expect(eur.text?.name, "the Kurdish card has no name at all").toBeTruthy();
  });

  it("falls back to the code when Intl has no name", () => {
    const [odd] = toCards([balance("XTS", "3")], "ckb", (k) => k);
    expect(odd.text?.name, "a currency with no Intl name must still be named").toBeTruthy();
    expect(odd.symbol, "a currency with no Intl symbol must still show a mark").toBeTruthy();
  });

  // The core backend sets both available amounts of a frozen wallet to 0 and
  // keeps `balance` (test scenarios TS-SES-05, TS-OUT-19, TS-TOP-25).
  it("shows the money kept in a frozen wallet, not 0", () => {
    const [usd, eur] = toCards([
      { ...balance("USD", "0"), balance: "125.50000000", status: "frozen" as const },
      balance("EUR", "40"),
    ]);
    expect(usd.amount, "a frozen card must show the balance the shopper still has").toBe("125.50");
    expect(usd.frozen, "the frozen currency's card is not marked frozen").toBe(true);
    expect(eur.frozen, "a currency that is not frozen was marked frozen").toBeFalsy();
  });

  it("marks a frozen currency that has no design card", () => {
    const [eur] = toCards([{ ...balance("EUR", "0"), balance: "40", status: "frozen" as const }]);
    expect(eur.amount, "a frozen EUR card must show the balance the shopper still has").toBe("40.00");
    expect(eur.frozen, "the frozen EUR card is not marked frozen").toBe(true);
  });

  it("shows one 0-balance card for the fallback country currency when balances are empty", () => {
    const [syp] = toCards([], "en", (k) => k, "SYP");
    expect(syp?.currency, "the fallback SYP card was not created").toBe("syp");
    expect(syp?.amount, "the fallback card must start at zero").toBe("0.00");
    expect(syp?.icon, "the fallback SYP card did not keep its design icon").toBe("flagSy");

    const [tryCard] = toCards([], "en", (k) => k, "try");
    expect(tryCard?.code, "a non-design fallback currency lost its code").toBe("TRY");
    expect(tryCard?.amount, "a non-design fallback card must start at zero").toBe("0.00");
    expect(tryCard?.symbol, "a non-design fallback card has no symbol").toBeTruthy();
  });

  it("ignores the fallback currency when the backend already returned balances", () => {
    const cards = toCards([balance("USD", "10")], "en", (k) => k, "SYP");
    expect(cards.map((c) => c.code), "fallback currency must not be appended when balances exist").toEqual([
      "USD",
    ]);
  });
});

describe("the wallet's statement lines", () => {
  it("draws a top-up as money in, with its date and amount", () => {
    const [entry] = toEntries([line()], "en", Date.parse("2026-03-04T00:00:00Z"));

    expect(entry.title, "a top-up line has the wrong title").toBe("Cash In");
    expect(entry.arrow, "a credit is not drawn as money in").toBe("arrowDown");
    expect(entry.amount, "the top-up amount is wrong").toBe("25.00");
    expect(entry.date, "the line's date is not in the design's form").toBe("03.march");
    expect(entry.muted, "a cleared line is grey").toBe(false);
  });

  it("draws an order payment as money out, with its order number", () => {
    const [entry] = toEntries(
      [line({ direction: "debit", entry_type: "order_payment", amount: "10", order_id: 512 })],
      "en",
    );

    expect(entry.title, "an order payment has the wrong title").toBe("Order Invoice Payment");
    expect(entry.arrow, "a debit is not drawn as money out").toBe("arrowUp");
    expect(entry.amount, "a debit lost its minus sign").toBe("-10.00");
    expect(entry.note, "the order number is missing").toBe("#512");
  });

  it("writes USD lines with the design's $ unit", () => {
    const [entry] = toEntries([line()], "en");
    expect(entry.unit, "the design writes a dollar line as 1000 $").toBe("$");
  });

  it("writes a line of a currency with no design unit with its code", () => {
    const [entry] = toEntries([line({ currency_code: "EUR" })], "en");
    expect(entry.unit, "an EUR line must name its currency").toBe("EUR");
  });

  it("opens a receipt from every line", () => {
    const [entry] = toEntries([line()], "en");
    expect(entry.receipt, "a tap on a real line must open the receipt (– 18)").toBe(true);
  });

  it("greys a line that is still clearing and says when it is free", () => {
    const [entry] = toEntries(
      [line({ clearing_at: "2026-03-05T13:59:00Z" })],
      "en",
      Date.parse("2026-03-04T00:00:00Z"),
    );

    expect(entry.muted, "a clearing line is not grey").toBe(true);
    expect(entry.status, "a clearing line does not say it is waiting").toBe("Waiting Due in");
    expect(entry.due?.month, "the clearing month is missing").toContain("2026");
  });
});

describe("paging the statement", () => {
  const ok = (data: unknown) => ({ ok: true, status: 200, data });
  const page = (ids: number[], total: number) =>
    ok({ total, transactions: ids.map((id) => line({ id, created_at: `2026-03-0${id}T10:00:00Z` })) });

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ currency: null });
    (api.getProfile as any).mockResolvedValue(ok({ legal_name_locked: true }));
    (api.getBalances as any).mockResolvedValue(ok([balance("USD", "10")]));
    (api.getRdbLink as any).mockResolvedValue({ ok: false, status: 404, reason: "not_found", message: "", extra: {} });
    (api.getDevices as any).mockResolvedValue(ok([]));
    (getCurrency as any).mockResolvedValue(null);
  });

  it("loads the next page and adds its lines after the first ones", async () => {
    (api.getStatement as any)
      .mockResolvedValueOnce(page([2, 1], 3))
      .mockResolvedValueOnce(page([3], 3));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));
    expect(result.current.hasMore("usd"), "a statement of 3 lines with 2 loaded has no more").toBe(true);

    await act(() => result.current.loadMore("usd"));

    expect((api.getStatement as any).mock.calls[1], "the second page was not asked for").toEqual([
      "USD",
      2,
      20,
      true,
    ]);
    expect(
      result.current.entriesFor("usd").map((e) => e.id),
      "the second page's line is missing or out of order",
    ).toEqual(["2", "1", "3"]);
    expect(result.current.hasMore("usd"), "a full statement still offers more").toBe(false);
  });

  it("shows one 0-balance card from the store currency when the backend returns no currency", async () => {
    useAppStore.setState({ currency: { code: "SYP", symbol: "SYP", exchange_rate: 1 } });
    (api.getBalances as any).mockResolvedValue(ok([]));
    (api.getStatement as any).mockResolvedValue(page([], 0));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect(
      result.current.cards.map((c) => ({ code: c.code, amount: c.amount })),
      "an empty wallet must show one 0-balance card for the user's currency",
    ).toEqual([{ code: "SYP", amount: "0.00" }]);
    expect(result.current.cashOutMax("syp"), "the 0-balance fallback card must have 0 cash-out max").toBe("0");
    expect(getCurrency, "the currency API was called again even though the store already had it").not.toHaveBeenCalled();
    expect(api.getBalance, "the wallet must consider the fallback balance 0 without calling getBalance").not.toHaveBeenCalled();
  });

  it("asks the currency API by country when the wallet is empty and the store has no currency yet", async () => {
    (api.getBalances as any).mockResolvedValue(ok([]));
    (getCurrency as any).mockImplementation(async ({ callback }: any) => {
      const currency = { code: "TRY", symbol: "₺", exchange_rate: 34 };
      callback({ currency, res: {} });
      return currency;
    });
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect(getCurrency, "the currency API was not asked for the country's currency").toHaveBeenCalled();
    expect(
      result.current.cards.map((c) => ({ code: c.code, amount: c.amount })),
      "the wallet did not show the country currency card at 0",
    ).toEqual([{ code: "TRY", amount: "0.00" }]);
  });

  it("shows no card when the wallet is refused, even if a country currency is known", async () => {
    useAppStore.setState({ currency: { code: "SYP", symbol: "SYP", exchange_rate: 1 } });
    (api.getBalances as any).mockResolvedValue({
      ok: false,
      status: 403,
      reason: "disabled",
      message: "Wallet is off",
      extra: {},
    });
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect(result.current.notice, "the refusal notice was not shown").toBe("Wallet is off");
    expect(result.current.cards, "a refused wallet must not show a fallback card").toEqual([]);
  });

  it("shows no card when the wallet is empty and the currency API returns nothing", async () => {
    (api.getBalances as any).mockResolvedValue(ok([]));
    (getCurrency as any).mockResolvedValue(null);
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect(result.current.cards, "no currency from either API must stay empty without crashing").toEqual([]);
  });

  it("reads the statement of a currency with no design card", async () => {
    (api.getBalances as any).mockResolvedValue(ok([balance("EUR", "3")]));
    (api.getStatement as any).mockResolvedValue(page([1], 1));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect((api.getStatement as any).mock.calls[0]?.[0], "the EUR statement was not asked for").toBe("EUR");
    expect(result.current.entriesFor("eur")[0]?.id, "the EUR line is missing").toBe("1");
  });

  it("finds a line's receipt by its id", async () => {
    (api.getStatement as any).mockResolvedValue(page([1], 1));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    const receipt = result.current.receiptFor("1", (k) => k, "en");
    expect(receipt?.amount, "the receipt of line 1 has the wrong amount").toBe("25.00");
    expect(result.current.receiptFor("nope", (k) => k, "en"), "an unknown line has a receipt").toBeNull();
  });

  it("asks for the old wallet's lines from the first page on", async () => {
    (api.getStatement as any).mockResolvedValue(page([1], 1));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect((api.getStatement as any).mock.calls[0], "the old lines were not asked for").toEqual(["USD", 1, 20, true]);
  });

  // Open question to the core backend: does `total` count the old lines?
  it("goes on after a full page, also when the backend's total leaves out the old lines", async () => {
    const full = Array.from({ length: 20 }, (_, i) => line({ id: i + 1 }));
    (api.getStatement as any)
      .mockResolvedValueOnce(ok({ total: 20, transactions: full }))
      .mockResolvedValueOnce(ok({ total: 20, transactions: [line({ id: 99, legacy: true })] }));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));
    expect(result.current.hasMore("usd"), "the list stopped at `total`, before the old lines").toBe(true);

    await act(() => result.current.loadMore("usd"));

    expect(
      result.current.entriesFor("usd").map((e) => e.id),
      "the old wallet's line did not come after the new lines",
    ).toContain("old-99");
    expect(result.current.hasMore("usd"), "a short last page still offers more").toBe(false);
  });

  it("keeps an old line and a new line with the same id apart", async () => {
    (api.getStatement as any).mockResolvedValue(
      ok({ total: 2, transactions: [line({ id: 1, amount: "25" }), line({ id: 1, amount: "7", legacy: true })] }),
    );
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    expect(result.current.entriesFor("usd").map((e) => e.id), "two lines share one id").toEqual(["1", "old-1"]);
    expect(
      result.current.receiptFor("old-1", (k) => k, "en")?.amount,
      "the old line opens the receipt of the new line",
    ).toBe("7.00");
  });

  it("stops, and shows no line twice, when the next page brings the same lines again", async () => {
    (api.getStatement as any).mockResolvedValue(page([2, 1], 9));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    await act(() => result.current.loadMore("usd"));

    expect(result.current.entriesFor("usd").map((e) => e.id), "a line is shown twice").toEqual(["2", "1"]);
    expect(result.current.hasMore("usd"), "a page with nothing new must end the list, or it loads for ever").toBe(false);
  });
});
