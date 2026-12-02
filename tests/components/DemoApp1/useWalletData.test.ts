import { describe, expect, it } from "vitest";
import { moreThan, toCards, toEntries } from "components/DemoApp1/useWalletData";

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
