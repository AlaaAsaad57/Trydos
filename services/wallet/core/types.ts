/**
 * The wallet of the core backend (`/customer/wallet/…`): the shapes it answers
 * with. Every field name is the backend's own. See
 * trydos-wallet-app-integration.md for the contract.
 *
 * Money is always a string ("25.00000000"), never a number, so no amount
 * loses a digit on the way.
 */

/** One answer: the data, or the backend's planned refusal. */
export type WalletResult<T> = WalletOk<T> | WalletRefusal;

export type WalletOk<T> = { ok: true; status: number; data: T };

/**
 * True for a refusal. Use it to reach `reason`: with `strictNullChecks` off,
 * `!result.ok` does not narrow the type.
 */
export const isRefusal = (
  result: WalletResult<unknown>,
): result is WalletRefusal => !result.ok;

export type WalletRefusal = {
  ok: false;
  /** The HTTP status. 0 when no answer came (a logout cut the call). */
  status: number;
  /** The machine code (`data.reason`), or null when the backend gave none. */
  reason: string | null;
  /** The backend's text, already in the page's language. */
  message: string;
  /** The keys next to `reason`: `limit`, `cause`, `blocked_until`, … */
  extra: Record<string, unknown>;
};

export type WalletStatus = "active" | "frozen" | "closed";

export type WalletBalance = {
  currency_code: string;
  balance: string;
  held: string;
  uncleared: string;
  available_for_spend: string;
  available_for_cash_out: string;
  status: WalletStatus;
  client_number: string | null;
  client_number_display: string | null;
  legal_name_masked: string | null;
  legal_name_status: LegalNameStatus | null;
};

export type WalletEntryType =
  | "order_payment"
  | "order_partial_payment"
  | "refund_order_cancelled"
  | "refund_item_cancelled"
  | "refund_return"
  | "order_adjustment_debit"
  | "order_adjustment_credit"
  | "adjustment_credit"
  | "adjustment_debit"
  | "cash_in"
  | "cash_in_fee"
  | "cash_out"
  | "cash_out_fee"
  | "opening_balance"
  | "reversal";

export type WalletEntry = {
  id: string | number;
  seq: number | null;
  legacy: boolean;
  currency_code: string;
  direction: "credit" | "debit";
  entry_type: WalletEntryType | string;
  amount: string;
  balance_before: string | null;
  balance_after: string | null;
  order_id: string | number | null;
  return_request_id: string | number | null;
  clearing_at: string | null;
  created_at: string;
};

export type WalletStatement = {
  currency_code: string;
  limit: number;
  offset: number;
  total: number;
  legacy_before: unknown;
  transactions: WalletEntry[];
};

export type MethodDirection = "cash_in" | "cash_out";

export type WalletChannel = {
  code: string;
  tab_code: string | null;
  action_code: string | null;
  usable: boolean;
  currencies: string[];
  min: string | null;
  max: string | null;
  whole_units_only: boolean;
  fee_type: "none" | "fixed" | "percent";
  fee: string | null;
};

export type WalletMethod = {
  code: string;
  name: string;
  description: string | null;
  tagline: string | null;
  info_text: string | null;
  badge: string | null;
  more_info_url: string | null;
  brand_display: unknown;
  is_recommended: boolean;
  status: string;
  icon: string | null;
  channels: WalletChannel[];
};

export type LegalNameStatus =
  | "none"
  | "self_declared"
  | "counter_verified"
  | "admin_verified";

export type WalletProfile = {
  client_number: string | null;
  client_number_display: string | null;
  legal_name_masked: string | null;
  legal_name_status: LegalNameStatus;
  legal_name_script: "arabic" | "latin" | null;
  legal_name_locked: boolean;
  phone_masked: string | null;
};

export type TrustedDevice = {
  id: string;
  device_id: string;
  platform: string;
  label: string | null;
  status: "active" | "revoked" | string;
  registered_at: string;
  cooling_until: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
};

/** A code sent on WhatsApp: device registration and PIN reset start with one. */
export type CodeSent = { step_up_id: string; expires_at: string };

export type StepUpAction = "cash_out" | "link_rdb" | "set_pin" | "change_pin";

/** The proof a step-up asks for. */
export type StepUpProof = "device" | "biometric_or_pin" | "otp";

export type StepUp = {
  step_up_id: string;
  challenge: string;
  payload_hash: string;
  requires: StepUpProof[];
  expires_at: string;
};

/** The one action a `cash_out` step-up approves. */
export type CashOutStepUpPayload = {
  amount: string;
  currency_code: string;
  channel: "rdb_to_account";
  /** The link's `link_id`. */
  destination: string;
};

export type CashInStatus =
  | "awaiting_payment"
  | "credited"
  | "expired"
  | "cancelled"
  | "failed"
  | "reversed";

export type PayMode = "code" | "linked";

export type CashIn = {
  reference: string;
  status: CashInStatus;
  channel: string;
  pay_mode: PayMode;
  currency_code: string;
  amount: string;
  fee: string;
  net: string;
  client_payload: {
    request_code: string;
    short_code: string;
    qr_payload: string;
    deep_link: string;
  } | null;
  expires_at: string;
  paid_at: string | null;
  clearing_at: string | null;
  late_payment: boolean;
  failure_reason: string | null;
};

export type RdbLinkStatus = "pending" | "active";

export type RdbLink = {
  link_id: string;
  status: RdbLinkStatus;
  link_code: string | null;
  deep_link: string | null;
  qr_payload: string | null;
  /** The same approval on the RDB website. Null until RDB turns that page on. */
  web_url: string | null;
  expires_at: string | null;
  masked_name: string | null;
  kyc_verified: boolean | null;
  phone_match: boolean | null;
  approved_at: string | null;
  first_payout_allowed_at: string | null;
  revoked_at: string | null;
};

export type CashOutStatus =
  | "pending_approval"
  | "submitting"
  | "outcome_unknown"
  | "paid"
  | "rejected"
  | "expired"
  | "cancelled"
  | "not_created";

export type CashOut = {
  reference: string;
  channel: string;
  status: CashOutStatus | string;
  currency_code: string;
  amount: string;
  fee: string;
  receipt_number: string | null;
  refusal_code: string | null;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type CashOutPage = {
  items: CashOut[];
  total: number;
  page: number;
  limit: number;
};
