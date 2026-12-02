// utils/firebaseInitv1.tsx — the browser side of Firebase: the app, the
// realtime database, FCM messaging, the push-permission flow and the
// network-recovery token refresh.
//
// Firebase itself is replaced here. Each test loads a fresh copy of the module,
// because the module keeps its Firebase instances and the "listener added" flag
// in module variables.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fb = {
  initializeApp: vi.fn((config: any) => ({ app: config.projectId })),
  getDatabase: vi.fn((app: any) => ({ db: app })),
  getMessaging: vi.fn((app: any) => ({ messaging: app })),
  isSupported: vi.fn(async () => true),
  deleteToken: vi.fn(async (_m: any) => true),
  getToken: vi.fn(async (_m: any, _o: any): Promise<any> => "token-new"),
  onMessage: vi.fn(),
};

vi.mock("firebase/app", () => ({
  initializeApp: (c: any) => fb.initializeApp(c),
}));
vi.mock("firebase/database", () => ({
  getDatabase: (a: any) => fb.getDatabase(a),
}));
vi.mock("firebase/messaging", () => ({
  getMessaging: (a: any) => fb.getMessaging(a),
  isSupported: () => fb.isSupported(),
  deleteToken: (m: any) => fb.deleteToken(m),
  getToken: (m: any, o: any) => fb.getToken(m, o),
  onMessage: (m: any, cb: any) => fb.onMessage(m, cb),
}));

const setNotificationPermission = vi.fn();
vi.mock("store", () => ({
  useAppStore: { getState: () => ({ setNotificationPermission }) },
}));

const handleNotification = vi.fn();
vi.mock("utils/NotificationHandler", () => ({
  foregroundNotificationHandler: {
    handleNotification: (...a: any[]) => handleNotification(...a),
  },
}));

const LogError = vi.fn();
let chatUser: any = {};
vi.mock("utils/functions", () => ({
  LogError: (e: any) => LogError(e),
  getUserChat: () => chatUser,
}));

let userId: any = null;
vi.mock("services/auth", () => ({ default: { UserID: () => userId } }));

const StoreToken = vi.fn(async (_a: any): Promise<boolean> => true);
vi.mock("services/chat", () => ({
  default: { StoreToken: (a: any) => StoreToken(a) },
}));

const fetchData = vi.fn(async (_r: any): Promise<any> => ({
  success: true,
  data: { id: 55 },
}));
vi.mock("utils/fetchData", () => ({ fetchData: (r: any) => fetchData(r) }));

const catchUpChatList = vi.fn();
vi.mock("utils/chatResync", () => ({ catchUpChatList: () => catchUpChatList() }));

let topics = new Set<string>();
vi.mock("utils/fcmTopicTracker", () => ({
  getSubscribedTopics: () => topics,
}));

/** A service worker stand-in. `active` decides which wait path runs. */
function installServiceWorker(
  registration: any,
  ready: any = { active: null },
) {
  const register = vi.fn(async () => registration);
  Object.defineProperty(navigator, "serviceWorker", {
    value: { register, ready: Promise.resolve(ready) },
    configurable: true,
  });
  return register;
}

/** Let every token save and every retry wait finish (fake timers only). The
 *  saves run in the background, after the token itself is returned. */
async function runTokenSaves() {
  for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(1_000);
}

async function load() {
  vi.resetModules();
  return import("utils/firebaseInitv1");
}

beforeEach(() => {
  vi.clearAllMocks();
  fb.isSupported.mockResolvedValue(true);
  fb.getToken.mockResolvedValue("token-new");
  fb.deleteToken.mockResolvedValue(true);
  fetchData.mockResolvedValue({ success: true, data: { id: 55 } });
  StoreToken.mockResolvedValue(true);
  localStorage.clear();
  userId = null;
  chatUser = {};
  topics = new Set();
});

