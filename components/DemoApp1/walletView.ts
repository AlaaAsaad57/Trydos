import { formatAmount } from "services/wallet/core/money";
import type {
  CashIn,
  CashOut,
  RdbLink,
  WalletEntry as ApiEntry,
  WalletProfile,
} from "services/wallet/core/types";
import type { DemoKey } from "../DemoApp/demoKeys";
import type { XdIconName } from "../DemoApp/xdIcons";

/**
 * The real wallet's values for the design screens (the XD boards). The board
 * decides which fields a screen has. A field the core backend does not send is
 * an empty string here: the screen keeps the field and shows it empty, never
 * hides it and never fills it with a guess.
 *
 * Only the real wallet reads this file; /demo keeps the design's own values
 * (DemoApp/demoWallet.ts).
 */

type T = (key: DemoKey) => string;

/** The picture and the title of each kind of statement line. */
const LINE_LOOK: Record<string, { icon: XdIconName; title: DemoKey }> = {
  order_payment: { icon: "txOrder", title: "Order Invoice Payment" },
  order_partial_payment: { icon: "txOrder", title: "Order Invoice Payment" },
  refund_order_cancelled: { icon: "txRefund", title: "Refund Order" },
  refund_item_cancelled: { icon: "txRefund", title: "Refund Order" },
  refund_return: { icon: "txRefund", title: "Refund Order" },
  order_adjustment_debit: { icon: "txOrder", title: "Adjustment" },
  order_adjustment_credit: { icon: "txOrder", title: "Adjustment" },
  adjustment_credit: { icon: "txRequest", title: "Adjustment" },
  adjustment_debit: { icon: "txRequest", title: "Adjustment" },
  cash_in: { icon: "txDeposit", title: "Cash In" },
  cash_in_fee: { icon: "txDeposit", title: "Cash In Fee" },
  cash_out: { icon: "txWithdrawal", title: "Cash Out" },
  cash_out_fee: { icon: "txWithdrawal", title: "Cash Out Fee" },
  opening_balance: { icon: "txRequest", title: "Opening Balance" },
  reversal: { icon: "txRefund", title: "Reversal" },
};

const OTHER_LINE = { icon: "txRequest" as XdIconName, title: "Adjustment" as DemoKey };

/** The picture and the title of a statement line, by its `entry_type`. */
export const lineLook = (entryType: string) => LINE_LOOK[entryType] ?? OTHER_LINE;

/** "03.march", as the design writes a line's date, in the page's language. */
export const lineDate = (iso: string, language: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const month = new Intl.DateTimeFormat(language, { month: "long" })
    .format(date)
    .toLowerCase();
  return `${String(date.getDate()).padStart(2, "0")}.${month}`;
};

/** "03.march | 14:55", as the receipt (`Home Page – 18`) writes its date. */
const receiptDate = (iso: string | null, language: string) => {
  if (!iso) return "";
  const day = lineDate(iso, language);
  if (!day) return "";
  const time = new Date(iso).toLocaleTimeString(language, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${day} | ${time}`;
};

const plain = (amount: string) => formatAmount(String(amount).replace(/^-/, ""));

/** The rows of "From My rdb" (`– 32`) and "To My rdb" (`– 35`, `– 36`). */
export type BankRowsView = { clientId: string; phone: string; name: string };

export function bankRowsView(profile: WalletProfile | null): BankRowsView {
  return {
    // The core backend sends no rdb client ID.
    clientId: "",
    phone: profile?.phone_masked ?? "",
    name: profile?.legal_name_masked ?? "",
  };
}

/** The fields of the receipt (`Home Page – 18`). `receiver` is the whole line. */
export type ReceiptView = {
  number: string;
  date: string;
  reference: string;
  amount: string;
  code: string;
  type: string;
  status: string;
  sender: string;
  receiver: string;
};

/** A statement line's receipt: the line has no number, reference, status, sender or receiver. */
export function receiptFromLine(line: ApiEntry, t: T, language: string): ReceiptView {
  const way: DemoKey = line.direction === "credit" ? "receive" : "send";
  return {
    number: "",
    date: receiptDate(line.created_at, language),
    reference: "",
    amount: plain(line.amount),
    code: line.currency_code,
    type: `${t(way)} | ${t(lineLook(line.entry_type).title)}`,
    status: "",
    sender: "",
    receiver: "",
  };
}

/** A paid cash-out to the linked rdb account, on the receipt. */
export function receiptFromCashOut(
  cashOut: CashOut,
  link: RdbLink | null,
  t: T,
  language: string,
): ReceiptView {
  return {
    number: cashOut.receipt_number ?? "",
    date: receiptDate(cashOut.paid_at ?? cashOut.created_at, language),
    reference: cashOut.reference,
    amount: plain(cashOut.amount),
    code: cashOut.currency_code,
    type: `${t("send")} | ${t("Cash Out")}`,
    status: cashOut.status === "paid" ? t("succeeded") : "",
    sender: "",
    receiver: link?.masked_name ?? "",
  };
}

/**
 * A top-up from rdb that was added, on the receipt: what reached the wallet
 * (`net`, after the fee), its reference, "succeeded". A top-up carries no
 * receipt number, sender or receiver, so they stay empty.
 */
export function receiptFromCashIn(cashIn: CashIn, t: T, language: string): ReceiptView {
  return {
    number: "",
    date: receiptDate(cashIn.paid_at, language),
    reference: cashIn.reference,
    amount: plain(cashIn.net),
    code: cashIn.currency_code,
    type: `${t("receive")} | ${t("Cash Deposit")}`,
    status: cashIn.status === "credited" ? t("succeeded") : "",
    sender: "",
    receiver: "",
  };
}
