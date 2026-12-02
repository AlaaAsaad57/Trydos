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

import * as api from "services/wallet/core/api";
import {
  moreThan,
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

  it("leaves out a currency the design has no card for", () => {
    expect(toCards([balance("EUR", "10")]), "a card was drawn for a currency the design lacks").toEqual(
      [],
    );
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

describe("comparing a cash-out amount with what can leave", () => {
  it("is more only when it is more", () => {
    expect(moreThan("25.01", "25.00000000"), "a cent over was not caught").toBe(true);
    expect(moreThan("25", "25.00000000"), "the whole amount was refused").toBe(false);
  });
});

describe("paging the statement", () => {
  const ok = (data: unknown) => ({ ok: true, status: 200, data });
  const page = (ids: number[], total: number) =>
    ok({ total, transactions: ids.map((id) => line({ id, created_at: `2026-03-0${id}T10:00:00Z` })) });

  beforeEach(() => {
    vi.clearAllMocks();
    (api.getProfile as any).mockResolvedValue(ok({ legal_name_locked: true }));
    (api.getBalances as any).mockResolvedValue(ok([balance("USD", "10")]));
    (api.getRdbLink as any).mockResolvedValue({ ok: false, status: 404, reason: "not_found", message: "", extra: {} });
    (api.getDevices as any).mockResolvedValue(ok([]));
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
      false,
    ]);
    expect(
      result.current.entriesFor("usd").map((e) => e.id),
      "the second page's line is missing or out of order",
    ).toEqual(["2", "1", "3"]);
    expect(result.current.hasMore("usd"), "a full statement still offers more").toBe(false);
  });

  it("asks again from page 1 with the old history when it is turned on", async () => {
    (api.getStatement as any).mockResolvedValue(page([1], 1));
    const { result } = renderHook(() => useWalletData("en", "off"));
    await waitFor(() => expect(result.current.loading, "the first load never ended").toBe(false));

    await act(async () => result.current.setLegacy(true));

    expect(result.current.legacy, "the old history did not turn on").toBe(true);
    expect((api.getStatement as any).mock.calls.at(-1), "the old history was not asked for").toEqual([
      "USD",
      1,
      20,
      true,
    ]);
  });
});