afterEach(() => {
  delete (navigator as any).serviceWorker;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Firebase instances", () => {
  it("creates the app and the database once and reuses them", async () => {
    const mod = await load();
    const db1 = await mod.getDb();
    const db2 = await mod.getDb();
    expect(db1, "the database was not built from the Firebase app").toEqual({
      db: { app: "trydos-2e2b2" },
    });
    expect(db2, "a second call built a new database").toBe(db1);
    expect(fb.initializeApp.mock.calls.length, "the app was created more than once").toBe(1);
  });

  it("has no messaging without a service worker", async () => {
    const mod = await load();
    expect(await mod.getFirebaseMessaging(), "messaging came back with no service worker").toBeNull();
  });

  it("creates messaging once when a service worker exists", async () => {
    installServiceWorker({ active: {} });
    const mod = await load();
    const m1 = await mod.getFirebaseMessaging();
    const m2 = await mod.getFirebaseMessaging();
    expect(m1, "messaging was not built from the app").toEqual({ messaging: { app: "trydos-2e2b2" } });
    expect(m2, "a second call built new messaging").toBe(m1);
  });
});

describe("requestFirebaseNotificationPermission", () => {
  it("stops when the browser cannot do push", async () => {
    fb.isSupported.mockResolvedValue(false);
    const mod = await load();
    expect(await mod.requestFirebaseNotificationPermission(), "an unsupported browser got a token").toBeUndefined();
    expect(fb.getToken, "a token was asked for anyway").not.toHaveBeenCalled();
  });

  it("stops when there is no messaging (no service worker)", async () => {
    const mod = await load();
    expect(await mod.requestFirebaseNotificationPermission(), "a token came back with no service worker").toBeUndefined();
  });

  it("gets a token, keeps it, and registers it with the market and chat backends", async () => {
    const registration = { active: {} };
    installServiceWorker(registration);
    userId = 7;
    chatUser = { id: 657 };
    const mod = await load();

    const token = await mod.requestFirebaseNotificationPermission();

    expect(token, "the new token was not returned").toBe("token-new");
    expect(
      fb.deleteToken,
      "the token the backends hold was deleted before the new one reached them",
    ).not.toHaveBeenCalled();
    expect(fb.getToken.mock.calls[0]?.[1], "the token was not tied to the service worker").toEqual({
      serviceWorkerRegistration: registration,
    });
    expect(setNotificationPermission, "the permission flag was not set").toHaveBeenCalledWith(true);
    expect(localStorage.getItem("FB-DEVICE-TOKEN"), "the token was not stored").toBe("token-new");
    await vi.waitFor(() =>
      expect(StoreToken, "the chat backend did not get the token").toHaveBeenCalledWith({
        id: 657,
        token: "token-new",
      }),
    );
    const request = fetchData.mock.calls[0]?.[0];
    expect(request?.url, "the market backend did not get the token").toBe("/firebase_device_tokens");
    expect(JSON.parse(request.body).user_id, "the token was registered for the wrong user").toBe(7);
    expect(localStorage.getItem("FBID"), "the market backend's record id was not kept").toBe("55");
  });

  // The old flow deleted the token once a day, before the new one reached the
  // backends. When that registration then failed, the chat backend kept only a
  // dead token, and this device got no chat push until the next page load.
  it("never deletes the token, even when the last one was made days ago", async () => {
    installServiceWorker({ active: {} });
    localStorage.setItem(
      "FBTokenExpiry",
      new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    );
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    expect(
      fb.deleteToken,
      "a days-old token was deleted; the backends were left with a dead token until the new one landed",
    ).not.toHaveBeenCalled();
  });

  // Page load, a chat tap, a sign-in and "notify me" all start this flow, and a
  // chat tap starts it twice. Two runs at once each ask for a token and each
  // register one, so the backends can end up with the wrong one.
  it("shares one run between two calls made at the same moment", async () => {
    installServiceWorker({ active: {} });
    userId = 7;
    chatUser = { id: 657 };
    const mod = await load();

    const [first, second] = await Promise.all([
      mod.requestFirebaseNotificationPermission(),
      mod.requestFirebaseNotificationPermission(),
    ]);

    expect(first, "the first caller got no token").toBe("token-new");
    expect(second, "the second caller got no token").toBe("token-new");
    expect(fb.getToken.mock.calls.length, "Firebase was asked for a token by both callers").toBe(1);
    await vi.waitFor(() =>
      expect(StoreToken, "the chat backend did not get the token").toHaveBeenCalled(),
    );
    expect(StoreToken.mock.calls.length, "the chat backend got the token from both callers").toBe(1);
    expect(fetchData.mock.calls.length, "the market backend got the token from both callers").toBe(1);
  });

  it("starts a new run once the previous one has finished", async () => {
    installServiceWorker({ active: {} });
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await mod.requestFirebaseNotificationPermission();
    expect(fb.getToken.mock.calls.length, "a later call reused a finished run and skipped the token check").toBe(2);
  });

  it("returns nothing and stores nothing when Firebase gives no token", async () => {
    installServiceWorker({ active: {} });
    fb.getToken.mockResolvedValue("");
    const mod = await load();
    expect(await mod.requestFirebaseNotificationPermission(), "an empty token was returned").toBeUndefined();
    expect(localStorage.getItem("FB-DEVICE-TOKEN"), "an empty token was stored").toBeNull();
  });

  it("reports a refused token, clears the permission flag and throws", async () => {
    installServiceWorker({ active: {} });
    const err = new Error("permission denied");
    fb.getToken.mockRejectedValueOnce(err).mockRejectedValueOnce("blocked");
    const mod = await load();
    await expect(mod.requestFirebaseNotificationPermission(), "the refusal was swallowed").rejects.toBe(err);
    await expect(mod.requestFirebaseNotificationPermission(), "the refusal was swallowed").rejects.toBe("blocked");
    expect(setNotificationPermission, "the permission flag was not cleared").toHaveBeenCalledWith(false);
    expect(LogError.mock.calls[0]?.[0]?.error, "the refusal was not reported").toBe("permission denied");
    expect(LogError.mock.calls[2]?.[0]?.error, "a text refusal was not reported").toBe("blocked");
  });

  it("reports a refused market registration and skips the chat backend when there is no chat user", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    installServiceWorker({ active: {} });
    userId = 7;
    fetchData.mockResolvedValueOnce({ success: false, message: "Unauthorized" });
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(LogError.mock.calls[0]?.[0], "the market backend refusal was not reported").toEqual({
      scenario: "Error in requestFirebaseNotificationPermission 2nd Block in firebaseInit",
      error: "Unauthorized",
    });
    expect(StoreToken, "the chat backend was called with no chat user").not.toHaveBeenCalled();
  });

  it("reports a thrown text from the market registration", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    installServiceWorker({ active: {} });
    userId = 7;
    fetchData.mockRejectedValueOnce("offline");
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(LogError.mock.calls[0]?.[0]?.error, "the thrown text was not kept").toBe("offline");
  });
});

