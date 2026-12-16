import type { DemoKey } from "./demoKeys";
import type { XdIconName } from "./xdIcons";

/**
 * What the wallet screens show. Nothing here talks to a backend: the values
 * are the ones the XD file draws (`Home Page – 11`, `– 17`, `– 21`, `– 19`).
 *
 * The notes, dates and names are data, written the way the file shows them.
 * The titles and the statuses are the app's own words, so they are keys.
 */

/**
 * The design draws USD and SYP. The real wallet shows every currency the core
 * backend returns, so any other code (in small letters) is a currency too.
 */
export type WalletCurrency = "usd" | "syp" | (string & {});

export type WalletBalance = {
  currency: WalletCurrency;
  /**
   * The real wallet only, for a currency the design has no card for: its sign
   * ("€"), drawn as text in place of `icon` and `mark`.
   */
  symbol?: string;
  /**
   * The real wallet only, for a currency the design has no card for: the
   * words already in the page's language, in place of `name`, `total`, `list`.
   */
  text?: { name: string; total: string; list: string };
  icon: XdIconName;
  /** The currency's mark beside a sheet's title, 20 px. */
  mark: XdIconName;
  name: DemoKey;
  /** The line above the cards and the list title while this card is grown. */
  total: DemoKey;
  list: DemoKey;
  amount: string;
  code: string;
  /**
   * The real wallet only: our team froze this currency. The money stays and
   * new money can come in, but the shopper cannot pay or cash out.
   */
  frozen?: boolean;
};

export const WALLET_BALANCES: WalletBalance[] = [
  {
    currency: "usd",
    icon: "dollarWhite",
    mark: "dollarDark",
    name: "Amerikan dollars",
    total: "your total USD balance",
    list: "All USD Transactions",
    amount: "1000",
    code: "USD",
  },
  {
    currency: "syp",
    icon: "flagSy",
    mark: "flagSy",
    name: "syrian pounds",
    total: "your total SYP balance",
    list: "All SYP Transactions",
    amount: "1000",
    code: "SYP",
  },
];

export type WalletEntry = {
  id: string;
  icon: XdIconName;
  /** Money in (down, dark) or money out (up, orange). */
  arrow: "arrowDown" | "arrowUp";
  title: DemoKey;
  date: string;
  note: string;
  amount: string;
  unit: string;
  /** The first row of the file: a 0.5 px line round it and a Bold amount. */
  latest?: boolean;
  /** The entry has a receipt (`Home Page – 18`); a tap on it opens it. */
  receipt?: boolean;
  /** Grey title, note and amount (a blocked or a waiting entry). */
  muted?: boolean;
  status?: DemoKey;
  /** A waiting entry: the time and the day it is due. */
  due?: { time: string; day: string; month: string };
  /** The design x where the status starts. It ends at 406. */
  statusX: number;
};

export const WALLET_ENTRIES: WalletEntry[] = [
  {
    id: "deposit",
    icon: "txDeposit",
    arrow: "arrowDown",
    title: "Cash Deposit",
    date: "03.march",
    note: "Jamilya Center Office 20019rf",
    amount: "1000",
    unit: "$",
    latest: true,
    receipt: true,
    status: "Success",
    statusX: 366,
  },
  {
    id: "withdrawal",
    icon: "txWithdrawal",
    arrow: "arrowUp",
    title: "Cash Withdrawal",
    date: "03.march",
    note: "Jamilya Center Office 20019rf",
    amount: "10",
    unit: "$",
    status: "Success",
    statusX: 366,
  },
  {
    id: "order",
    icon: "txOrder",
    arrow: "arrowUp",
    title: "Order Invoice Payment",
    date: "03.march",
    note: "TR200 Order",
    amount: "-1010",
    unit: "SYP",
    muted: true,
    status: "Blocked",
    statusX: 366,
  },
  {
    id: "refund",
    icon: "txRefund",
    arrow: "arrowDown",
    title: "Refund Order",
    date: "03.march",
    note: "TR200 Order Refund",
    amount: "410",
    unit: "$",
    statusX: 366,
  },
  {
    id: "request",
    icon: "txRequest",
    arrow: "arrowDown",
    title: "Cash in request",
    date: "03.march",
    note: "Via Crypto TRC 20",
    amount: "100",
    unit: "$",
    muted: true,
    status: "Waiting Due in",
    due: { time: "13:59", day: "3", month: "March 2026" },
    statusX: 231,
  },
];

/**
 * `Home Page – 11` lists the first four entries, `– 17` (dollars) all five.
 * The file has no board for the pound balance; it lists the entries in pounds.
 */
export const entriesFor = (currency: WalletCurrency | null) =>
  currency === null
    ? WALLET_ENTRIES.slice(0, 4)
    : currency === "usd"
      ? WALLET_ENTRIES
      : WALLET_ENTRIES.filter((entry) => entry.unit === "SYP");

