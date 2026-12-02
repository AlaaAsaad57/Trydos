import { useAppStore } from "../store";

import { foregroundNotificationHandler } from "./NotificationHandler";
import { getUserChat, LogError } from "./functions";
import auth from "services/auth";
import { REQUESTS_DATA } from "./Requests";
import { fetchData } from "./fetchData";
import ChatService from "services/chat";
import { getSubscribedTopics } from "./fcmTopicTracker";
import { catchUpChatList } from "./chatResync";
import { PUSH_SERVICE_WORKER_URL } from "./pushServiceWorker";

const firebaseConfig = {
  apiKey: "AIzaSyC3YInmCP8IqflkPjnpB9X4QCOQTa2bD64",
  authDomain: "trydos-2e2b2.firebaseapp.com",
  projectId: "trydos-2e2b2",
  storageBucket: "trydos-2e2b2.firebasestorage.app",
  messagingSenderId: "817506223106",
  appId: "1:817506223106:web:e9e39c9a34ac2aff82131b",
  databaseURL:
    "https://trydos-2e2b2-default-rtdb.europe-west1.firebasedatabase.app/",
};

// Lazy-initialized Firebase instances — loaded only on first access
let _firebaseApp: any = null;
let _db: any = null;
let _messaging: any = null;

// Guard: network recovery listener is registered at most once per page load
let _networkHandlerSetup = false;

export const getFirebaseApp = async () => {
  if (!_firebaseApp) {
    const { initializeApp } = await import("firebase/app");
    _firebaseApp = initializeApp(firebaseConfig);
  }
  return _firebaseApp;
};

export const getDb = async () => {
  if (!_db) {
    const app = await getFirebaseApp();
    const { getDatabase } = await import("firebase/database");
    _db = getDatabase(app);
  }
  return _db;
};

export const getFirebaseMessaging = async () => {
  if (_messaging) return _messaging;
  if (typeof window === "undefined" || !("serviceWorker" in navigator))
    return null;
  const app = await getFirebaseApp();
  const { getMessaging } = await import("firebase/messaging");
  _messaging = getMessaging(app);
  return _messaging;
};

const waitForServiceWorkerActivation = (
  registration: ServiceWorkerRegistration,
  timeoutMs = 8000,
) => {
  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    if (registration.active) {
      resolve(registration);
      return;
    }

    const worker = registration.installing || registration.waiting;
    if (!worker) {
      reject(new Error("Service worker registration has no worker instance"));
      return;
    }

    const timeout = setTimeout(() => {
      worker.removeEventListener("statechange", onStateChange);
      reject(new Error("Timed out waiting for service worker activation"));
    }, timeoutMs);

    const onStateChange = () => {
      if (worker.state === "activated" && registration.active) {
        clearTimeout(timeout);
        worker.removeEventListener("statechange", onStateChange);
        resolve(registration);
      }
    };

    worker.addEventListener("statechange", onStateChange);
  });
};

const getActiveServiceWorkerRegistration = async () => {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    throw new Error("Service worker is not supported in this environment");
  }

  const registration = await navigator.serviceWorker.register(
    PUSH_SERVICE_WORKER_URL,
  );

  if (registration.active) return registration;

  const readyRegistration = await navigator.serviceWorker.ready;
  if (readyRegistration.active) return readyRegistration;

  return waitForServiceWorkerActivation(registration);
};

// The token run that is going on now. Page load, a chat tap (which starts it
// twice), a sign-in and "notify me" all start this flow, often at the same
// moment. Two runs at once each ask Firebase for a token and each register one,
// so the backends could keep the wrong one. Callers that come while a run is
// going on share it.
let _tokenRun: Promise<string | undefined> | null = null;

export const requestFirebaseNotificationPermission = (): Promise<
  string | undefined
> => {
  if (!_tokenRun) {
    _tokenRun = getAndRegisterToken().finally(() => {
      _tokenRun = null;
    });
  }
  return _tokenRun;
};

// The token is never deleted here. Firebase keeps it fresh by itself: it
// renews a token older than 7 days, and it makes a new one when the push
// subscription changes (for example after logout). This flow used to delete the
// token once a day, BEFORE the new one reached the backends. When that
// registration then failed, the chat backend kept only a dead token, and this
// device got no chat push until the next page load.
const getAndRegisterToken = async (): Promise<string | undefined> => {
  const { isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) {
    return;
  }
  const messaging = await getFirebaseMessaging();
  if (!messaging) return;
  const { getToken } = await import("firebase/messaging");
  const { setNotificationPermission } = useAppStore.getState();
  const serviceWorkerRegistration = await getActiveServiceWorkerRegistration();

  let fcm_token = await getToken(messaging, {
    serviceWorkerRegistration,
  })
    .then((currentToken) => {
      if (currentToken) {
        setNotificationPermission(true);
        localStorage.setItem("FB-DEVICE-TOKEN", currentToken);
        return currentToken;
      } else {
      }
    })
    .catch((err) => {
      LogError({
        scenario:
          "Error in getToken in requestFirebaseNotificationPermission in  firebaseInit",
        error: err instanceof Error ? err.message : String(err),
      });
      setNotificationPermission(false);
      LogError(err);
      localStorage.removeItem("FCMError");
      throw err;
    });
  if (fcm_token) {
    registerFcmToken(fcm_token);
  }
  return fcm_token;
};

