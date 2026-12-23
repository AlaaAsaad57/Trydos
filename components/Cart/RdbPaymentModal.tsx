"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAppStore } from "store";
import { translateFunction } from "utils/functions";
import XdIcon from "components/DemoApp/XdIcon";
import { C, SHEET, lineBox } from "components/DemoApp1/demo1Layout";
import { MainAnswer } from "components/DemoApp1/screens/AskSheet";
import { Sheet, Stroke } from "components/DemoApp1/ui";
import CustomQRCode from "components/Login/Enhanced/ui/CustomQRCode";
import {
  showErrorNotification,
  showSuccessNotification,
} from "@/store/notifications/reducer";
import { fetchData } from "utils/fetchData";
import { REQUESTS_DATA } from "utils/Requests";
import { ORDER_EVENTS, trackOrder } from "utils/orderFunnel";
import {
  StartRdbPayment,
  GetRdbRequest,
  CancelRdbRequest,
  type RdbPaymentRequest,
} from "services/rdbPayment";

/** How often the screen asks the core backend whether the payment landed.
 *  The backend asks for 3 to 5 seconds (design doc §4). */
const POLL_INTERVAL_MS = 4000;

/** When a request takes longer than this, consider the connection offline. */
const SLOW_REQUEST_THRESHOLD_MS = 3000;

/** Maximum time to wait for a poll before treating it as timed out and retrying. */
const HANG_TIMEOUT_MS = 4500;

/** True on a phone or tablet browser, where an `rdb://` link can actually open
 *  the RDB app. On a desktop browser the link does nothing, so the button is
 *  not drawn there. The QR is always drawn and is the fallback. */
