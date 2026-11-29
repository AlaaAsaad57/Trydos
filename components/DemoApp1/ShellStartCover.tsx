"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "store";
import { isCrawlerAgent } from "utils/botAgent";
import StartCover from "./StartCover";
import { isNoStartPath } from "./AppSignInAsk";
import { readAfterPick } from "./startAfterPick";

/**
 * The start flow's white, in the page's first HTML (Stage 7e part 2, AC-3,
 * review finding S-5).
 *
 * Init draws the start flow, but Init sits in a Suspense (it reads the
 * query), so its own cover arrives in a later piece of the stream: measured
 * on a production build, the page painted at 420 ms and the cover came at
 * 650 ms. The flow shows on every full load now (the owner, 2026-11-29), so
 * the [lang] layout draws this cover outside any Suspense, in the first piece.
 *
 * It goes away for good once the flow's login layer is up (`loginLayerOpen`):
 * the layer closes with no reload, and the page must show then. It goes at
 * once for a crawler, which never gets the flow, on the paths with no start
 * flow (the login page, /loginDemo, /demo) and on the load after a pick.
 * These checks run after the first render, so the server's HTML and the
 * first client render match.
 */
export default function ShellStartCover() {
  const flowUp = useAppStore((s) => s.loginLayerOpen);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (
      isCrawlerAgent(navigator.userAgent) ||
      isNoStartPath(window.location.pathname) ||
      // The load after a pick: no flow (AppStartFlow takes the mark).
      readAfterPick(false)
    )
      setGone(true);
  }, []);
  useEffect(() => {
    if (flowUp) setGone(true);
  }, [flowUp]);
  if (flowUp || gone) return null;
  return <StartCover />;
}
