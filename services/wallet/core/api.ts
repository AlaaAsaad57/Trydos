import { fetchData } from "utils/fetchData";
import type {
  CashIn,
  CashOut,
  CashOutPage,
  CashOutStepUpPayload,
  CodeSent,
  MethodDirection,
  PayMode,
  RdbLink,
  StepUp,
  StepUpAction,
  TrustedDevice,
  WalletBalance,
  WalletMethod,
  WalletProfile,
  WalletResult,
  WalletStatement,
} from "./types";

/**
 * Every call of the core backend's wallet (`/customer/wallet/…`), from the
 * browser. Each one goes through `fetchData` to `/api/proxy`, so the market
 * token is added on the server and a 401 renews the session as for any other
 * market call. A verified shopper is always served by the core backend.
 *
 * Every call answers a `WalletResult`: the data, or the refusal with its
 * `reason`. A planned refusal is a normal answer here, so it shows no toast
 * and sends no Sentry event (`quietRefusals`); the screen decides what to say.
 */

const BASE = "/customer/wallet";

/** The request's name in the error reports. */
const TITLE = { reqTitle: "Wallet", code: 55 };

type Method = "GET" | "POST" | "DELETE";

/** One `fetchData` answer as a `WalletResult`. Exported for the tests. */
export function toResult<T>(res: any): WalletResult<T> {
  const status = typeof res?.httpStatus === "number" ? res.httpStatus : 0;
  if (res?.success === true && res?.isSuccessful !== false) {
    return { ok: true, status, data: res.data as T };
  }
  const body =
    res?.data && typeof res.data === "object" && !Array.isArray(res.data)
      ? res.data
      : {};
  const { reason, ...extra } = body as Record<string, unknown>;
  return {
    ok: false,
    status,
    reason: typeof reason === "string" ? reason : null,
    message: typeof res?.message === "string" ? res.message : "",
    extra,
  };
}

async function call<T>(
  method: Method,
  path: string,
  body?: object,
  idempotencyKey?: string,
): Promise<WalletResult<T>> {
  const res = await fetchData({
    url: BASE + path,
    method,
    body: body ?? null,
    server: "market",
    reqTitle: TITLE,
    noMessage: true,
    quietRefusals: true,
    idempotencyKey,
  });
  return toResult<T>(res);
}

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") q.append(key, String(value));
  });
  const text = q.toString();
  return text ? `?${text}` : "";
};

/** A fresh key for one user action. Send the same key again to retry that action. */
export const newIdempotencyKey = () => crypto.randomUUID();

// ---------- Wallet and profile ----------

/** One currency's balance (all zeros when the shopper has no wallet in it yet). */
export const getBalance = (currency: string) =>
  call<WalletBalance>("GET", query({ currency_code: currency }));

/** Every currency the shopper has a wallet in. */
export const getBalances = () => call<WalletBalance[]>("GET", "");

/**
 * The statement, newest first. `page` starts at 1 (the backend's `offset`).
 * `legacy` adds the old wallet's history after the new lines.
 */
export const getStatement = (
  currency: string,
  page = 1,
  limit = 20,
  legacy = false,
) =>
  call<WalletStatement>(
    "GET",
    `/transactions${query({
      currency_code: currency,
      limit,
      offset: page,
      include_legacy: legacy ? 1 : undefined,
    })}`,
  );

export const getMethods = (direction: MethodDirection, currency: string) =>
  call<WalletMethod[]>(
    "GET",
    `/methods${query({ direction, currency_code: currency })}`,
  );

/** The first call gives the shopper a client number. */
export const getProfile = () => call<WalletProfile>("GET", "/profile");

/** The name exactly as on the ID. It locks at once. */
export const setLegalName = (legalName: string) =>
  call<WalletProfile>("POST", "/profile/legal-name", {
    legal_name: legalName,
  });

/** The full legal name (the eye). The server logs each reveal. */
export const revealLegalName = () =>
  call<{ legal_name: string; legal_name_status: string }>(
    "GET",
    "/profile/legal-name",
  );

// ---------- Trusted device and PIN ----------

