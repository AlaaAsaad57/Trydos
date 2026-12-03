import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../render";
import { routerSpies } from "../../mocks/nextNavigation";

const home = vi.hoisted(() => ({ CheckLogin: vi.fn(), AllowNotifications: vi.fn() }));
vi.mock("services/home", () => ({ default: home }));

const GetCountries = vi.fn();
vi.mock("serverRequests/product", () => ({ GetCountries: (...a: any[]) => GetCountries(...a) }));

const installGlobalErrorListeners = vi.fn();
vi.mock("utils/globalErrorListeners", () => ({
  installGlobalErrorListeners: () => installGlobalErrorListeners(),
}));

const posthog = vi.hoisted(() => ({ posthogInit: vi.fn(), posthogIdentify: vi.fn() }));
vi.mock("utils/posthog", () => posthog);

let userId: string | null = null;
vi.mock("services/auth", () => ({ default: { UserID: () => userId } }));

const getChats = vi.fn();
vi.mock("services/chat", () => ({ default: { getChats: (...a: any[]) => getChats(...a) } }));

const preparePushServiceWorker = vi.fn(async () => {});
vi.mock("utils/pushServiceWorker", () => ({
  preparePushServiceWorker: () => preparePushServiceWorker(),
}));

const showErrorNotification = vi.fn();
vi.mock("@/store/notifications/reducer", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  showErrorNotification: (...a: any[]) => showErrorNotification(...a),
}));

const LogError = vi.fn();
vi.mock("utils/functions", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  LogError: (...a: any[]) => LogError(...a),
}));

// The start flow (Stage 7e part 2) replaced the old country popup; its own
// file has its own tests (tests/components/DemoApp1/AppStartFlow.test.tsx).
vi.mock("components/DemoApp1/AppStartFlow", () => ({
  default: (p: any) => (
    <div
      data-testid="start-flow"
      data-changed={String(p.changed)}
      data-countries={JSON.stringify(p.countries)}
      data-load-failed={String(p.loadFailed)}
      data-words={JSON.stringify(p.words)}
    >
      <button onClick={p.onRetry}>retry</button>
    </div>
  ),
}));
vi.mock("components/DemoApp1/AppSignInAsk", () => ({
  default: (p: any) => <div data-testid="sign-in-ask" data-words={JSON.stringify(p.words)} />,
  // No splash on load here, so the start flow shows only when a country is
  // needed. The splash on every load is tested in AppStartFlow.test.tsx.
  isNoStartPath: () => true,
}));
vi.mock("components/global/NotificationWidget", () => ({
  default: ({ onAllow, onDismiss }: any) => (
    <div data-testid="notification-widget">
      <button onClick={onAllow}>allow</button>
      <button onClick={onDismiss}>dismiss</button>
    </div>
  ),
}));

import Init from "components/Home/Init";

const flush = () => act(async () => {
  await new Promise((r) => setTimeout(r, 0));
});

