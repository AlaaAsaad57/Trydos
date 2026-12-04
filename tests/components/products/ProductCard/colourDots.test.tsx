// The small round colour dots on a product card.
//
// ProductCard used to size the dot's photo (h_60) and then ImageAvatar sized
// it again (h_50,w_50). The URL carried two size groups, so the media server
// did two resizes and sent a 50x60 file for a 35 px circle. ImageAvatar is the
// one place that knows the dot's size, so it alone adds the size group.
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../render";
import { buildListingProduct } from "../../../fixtures/product";

vi.mock("components/products/FlashDealBanner", () => ({ default: () => null }));
vi.mock("hooks/useLuckTimer", () => ({
  useLuckTimer: () => ({ luckActive: false, secondsLeft: 0 }),
}));
vi.mock("components/ServerWrapper/ProductWrapper/ProductPhotosWrapper", () => ({
  default: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("components/global/NextLink", () => ({
  default: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
}));
vi.mock("components/products/ProductLabelsAnimated", () => ({
  ProductLabelsAnimated: () => null,
}));
vi.mock("components/ServerWrapper/ProductWrapper/ProductButtonWrapper", () => ({
  default: () => null,
}));
// The two wrappers only place the dots; draw their children so the real
// ImageAvatar renders.
vi.mock("components/clientWrapper/product/ProductColorsWrapper", () => ({
  default: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("components/ServerWrapper/ProductWrapper/StackedColors", () => ({
  default: ({ children }: any) => <div>{children}</div>,
}));

const { default: ProductCard } = await import("components/products/ProductCard");

describe("the colour dots on a product card", () => {
  it("ask the media server for one size only", async () => {
    await renderWithProviders(
      <ProductCard
        product={buildListingProduct({
          slug: "blue-shirt",
          sync_color_images: [
            { color_name: "navy blue", images: [{ file_path: "/product/navy.jpg" }] },
            { color_name: "red", images: [{ file_path: "/product/red.jpg" }] },
          ] as any,
        })}
        currency={{ exchange_rate: 1, decimal_digits: 0, symbol: "£" }}
        country="gb"
        language="en"
        sliders={false}
        sizesFilters={null}
        fromRecomended={null}
      />,
    );

    // In the test, next/image wraps the address as /_next/image?url=…; read
    // the media server URL itself.
    const dotUrls = [...document.querySelectorAll(".image-avatar img")].map((img) => {
      const src = img.getAttribute("src") ?? "";
      return src.startsWith("/_next/image")
        ? new URLSearchParams(src.split("?")[1]).get("url") ?? ""
        : src;
    });
    const navy = dotUrls.find((url) => url.endsWith("/product/navy.jpg"));
    expect(navy, "the navy colour dot was not drawn").toBeDefined();

    const sizeGroups = navy?.match(/\/upload\/(.*)\/product\//)?.[1];
    expect(
      sizeGroups,
      "the colour dot URL carries two size groups, so the media server does two resizes and sends the wrong size",
    ).toBe("h_50,w_50,c_lpad,b_auto/f_auto/q_auto:good/fl_lossy/so_0");
  });
});
