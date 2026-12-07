"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import { MotionConfig, useMotionValue } from "framer-motion";
import type { DemoDictionary, DemoKey } from "../DemoApp/demoKeys";
import { PAGE_MAX } from "./demo1Layout";
import { NavCtx } from "./screenNav";
import DemoKeyboard from "./keyboard/DemoKeyboard";
import WalletScreen from "./screens/WalletScreen";
import { WalletLiveProvider } from "./walletLive";

/**
 * The real /[lang]/settings/wallet page: the new-design wallet screen with
 * the shopper's wallet (WalletLiveProvider).
 *
 * The screen reads its shell through `useDemoNav` (screenNav.ts). This page
 * gives that shell on its own: back goes to the settings page, and the words
 * come from the server (`dictionary`). It is the only new-design screen on
 * this branch outside /demo; the `ui-migrations` branch draws the same screen
 * from its screen mount (AppScreens) instead, with the same provider around it.
 */
export default function WalletPage({
  dictionary,
}: {
  dictionary: DemoDictionary;
}) {
  const params = useParams();
  const locale = String(params?.lang ?? "sy-en");
  const router = useRouter();
  const barShrink = useMotionValue(1);
  const t = (key: DemoKey) => dictionary[key] ?? key;

  return (
    // Reduced motion: moves are instant and fades stay, as in the screen mount.
    <MotionConfig reducedMotion="user">
      <NavCtx.Provider
        value={{
          shown: "settings/wallet",
          navigate: (to) => router.push(`/${locale}/${to}`),
          back: () => router.push(`/${locale}/settings`),
          locale,
          t,
          barShrink,
        }}
      >
        {/* `demo1-app` also hides the site's navbar (HIDE_SITE_CHROME). */}
        <div
          data-pw="demo1-app"
          className="relative w-full mx-auto font-quicksand"
          style={{ maxWidth: PAGE_MAX, minHeight: "100dvh", overflowX: "clip" }}
        >
          <WalletLiveProvider>
            <WalletScreen />
          </WalletLiveProvider>
        </div>
        <DemoKeyboard locale={locale} t={t} />
      </NavCtx.Provider>
    </MotionConfig>
  );
}
