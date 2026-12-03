// The boutique header on a boutique's listing page: logo, name and a slider of
// its banners. A boutique without banners gets no header at all.
import { describe, expect, it, vi } from "vitest";

vi.mock("components/clientWrapper/filtersPage/BoutiquePhotoSliderWrapper", () => ({
  default: ({ children }: any) => <div data-pw="slider">{children}</div>,
}));

import ListingBoutiqueSlider from "components/Server/ListingBoutiqueSlider";

import { renderWithProviders } from "../../render";

describe("the boutique header on its listing", () => {
  it("shows the logo, the name and one slide per banner", async () => {
    const element = await ListingBoutiqueSlider({
      boutiquePromise: Promise.resolve({
        name: "Nike",
        icon: "/upload/logo.png",
        banners: [{ file_path: "/upload/a.png" }, { file_path: "/upload/b.png" }],
      }),
    });
    const { container } = await renderWithProviders(element);
    expect(container.querySelector(".boutique-text")?.textContent, "the boutique name is missing").toBe("Nike");
    expect(
      container.querySelectorAll('[data-pw="image_image"]').length,
      "each banner should get its own slide",
    ).toBe(2);
    expect(
      (container.querySelector('[data-pw="banners_length-1"]') as HTMLElement).style.getPropertyValue("--slide-size"),
      "several banners should each take 85% so the next one peeks in",
    ).toBe("85%");
  });

  it("gives a single banner the full width", async () => {
    const element = await ListingBoutiqueSlider({
      boutiquePromise: Promise.resolve({ name: "Nike", banners: [{ file_path: "/upload/a.png" }] }),
    });
    const { container } = await renderWithProviders(element);
    expect(
      (container.querySelector('[data-pw="banners_length-1"]') as HTMLElement).style.getPropertyValue("--slide-size"),
      "one banner should take the full width",
    ).toBe("100%");
  });

  // The app does not resize images (images.unoptimized), so the logo was the
  // original file. Measured on staging: the Marvel Shop logo is several MB, for
  // a box 20px high, and it had not finished loading 12 s after the tap.
  it("asks the media server for a small logo, not the original file", async () => {
    const element = await ListingBoutiqueSlider({
      boutiquePromise: Promise.resolve({
        name: "Marvel Shop",
        icon: "https://media_server.ramaaz.dev/image/upload/boutiques/boutiques/icon/marvel.svg",
        banners: [{ file_path: "/upload/a.png" }],
      }),
    });
    const { container } = await renderWithProviders(element);
    expect(
      container.querySelector('img[alt="Marvel Shop"]')?.getAttribute("src"),
      "a logo drawn 20px high must ask for a resized copy; the original can be several megabytes",
    ).toContain("/upload/w_260,h_40,c_limit");
  });

  it("draws no header for a boutique without banners", async () => {
    const element = await ListingBoutiqueSlider({ boutiquePromise: Promise.resolve({ name: "Nike" }) });
    const { container } = await renderWithProviders(element);
    expect(container.querySelector('[data-pw="boutique_top_icons"]'), "no banners should mean no header").toBeNull();
  });
});
