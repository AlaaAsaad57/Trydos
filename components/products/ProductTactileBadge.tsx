"use client";

import { useEffect, useRef, useState } from "react";
import { translateFunction } from "utils/functions";
import { getMediaHotspotsJsonUrl } from "utils/mediaUrl";
import { isRtlLanguage } from "./tactile/geometry";
import {
  fetchHotspotsJson,
  getCachedHotspots,
} from "./tactile/useProductHotspots";

export const OPEN_TACTILE_EVENT = "trydos:open-tactile";

export interface ProductTactileBadgeProps {
  image: string | { file_path?: string | null } | null | undefined;
  slideIndex: number;
  language?: string;
}

/**
 * Lightweight, non-blocking pill shown on a main-slider slide ONLY when its sidecar
 * hotspot JSON exists. Checks lazily after the browser is idle so it never impacts LCP
 * or downloads full-resolution images.
 */
export default function ProductTactileBadge({
  image,
  slideIndex,
  language = "en",
}: ProductTactileBadgeProps) {
  const jsonUrl = getMediaHotspotsJsonUrl(image);
  const cached = getCachedHotspots(jsonUrl);
  const [hasHotspots, setHasHotspots] = useState(
    Boolean(cached && cached.regions.length > 0),
  );
  const sentinelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!jsonUrl) {
      setHasHotspots(false);
      return;
    }

    const existing = getCachedHotspots(jsonUrl);
    if (existing !== undefined) {
      setHasHotspots(Boolean(existing && existing.regions.length > 0));
      return;
    }

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();

    const runCheck = () => {
      fetchHotspotsJson(jsonUrl, controller.signal).then((doc) => {
        if (!cancelled) {
          setHasHotspots(Boolean(doc && doc.regions.length > 0));
        }
      });
    };

    const scheduleIdleCheck = () => {
      if (typeof window !== "undefined" && "requestIdleCallback" in window) {
        idleId = (
          window as Window & {
            requestIdleCallback: (
              cb: () => void,
              opts?: { timeout: number },
            ) => number;
          }
        ).requestIdleCallback(runCheck, { timeout: 2500 });
      } else {
        timerId = setTimeout(runCheck, 600);
      }
    };

    const el = sentinelRef.current;
    let observer: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            scheduleIdleCheck();
          }
        },
        { rootMargin: "100px" },
      );
      observer.observe(el);
    } else {
      scheduleIdleCheck();
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      controller.abort();
      if (
        idleId !== null &&
        typeof window !== "undefined" &&
        "cancelIdleCallback" in window
      ) {
        (
          window as Window & { cancelIdleCallback: (id: number) => void }
        ).cancelIdleCallback(idleId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [jsonUrl]);

  if (!hasHotspots) {
    return (
      <span
        ref={sentinelRef}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-px h-px opacity-0"
      />
    );
  }

  const isRtl = isRtlLanguage(language);

  return (
    <button
      type="button"
      data-pw="product-tactile-badge"
      dir={isRtl ? "rtl" : "ltr"}
      onClick={(e) => {
        e.stopPropagation();
        window.dispatchEvent(
          new CustomEvent(OPEN_TACTILE_EVENT, {
            detail: { index: slideIndex },
          }),
        );
      }}
      className={`absolute bottom-[14px] ${
        isRtl ? "right-[12px]" : "left-[12px]"
      } z-[60] inline-flex items-center gap-1.5 rounded-full bg-[#141417]/80 backdrop-blur-md border border-white/25 px-3 py-1.5 text-[11px] font-medium text-white shadow-[0_4px_14px_rgba(0,0,0,0.3)] hover:bg-[#141417] transition-colors cursor-pointer`}
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <span>{translateFunction("Touch to inspect", language)}</span>
    </button>
  );
}