// The waits before the second and the third try of a token save.
const TOKEN_SAVE_RETRY_WAITS_MS = [2_000, 5_000];

// Runs one token save, and runs it again after a wait when it fails. A save
// can fail for a moment (a Cloudflare 52x, or the proxy's 503); without a
// second try, that backend keeps no token for this device, and no push reaches
// it until the next page load or chat tap.
const saveWithRetry = async (save: () => Promise<boolean>) => {
  if (await save()) return;
  for (const wait of TOKEN_SAVE_RETRY_WAITS_MS) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    if (await save()) return;
  }
};

const saveTokenOnMarket = async (fcmToken: string): Promise<boolean> => {
  try {
    const response = await fetchData({
      url: "/firebase_device_tokens",
      body: JSON.stringify({
        device_token: fcmToken,
        user_id: auth.UserID(),
        auth_token: "some_random_token_for_now",
      }),
      reqTitle: REQUESTS_DATA.REGISTER_FIREBASE_TOKEN,
      method: "POST",
      server: "market",
    });

    if (!response.success) {
      throw new Error(response.message);
    }

    localStorage.setItem("FBID", response.data.id);
    return true;
  } catch (err) {
    LogError({
      scenario:
        "Error in requestFirebaseNotificationPermission 2nd Block in firebaseInit",
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
};

// Which chat user and token the chat backend last kept for this device.
// Sign-out clears local storage, so the next sign-in counts as new.
const CHAT_TOKEN_SAVED_KEY = "chat-push-token-saved";

const saveTokenOnChat = async (
  chatUserId: string | number,
  fcmToken: string,
): Promise<boolean> => {
  const kept = await ChatService.StoreToken({ id: chatUserId, token: fcmToken });
  const saved = `${chatUserId}:${fcmToken}`;
  if (kept && localStorage.getItem(CHAT_TOKEN_SAVED_KEY) !== saved) {
    localStorage.setItem(CHAT_TOKEN_SAVED_KEY, saved);
    // The chat backend could not push to this device before this save, and
    // the chat may already be open. Load what was missed.
    catchUpChatList();
  }
  return kept;
};

// The two backends are saved side by side, so retries on one never hold back
// the other.
const registerFcmToken = async (fcmToken: string) => {
  const chatUser = getUserChat();
  await Promise.all([
    auth.UserID() ? saveWithRetry(() => saveTokenOnMarket(fcmToken)) : null,
    chatUser?.id
      ? saveWithRetry(() => saveTokenOnChat(chatUser.id, fcmToken))
      : null,
  ]);
};

// Re-subscribes all tracked topics with an explicit token.
// Called when the FCM token rotates after network recovery.
const resubscribeAllTopics = async (token: string): Promise<void> => {
  const topics = Array.from(getSubscribedTopics());
  if (topics.length === 0) return;

  await Promise.allSettled(
    topics.map((topic) =>
      fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, topic }),
      }).catch(() => {}),
    ),
  );
};

/**
 * Registers a one-time `online` event listener that forces an FCM token
 * refresh whenever the browser regains network connectivity.
 *
 * If the token has rotated while offline (e.g. WiFi → 4G switch), the new
 * token is immediately registered with the backend and all tracked topics are
 * re-subscribed so seller shop notifications keep working.
 *
 * Safe to call multiple times — only one listener is ever registered.
 */
export const setupNetworkRecoveryHandler = (): void => {
  if (_networkHandlerSetup || typeof window === "undefined") return;
  _networkHandlerSetup = true;

  window.addEventListener("online", async () => {
    console.log("Network connectivity restored — checking FCM token");
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    )
      return;

    try {
      const { isSupported, getToken } = await import("firebase/messaging");
      if (!(await isSupported())) return;

      const messaging = await getFirebaseMessaging();
      if (!messaging) return;

      const serviceWorkerRegistration =
        await getActiveServiceWorkerRegistration();

      const newToken = await getToken(messaging, {
        serviceWorkerRegistration,
      });
      if (!newToken) return;

      const oldToken = localStorage.getItem("FB-DEVICE-TOKEN");
      const tokenChanged = oldToken !== newToken;

      localStorage.setItem("FB-DEVICE-TOKEN", newToken);
      useAppStore.getState().setNotificationPermission(true);

      // Always re-register: backend may have expired or cleaned the record
      await registerFcmToken(newToken);

      // When the token rotated, FCM topic subscriptions on the old token are
      // gone — re-subscribe all topics the user was actively listening to.
      if (tokenChanged) {
        await resubscribeAllTopics(newToken);
      }
    } catch (err) {
      LogError({
        scenario: "Error in network recovery FCM refresh",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
};

export const onMessageListener = async () => {
  const { isSupported, onMessage } = await import("firebase/messaging");
  if (!(await isSupported())) {
    return;
  }
  const messaging = await getFirebaseMessaging();
  if (!messaging) return;
  // Removed react-toastify import - using new notification system
  return new Promise((resolve) => {
    onMessage(messaging, async (payload) => {
      foregroundNotificationHandler.handleNotification(resolve, payload);
    });
  });
};
