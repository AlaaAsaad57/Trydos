import { describe, expect, it } from "vitest";
import {
  compareAmounts,
  formatAmount,
  isAmount,
  toUnits,
} from "services/wallet/core/money";

describe("wallet amounts", () => {
  it("accepts what a shopper may type", () => {
    expect(isAmount("25"), "a whole amount was refused").toBe(true);
    expect(isAmount("25.5"), "one decimal was refused").toBe(true);
    expect(isAmount("25.50"), "two decimals were refused").toBe(true);
  });

  it("refuses zero, a third decimal and anything that is not a number", () => {
    expect(isAmount("0"), "zero was accepted").toBe(false);
    expect(isAmount("0.00"), "zero with decimals was accepted").toBe(false);
    expect(isAmount("25.505"), "a third decimal was accepted").toBe(false);
    expect(isAmount("-5"), "a negative amount was accepted").toBe(false);
    expect(isAmount("1e3"), "an exponent was accepted").toBe(false);
    expect(isAmount(""), "an empty amount was accepted").toBe(false);
  });

  it("reads the backend's 8-decimal strings without losing a digit", () => {
    expect(toUnits("25.00000001"), "the last decimal was lost").toBe(
      BigInt("2500000001"),
    );
    expect(toUnits("-3.5"), "a negative amount was misread").toBe(
      BigInt("-350000000"),
    );
    expect(toUnits("abc"), "text that is not a number was not read as 0").toBe(
      BigInt(0),
    );
  });

  it("compares a typed amount with a balance", () => {
    expect(compareAmounts("25", "25.00000000"), "equal amounts differ").toBe(0);
    expect(compareAmounts("25.01", "25.00000000"), "the bigger amount was not bigger").toBe(1);
    expect(compareAmounts("9", "10.00"), "the smaller amount was not smaller").toBe(-1);
  });

  it("shows an amount with commas, cutting the extra decimals", () => {
    expect(formatAmount("1234.56789"), "the amount was not cut to 2 decimals").toBe(
      "1,234.56",
    );
    expect(formatAmount("25.00000000"), "a whole amount lost its decimals").toBe("25.00");
    expect(formatAmount("0.5"), "an amount under 1 lost its zero").toBe("0.50");
    expect(formatAmount("-10"), "a debit lost its sign").toBe("-10.00");
    expect(formatAmount("1000000", 0), "an amount with no decimals is wrong").toBe(
      "1,000,000",
    );
  });
});