describe("Init", () => {
  beforeEach(() => {
    userId = null;
    home.CheckLogin.mockReset();
    home.AllowNotifications.mockReset();
    GetCountries.mockReset();
    posthog.posthogInit.mockReset();
    posthog.posthogIdentify.mockReset();
    showErrorNotification.mockReset();
    LogError.mockReset();
    getChats.mockReset();
    preparePushServiceWorker.mockClear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window.navigator as any).cookieEnabled;
  });

  it("checks the session on start, refreshes the page after a token rotation, and installs the error listeners", async () => {
    home.CheckLogin.mockResolvedValue(true);
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(routerSpies.refresh, "a rotated session did not refetch the server parts").toHaveBeenCalled();
    expect(installGlobalErrorListeners, "the global error listeners were not installed").toHaveBeenCalled();
    expect(screen.queryByTestId("start-flow"), "a known country still got the start flow").toBeNull();
    expect(posthog.posthogInit, "the session recorder did not start for a guest").toHaveBeenCalled();
    expect(posthog.posthogIdentify, "a guest was identified").not.toHaveBeenCalled();
  });

  it("does not refresh when the session was not rotated", async () => {
    home.CheckLogin.mockResolvedValue(false);
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(routerSpies.refresh, "the page refreshed without a token rotation").not.toHaveBeenCalled();
  });

  it("offers the start flow on the gb placeholder and reads the countries from the server once", async () => {
    GetCountries.mockResolvedValue([{ iso: "sy", name: "Syria" }]);
    await renderWithProviders(<Init words={{ "Select Your Region": "Pick" }} />);
    await flush();
    expect(GetCountries, "the country list was asked for the wrong locale").toHaveBeenCalledWith({ country: "gb", language: "en" });
    const flow = await screen.findByTestId("start-flow");
    expect(flow.dataset.changed, "the gb placeholder is not treated as no country change").toBe("null");
    expect(JSON.parse(flow.dataset.countries!), "the start flow got the wrong country list").toEqual([{ iso: "sy", name: "Syria" }]);
    expect(JSON.parse(flow.dataset.words!), "the layout's words did not reach the start flow").toEqual({ "Select Your Region": "Pick" });
    expect(sessionStorage.getItem("countries-gb-en"), "the country list was not kept for the session").toBe(
      JSON.stringify([{ iso: "sy", name: "Syria" }]),
    );
  });

  it("uses the country list kept for the session instead of asking again", async () => {
    sessionStorage.setItem("countries-gb-en", JSON.stringify([{ iso: "iq", name: "Iraq" }]));
    await renderWithProviders(<Init />);
    await flush();
    expect(GetCountries, "the server was asked again for a kept list").not.toHaveBeenCalled();
    expect(JSON.parse((await screen.findByTestId("start-flow")).dataset.countries!), "the kept list was not used").toEqual([
      { iso: "iq", name: "Iraq" },
    ]);
  });

  it("logs a country list that cannot be read", async () => {
    GetCountries.mockRejectedValue(new Error("core down"));
    await renderWithProviders(<Init />);
    await flush();
    expect(LogError.mock.calls[0]?.[0].scenario, "a failed country read was not logged").toBe("Init: the country list could not be read");
    expect((await screen.findByTestId("start-flow")).dataset.loadFailed, "the start flow was not told the list failed (A2-21)").toBe("true");
    GetCountries.mockResolvedValue([{ iso: "tr", name: "Turkey" }]);
    fireEvent.click(screen.getByText("retry"));
    await flush();
    expect(GetCountries, "the retry did not read the country list again").toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("start-flow").dataset.loadFailed, "the start flow still shows the failure after a good retry").toBe("false");
  });

  it("shows no start flow on a country address with no flag", async () => {
    await renderWithProviders(<Init />, { country: "sy", search: "keep=1" });
    await flush();
    expect(screen.queryByTestId("start-flow"), "a known country with no popup flag got the start flow").toBeNull();
    expect(GetCountries, "the country list was read with no start flow to show").not.toHaveBeenCalled();
  });

  it("mounts the sign-in request on every page, with the layout's words", async () => {
    await renderWithProviders(<Init words={{ Slide: "Slide" }} />, { country: "sy" });
    expect(JSON.parse(screen.getByTestId("sign-in-ask").dataset.words!), "the sign-in request is missing or lost its words").toEqual({
      Slide: "Slide",
    });
  });

  it("offers the start flow after a country change and strips the cart flag from the address", async () => {
    GetCountries.mockResolvedValue([]);
    await renderWithProviders(<Init />, { country: "sy", search: "changed-country=1&cart=1&x=2" });
    await flush();
    expect((await screen.findByTestId("start-flow")).dataset.changed, "a country change did not reach the start flow").toBe("1");
    expect(window.location.search, "the cart flag was not stripped").toBe("?changed-country=1&x=2");
  });

  it("offers the start flow for no-country, leaving an address with no cart flag alone", async () => {
    GetCountries.mockResolvedValue([]);
    const replace = vi.spyOn(window.history, "replaceState");
    await renderWithProviders(<Init />, { country: "sy", search: "no-country=1" });
    await flush();
    expect(await screen.findByTestId("start-flow"), "no-country did not open the start flow").toBeInTheDocument();
    expect(replace, "an address with nothing to strip was rewritten").not.toHaveBeenCalled();
    replace.mockRestore();
  });

  it("drops the address down to its path when the cart flag was the only one", async () => {
    GetCountries.mockResolvedValue([]);
    await renderWithProviders(<Init />, { search: "cart=1" });
    await flush();
    expect(window.location.search, "the lone cart flag was not stripped").toBe("");
  });

  it("strips the navigation flags from the address", async () => {
    await renderWithProviders(<Init />, { country: "sy", search: "_bypass=1&_t=2&keep=3" });
    await flush();
    expect(window.location.search, "the navigation flags were not stripped").toBe("?keep=3");
    await renderWithProviders(<Init />, { country: "sy", search: "_t=2" });
    await flush();
    expect(window.location.search, "a lone navigation flag was not stripped").toBe("");
  });

  it("warns when cookies are turned off", async () => {
    Object.defineProperty(window.navigator, "cookieEnabled", { value: false, configurable: true });
    await renderWithProviders(<Init />, { country: "sy" });
    expect(showErrorNotification, "no warning with cookies off").toHaveBeenCalledWith("Cookies Is Not Enabled");
  });

  it("identifies a signed-in shopper and turns notifications on when they are already granted", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "granted" });
    home.AllowNotifications.mockResolvedValue(undefined);
    await renderWithProviders(<Init />, { country: "sy", store: { userProfile: { id: 7, name: "", mobilePhone: "" } } });
    await flush();
    expect(posthog.posthogIdentify, "the signed-in shopper was not identified").toHaveBeenCalledWith(7, { name: "Guest", phone: "null" });
    expect(home.AllowNotifications, "granted notifications were not turned on").toHaveBeenCalled();
  });

  it("identifies a named shopper, and logs a failed notification start", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "granted" });
    home.AllowNotifications.mockRejectedValue(new Error("fcm down"));
    await renderWithProviders(<Init />, { country: "sy", store: { userProfile: { id: 7, name: "Sara", mobilePhone: "x" } } });
    await flush();
    expect(posthog.posthogIdentify, "the shopper's name was not sent").toHaveBeenCalledWith(7, { name: "Sara", phone: "x" });
    expect(LogError.mock.calls.map((c) => c[0].scenario), "a failed notification start was not logged").toContain("initPageLoad in Init");
  });

  it("does not turn notifications on without permission, nor on the country picker", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "default" });
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    vi.stubGlobal("Notification", { permission: "granted" });
    GetCountries.mockResolvedValue([]);
    await renderWithProviders(<Init />);
    await flush();
    expect(home.AllowNotifications, "notifications were turned on without permission or over the picker").not.toHaveBeenCalled();
  });

  // Until the page has an onMessage handler, a push to a visible tab is
  // dropped. Push used to start only after the page `load` event, an idle
  // moment and PostHog: several seconds on a slow phone, every page load.
  it("turns granted notifications on right after the session check, without waiting for load, idle or PostHog", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("requestIdleCallback", () => 1);
    Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
    // On this branch Init calls posthogInit at once (the wait for the page
    // load is inside utils/posthog). A PostHog start that never ends shows
    // that push does not wait for it.
    posthog.posthogInit.mockReturnValue(new Promise(() => {}));
    try {
      await renderWithProviders(<Init />, { country: "sy" });
      await flush();
      expect(
        home.AllowNotifications,
        "push waited for page load, an idle moment and PostHog; pushes to the visible tab were dropped meanwhile",
      ).toHaveBeenCalled();
    } finally {
      delete (document as any).readyState;
    }
  });

  // The token registration sends the token to the chat backend only when the
  // chat user is known, and the session check is what loads the chat user.
  it("waits for the session check before turning notifications on", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "granted" });
    let finishCheck: (v: boolean) => void = () => {};
    home.CheckLogin.mockReturnValue(new Promise((resolve) => (finishCheck = resolve)));
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(
      home.AllowNotifications,
      "push started before the session check; the chat backend would not get the token",
    ).not.toHaveBeenCalled();

    await act(async () => finishCheck(false));
    await flush();
    expect(home.AllowNotifications, "push did not start after the session check").toHaveBeenCalled();
  });

  // The service worker took 1.9–9.5 s to install after the "Allow" tap on new
  // browsers (measured 2026-12-02), so the chat sat without a push token. It
  // needs no permission, so it is installed in idle time before the tap.
  it("installs the push service worker in idle time for a signed-in shopper who has not allowed push yet", async () => {
    userId = "u-1";
    vi.stubGlobal("Notification", { permission: "default" });
    let idle: (() => void) | undefined;
    vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
      idle = cb;
      return 1;
    });
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(preparePushServiceWorker, "the worker was installed before the browser was idle").not.toHaveBeenCalled();
    await act(async () => idle?.());
    expect(preparePushServiceWorker, "the push service worker was not installed before the Allow tap").toHaveBeenCalled();
    expect(home.AllowNotifications, "the token step ran although the shopper has not allowed push").not.toHaveBeenCalled();
  });

  // A guest can allow notifications later (product alerts, and the chat after
  // signing in), so a guest needs the worker ready too.
  it("installs the push service worker for a guest too", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
      cb();
      return 1;
    });
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(preparePushServiceWorker, "a guest's Allow tap would wait for the worker to install").toHaveBeenCalled();
  });

  it("waits for the session check before installing the push service worker", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    vi.stubGlobal("requestIdleCallback", (cb: () => void) => {
      cb();
      return 1;
    });
    home.CheckLogin.mockReturnValue(new Promise(() => {}));
    await renderWithProviders(<Init />, { country: "sy" });
    await flush();
    expect(preparePushServiceWorker, "the worker download competed with the session check").not.toHaveBeenCalled();
  });

  describe("catching up the chat list (live chat events come only as pushes)", () => {
    const chatReady = { userChat: { id: 5 }, chat_loading: false };

    const setVisibility = (state: "visible" | "hidden") => {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    };

    afterEach(() => {
      delete (document as any).visibilityState;
    });

    it("reloads the chat list when the network comes back", async () => {
      await renderWithProviders(<Init />, { country: "sy", store: chatReady });
      await flush();

      window.dispatchEvent(new Event("online"));

      expect(
        getChats,
        "the chat list was not reloaded after the network came back; pushes lost offline stay missing",
      ).toHaveBeenCalledWith(true);
    });

    it("reloads the chat list when the tab comes back after 30 s or more, but not after a short look away", async () => {
      await renderWithProviders(<Init />, { country: "sy", store: chatReady });
      await flush();
      const now = vi.spyOn(Date, "now");
      try {
        now.mockReturnValue(1_000);
        setVisibility("hidden");
        now.mockReturnValue(11_000);
        setVisibility("visible");
        expect(getChats, "the chat list was reloaded after only 10 s away").not.toHaveBeenCalled();

        now.mockReturnValue(20_000);
        setVisibility("hidden");
        now.mockReturnValue(60_000);
        setVisibility("visible");
        expect(
          getChats,
          "the chat list was not reloaded after 40 s away; a phone that froze the tab misses those pushes",
        ).toHaveBeenCalledWith(true);
      } finally {
        now.mockRestore();
      }
    });

    it("does not reload a chat list that was never loaded, nor for a shopper with no chat user", async () => {
      await renderWithProviders(<Init />, { country: "sy", store: { userChat: { id: 5 }, chat_loading: true } });
      await flush();
      window.dispatchEvent(new Event("online"));
      expect(getChats, "a chat list that is not loaded (or is loading) was reloaded").not.toHaveBeenCalled();

      await renderWithProviders(<Init />, { country: "sy", store: { userChat: null, chat_loading: false } });
      await flush();
      window.dispatchEvent(new Event("online"));
      expect(getChats, "the chat list was reloaded for a shopper with no chat user").not.toHaveBeenCalled();
    });
  });

  it("skips identify for a signed-in id with no profile and no Notification API", async () => {
    userId = "u-1";
    await renderWithProviders(<Init />, { country: "sy", store: { userProfile: null } });
    await flush();
    expect(posthog.posthogIdentify, "identify ran with no profile").not.toHaveBeenCalled();
  });

  it("turns notifications on from the prompt, logs a failure, and closes the prompt", async () => {
    const setNotificationModal = vi.fn();
    home.AllowNotifications.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("fcm down"));
    await renderWithProviders(<Init />, { country: "sy", store: { isNotificationModal: true, setNotificationModal } });
    fireEvent.click(await screen.findByText("allow"));
    await flush();
    expect(home.AllowNotifications, "Allow did not turn notifications on").toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByText("allow"));
    await flush();
    await waitFor(() =>
      expect(LogError.mock.calls.map((c) => c[0].scenario), "a failed Allow was not logged").toContain("onAllow in Init"),
    );
    fireEvent.click(await screen.findByText("dismiss"));
    expect(setNotificationModal, "Dismiss did not close the prompt").toHaveBeenCalledWith(false);
  });

  // BUG-home-1: Init.tsx wraps `void (async () => { await posthogInit(...) … })()`
  // in a try/catch (lines 124-154). A try/catch cannot see the rejection of a
  // promise it does not await, so a failed PostHog start never reaches LogError
  // — it becomes an unhandled rejection instead.
  it("BUG-home-1: a failed PostHog start is logged", async () => {
    // Keep the rejection this bug produces out of the runner's own error count,
    // then put the runner's listeners back.
    const saved = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    const escaped: unknown[] = [];
    process.on("unhandledRejection", (reason) => escaped.push(reason));
    try {
      posthog.posthogInit.mockRejectedValue(new Error("posthog down"));
      await renderWithProviders(<Init />, { country: "sy" });
      await flush();
      await new Promise((r) => setTimeout(r, 10));
      expect(
        LogError.mock.calls.map((c) => c[0].scenario),
        "a PostHog start failure should be logged as 'Init PostHog in Init'",
      ).toContain("Init PostHog in Init");
    } finally {
      process.removeAllListeners("unhandledRejection");
      saved.forEach((l) => process.on("unhandledRejection", l as any));
    }
  });
});
