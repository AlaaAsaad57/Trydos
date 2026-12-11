// The real wallet's values for the design screens (components/DemoApp1/walletView.ts).
// The design decides which fields a screen has; a field the core backend does
// not send stays empty, never hidden and never guessed.
import { describe, expect, it } from "vitest";
import {
  bankRowsView,
  receiptFromCashIn,
  receiptFromCashOut,
  receiptFromLine,
} from "components/DemoApp1/walletView";
import type {
  CashOut,
  RdbLink,
  WalletEntry,
  WalletProfile,
} from "services/wallet/core/types";

/** The page's words: the key itself, as English shows it. */
const t = (key: string) => key;

const PROFILE = {
  client_number: "1000708",
  client_number_display: "100-0708",
  legal_name_masked: "Al** As***",
  legal_name_status: "self_declared",
  legal_name_script: "latin",
  legal_name_locked: true,
  phone_masked: "+963 9** *** 512",
} as WalletProfile;

const LINE: WalletEntry = {
  id: 9,
  seq: 9,
  legacy: false,
  currency_code: "USD",
  direction: "credit",
  entry_type: "cash_in",
  amount: "25.00000000",
  balance_before: null,
  balance_after: null,
  order_id: null,
  return_request_id: null,
  clearing_at: null,
  created_at: "2026-12-10T14:55:00Z",
};

const PAID: CashOut = {
  reference: "CO-24A8C2",
  channel: "rdb_to_account",
  status: "paid",
  currency_code: "USD",
  amount: "2.00000000",
  fee: "0.50000000",
  receipt_number: "RDB-7781204",
  refusal_code: null,
  expires_at: null,
  paid_at: "2026-12-09T10:20:00Z",
  created_at: "2026-12-09T10:19:00Z",
};

const LINK = { link_id: "lnk-1", status: "active", masked_name: "AL** AS***" } as RdbLink;

describe("bankRowsView", () => {
  it("leaves the rdb client ID empty and shows the masked phone and name", () => {
    const rows = bankRowsView(PROFILE);
    expect(rows.clientId, "the backend sends no rdb client ID, so the row stays empty").toBe("");
    expect(rows.phone, "the phone row shows the backend's masked phone").toBe("+963 9** *** 512");
    expect(rows.name, "the name row shows the backend's masked legal name").toBe("Al** As***");
  });

  it("gives empty rows before the profile loads", () => {
    const rows = bankRowsView(null);
    expect(rows.clientId, "no profile yet: the client ID is empty").toBe("");
    expect(rows.phone, "no profile yet: the phone is empty").toBe("");
    expect(rows.name, "no profile yet: the name is empty").toBe("");
  });
});

describe("receiptFromLine", () => {
  it("fills only what a statement line carries", () => {
    const r = receiptFromLine(LINE, t, "en");
    expect(r.type, "a credit cash-in line reads receive | Cash In").toBe("receive | Cash In");
    expect(r.amount, "the amount is the line's, formatted").toBe("25.00");
    expect(r.code, "the currency is the line's").toBe("USD");
    expect(r.date, `the date reads as the design writes it, got "${r.date}"`).toMatch(
      /^10\.december \| \d\d:\d\d$/,
    );
    expect(r.number, "a line has no receipt number: empty").toBe("");
    expect(r.reference, "a line has no reference: empty").toBe("");
    expect(r.status, "a line has no status: empty").toBe("");
    expect(r.sender, "a line has no sender: empty").toBe("");
    expect(r.receiver, "a line has no receiver: empty").toBe("");
  });

  it("says send for a debit line", () => {
    const r = receiptFromLine(
      { ...LINE, direction: "debit", entry_type: "order_payment", amount: "-40.00000000" },
      t,
      "en",
    );
    expect(r.type, `a debit line starts with send, got "${r.type}"`).toBe(
      "send | Order Invoice Payment",
    );
    expect(r.amount, "the amount drops its minus sign: the type says send").toBe("40.00");
  });
});

describe("receiptFromCashOut", () => {
  it("shows the paid cash-out", () => {
    const r = receiptFromCashOut(PAID, LINK, t, "en");
    expect(r.number, "the number is rdb's receipt number").toBe("RDB-7781204");
    expect(r.reference, "the reference is the cash-out's").toBe("CO-24A8C2");
    expect(r.status, "a paid cash-out reads succeeded, the design's word").toBe("succeeded");
    expect(r.type, "a cash-out reads send | Cash Out").toBe("send | Cash Out");
    expect(r.receiver, "the receiver is the linked rdb account").toBe("AL** AS***");
    expect(r.sender, "the cash-out has no sender field: empty").toBe("");
    expect(r.amount, "the amount is the cash-out's").toBe("2.00");
  });

  it("leaves the receiver empty with no link", () => {
    const r = receiptFromCashOut(PAID, null, t, "en");
    expect(r.receiver, "no link: the receiver is empty").toBe("");
  });
});

describe("receiptFromCashIn", () => {
  const CREDITED = {
    reference: "CI-55F02A",
    status: "credited",
    channel: "rdb_from_account",
    pay_mode: "code",
    currency_code: "USD",
    amount: "5.00000000",
    fee: "0.50000000",
    net: "4.50000000",
    client_payload: null,
    expires_at: "2026-12-10T14:30:00Z",
    paid_at: "2026-12-10T14:20:00Z",
    clearing_at: null,
    late_payment: false,
    failure_reason: null,
  } as any;

  it("fills the receipt of a top-up that was added: what reached the wallet, its reference, succeeded", () => {
    const r = receiptFromCashIn(CREDITED, t, "en");
    expect(r.amount, "the receipt shows the paid amount, not what reached the wallet after the fee").toBe("4.50");
    expect(r.code, "the currency is missing").toBe("USD");
    expect(r.reference, "the top-up's reference is missing").toBe("CI-55F02A");
    expect(r.type, "the type is not receive | Cash Deposit").toBe("receive | Cash Deposit");
    expect(r.status, "an added top-up does not read succeeded").toBe("succeeded");
    expect(r.date, "the date is not the time it was paid").toMatch(/^10\.december \| \d\d:\d\d$/);
  });

  it("leaves empty what a top-up does not carry: the number, the sender and the receiver", () => {
    const r = receiptFromCashIn(CREDITED, t, "en");
    expect(r.number, "a top-up has no receipt number, so the number must stay empty").toBe("");
    expect(r.sender, "the backend sends no sender, so it must stay empty").toBe("");
    expect(r.receiver, "the backend sends no receiver, so it must stay empty").toBe("");
  });
});
