import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchData = vi.fn();
vi.mock("utils/fetchData", () => ({ fetchData: (p: any) => fetchData(p) }));

import * as api from "services/wallet/core/api";
import { isRefusal } from "services/wallet/core/types";

/** What the last call sent to fetchData. */
const sent = () => fetchData.mock.calls.at(-1)?.[0];

beforeEach(() => {
  fetchData.mockReset();
  fetchData.mockResolvedValue({ success: true, httpStatus: 200, data: {} });
});

describe("how each wallet call reaches the core backend", () => {
  it("sends every call to the market service, quietly", async () => {
    await api.getBalance("USD");

    expect(sent().server, "the wallet call did not go to the core backend's service").toBe(
      "market",
    );
    expect(sent().quietRefusals, "a planned refusal would show a toast and reach Sentry").toBe(
      true,
    );
    expect(sent().noMessage, "a wallet answer would show the backend's text as a toast").toBe(
      true,
    );
  });

  it("asks for one currency's balance", async () => {
    await api.getBalance("USD");

    expect(sent().url).toBe("/customer/wallet?currency_code=USD");
    expect(sent().method).toBe("GET");
  });

  it("asks for a page of the statement with the page number as offset", async () => {
    await api.getStatement("USD", 2, 20);

    expect(sent().url, "the statement page was not sent as offset").toBe(
      "/customer/wallet/transactions?currency_code=USD&limit=20&offset=2",
    );
  });

  it("asks for the old wallet's history only when the shopper wants it", async () => {
    await api.getStatement("USD", 1, 20, true);
    expect(sent().url, "the old history was not asked for").toBe(
      "/customer/wallet/transactions?currency_code=USD&limit=20&offset=1&include_legacy=1",
    );

    await api.getStatement("USD", 1, 20);
    expect(sent().url, "the old history was asked for when it was off").not.toContain(
      "include_legacy",
    );
  });

  it("asks for a page of the cash-out history", async () => {
    await api.getCashOuts({ page: 2 });

    expect(sent().url, "the cash-out history page was not sent").toBe(
      "/customer/wallet/cash-out?page=2",
    );
  });

  it("asks for the ways to pay in one direction", async () => {
    await api.getMethods("cash_out", "USD");

    expect(sent().url, "the methods call lost its direction or currency").toBe(
      "/customer/wallet/methods?direction=cash_out&currency_code=USD",
    );
  });

  it("sends a top-up from RDB with its key", async () => {
    await api.createCashIn(
      { amount: "25", currency: "USD", payMode: "code" },
      "key-0001-aaaa",
    );

    expect(sent().url).toBe("/customer/wallet/cash-in");
    expect(sent().method).toBe("POST");
    expect(sent().body, "the top-up body is not what the backend expects").toEqual({
      channel: "rdb_from_account",
      currency_code: "USD",
      amount: "25",
      pay_mode: "code",
    });
    expect(sent().idempotencyKey, "the top-up went out without its idempotency key").toBe(
      "key-0001-aaaa",
    );
  });

  it("sends a cash-out to RDB with its step-up and key", async () => {
    await api.createRdbCashOut(
      { amount: "1", currency: "USD", stepUpId: "su-1" },
      "key-0002-bbbb",
    );

    expect(sent().url).toBe("/customer/wallet/cash-out/rdb-account");
    expect(sent().body, "the cash-out body is not what the backend expects").toEqual({
      currency_code: "USD",
      amount: "1",
      step_up_id: "su-1",
    });
    expect(sent().idempotencyKey, "the cash-out went out without its idempotency key").toBe(
      "key-0002-bbbb",
    );
  });

  it("starts a cash_out step-up with its payload, and a link_rdb one with none", async () => {
    const payload = {
      amount: "1",
      currency_code: "USD",
      channel: "rdb_to_account" as const,
      destination: "link-1",
    };
    await api.startStepUp("cash_out", payload);
    expect(sent().body, "the cash_out step-up lost its payload").toEqual({
      action: "cash_out",
      payload,
    });

    await api.startStepUp("link_rdb");
    expect(sent().body, "the link_rdb step-up carried a payload").toEqual({
      action: "link_rdb",
    });
  });

  it("puts a reference into the path safely", async () => {
    await api.cancelCashIn("CI/1");

    expect(sent().url, "the reference's slash was not escaped").toBe(
      "/customer/wallet/cash-in/CI%2F1/cancel",
    );
  });
});

describe("reading the backend's answer", () => {
  it("gives the data of a success", () => {
    const result = api.toResult({
      success: true,
      isSuccessful: true,
      httpStatus: 201,
      data: { reference: "CI-1" },
    });

    expect(result, "a 201 success was not read as data").toEqual({
      ok: true,
      status: 201,
      data: { reference: "CI-1" },
    });
  });

  it("gives the reason, the message and the extra keys of a refusal", () => {
    const result = api.toResult({
      success: false,
      isSuccessful: false,
      httpStatus: 403,
      message: "Available on 5 Dec",
      data: { reason: "cash_out_blocked", blocked_until: "2026-12-05T10:00:00Z", cause: "new_device" },
    });

    expect(result, "the refusal's parts were not read").toEqual({
      ok: false,
      status: 403,
      reason: "cash_out_blocked",
      message: "Available on 5 Dec",
      extra: { blocked_until: "2026-12-05T10:00:00Z", cause: "new_device" },
    });
  });

  it("reads a refusal with no data as a refusal with no reason", () => {
    const result = api.toResult({ success: false, httpStatus: 422, message: "bad", data: null });

    expect(result.ok, "a 422 with no data was read as a success").toBe(false);
    expect(isRefusal(result) && result.reason, "a reason was invented").toBeNull();
  });

  it("reads the empty answer of a cut call as a refusal with status 0", () => {
    const result = api.toResult({});

    expect(result.ok, "a call cut by a logout was read as a success").toBe(false);
    expect(result.status, "a cut call got a status").toBe(0);
  });
});