// Measured on 2026-12-02 with two real test accounts: the chat backend's
// `POST /api/v1/firebase_tokens` failed on its first try (a Cloudflare 52x or
// the proxy's 503). The app did not try again, so after a token change the
// chat backend would not have this device's token, and no chat push would
// reach it until the next page load or chat tap.
describe("saving the token on the backends", () => {
  const chatSave = { id: 657, token: "token-new" };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    installServiceWorker({ active: {} });
  });

  it("tries the chat backend's save again when it fails", async () => {
    chatUser = { id: 657 };
    StoreToken.mockResolvedValueOnce(false);
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(StoreToken.mock.calls[1]?.[0], "the chat backend's failed save was not tried again").toEqual(chatSave);
    expect(StoreToken.mock.calls[2], "the chat backend's save was tried again after it worked").toBeUndefined();
  });

  it("tries the market backend's save again when it fails", async () => {
    userId = 7;
    fetchData.mockResolvedValueOnce({ success: false, message: "Bad Gateway" });
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(fetchData.mock.calls[1]?.[0]?.url, "the market backend's failed save was not tried again").toBe(
      "/firebase_device_tokens",
    );
    expect(localStorage.getItem("FBID"), "the market backend's record id was not kept after the second try").toBe("55");
  });

  it("waits before it tries again", async () => {
    chatUser = { id: 657 };
    StoreToken.mockResolvedValueOnce(false);
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(StoreToken.mock.calls[1], "the save was tried again with no wait, so a short outage fails it twice").toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(StoreToken.mock.calls[1]?.[0], "the save was not tried again after the wait").toEqual(chatSave);
  });

  it("stops after three tries", async () => {
    chatUser = { id: 657 };
    StoreToken.mockResolvedValue(false);
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(StoreToken.mock.calls[2]?.[0], "the third try did not happen").toEqual(chatSave);
    expect(StoreToken.mock.calls[3], "the save was tried more than three times").toBeUndefined();
  });
});

