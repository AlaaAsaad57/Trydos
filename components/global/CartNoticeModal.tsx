"use client";
// The modal for a cart product that the seller disabled in the dashboard
// (push type "product no longer available", utils/NotificationHandler.ts).
// A toast fades after a few seconds and can sit behind an open sheet, so the
// shopper could miss that an item left the cart. This modal stays until the
// shopper closes it, and it is drawn above every other layer.
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useNotificationStore } from "store/notifications/reducer";
import { useAppStore } from "store";
import { translateFunction } from "utils/functions";
import { GetImageUrl } from "utils/tinyUtils";

const CartNoticeModal = () => {
  const notices = useNotificationStore((s) => s.cartNotices);
  const clearCartNotices = useNotificationStore((s) => s.clearCartNotices);
  const language = useAppStore((s) => s.language);
  const isRtl = language === "ar" || language === "ku";
  const isOpen = notices.length > 0;

  // WHY A HOST AT THE END OF <body>
  // The browser clamps every z-index above 2147483647 down to that number. The
  // sheets and modals in this app ask for numbers in the billions, so they all
  // share that one top layer, and the element LAST in the document is drawn on
  // top (see components/global/NotificationsContainer.tsx). So the modal asks
  // for the top layer, and its host moves to the end of <body> each time the
  // modal opens. Then it is above any sheet or modal that opened before it.
  const hostRef = useRef<HTMLDivElement | null>(null);
  if (hostRef.current === null && typeof document !== "undefined") {
    hostRef.current = document.createElement("div");
    hostRef.current.setAttribute("data-pw", "cart-notice-root");
  }

  // A layout effect, so the host moves before the browser paints the modal.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !isOpen) return;
    document.body.appendChild(host);
  }, [isOpen]);

  useEffect(() => {
    const host = hostRef.current;
    return () => {
      host?.remove();
    };
  }, []);

  // Escape closes the modal, like the close button.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearCartNotices();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, clearCartNotices]);

  const host = hostRef.current;
  if (!host || !isOpen) return null;

  const openCart = () => {
    clearCartNotices();
    useAppStore.getState().enableCart(true);
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center px-6"
      style={{ zIndex: 2147483647 }}
      dir={isRtl ? "rtl" : "ltr"}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
          @media (prefers-reduced-motion: no-preference) {
            @keyframes cartNoticeFade { from { opacity: 0; } to { opacity: 1; } }
            @keyframes cartNoticeIn {
              from { opacity: 0; transform: translateY(12px) scale(0.96); }
              to { opacity: 1; transform: translateY(0) scale(1); }
            }
            .cart-notice-scrim { animation: cartNoticeFade 0.2s ease-out both; }
            .cart-notice-card { animation: cartNoticeIn 0.28s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; }
          }
        `,
        }}
      />

      {/* The dark blurred scrim. A tap on it closes the modal. */}
      <div
        className="cart-notice-scrim absolute inset-0 bg-[rgba(0,0,0,0.55)] backdrop-blur-[6px]"
        onClick={clearCartNotices}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-notice-title"
        data-pw="cart-notice-modal"
        className="cart-notice-card relative w-full max-w-[360px] rounded-[24px] bg-white px-6 pt-7 pb-5 shadow-[0_3px_10px_rgba(0,0,0,0.1)] font-sans"
      >
        <h2
          id="cart-notice-title"
          className="text-center text-[16px] semibold text-[#3c3c3c]"
        >
          {translateFunction("No longer available")}
        </h2>

        <ul className="mt-5 flex max-h-[45vh] flex-col gap-3 overflow-y-auto">
          {notices.map((notice) => (
            <li
              key={notice.id}
              className="flex items-center gap-3 rounded-[15px] bg-[#f8f8f8] p-3"
            >
              {notice.image ? (
                <div className="relative h-[56px] w-[56px] shrink-0 overflow-hidden rounded-[12px] bg-[#e6e6e6]">
                  {/* Grey, because the product can no longer be bought. */}
                  <Image
                    className="h-full w-full object-cover object-center grayscale opacity-80"
                    alt={notice.message}
                    src={GetImageUrl(notice.image)}
                    width={56}
                    height={56}
                  />
                </div>
              ) : null}
              <p
                className="text-[14px] regular text-[#505050] whitespace-pre-line"
                data-pw="cart-notice-text"
              >
                {notice.message}
              </p>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={openCart}
          data-pw="cart-notice-view-cart"
          className="mt-6 w-full rounded-full bg-[#3c3c3c] py-3 text-[16px] semibold text-white transition-transform active:scale-[0.98]"
        >
          {translateFunction("View cart")}
        </button>
        <button
          type="button"
          onClick={clearCartNotices}
          data-pw="cart-notice-close"
          className="mt-2 w-full rounded-full py-3 text-[14px] medium text-[#707070]"
        >
          {translateFunction("Close")}
        </button>
      </div>
    </div>,
    host,
  );
};

export default CartNoticeModal;
