"use client";

import { useEffect, useRef, useState } from "react";
import { getMediaHotspotsJsonUrl } from "utils/mediaUrl";
import { fetchHotspotsJson, getCachedHotspots } from "./tactile/useProductHotspots";

/**
 * Does this photo have places to touch? Asked only when the photo is near the
 * screen and the browser is idle, so it never slows the first picture. Put
 * `mark` on an element inside the photo.
 */
export function useHasHotspots(image: string) {
  const jsonUrl = getMediaHotspotsJsonUrl(image);
  const [has, setHas] = useState(false);
  const mark = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const known = jsonUrl ? getCachedHotspots(jsonUrl) : null;
    setHas(Boolean(known?.regions.length));
    if (!jsonUrl || known !== undefined || !mark.current) return;
    const request = new AbortController();
    let idle: number | undefined;
    const ask = () =>
      void fetchHotspotsJson(jsonUrl, request.signal).then((doc) => {
        if (!request.signal.aborted) setHas(Boolean(doc?.regions.length));
      });
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watcher.disconnect();
      // Safari has no requestIdleCallback.
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(ask, { timeout: 2500 });
      else ask();
    }, { rootMargin: "100px" });
    watcher.observe(mark.current);
    return () => {
      watcher.disconnect();
      request.abort();
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [jsonUrl]);
  return { has, mark };
}
