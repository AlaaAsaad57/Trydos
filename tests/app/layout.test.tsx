// The locale root layout (server component) and the locale home page.
//
// The layout is not rendered: it returns the whole <html> document, full of
// client providers. The tests read the element tree it returns instead, which
// is what the framework renders.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { navigationSpies } from "../mocks/nextNavigation";

const spies = vi.hoisted(() => ({
  lang: { current: "sy-en" },
  GetHomeMetaData: vi.fn(),
  LogServerError: vi.fn(),
  // The new bottom bar; a named stand-in so the tree can be searched for it.
  AppShell: function AppShell() {
    return null;
  },
}));

vi.mock("next/root-params", () => ({ lang: async () => spies.lang.current }));
vi.mock("next/font/local", () => ({
  default: (opts: { variable: string }) => ({ variable: opts.variable, className: "font" }),
}));
vi.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
vi.mock("next/script", () => ({ default: () => null }));
vi.mock("serverRequests/meta/StructuredData/Organaization", () => ({ default: () => null }));
vi.mock("serverRequests/meta/StructuredData/Website", () => ({ default: () => null }));
vi.mock("serverRequests/meta/StructuredData/Constants", () => ({
  General_Site_Data: { url: "https://trydos.test", og: "/og.png" },
}));
vi.mock("serverRequests/meta/home", () => ({ GetHomeMetaData: (...a: unknown[]) => spies.GetHomeMetaData(...a) }));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: (...a: unknown[]) => spies.LogServerError(...a) }));
vi.mock("utils/server", () => ({ translateFunction: (key: string, language: string) => `${language}:${key}` }));
for (const path of [
  "components/Home/RedeemedLuckScript",
  "components/Cart/CartProvider",
  "components/Cart/RdbLockGate",
  "components/Home/Init",
  "components/Home/NavbarClient",
  "components/global/NavigationLoaderSafetyNet",
  "components/PathTracker",
  "components/ModalRoute/ModalSlot",
  "components/global/NavigationLoaderGate",
  "components/global/DeferredLayoutClients",
  "components/DemoApp1/screens/AppHomeView",
]) {
  vi.doMock(path, () => ({ default: () => null }));
}
vi.mock("components/DemoApp1/AppShell", () => ({ default: spies.AppShell }));
vi.mock("components/ModalRoute/OverlayVisibility", () => ({
  OverlayVisibilityProvider: () => null,
  MainContent: () => null,
}));

const loadLayout = () => import("app/(client)/[lang]/layout");
const loadHome = () => import("app/(client)/[lang]/page");

/** Find the first element in a tree that matches. */
const find = (node: any, match: (n: any) => boolean): any => {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, match);
      if (hit) return hit;
    }
    return undefined;
  }
  if (match(node)) return node;
  return find(node.props?.children, match);
};

/** Every element in a tree that matches. */
const findAll = (node: any, match: (n: any) => boolean): any[] => {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, match));
  return [...(match(node) ? [node] : []), ...findAll(node.props?.children, match)];
};

/** The elements from the root down to the first one that matches, or undefined. */
const pathTo = (node: any, match: (n: any) => boolean): any[] | undefined => {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = pathTo(child, match);
      if (hit) return hit;
    }
    return undefined;
  }
  if (match(node)) return [node];
  const below = pathTo(node.props?.children, match);
  return below ? [node, ...below] : undefined;
};

// The first import of the layout pulls a large module graph; under a busy
// parallel run it can take longer than one test is allowed, so it is warmed here.
beforeAll(async () => {
  await loadLayout();
  await loadHome();
}, 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  spies.lang.current = "sy-en";
  spies.GetHomeMetaData.mockResolvedValue({ title: "Home" });
});