/** Sends a code on WhatsApp for the device registration. */
export const startDeviceRegistration = () =>
  call<CodeSent>("POST", "/devices/register/start");

export const registerDevice = (body: {
  step_up_id: string;
  otp_code: string;
  device_id: string;
  public_key: string;
  platform: string;
  label: string;
}) => call<TrustedDevice>("POST", "/devices/register", body);

export const getDevices = () => call<TrustedDevice[]>("GET", "/devices");

/** `id` is the device's `id` (a UUID), not its `device_id`. */
export const removeDevice = (id: string) =>
  call<TrustedDevice>("DELETE", `/devices/${encodeURIComponent(id)}`);

export const setPin = (stepUpId: string, pin: string) =>
  call<{ pin_set: boolean }>("POST", "/pin", { step_up_id: stepUpId, pin });

export const changePin = (stepUpId: string, oldPin: string, newPin: string) =>
  call<{ pin_set: boolean }>("POST", "/pin/change", {
    step_up_id: stepUpId,
    old_pin: oldPin,
    new_pin: newPin,
  });

/** Sends a code on WhatsApp; the answer is a step-up to sign. */
export const startPinReset = () => call<StepUp>("POST", "/pin/reset/start");

export const resetPin = (body: {
  step_up_id: string;
  device_id: string;
  signature: string;
  otp_code: string;
  new_pin: string;
}) => call<{ pin_set: boolean }>("POST", "/pin/reset", body);

// ---------- Step-up ----------

/**
 * Starts a step-up for one exact action. `cash_out` needs its payload; the
 * other actions take none.
 */
export const startStepUp = (
  action: StepUpAction,
  payload?: CashOutStepUpPayload,
) =>
  call<StepUp>(
    "POST",
    "/step-up",
    payload ? { action, payload } : { action },
  );

export const verifyStepUp = (
  stepUpId: string,
  body: {
    device_id: string;
    signature: string;
    pin?: string;
    biometric?: boolean;
    otp_code?: string;
  },
) =>
  call<{ step_up_id: string; status: "verified"; expires_at: string }>(
    "POST",
    `/step-up/${encodeURIComponent(stepUpId)}/verify`,
    body,
  );

// ---------- Top-up from RDB (S2) ----------

export const createCashIn = (
  body: { amount: string; currency: string; payMode: PayMode },
  idempotencyKey: string,
) =>
  call<CashIn>(
    "POST",
    "/cash-in",
    {
      channel: "rdb_from_account",
      currency_code: body.currency,
      amount: body.amount,
      pay_mode: body.payMode,
    },
    idempotencyKey,
  );

export const getCashIn = (reference: string) =>
  call<CashIn>("GET", `/cash-in/${encodeURIComponent(reference)}`);

export const cancelCashIn = (reference: string) =>
  call<CashIn>("POST", `/cash-in/${encodeURIComponent(reference)}/cancel`);

// ---------- The RDB link ----------

export const createRdbLink = (stepUpId: string) =>
  call<RdbLink>("POST", "/rdb-link", { step_up_id: stepUpId });

/** 404 `not_found` when there is no pending or active link. */
export const getRdbLink = () => call<RdbLink>("GET", "/rdb-link");

export const removeRdbLink = () => call<RdbLink>("DELETE", "/rdb-link");

// ---------- Cash-out to the RDB account (S5) ----------

export const createRdbCashOut = (
  body: { amount: string; currency: string; stepUpId: string },
  idempotencyKey: string,
) =>
  call<CashOut>(
    "POST",
    "/cash-out/rdb-account",
    {
      currency_code: body.currency,
      amount: body.amount,
      step_up_id: body.stepUpId,
    },
    idempotencyKey,
  );

export const getCashOut = (reference: string) =>
  call<CashOut>("GET", `/cash-out/${encodeURIComponent(reference)}`);

export const getCashOuts = (
  params: { status?: string; channel?: string; page?: number } = {},
) => call<CashOutPage>("GET", `/cash-out${query(params)}`);

export const cancelCashOut = (reference: string) =>
  call<CashOut>("POST", `/cash-out/${encodeURIComponent(reference)}/cancel`);
