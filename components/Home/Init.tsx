"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import HomeService from "services/home";
import PopupCountry from "utils/PopupCountry";
import home from "services/home";

import { LogError, translateFunction } from "utils/functions";
import { installGlobalErrorListeners } from "utils/globalErrorListeners";
import { posthogInit, posthogIdentify } from "utils/posthog";
import { showErrorNotification } from "@/store/notifications/reducer";
import NotificationWidget from "components/global/NotificationWidget";
import { useAppStore } from "store";
import { GetCountries } from "serverRequests/product";
import auth from "services/auth";
import { installChatResync } from "utils/chatResync";
import { preparePushServiceWorker } from "utils/pushServiceWorker";

// Resolves once the page has fired `load` and the browser has a free moment.
// PostHog's SDK and the extras it pulls in are about 90 KB; started at
// hydration they compete with the page's own code and pictures on a slow
// phone. The idle wait has a 3 s limit, so a busy page still gets analytics.
// Where requestIdleCallback is missing (older Safari), a 0 ms timer stands in.
const afterLoadWhenIdle = () =>
  new Promise<void>((resolve) => {
    const whenIdle = () => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => resolve(), { timeout: 3000 });
      } else {
        setTimeout(resolve, 0);
      }
    };
    if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });
  });

function Init() {
  const { lang } = useParams();
  const router = useRouter();
  const isNotificationModal = useAppStore((s) => s.isNotificationModal);
  const setNotificationModal = useAppStore((s) => s.setNotificationModal);
  // Reactive user id so the posthog/FCM effect re-runs on login/logout.
  // Previously this relied on the whole-store subscription re-rendering Init
  // so the `auth.UserID()` in the dep array got re-evaluated.
  const userId = useAppStore((s) => s.userProfile?.id || s.user?.id);
  // @ts-ignore
  const [country, language] = lang?.split("-");
  const searchParams = useSearchParams();
  const [dataCountries, setCountriesData] = useState([]);
  // A2-21: true when the country list could not be read. The popup then
  // shows a retry instead of a spinner that never ends.
  const [countriesFailed, setCountriesFailed] = useState(false);
  // True once CheckLogin has finished. It loads the chat user, and the push
  // token reaches the chat backend only when the chat user is known.
  const [sessionChecked, setSessionChecked] = useState(false);

  // Initialize login check once. CheckLogin's proactive refresh returns true
  // when it rotated an expired session's token pair — server components were
  // rendered with the dead token, so refetch them with the fresh one
  // (self-heal for expired-session page loads; ticket go-refresh-token).
  useEffect(() => {
    void (async () => {
      try {
        const sessionRefreshed = await HomeService.CheckLogin();
        if (sessionRefreshed) router.refresh();
      } finally {
        setSessionChecked(true);
      }
    })();
  }, []);

  // Capture uncaught client errors / promise rejections so they reach both
  // Sentry and the backend mobile_error_log (and become simulatable). Idempotent.
  useEffect(() => {
    installGlobalErrorListeners();
  }, []);

  // Chat events come only as pushes, so a push lost offline or in a frozen
  // tab is never sent again. Reload the chat list when the page comes back.
  useEffect(() => installChatResync(), []);

  // Start push as soon as the session is known. Until the page has an
  // onMessage handler, a push to a visible tab is dropped. This used to wait
  // for the page `load` event, an idle moment and PostHog (several seconds on
  // a slow phone, on every page load). Re-runs on login and logout.
  useEffect(() => {
    if (!sessionChecked) return;
    if (auth.UserID() && typeof Notification !== "undefined") initPageLoad();
  }, [sessionChecked, userId]);

  // Anyone who has not answered the notification question yet (guests too:
  // they can allow product alerts, or the chat after signing in): install the
  // push service worker now, in idle time, so the "Allow" tap does not wait
  // for it (1.9–9.5 s measured). The helper checks the permission and push
  // support. After the session check, so its download does not compete with it.
  useEffect(() => {
    if (!sessionChecked) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => preparePushServiceWorker(), {
        timeout: 3000,
      });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = setTimeout(() => preparePushServiceWorker(), 3000);
    return () => clearTimeout(timer);
  }, [sessionChecked]);

  const getCountries = async () => {
    setCountriesFailed(false);
    if (sessionStorage.getItem(`countries-${country}-${language}`)) {
      const data = sessionStorage.getItem(`countries-${country}-${language}`);
      setCountriesData(JSON.parse(data));
    } else {
      try {
        const data = await GetCountries({ country, language });
        sessionStorage.setItem(
          `countries-${country}-${language}`,
          JSON.stringify(data),
        );
        setCountriesData(data);
      } catch (error) {
        LogError({ scenario: "Init: the country list could not be read", error });
        setCountriesFailed(true);
      }
    }
  };

  const shouldShowBluredInfo = () => {
    // Check if we need to show country popup
    const needsCountrySelection =
      lang?.includes("gb-") ||
      searchParams.get("changed-country") ||
      searchParams.get("no-country");

    if (needsCountrySelection) {
      // Clean up cart parameter
      const params = new URLSearchParams(searchParams.toString());
      params.delete("cart");

      if (
        typeof window !== "undefined" &&
        params.toString() !== searchParams.toString()
      ) {
        window.history.replaceState(
          {},
          "",
          params.toString()
            ? `${window.location.pathname}?${params.toString()}`
            : window.location.pathname,
        );
      }
      return true;
    }

    // Clean up navigation parameters if they exist
    const hasNavigationParams =
      searchParams.get("_bypass") || searchParams.get("_t");
    if (hasNavigationParams && typeof window !== "undefined") {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("_bypass");
      params.delete("_t");

      window.history.replaceState(
        {},
        "",
        params.toString()
          ? `${window.location.pathname}?${params.toString()}`
          : window.location.pathname,
      );
    }

    return false;
  };

  useEffect(() => {
    if (shouldShowBluredInfo()) {
      getCountries();
    }
  }, []);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.cookieEnabled) {
      showErrorNotification(translateFunction("Cookies Is Not Enabled"));
    }

    // Start the session recorder for EVERY visitor (guests included) —
      // session-replay is meant to capture all traffic, not just logged-in
      // users. init() guards against re-entry, so re-running it on auth
      // changes is safe.
      // Must await: posthogIdentify no-ops until init() has finished
      // (it guards on _inited). For an already-logged-in user this effect
      // runs init + identify back-to-back, so without awaiting, identify
      // fires before init completes and the user stays an anonymous uuid.
    // The try/catch sits inside the async function, so it sees a rejected
    // await as well as a thrown error.
    void (async () => {
      try {
        await afterLoadWhenIdle();
        await posthogInit(process.env.NEXT_PUBLIC_POSTHOG_KEY);

        if (auth.UserID()) {
          const user = useAppStore.getState().userProfile;

          if (user) {
            posthogIdentify(user.id, {
              name: user?.name || "Guest",
              phone: user?.mobilePhone || "null",
            });
          }
        }
      } catch (error) {
        LogError({
          error: error,
          scenario: "Init PostHog in Init",
        });
      }
    })();
  }, [userId]);
  const initPageLoad = async () => {
    const permission = Notification.permission;

    if (permission !== "granted") {
      return null;
    }

    if (!shouldShowBluredInfo() && Notification.permission === "granted") {
      const handlePageRefresh = async () => {
        try {
          await home.AllowNotifications();
        } catch (error) {
          LogError({
            error: error,
            scenario: "initPageLoad in Init",
          });
        }
      };
      handlePageRefresh(); // Run the function on initial load
    }
  };
  // Runs once when the app initializes
  const onAllow = async () => {
    try {
      await home.AllowNotifications();
    } catch (error) {
      LogError({
        error: error,
        scenario: "onAllow in Init",
      });
    }
  };
  const onDismiss = () => {
    setNotificationModal(false);
  };
  return (
    <>
      {shouldShowBluredInfo() && (
        <PopupCountry
          forChanged={searchParams.get("changed-country")}
          noCountry={searchParams.get("no-country") || lang?.includes("gb-")}
          loadFailed={countriesFailed}
          onRetry={getCountries}
          countries={dataCountries.map((s) => s.iso)}
          options={dataCountries.map((s) => {
            return { label: s.name, value: s.iso };
          })}
        />
      )}
      {isNotificationModal && (
        <NotificationWidget
          onAllow={onAllow}
          onDismiss={() => {
            onDismiss();
          }}
        />
      )}
      {/* <AppProgressBar
        color="#f53d3d"
        height="4px"
        options={{ showSpinner: false }}
      /> */}
    </>
  );
}

export default Init;
