"use client";

import React from "react";
import { DirCtx, dirOf, useDemoNav } from "./screenNav";

/**
 * Draws the wallet right to left in Arabic and Kurdish.
 *
 * The wrapper sets `dir` on a `display: contents` box, so the page's layout
 * does not change, and every block under it takes the direction. The wallet's
 * blocks place things with logical sides (`marginInlineStart`, not
 * `marginLeft`), so the same code is mirrored in RTL and unchanged in LTR.
 *
 * Put it above WalletLiveProvider too: the provider's own sheets (setup,
 * top-up, messages) are drawn there, outside the wallet screen. A sheet is a
 * `Layer` in a portal on <body>, so it gets the direction from DirCtx.
 */
export default function WalletDir({ children }: { children: React.ReactNode }) {
  const { locale } = useDemoNav();
  const dir = dirOf(locale);
  return (
    <DirCtx.Provider value={dir}>
      <div dir={dir} className="contents">
        {children}
      </div>
    </DirCtx.Provider>
  );
}