describe("the locale root layout", () => {
  it("builds one static locale and the site metadata", async () => {
    const layout = await loadLayout();

    expect(layout.generateStaticParams(), "the build does not prerender exactly sy-en").toEqual([{ lang: "sy-en" }]);
    expect(String(layout.metadata.metadataBase), "the metadata base is not the site address").toBe("https://trydos.test/");
    expect(layout.viewport.userScalable, "the page can be zoomed").toBe(false);
  });

  it("answers not-found for a locale segment the app does not serve", async () => {
    spies.lang.current = "zz-qq";
    const { default: RootLayout } = await loadLayout();

    await expect(RootLayout({ children: null, modal: null }), "an unknown locale rendered").rejects.toThrow();
    expect(navigationSpies.notFound, "an unknown locale did not answer not-found").toHaveBeenCalled();
  });

  it("renders the document in the locale language with the five font faces", async () => {
    const { default: RootLayout } = await loadLayout();

    const tree: any = await RootLayout({ children: "page", modal: "modal" });

    expect(tree.type, "the layout does not render an html element").toBe("html");
    expect(tree.props.lang, "the document language is not the sy-en language tag").toBe("en-SY");
    for (const face of ["--Quicksand-Regular", "--Quicksand-Light", "--Quicksand-Medium", "--Quicksand-Bold", "--Quicksand-SemiBold"]) {
      expect(tree.props.className, `the ${face} font face is missing`).toContain(face);
    }
    const body = find(tree, (n) => n.type === "body");
    expect(body.props.className, "an English page is marked right-to-left").not.toContain("text-rtl");
    expect(
      find(tree, (n) => n.props?.id === "image-fallback"),
      "the image fallback script is not in the body",
    ).toBeDefined();
  });

  it.each(["sy-ar", "iq-ku"])("marks the body right-to-left for %s", async (lang) => {
    spies.lang.current = lang;
    const { default: RootLayout } = await loadLayout();

    const tree: any = await RootLayout({ children: null, modal: null });

    expect(find(tree, (n) => n.type === "body").props.className, `${lang} is not marked right-to-left`).toContain(
      "text-rtl",
    );
  });
});

describe("the locale root layout — media and words (Stage 7e part 1)", () => {
  // <link> elements in the HTML, not ReactDOM.preconnect(): from this layout
  // the call only put a hint in the page data, read after the JS loads.
  const preconnectLinks = (tree: any) =>
    findAll(tree, (n) => n.type === "link" && n.props?.rel === "preconnect").map(
      (n) => n.props.href,
    );

  it("opens an early connection to the single media origin", async () => {
    const { default: RootLayout } = await loadLayout();
    const tree: any = await RootLayout({ children: null, modal: null });
    // vitest.config.mts sets NEXT_PUBLIC_MEDIA_SERVER_BASE_URL to https://example.com.
    expect(
      preconnectLinks(tree),
      "the layout has no <link rel=\"preconnect\"> to the media origin (utils/mediaUrl.ts), so the first photo pays DNS + TCP + TLS",
    ).toContain("https://example.com");
  });

  it("opens no connection to the stopped media server", async () => {
    const { default: RootLayout } = await loadLayout();
    const tree: any = await RootLayout({ children: null, modal: null });
    expect(
      preconnectLinks(tree),
      "the layout still connects to media_server.ramaaz.dev, which is switched off; replaceOldMediaHost moves its links to the media base",
    ).not.toContain("https://media_server.ramaaz.dev");
  });

  it("the real layout skips the preview-only words", async () => {
    const { default: RootLayout } = await loadLayout();
    const { default: AppScreens } = await import("components/DemoApp1/AppScreens");
    const tree: any = await RootLayout({ children: null, modal: null });
    const words = find(tree, (n) => n.type === AppScreens)?.props.dictionary ?? {};
    expect("Orders Details" in words, "the real order page has no word for its title").toBe(true);
    expect("Get Started" in words, "a start-flow word (only /demo shows it yet) reached every real page").toBe(false);
    expect("All" in words, "\"All\" is used by the real chat reaction sheet and must stay").toBe(true);
    expect("usd" in words, "\"usd\" is used by the real profile and must stay").toBe(true);
    expect("Home" in words, "the other screen words must stay").toBe(true);
  });

  it("sends the intro words to Init and keeps them out of the screen words", async () => {
    spies.lang.current = "sy-ar";
    const { default: RootLayout } = await loadLayout();
    const { default: AppScreens } = await import("components/DemoApp1/AppScreens");
    const { default: Init } = await import("components/Home/Init");
    const tree: any = await RootLayout({ children: null, modal: null });
    const intro = find(tree, (n) => n.type === Init)?.props.words ?? {};
    expect(intro["Select Your Region"], "the picker's title did not reach Init in the page language").toBe("ar:Select Your Region");
    expect(intro.Syria, "a design country name did not reach Init in the page language").toBe("ar:Syria");
    expect(intro["Soon available"], "More Info's answer did not reach Init").toBe("ar:Soon available");
    expect(intro["Try again"], "the country list retry did not reach Init").toBe("ar:Try again");
    const screenWords = find(tree, (n) => n.type === AppScreens)?.props.dictionary ?? {};
    expect("Select Your Region" in screenWords, "the start flow's words were also sent to the screen mount").toBe(false);
  });

  it("draws the start flow's white in the first HTML on every address, because the splash shows on every full load", async () => {
    const { default: ShellStartCover } = await import("components/DemoApp1/ShellStartCover");
    spies.lang.current = "gb-en";
    let { default: RootLayout } = await loadLayout();
    let tree: any = await RootLayout({ children: null, modal: null });
    expect(findAll(tree, (n) => n.type === ShellStartCover).length, "the gb address has no start cover in its first HTML").toBe(1);
    spies.lang.current = "sy-en";
    ({ default: RootLayout } = await loadLayout());
    tree = await RootLayout({ children: null, modal: null });
    expect(findAll(tree, (n) => n.type === ShellStartCover).length, "a country address has no start cover in its first HTML").toBe(1);
  });
});

