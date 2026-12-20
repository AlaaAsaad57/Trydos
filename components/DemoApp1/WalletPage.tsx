"use client";

import React, { useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { MotionConfig, useMotionValue } from "framer-motion";
import type { DemoDictionary, DemoKey } from "../DemoApp/demoKeys";
import { PAGE_MAX } from "./demo1Layout";
import { NavCtx } from "./screenNav";
import DemoKeyboard from "./keyboard/DemoKeyboard";
import WalletScreen from "./screens/WalletScreen";
import { WalletLiveProvider } from "./walletLive";
import WalletDir from "./WalletDir";
import { useAppStore } from "store";

/**
 * The real /[lang]/settings/wallet page: the new-design wallet screen with
 * the shopper's wallet (WalletLiveProvider).
 *
 * The screen reads its shell through `useDemoNav` (screenNav.ts). This page
 * gives that shell on its own: back goes to the settings page, and the words
 * come from the server (`dictionary`). It is the only new-design screen on
 * this branch outside /demo; the `ui-migrations` branch draws the same screen
 * from its screen mount (AppScreens) instead, with the same provider around it.
 *
 * Verified shoppers only. `verified` comes from the profile cookie (the
 * server page); after that, the store's profile decides, so a sign-in on this
 * page opens the wallet and a lost session closes it. A shopper who is not
 * verified gets the site's login and no wallet: the wallet's core backend
 * calls start only inside WalletLiveProvider. Closing the login without
 * signing in goes back to Settings.
 */
export default function WalletPage({
  dictionary,
  verified: verifiedOnServer,
}: {
  dictionary: DemoDictionary;
  verified: boolean;
}) {
  const params = useParams();
  const locale = String(params?.lang ?? "sy-en");
  const router = useRouter();
  const barShrink = useMotionValue(1);
  const t = (key: DemoKey) => dictionary[key] ?? key;

  const phoneVerified = useAppStore((s) => s.userProfile?.is_phone_verified);
  const loginOpen = useAppStore((s) => s.loginOpen);
  // Another sign-in prompt (session expired, phone re-verify) is already open.
  const otherPrompt = useAppStore((s) => s.shouldAuthinticated);
  const setLoginOpen = useAppStore((s) => s.setLoginOpen);
  const verified =
    phoneVerified === undefined || phoneVerified === null
      ? verifiedOnServer
      : Number(phoneVerified) === 1;
  // A sign-in prompt was shown on this page while the shopper was not verified.
  const asked = useRef(false);

  useEffect(() => {
    if (verified) return;
    if (loginOpen || otherPrompt) {
      asked.current = true;
      return;
    }
    // The prompt closed without a sign-in: the shopper said no.
    if (asked.current) {
      // Marked as a navigation, as NotificationsContainer does it: the login's
      // history clean-up (SearchParamUpdater) then leaves history alone. Its
      // history.back() would cancel this push. The settings template clears
      // the mark (InitialNavigation).
      useAppStore.getState().setIsNavigating({ is_settings: true });
      router.push(`/${locale}/settings`);
      return;
    }
    asked.current = true;
    setLoginOpen(true);
  }, [verified, loginOpen, otherPrompt]);

  return (
    // Reduced motion: moves are instant and fades stay, as in the screen mount.
    <MotionConfig reducedMotion="user">
      <NavCtx.Provider
        value={{
          shown: "settings/wallet",
          navigate: (to) => router.push(`/${locale}/${to}`),
          back: () => {
            const settings = `/${locale}/settings`;
            // Opened from Settings: step back to that entry. A push would add a
            // second Settings on top of the wallet, and Settings' own back (a
            // history back) would open the wallet again, round and round.
            if (useAppStore.getState().lastPathname === settings) router.back();
            // Opened another way (a link, a push message, a reload): Settings
            // takes the wallet's place in the history.
            else router.replace(settings);
          },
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
          {verified && (
            <WalletDir>
              <WalletLiveProvider>
                <WalletScreen />
              </WalletLiveProvider>
            </WalletDir>
          )}
        </div>
        <DemoKeyboard locale={locale} t={t} />
      </NavCtx.Provider>
    </MotionConfig>
  );
}
