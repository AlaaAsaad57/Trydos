// utils/pushServiceWorker.ts — installs the push service worker before the
// shopper taps "Allow".
//
// Measured on 2026-12-02 on new Chrome browsers: after the "Allow" tap, the
// service worker alone took 1.9–9.5 s to install, and only then could the push
// token be made. Until the chat backend has the token, no chat push reaches the
// device. Installing the worker needs no permission, so it can be done before.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LogError = vi.fn();
vi.mock("utils/functions", () => ({ LogError: (e: any) => LogError(e) }));

import { PUSH_SERVICE_WORKER_URL, preparePushServiceWorker } from "utils/pushServiceWorker";

let register: ReturnType<typeof vi.fn>;

const setUp = (options: { permission?: NotificationPermission | null; push?: boolean; worker?: boolean } = {}) => {
  const { permission = "default", push = true, worker = true } = options;
  if (permission === null) vi.stubGlobal("Notification", undefined);
  else vi.stubGlobal("Notification", { permission });
  if (push) vi.stubGlobal("PushManager", function PushManager() {});
  else vi.stubGlobal("PushManager", undefined);
  if (worker) {
    Object.defineProperty(navigator, "serviceWorker", { value: { register }, configurable: true });
  } else {
    delete (navigator as any).serviceWorker;
  }
};

beforeEach(() => {
  LogError.mockReset();
  register = vi.fn(async () => ({}));
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as any).serviceWorker;
});

describe("preparePushServiceWorker", () => {
  it("installs the push service worker when the shopper has not answered the notification question", async () => {
    setUp();
    await preparePushServiceWorker();
    expect(register, "the push service worker was not installed ahead of the Allow tap").toHaveBeenCalledWith(
      PUSH_SERVICE_WORKER_URL,
    );
  });

  it("uses the same service worker the push token is tied to", () => {
    expect(PUSH_SERVICE_WORKER_URL, "the early install would register a different worker").toBe("/firebase-messaging-sw.js");
  });

  it("does nothing when notifications are blocked", async () => {
    setUp({ permission: "denied" });
    await preparePushServiceWorker();
    expect(register, "the worker was installed although the shopper blocked notifications").not.toHaveBeenCalled();
  });

  it("does nothing when notifications are already allowed (the token step installs it on page load)", async () => {
    setUp({ permission: "granted" });
    await preparePushServiceWorker();
    expect(register, "the worker was installed twice on a page load for an allowed shopper").not.toHaveBeenCalled();
  });

  it("does nothing in a browser without push", async () => {
    setUp({ push: false });
    await preparePushServiceWorker();
    expect(register, "the worker was installed in a browser that cannot receive push").not.toHaveBeenCalled();
    setUp({ permission: null });
    await preparePushServiceWorker();
    expect(register, "the worker was installed in a browser without notifications").not.toHaveBeenCalled();
    setUp({ worker: false });
    await expect(preparePushServiceWorker(), "a browser without service workers made it throw").resolves.toBeUndefined();
  });

  it("reports a failed install and does not throw", async () => {
    setUp();
    register.mockRejectedValueOnce(new Error("SecurityError"));
    await expect(preparePushServiceWorker(), "a failed install broke the page").resolves.toBeUndefined();
    expect(LogError.mock.calls[0]?.[0]?.error, "the failed install was not reported").toBe("SecurityError");
  });
});