/** Who the cash-out form sends to, as `Home Page – 19` fills it. */
export const WALLET_RECIPIENT = {
  phone: "90 552 800 2000",
  name: "Mohamad Katmawi",
} as const;

/**
 * The client's own bank account, as the "To My rdb" tab fills it
 * (`Home Page – 35`, `– 36`). The file spells the currency "American" here.
 */
export const WALLET_BANK_ACCOUNT: {
  id: string;
  currency: Record<WalletCurrency, DemoKey>;
} = {
  id: "100-708",
  currency: { usd: "American dollars", syp: "syrian pounds" },
};

/**
 * A withdrawal request, as `Home Page – 101`, `– 28` and `– 24` fill it: the
 * number the code goes to, with its middle hidden, and what the request says.
 */
export const WALLET_REQUEST = {
  codeSentTo: "+90 5x2 8xx xx00",
  reference: "101213",
  date: "03.march | 14:55",
} as const;

/** The other ways to cash out on `Home Page – 21`, left to right. */
export const WALLET_PROVIDERS: {
  id: string;
  name: DemoKey;
  picture: string;
  /** The gap before the tile: the file has 8 then 7. */
  gap: number;
}[] = [
  { id: "sham", name: "Sham Cash", picture: "payShamCash", gap: 0 },
  { id: "syriatel", name: "Syriatel Cash", picture: "paySyriatelCash", gap: 8 },
  { id: "irsal", name: "Irsal", picture: "payIrsal", gap: 7 },
];

/**
 * The client's own Trydos account, as the cash-in sheet shows it
 * (`Home Page – 26`, `– 33`). The file uses the account number of the
 * "To My rdb" tab here, not the client ID of Wallet Info.
 */
export const WALLET_CASH_IN = {
  clientId: "100-708",
  phone: "+90 552 800 2000",
} as const;

/**
 * Cash in with crypto (`Home Page – 33`, `– 34`, `– 37`). The network is a
 * name and not a sentence, so it is the same in every language; the file
 * draws `coin` and `standard` Medium and `chain` Regular.
 */
export const WALLET_CRYPTO = {
  coin: "USDT",
  chain: "Tron",
  standard: "TRC 20",
  /** The other tab. The file draws no board for it. */
  other: "ETH",
  /** The file charges 110 USDT to top the balance up by 100 USD. */
  fee: 0.1,
  /** The code is good for 30 minutes; the file shows "29:59". */
  seconds: 30 * 60 - 1,
  expiry: { date: "27/08/2024", time: "13:30" },
} as const;

/** The crypto wallets of `Home Page – 37`, 30 px, 30 px apart from x 140. */
export const WALLET_CRYPTO_APPS: {
  id: string;
  /** A picture in public/assets/demo/xd, or a cut icon. */
  picture?: string;
  icon?: XdIconName;
  name: string;
}[] = [
  { id: "trust", picture: "walletTrust.jpg", name: "Trust Wallet" },
  { id: "metamask", picture: "walletMetaMask.png", name: "MetaMask" },
  { id: "binance", icon: "binance", name: "Binance" },
];

/**
 * The ways to cash in on `Home Page – 22`, left to right, 8 px apart. The
 * row is wider than the screen and slides sideways, as the file's scroll
 * group does. The cards tile is not open yet ("Soon Available").
 */
export const WALLET_CASH_IN_WAYS: {
  id: string;
  /** A cut icon on a white box, or a photo (`WALLET_PROVIDERS`). */
  icon?: XdIconName;
  picture?: string;
  /** The words for a screen reader. Brand names stay as they are. */
  name: DemoKey | "Visa | Mastercard";
  soon?: boolean;
}[] = [
  { id: "cards", icon: "payCards", name: "Visa | Mastercard", soon: true },
  { id: "crypto", icon: "payCrypto", name: "Via crypto" },
  { id: "sham", picture: "payShamCash", name: "Sham Cash" },
  { id: "syriatel", picture: "paySyriatelCash", name: "Syriatel Cash" },
  { id: "irsal", picture: "payIrsal", name: "Irsal" },
];

/**
 * The brand on the cash-out sheet, a name and not a sentence, so it is the
 * same in every language. The file writes "rdb" in small letters, and draws
 * `start` and `bank` Bold.
 */
export const WALLET_BRAND = {
  start: "try",
  rest: "dos | ",
  bank: "rdb",
} as const;

/** The receipt of the cash deposit, as `Home Page – 18` fills it. */
export const WALLET_RECEIPT = {
  number: "200192",
  date: "03.march | 14:55",
  reference: "TSCR10012",
  amount: "100,000",
  code: "USD",
  sender: "Trydos Jamilya Center Office",
  receiver: "+963988222592",
} as const;
