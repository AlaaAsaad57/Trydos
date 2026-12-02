import { LogError } from "utils/functions";

// The service worker that receives pushes. The push token is tied to it, so
// the early install below and the token step must use the same one.
export const PUSH_SERVICE_WORKER_URL = "/firebase-messaging-sw.js";

/**
 * Installs the push service worker before the shopper taps "Allow".
 *
 * Measured on 2026-12-02 on new Chrome browsers: after the "Allow" tap, the
 * service worker alone took 1.9–9.5 s to install (it downloads the Firebase
 * files), and only then could the push token be made. Until the chat backend
 * has the token, no chat push reaches the device, while the chat is already
 * open. Installing the worker needs no permission and asks the shopper
 * nothing, so it can be done before the tap.
 *
 * Only when the shopper has not answered yet: an allowed shopper's token step
 * installs it on every page load anyway, and a blocked one never needs it.
 * The worker has no `fetch` handler, so it never touches page requests.
 */
export const preparePushServiceWorker = async (): Promise<void> => {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    typeof (window as any).PushManager === "undefined" ||
    typeof Notification === "undefined" ||
    Notification.permission !== "default"
  ) {
    return;
  }
  try {
    await navigator.serviceWorker.register(PUSH_SERVICE_WORKER_URL);
  } catch (err) {
    LogError({
      scenario: "preparePushServiceWorker",
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