// Until the chat backend holds this device's token, it cannot push to it. On
// the first "Allow", and after every sign-out and sign-in (sign-out removes the
// push subscription), the token is new, and a message sent before it is saved
// gets no push. The chat is already open by then, so the list must catch up
// once the token is saved.
describe("catching up after a new token reaches the chat backend", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    installServiceWorker({ active: {} });
    chatUser = { id: 657 };
  });

  it("reloads the chat list once the chat backend keeps a token that is new to it", async () => {
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(
      catchUpChatList,
      "the chat backend kept a new token, but the chat list did not reload, so messages sent before the save stay hidden",
    ).toHaveBeenCalled();
  });

  it("does not reload for a token the chat backend already has", async () => {
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    catchUpChatList.mockClear();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(catchUpChatList, "the chat list reloaded on every page load, not only for a new token").not.toHaveBeenCalled();
  });

  it("reloads again after a sign-out, because sign-out forgets the saved token", async () => {
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    catchUpChatList.mockClear();
    localStorage.clear(); // what sign-out does (utils/tinyUtils.tsx, clearAllUserData)
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(catchUpChatList, "after a sign-out the next token save did not catch the chat list up").toHaveBeenCalled();
  });

  it("does not reload when the chat backend did not keep the token", async () => {
    StoreToken.mockResolvedValue(false);
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    await runTokenSaves();
    expect(catchUpChatList, "the chat list reloaded although the chat backend refused the token").not.toHaveBeenCalled();
  });
});