const isMobileBrowser = () =>
  typeof navigator !== "undefined" &&
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** mm:ss from a number of seconds. */
const formatLeft = (seconds: number) => {
  const safe = Math.max(0, seconds);
  const mm = String(Math.floor(safe / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

/**
 * The RDB payment screen.
 *
 * The browser never talks to RDB. It asks the Trydos core backend to create a
 * payment request, shows the QR payload and the short code, then polls one
 * core-backend endpoint until the request reaches an end state.
 *
 * `reference` reopens a request that already exists — that is how the cart lock
 * sheet sends the shopper back to a payment they left.
 */
export default function RdbPaymentModal({
  reference = null,
  onSuccess,
  onClose,
}: {
  reference?: string | null;
  onSuccess: () => void;
  onClose: () => void;
}) {
  const {
    addressLists,
    cart,
    setOrderData,
    setRdbLock,
    setRdbPaymentScreenOpen,
  } = useAppStore();
  const [request, setRequest] = useState<RdbPaymentRequest | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" && typeof navigator.onLine === "boolean"
      ? navigator.onLine
      : true,
  );

  const stoppedRef = useRef(false);
  const startedRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hangTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef<string | null>(reference);
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  /** Load the orders the payment created. The poll answer carries `order_ids`,
   *  but the success screen needs the order rows and their group id, and the
   *  cart-to-order lookup returns both. */
  const loadOrders = async (receiptNumber?: string | null) => {
    const cartGroupId = cart?.[0]?.cart_group_id;
    if (!cartGroupId) return;
    const response: any = await fetchData({
      url: `/customer/order/getOrdersByCartGroupID?cart_group_id=${cartGroupId}`,
      method: "GET",
      server: "market",
      reqTitle: REQUESTS_DATA.GETORDERSBYCARTGROUPID,
      noMessage: true,
    });
    if (response?.success && response?.data?.length > 0) {
      setOrderData({
        data: response.data,
        success: true,
        ...(receiptNumber ? { receipt_number: receiptNumber } : {}),
      });
    }
  };

  /** Handle an end state: stop polling, release the lock, and either move on to
   *  the orders or leave the reason on the screen. */
  const settle = async (req: RdbPaymentRequest) => {
    if (stoppedRef.current) return;
    stoppedRef.current = true;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    if (hangTimerRef.current) clearTimeout(hangTimerRef.current);
    setRequest(req);
    setRdbLock(null);

    if (req.status === "paid") {
      trackOrder(ORDER_EVENTS.RDB_PAYMENT_PAID, {
        reference: req.request_reference,
      });
      if (req.receipt_number) {
        setOrderData({ receipt_number: req.receipt_number });
      }
      await loadOrders(req.receipt_number);
      onSuccess();
      onClose();
      return;
    }

    trackOrder(
      req.status === "expired"
        ? ORDER_EVENTS.RDB_PAYMENT_EXPIRED
        : ORDER_EVENTS.RDB_PAYMENT_ENDED,
      {
        reference: req.request_reference,
        status: req.status,
        failure_reason: req.failure_reason ?? "",
      },
    );
  };

  const schedulePoll = (ref: string) => {
    if (stoppedRef.current) return;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    pollTimerRef.current = setTimeout(() => {
      void pollOnce(ref);
    }, POLL_INTERVAL_MS);
  };

  const pollOnce = async (ref: string) => {
    if (stoppedRef.current) return;
    if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    if (hangTimerRef.current) clearTimeout(hangTimerRef.current);

    slowTimerRef.current = setTimeout(() => {
      // If the request takes longer than expected, consider user offline
      setIsOnline(false);
    }, SLOW_REQUEST_THRESHOLD_MS);

    try {
      const next = await Promise.race([
        GetRdbRequest(ref),
        new Promise<null>((resolve) => {
          hangTimerRef.current = setTimeout(() => resolve(null), HANG_TIMEOUT_MS);
        }),
      ]);

      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      if (hangTimerRef.current) {
        clearTimeout(hangTimerRef.current);
        hangTimerRef.current = null;
      }
      if (stoppedRef.current) return;

      // When the call fails (returns null), consider user is offline
      if (!next) {
        setIsOnline(false);
        schedulePoll(ref);
        return;
      }

      // When the call succeeds, consider user is online
      setIsOnline(true);
      setRequest(next);
      if (next.status === "awaiting_payment") {
        if (
          next.expires_at &&
          Math.floor((new Date(next.expires_at).getTime() - Date.now()) / 1000) <= 0
        ) {
          void settle({ ...next, status: "expired" });
          return;
        }
        schedulePoll(ref);
        return;
      }
      void settle(next);
    } catch {
      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      if (hangTimerRef.current) {
        clearTimeout(hangTimerRef.current);
        hangTimerRef.current = null;
      }
      setIsOnline(false);
      if (!stoppedRef.current) {
        schedulePoll(ref);
      }
    }
  };

  const adopt = (req: RdbPaymentRequest) => {
    activeRef.current = req.request_reference;
    setRequest(req);
    if (req.status === "awaiting_payment") {
      setRdbLock({
        reference: req.request_reference,
        expires_at: req.expires_at,
      });
      schedulePoll(req.request_reference);
      return;
    }
    void settle(req);
  };

  // Listen to network online and offline events so the payment widget disables
  // when offline, and immediately polls the status when internet returns.
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const currentRef = activeRef.current;
      if (currentRef && !stoppedRef.current) {
        if (pollTimerRef.current) {
          clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        void pollOnce(currentRef);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Rule 1 of the ownership fix (see the design doc): exactly one payment
  // screen may be on screen at a time. This flag tells `RdbPaymentLockedSheet`
  // — wherever it is mounted — to stay out of the way while this screen is
  // up, whether this screen was opened directly from checkout or by the sheet
  // itself for "Continue payment".
  useEffect(() => {
    setRdbPaymentScreenOpen(true);
    return () => setRdbPaymentScreenOpen(false);
  }, [setRdbPaymentScreenOpen]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const begin = async () => {
      if (reference) {
        const existing = await GetRdbRequest(reference);
        setStarting(false);
        if (!existing) {
          setStartError(translateFunction("Could not start the payment. Please try again"));
          return;
        }
        adopt(existing);
        return;
      }

      const addressId = addressLists?.find((a: any) => a.is_default === 1)?.id;
      const result = await StartRdbPayment({ addressId });
      setStarting(false);

      if (result.kind === "created") {
        trackOrder(ORDER_EVENTS.RDB_REQUEST_CREATED, {
          reference: result.request.request_reference,
        });
        adopt(result.request);
        return;
      }

      if (result.kind === "already_pending") {
        const existing = await GetRdbRequest(result.reference);
        if (existing) {
          adopt(existing);
          return;
        }
      }

      trackOrder(ORDER_EVENTS.RDB_REQUEST_START_FAILED, {
        http_status: result.kind === "refused" ? result.httpStatus : 409,
      });
      // A 409 without a pending reference is not one of the documented cases
      // (design doc §3.3) — show the generic, translated message rather than
      // whatever raw sentence the core backend sent for a case the screen was
      // never told to expect. Every other refusal keeps the backend's own
      // reason, which is a real, useful explanation (e.g. "Cart is not
      // available").
      const backendReason =
        result.kind === "refused" && result.httpStatus !== 409
          ? result.message
          : "";
      setStartError(
        backendReason ||
          translateFunction("Could not start the payment. Please try again"),
      );
    };

    void begin();

    return () => {
      stoppedRef.current = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
      if (hangTimerRef.current) clearTimeout(hangTimerRef.current);
    };
  }, []);

  // The countdown. When it reaches zero the request is over whatever the last
  // poll said, so stop asking and show the end state (design doc §3.1).
  useEffect(() => {
    const expiresAt = request?.expires_at;
    if (!expiresAt || request?.status !== "awaiting_payment") return;

    const tick = () => {
      const left = Math.floor(
        (new Date(expiresAt).getTime() - Date.now()) / 1000,
      );
      setSecondsLeft(left > 0 ? left : 0);
      if (left <= 0 && request) {
        if (isOnlineRef.current) {
          void settle({ ...request, status: "expired" });
        }
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [request?.expires_at, request?.status]);

  const cancel = async () => {
    if (!request || cancelling || !isOnline) return;
    setCancelling(true);
    const result = await CancelRdbRequest(request.request_reference);
    setCancelling(false);

    if (result.ok) {
      stoppedRef.current = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      setRdbLock(null);
      trackOrder(ORDER_EVENTS.RDB_PAYMENT_ENDED, {
        reference: request.request_reference,
        status: "cancelled",
        by: "shopper",
      });
      onClose();
      return;
    }

    if (result.alreadyPaid) {
      const latest = await GetRdbRequest(request.request_reference);
      if (latest) {
        void settle(latest);
        return;
      }
    }

    showErrorNotification(
      translateFunction("Could not cancel the payment. Please try again"),
    );
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).then(
      () => showSuccessNotification(translateFunction("Copied!")),
      () => {},
    );
  };

  const statusLabel = () => {
    switch (request?.status) {
      case "paid":
        return translateFunction("Payment received");
      case "expired":
        return translateFunction("Payment expired");
      case "cancelled":
        return translateFunction("Payment cancelled");
      case "failed":
        return translateFunction("Payment failed");
      default:
        return translateFunction("Waiting for your payment");
    }
  };

  const isOpen = request?.status === "awaiting_payment";

  const close = () => {
    if (!cancelling) onClose();
  };

  return (
    <Sheet open onClose={close} y={SHEET_TOP} keepHeight radius={SHEET.radiusWallet} z={PAY_Z} testId="rdb-payment-modal">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={translateFunction("Payment Method")}
        className="flex flex-col items-center w-full min-h-0 overflow-y-auto overscroll-contain font-quicksand"
        style={{ paddingInline: 20, paddingBottom: 30, scrollbarWidth: "none" }}
      >
        {starting && <PaymentSkeleton />}

        {startError && (
          <>
            <p className="m-0 text-center font-normal" style={{ marginTop: 40, ...LINE_14, color: C.red }} data-pw="rdb-start-error">
              {startError}
            </p>
            <MainAnswer
              mt={28}
              answer={{ label: translateFunction("Close"), onPress: onClose, testId: "rdb-start-error-close" }}
            />
          </>
        )}

        {request && (
          <>
            <h2 className="m-0 text-center font-bold" style={{ marginTop: 24, fontSize: 18, lineHeight: `${lineBox(18)}px`, color: C.ink }} data-pw="rdb-status">
              {statusLabel()}
            </h2>
            <p className="m-0 font-normal" style={{ marginTop: 10, ...LINE_13, color: C.grey }}>
              {translateFunction("Amount to pay")}
            </p>
            <p className="m-0 font-bold" style={{ marginTop: 4, fontSize: 24, lineHeight: `${lineBox(24)}px`, color: C.ink }} data-pw="rdb-amount">
              {`${request.amount} ${request.currency}`}
            </p>

            {isOpen && request.qr_payload && (
              <>
                <div
                  className="relative flex items-center justify-center shrink-0"
                  style={{ marginTop: 16, width: QR + 32, height: QR + 32, borderRadius: 15, background: C.card }}
                  data-pw="rdb-qr-container"
                >
                  <Stroke color={C.line} radius={15} />
                  <div className="transition-opacity duration-200" style={isOnline ? undefined : { opacity: 0.15, pointerEvents: "none" }}>
                    <CustomQRCode value={request.qr_payload} size={QR} errorCorrectionLevel="Q" />
                  </div>
                  {!isOnline && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center" style={{ padding: 16, gap: 6 }} data-pw="rdb-offline-overlay">
                      <span className="font-bold" style={{ ...LINE_14, color: C.ink }} data-pw="rdb-offline-message">
                        {translateFunction("No internet connection")}
                      </span>
                      <span className="font-medium" style={{ ...LINE_13, color: C.label }}>
                        {translateFunction("Please check your connection to scan and pay")}
                      </span>
                    </div>
                  )}
                </div>
                <p className="m-0 text-center font-normal" style={{ marginTop: 10, ...LINE_13, color: C.grey }}>
                  {translateFunction("Scan this code in the RDB app")}
                </p>
              </>
            )}

            {isOpen && request.short_code && (
              <div className="relative flex items-center w-full shrink-0" style={{ marginTop: 14, height: 60, paddingInline: 16, borderRadius: 15, background: C.card }}>
                <span className="flex flex-col min-w-0">
                  <span className="font-normal" style={{ fontSize: 11, lineHeight: `${lineBox(11)}px`, color: C.grey }}>
                    {translateFunction("Payment code")}
                  </span>
                  {/* A code reads from left to right in every language. */}
                  <span dir="ltr" className="font-medium" style={{ marginTop: 4, fontSize: 16, lineHeight: `${lineBox(16)}px`, letterSpacing: "0.12em", color: C.ink }} data-pw="rdb-short-code">
                    {request.short_code}
                  </span>
                </span>
                <button
                  type="button"
                  className="ms-auto shrink-0 cursor-pointer active:opacity-60 [-webkit-tap-highlight-color:transparent]"
                  style={{ padding: 8, marginInlineEnd: -8 }}
                  aria-label={translateFunction("Copy payment code")}
                  title={translateFunction("Copy payment code")}
                  data-pw="rdb-copy-code"
                  onClick={() => copyCode(request.short_code)}
                >
                  <XdIcon name="infoCopy" />
                </button>
                <Stroke color={C.line} radius={15} />
              </div>
            )}

            {isOpen && secondsLeft !== null && (
              <p className="flex items-center m-0 font-medium" style={{ marginTop: 12, gap: 6, ...LINE_13, color: C.expiry }} data-pw="rdb-time-left">
                <XdIcon name="expiryClock" />
                {`${translateFunction("Time left")} ${formatLeft(secondsLeft)}`}
              </p>
            )}

            {request.status === "failed" && request.failure_reason && (
              <p className="m-0 text-center font-normal" style={{ marginTop: 12, ...LINE_13, color: C.red }} data-pw="rdb-failure-reason">
                {request.failure_reason}
              </p>
            )}

            {isOpen && request.deep_link && (
              <div className="flex w-full shrink-0" style={{ marginTop: 18, gap: 8 }}>
                {isMobileBrowser() && (
                  <PayLink href={request.deep_link} off={!isOnline} testId="rdb-deep-link" main>
                    {translateFunction("Open the RDB app")}
                  </PayLink>
                )}
                <PayLink href={request.deep_link} off={!isOnline} testId="rdb-web-link" newTab main={!isMobileBrowser()}>
                  {translateFunction("Pay with web RDB")}
                </PayLink>
              </div>
            )}
            {isOpen && (
              <button
                type="button"
                disabled={!isOnline || cancelling}
                aria-busy={cancelling || undefined}
                onClick={() => void cancel()}
                className="shrink-0 bg-transparent font-normal whitespace-nowrap enabled:cursor-pointer enabled:active:opacity-60 [-webkit-tap-highlight-color:transparent]"
                style={{ marginTop: 14, padding: "6px 20px", ...LINE_13, color: C.red, opacity: !isOnline || cancelling ? 0.5 : 1 }}
                data-pw="rdb-cancel"
              >
                {translateFunction("Cancel payment")}
              </button>
            )}
            {!isOpen && (
              <MainAnswer mt={28} answer={{ label: translateFunction("Close"), onPress: onClose, testId: "rdb-end-close" }} />
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** The QR's side: the size the old screen drew, easy to scan from a second phone. */
const QR = 200;

/** Over the checkout's sheets (50) and the cart lock's question (ASK_Z, 60). */
const PAY_Z = 65;

/** The highest the sheet's top goes; it is as tall as its content (`keepHeight`). */
const SHEET_TOP = 90;

const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;
const LINE_14 = { fontSize: 14, lineHeight: `${lineBox(14)}px` } as const;

/** While the payment request is made: the title, the amount, the QR and the code, as grey boxes. */
function PaymentSkeleton() {
  const bar = (width: number | string, height: number, mt: number, radius = 6) => (
    <div className="shrink-0 animate-pulse" style={{ marginTop: mt, width, height, borderRadius: radius, background: "#F0F0F0" }} />
  );
  return (
    <div className="flex flex-col items-center w-full" data-pw="rdb-skeleton">
      {bar(190, 18, 26)}
      {bar(90, 13, 13)}
      {bar(130, 24, 8)}
      {bar(QR + 32, QR + 32, 18, 15)}
      {bar("100%", 60, 38, 15)}
    </div>
  );
}

/** A way out to rdb: 45 tall, the sheets' button shape; the main one dark, the other one light. */
function PayLink({
  href,
  off,
  main = false,
  newTab = false,
  testId,
  children,
}: {
  href: string;
  off: boolean;
  main?: boolean;
  newTab?: boolean;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener noreferrer" : undefined}
      aria-disabled={off || undefined}
      data-pw={testId}
      className="flex flex-1 items-center justify-center text-center font-normal active:opacity-80 [-webkit-tap-highlight-color:transparent]"
      style={{
        minHeight: 45,
        paddingInline: 10,
        borderRadius: "22.5px 22.5px 14px 14px",
        background: main ? C.ink : C.field,
        color: main ? C.white : C.ink,
        ...(off ? { opacity: 0.5, pointerEvents: "none" as const } : undefined),
        ...LINE_13,
      }}
    >
      {children}
    </a>
  );
}
