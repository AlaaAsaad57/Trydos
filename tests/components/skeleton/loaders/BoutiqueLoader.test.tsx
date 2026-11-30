// The loader shown after a tap on a boutique. It uses the boutique data the tap
// already has (name, logo, banners), so the shopper sees the store at once.
//
// It must look like the store page itself, not like a second page. When the
// real page arrives the loader is swapped for it in one frame. Anything that
// differs at that moment shows as a flash: a picture with another address
// loads again, and a part in another place jumps.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("components/clientWrapper/filtersPage/BoutiquePhotoSliderWrapper", () => ({
  default: ({ children }: any) => <div data-pw="slider">{children}</div>,
}));

import BoutiqueLoader from "components/skeleton/loaders/BoutiqueLoader";
import ListingBoutiqueSlider from "components/Server/ListingBoutiqueSlider";

import { renderWithProviders } from "../../../render";

const media = "https://media_server.ramaaz.dev/image/upload";

// The shape the home page puts on the tap (BoutiqueWrapper's NextLink data).
const boutique = {
  is_boutique: true,
  name: "Marvel Shop",
  icon: `${media}/boutiques/boutiques/icon/marvel.svg`,
  banners: [
    { file_path: `${media}/boutiques/boutiques/front.png` },
    { file_path: `${media}/boutiques/boutiques/inside.png` },
  ],
};

// jsdom has no IntersectionObserver; the header frame watches a sentinel with one.
beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

const pictures = (root: Element, selector: string) =>
  Array.from(root.querySelectorAll(selector)).map((img) => img.getAttribute("src"));

describe("the loader shown after a tap on a boutique", () => {
  // Measured on staging: the loader drew the original banner file (284 KB) and
  // the page drew a resized copy (30 KB). The banner loaded twice, and at the
  // swap it changed size, crop and place (10px from the left, then 48px).
  it("draws the same banner and logo pictures as the store page, so none loads again", async () => {
    const loader = await renderWithProviders(<BoutiqueLoader boutique={boutique} />, {
      country: "sy",
      path: "/filters/boutiques/Marvel-Shop-189",
    });
    const page = await renderWithProviders(
      await ListingBoutiqueSlider({ boutiquePromise: Promise.resolve(boutique) }),
    );

    const pageBanners = pictures(page.container, '[data-pw="image_image"]');
    expect(pageBanners[0], "the store page should draw the boutique's banners").toBeTruthy();
    expect(
      pictures(loader.container, '[data-pw="image_image"]'),
      "the loader must ask for the very same banner files as the page, or each banner loads twice and changes at the swap",
    ).toEqual(pageBanners);

    const pageLogo = page.container.querySelector('img[alt="Marvel Shop"]')?.getAttribute("src");
    expect(pageLogo, "the store page should draw the boutique's logo").toBeTruthy();
    expect(
      loader.container.querySelector('img[alt="Marvel Shop"]')?.getAttribute("src"),
      "the loader must ask for the very same logo file as the page",
    ).toBe(pageLogo);
  });

  it("puts the header in the store page's own frame, with the page's back arrow", async () => {
    const { container } = await renderWithProviders(<BoutiqueLoader boutique={boutique} />, {
      country: "sy",
      path: "/filters/boutiques/Marvel-Shop-189",
    });

    expect(
      container.querySelector(
        '.listing-header [data-pw="boutique_header"] .banner-collapse [data-pw="boutique_top_icons"]',
      ),
      "the logo and name must sit in the same frame as on the store page, or the header moves when the page arrives",
    ).not.toBeNull();
    expect(
      container.querySelector('[data-pw="BackIcon_boutique"]')?.getAttribute("href"),
      "the bar must carry the store page's own back arrow, in its place, going home",
    ).toBe("/sy-en");
    // The page can be shown before its data (NavigationLoaderSafetyNet, 800ms
    // after the address changes). Its bar is empty on the right until the
    // search, sort, filter and share icons arrive. Grey circles here vanished
    // at the swap, and the icons came about 0.5 s later.
    expect(
      container.querySelector('[data-pw="filter_listing_bar"] .react-loading-skeleton'),
      "the bar must look like the page's bar while it loads: no placeholders that vanish at the swap",
    ).toBeNull();
  });
});