describe("waiting for the service worker", () => {
  it("uses the ready registration when the new one is not active yet", async () => {
    const ready = { active: {} };
    installServiceWorker({ active: null }, ready);
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    expect(fb.getToken.mock.calls[0]?.[1]?.serviceWorkerRegistration, "the ready registration was not used").toBe(
      ready,
    );
  });

  it("returns at once when the worker turns active while the ready promise settles", async () => {
    let reads = 0;
    const registration: any = {
      get active() {
        reads += 1;
        return reads > 1 ? {} : null;
      },
    };
    installServiceWorker(registration);
    const mod = await load();
    expect(await mod.requestFirebaseNotificationPermission(), "the late-active worker was not used").toBe("token-new");
  });

  it("fails when the service worker disappears after messaging was set up", async () => {
    installServiceWorker({ active: {} });
    const mod = await load();
    await mod.requestFirebaseNotificationPermission();
    delete (navigator as any).serviceWorker;
    await expect(mod.requestFirebaseNotificationPermission(), "a missing service worker did not fail").rejects.toThrow(
      "Service worker is not supported in this environment",
    );
  });

  it("fails when the registration has no worker at all", async () => {
    installServiceWorker({ active: null });
    const mod = await load();
    await expect(mod.requestFirebaseNotificationPermission(), "a registration with no worker did not fail").rejects.toThrow(
      "Service worker registration has no worker instance",
    );
  });

  it("waits for the installing worker to become active", async () => {
    let onChange: (() => void) | undefined;
    const worker: any = {
      state: "installing",
      addEventListener: (_t: string, fn: any) => (onChange = fn),
      removeEventListener: vi.fn(),
    };
    const registration: any = { active: null, installing: worker };
    installServiceWorker(registration);
    const mod = await load();
    const done = mod.requestFirebaseNotificationPermission();
    await vi.waitFor(() => expect(onChange, "no statechange listener was added").toBeDefined());
    onChange!(); // still installing — keeps waiting
    worker.state = "activated";
    registration.active = {};
    onChange!();
    expect(await done, "the token was not returned after activation").toBe("token-new");
    expect(worker.removeEventListener, "the statechange listener was not removed").toHaveBeenCalled();
  });

  it("gives up after 8 seconds when the worker never activates", async () => {
    vi.useFakeTimers();
    const worker: any = {
      state: "installing",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    installServiceWorker({ active: null, waiting: worker });
    const mod = await load();
    const done = mod.requestFirebaseNotificationPermission();
    const check = expect(done, "the wait did not time out").rejects.toThrow(
      "Timed out waiting for service worker activation",
    );
    await vi.advanceTimersByTimeAsync(8000);
    await check;
    expect(worker.removeEventListener, "the listener was not removed on timeout").toHaveBeenCalled();
  });
});

describe("setupNetworkRecoveryHandler", () => {
  /** Fire `online` and wait for the async listener to finish its work. */
  const goOnline = async () => {
    window.dispatchEvent(new Event("online"));
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  };

  it("adds the listener only once", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    mod.setupNetworkRecoveryHandler();
    expect(add.mock.calls.filter((c) => c[0] === "online").length, "the online listener was added twice").toBe(1);
    add.mockRestore();
  });

  it("does nothing when push permission is not granted, or Notification is missing", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    await goOnline();
    vi.stubGlobal("Notification", undefined);
    await goOnline();
    expect(fb.getToken, "a token was asked for without permission").not.toHaveBeenCalled();
  });

  it("stops when push is not supported or there is no messaging", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    fb.isSupported.mockResolvedValueOnce(false);
    await goOnline();
    await goOnline(); // supported, but no service worker → no messaging
    expect(fb.getToken, "a token was asked for without messaging").not.toHaveBeenCalled();
  });

  it("stops when Firebase gives no token", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    installServiceWorker({ active: {} });
    fb.getToken.mockResolvedValue(null);
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    await goOnline();
    expect(localStorage.getItem("FB-DEVICE-TOKEN"), "an empty token was stored").toBeNull();
  });

  it("re-registers a rotated token and re-subscribes every tracked topic", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    installServiceWorker({ active: {} });
    const fetchSpy = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchSpy);
    localStorage.setItem("FB-DEVICE-TOKEN", "token-old");
    topics = new Set(["shop-1", "shop-2"]);
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    await goOnline();
    await vi.waitFor(() =>
      expect(
        fetchSpy.mock.calls.map((c: any) => JSON.parse(c[1].body).topic),
        "the tracked topics were not re-subscribed",
      ).toEqual(["shop-1", "shop-2"]),
    );
    expect(localStorage.getItem("FB-DEVICE-TOKEN"), "the new token was not stored").toBe("token-new");
    expect(setNotificationPermission, "the permission flag was not set").toHaveBeenCalledWith(true);
  });

  it("does not re-subscribe when the token did not change, or when no topic is tracked", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    installServiceWorker({ active: {} });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    localStorage.setItem("FB-DEVICE-TOKEN", "token-new");
    topics = new Set(["shop-1"]);
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    await goOnline();
    localStorage.setItem("FB-DEVICE-TOKEN", "token-old");
    topics = new Set();
    await goOnline();
    expect(fetchSpy, "topics were re-subscribed without a rotation").not.toHaveBeenCalled();
  });

  it("reports a failure during the refresh", async () => {
    vi.stubGlobal("Notification", { permission: "granted" });
    installServiceWorker({ active: {} });
    fb.getToken.mockRejectedValueOnce(new Error("boom")).mockRejectedValueOnce("text");
    const mod = await load();
    mod.setupNetworkRecoveryHandler();
    await goOnline();
    await goOnline();
    expect(LogError.mock.calls.map((c) => c[0]), "the refresh failures were not reported").toEqual([
      { scenario: "Error in network recovery FCM refresh", error: "boom" },
      { scenario: "Error in network recovery FCM refresh", error: "text" },
    ]);
  });

  it("does nothing on the server (no window)", async () => {
    const mod = await load();
    vi.stubGlobal("window", undefined);
    expect(() => mod.setupNetworkRecoveryHandler(), "the server call threw").not.toThrow();
  });
});

describe("onMessageListener", () => {
  it("stops when push is not supported, or there is no messaging", async () => {
    fb.isSupported.mockResolvedValueOnce(false);
    const mod = await load();
    expect(await mod.onMessageListener(), "an unsupported browser got a listener").toBeUndefined();
    expect(await mod.onMessageListener(), "no messaging still got a listener").toBeUndefined();
  });

  it("hands each foreground push to the notification handler", async () => {
    installServiceWorker({ active: {} });
    const mod = await load();
    mod.onMessageListener();
    await vi.waitFor(() => expect(fb.onMessage, "no onMessage listener was added").toHaveBeenCalled());
    const callback = fb.onMessage.mock.calls[0][1];
    await callback({ data: { a: 1 } });
    expect(handleNotification.mock.calls[0]?.[1], "the push was not handed on").toEqual({ data: { a: 1 } });
  });
});
