"use client";

import { useState } from "react";
import { C, lineBox } from "components/DemoApp1/demo1Layout";
import AskSheet from "components/DemoApp1/screens/AskSheet";
import { useAppStore } from "store";
import { useNotificationStore, type CartNotice } from "store/notifications/reducer";
import { getConfiguredImage, translateFunction } from "utils/functions";
import { GetImageUrl } from "utils/tinyUtils";

/**
 * Over every other layer of the page: the notice can come at any moment. With
 * the layers' own base this is 2147483647, the highest z a browser has, so
 * the sheet (last in <body>) is over the old sheets and modals too.
 */
const NOTICE_Z = 647;

/**
 * The products a seller switched off while they were in this cart (the push
 * "product no longer available"). It is a question sheet (AskSheet) with one
 * grey row per product: its photo in grey, and the backend's own words. It
 * stays until the shopper closes it, because a toast is easy to miss.
 */
export default function CartNoticeSheet() {
  const notices = useNotificationStore((s) => s.cartNotices);
  const clear = useNotificationStore((s) => s.clearCartNotices);
  const open = notices.length > 0;
  // The rows stay on the sheet while it slides out.
  const [shown, setShown] = useState<readonly CartNotice[]>(notices);
  if (open && shown !== notices) setShown(notices);
  if (shown.length === 0) return null;
  return (
    <AskSheet
      open={open}
      z={NOTICE_Z}
      testId="cart-notice-modal"
      title={translateFunction("No longer available")}
      main={{
        label: translateFunction("View cart"),
        onPress: () => {
          clear();
          useAppStore.getState().enableCart(true);
        },
        testId: "cart-notice-view-cart",
      }}
      other={{ label: translateFunction("Close"), onPress: clear, testId: "cart-notice-close" }}
      onClose={clear}
    >
      <ul className="flex flex-col w-full min-h-0 list-none overflow-y-auto overscroll-contain" style={{ marginTop: 16, gap: 4, padding: 0 }}>
        {shown.map((notice) => (
          <li key={notice.id} className="flex items-center shrink-0" style={{ minHeight: 72, padding: 8, gap: 12, borderRadius: 15, background: C.card }}>
            {notice.image && (
              <img
                src={getConfiguredImage({ width: 80, height: 120, src: GetImageUrl(notice.image) })}
                alt=""
                className="shrink-0 object-cover"
                style={{ width: 40, height: 56, borderRadius: 6, filter: "grayscale(1)", opacity: 0.8 }}
              />
            )}
            <span
              data-pw="cart-notice-text"
              className="min-w-0 font-normal whitespace-pre-line"
              style={{ fontSize: 13, lineHeight: `${lineBox(13)}px`, color: C.ink }}
            >
              {notice.message}
            </span>
          </li>
        ))}
      </ul>
    </AskSheet>
  );
}