describe("the locale root layout and the new bottom bar", () => {
  it("mounts AppShell once, with the six bar words looked up in the page language", async () => {
    spies.lang.current = "sy-ar";
    const { default: RootLayout } = await loadLayout();

    const tree: any = await RootLayout({ children: null, modal: null });

    const shells = findAll(tree, (n) => n.type === spies.AppShell);
    expect(
      shells.map((n) => n.props.dictionary),
      "the layout does not mount exactly one AppShell with the six bar words in Arabic",
    ).toEqual([
      {
        Home: "ar:Home",
        Search: "ar:Search",
        Cart: "ar:Cart",
        Chat: "ar:Chat",
        Profile: "ar:Profile",
        Main: "ar:Main",
      },
    ]);
  });

  it("the layout draws no .home-navbar", async () => {
    const { default: RootLayout } = await loadLayout();

    const tree: any = await RootLayout({ children: null, modal: null });

    expect(
      find(tree, (n) => typeof n.props?.className === "string" && n.props.className.includes("home-navbar")),
      "the layout still draws the old top nav strip (.home-navbar)",
    ).toBeUndefined();
    expect(
      find(tree, (n) => n.props?.["data-pw"] === "NavLogo"),
      "the layout still draws the old top nav logo link",
    ).toBeUndefined();
  });

  it("does not put the page inside a Suspense", async () => {
    const { Suspense } = await import("react");
    const { default: RootLayout } = await loadLayout();
    const pageChild = <p data-testid="page-child" />;

    const tree: any = await RootLayout({ children: pageChild, modal: null });

    const path = pathTo(tree, (n) => n === pageChild);
    expect(path, "the page's children are not in the layout tree").toBeDefined();
    expect(
      path!.some((n) => n.type === Suspense),
      "the page's children are inside a Suspense, so the old pages no longer render on the server first",
    ).toBe(false);
  });
});

describe("the locale home page", () => {
  it("returns the home metadata", async () => {
    const { generateMetadata } = await loadHome();

    expect(await generateMetadata(), "the home metadata was not returned").toEqual({ title: "Home" });
    expect(spies.GetHomeMetaData, "the home metadata was asked for a category").toHaveBeenCalledWith({
      local: "sy-en",
      category: null,
    });
  });

  it("falls back to translated default metadata and reports when the build fails", async () => {
    spies.lang.current = "iq-ar";
    spies.GetHomeMetaData.mockRejectedValue(new Error("meta down"));
    const { generateMetadata } = await loadHome();

    const metadata: any = await generateMetadata();

    expect(spies.LogServerError, "the failed home metadata was not reported").toHaveBeenCalled();
    expect(metadata.title, "the fallback title is not translated").toBe("ar:TryDos - Premium Shopping Experience");
    expect(metadata.openGraph.url, "the fallback address is not the locale home").toBe("https://trydos.test/iq-ar");
    expect(metadata.twitter.images, "the fallback share image is wrong").toEqual(["https://trydos.test/og.png"]);
  });

  it("renders the home view with no category", async () => {
    const { default: HomePage } = await loadHome();

    const tree: any = await HomePage();

    expect(tree.props.slug, "the home view was given a category").toBeNull();
  });
});
