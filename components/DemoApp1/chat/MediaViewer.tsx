"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import { AnimatePresence, motion } from "framer-motion";
import React, { useEffect } from "react";
import { downloadFile } from "components/Chat/downloadFile";
import { C, SAFE_BOTTOM, SAFE_TOP, WINDOW_COVER } from "../demo1Layout";
import { Layer } from "../ui";
import { CloseIcon } from "./chatIcons";

/** What the viewer shows. */
export type Viewed = { kind: "photo" | "video"; src: string };

/** Black like the call page. */
const PAGE = "#000000";

/**
 * A photo or a video of a chat on the whole screen (D-36b, no XD board): the
 * call page's black page with the picture in its middle, a close mark at the
 * top start and a download mark at the top end. A tap beside the picture
 * closes it, and so does Escape.
 */
export default function MediaViewer({
  item,
  onClose,
  t,
}: {
  item: Viewed | null;
  onClose: () => void;
  t: (key: DemoKey) => string;
}) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  const mark = (testId: string, label: DemoKey, onClick: () => void, icon: React.ReactNode) => (
    <button
      type="button"
      data-pw={testId}
      aria-label={t(label)}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60"
      style={{ width: 44, height: 44 }}
    >
      {icon}
    </button>
  );

  return (
    <AnimatePresence>
      {item && (
        <Layer key="viewer" z={55} tint={PAGE}>
          <motion.div
            style={{ ...WINDOW_COVER, background: PAGE }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            data-pw="demo-chat-viewer"
            role="dialog"
            aria-modal="true"
            aria-label={t(item.kind === "photo" ? "Photo" : "Video")}
            className="absolute inset-0 flex flex-col"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={onClose}
          >
            <div className="flex justify-between shrink-0" style={{ paddingTop: SAFE_TOP, paddingInline: 8 }}>
              {mark("demo-chat-viewer-close", "Close", onClose, <CloseIcon size={22} color={C.white} />)}
              {mark(
                "demo-chat-viewer-download",
                "Download",
                () => void downloadFile(item.src),
                <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke={C.white} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
                </svg>,
              )}
            </div>
            <div
              className="flex items-center justify-center grow min-h-0 w-full"
              style={{ paddingBottom: `calc(44px + ${SAFE_BOTTOM})` }}
            >
              {item.kind === "photo" ? (
                <img
                  src={item.src}
                  alt=""
                  onClick={(e) => e.stopPropagation()}
                  // The browser's own pinch zoom works on it.
                  className="block max-w-full max-h-full object-contain"
                  style={{ touchAction: "pinch-zoom" }}
                />
              ) : (
                <video
                  src={item.src}
                  controls
                  autoPlay
                  playsInline
                  onClick={(e) => e.stopPropagation()}
                  className="block max-w-full max-h-full"
                />
              )}
            </div>
          </motion.div>
        </Layer>
      )}
    </AnimatePresence>
  );
}
