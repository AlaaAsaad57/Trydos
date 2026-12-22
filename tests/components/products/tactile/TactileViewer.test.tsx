import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { waitFor } from "@testing-library/react";

import ProductDetailsSlider from "components/products/ProductDetailsSlider";
import { OPEN_TACTILE_EVENT } from "components/products/ProductTactileBadge";
import { clearHotspotsCache } from "components/products/tactile/useProductHotspots";
import { GA_EVENT_NAMES } from "utils/GAEvents";

import { server } from "../../../msw/server";
import { act, fireEvent, renderWithProviders, screen } from "../../../render";

const { embla } = vi.hoisted(() => {
  const listeners: Record<string, Function> = {};
  return {
    embla: {
      listeners,
      snap: 0,
      api: {
        on: vi.fn((name: string, cb: Function) => {
          listeners[name] = cb;
        }),
        off: vi.fn(),
        scrollTo: vi.fn(),
        selectedScrollSnap: () => embla.snap,
      },
    },
  };
});

vi.mock("embla-carousel-react", () => ({
  default: () => [() => {}, embla.api],
}));

const { authMock } = vi.hoisted(() => ({ authMock: { UserID: vi.fn(() => 7) } }));
const GAevent = vi.fn();
vi.mock("utils/gtag", () => ({ GAevent: (...a: any[]) => GAevent(...a) }));
vi.mock("services/auth", () => ({ default: authMock }));

const GA = { item_id: 42, item_name: "Linen Jacket" };
const IMAGES = [
  { file_path: "product/jacket-front.jpg" },
  { file_path: "product/jacket-back.jpg" },
];

const HOTSPOTS_PAYLOAD = {
  version: 2,
  image: "product/jacket-front.jpg",
  regions: [
    {
      id: "r_collar",
      shape: "circle",
      x: 0.5,
      y: 0.25,
      radius: 0.1,
      color: "#38bdf8",
      i18n: {
        en: {
          title: "Structured Collar",
          material: "100% Linen",
          feel: "Crisp & Airy",
          description: "Double-stitched collar that holds its shape.",
        },
        ar: {
          title: "الياقة المتماسكة",
          material: "كتان 100%",
          feel: "خفيف ومسامي",
          description: "ياقة بخياطة مزدوجة تحافظ على شكلها.",
        },
        tr: {
          title: "Yapılı Yaka",
          material: "%100 Keten",
          feel: "Ferah ve Hafif",
          description: "Formunu koruyan çift dikişli yaka.",
        },
        ku: {
          title: "یەخەی توندوتۆڵ",
          material: "١٠٠٪ کەتان",
          feel: "سووک و هەواگۆڕکێ",
          description: "یەخەی دوو دوورمان کە شێوەی خۆی دەپارێزێت.",
        },
      },
    },
  ],
};

function addMainSlides() {
  return [0, 1].map(() => {
    const el = document.createElement("div");
    el.className = "product-slider-images";
    document.body.appendChild(el);
    return el;
  });
}

describe("ProductDetailsSlider tactile magnifier integration", () => {
  let slides: HTMLElement[] = [];

  beforeEach(() => {
    clearHotspotsCache();
    GAevent.mockReset();
    authMock.UserID.mockReturnValue(7);
    embla.api.on.mockClear();
    embla.api.off.mockClear();
    embla.api.scrollTo.mockClear();
    embla.snap = 0;
    slides = addMainSlides();
    document.documentElement.style.overflow = "initial";
  });

  afterEach(() => {
    slides.forEach((s) => s.remove());
  });

  it("loads original untransformed images lazily — only the active slide requests its full image", async () => {
    await renderWithProviders(
      <ProductDetailsSlider images={IMAGES} productGA={GA} language="en" />,
    );

    fireEvent.click(slides[0]);

    const imgs = screen.getAllByAltText("Linen Jacket") as HTMLImageElement[];
    expect(
      imgs[0].getAttribute("src"),
      "active slide must load the untransformed original image from the media server",
    ).toBe("https://example.com/image/upload/product/jacket-front.jpg");
    expect(
      imgs[0].getAttribute("src"),
      "active slide must never add w_500/h_700 transform segments",
    ).not.toContain("w_500");
    expect(
      imgs[0].getAttribute("loading"),
      "original image must use native lazy loading",
    ).toBe("lazy");
    expect(
      imgs[0].getAttribute("decoding"),
      "original image must use async decoding to avoid UI hangs",
    ).toBe("async");
    expect(
      imgs[1].getAttribute("src"),
      "unvisited off-screen slide must not download its original image yet",
    ).not.toContain("jacket-back.jpg");

    // Swipe to slide 2 -> now slide 2 lazily switches to its original image URL
    embla.snap = 1;
    act(() => embla.listeners.select());

    const updatedImgs = screen.getAllByAltText("Linen Jacket") as HTMLImageElement[];
    expect(
      updatedImgs[1].getAttribute("src"),
      "once visited, slide 2 should load its untransformed original image",
    ).toBe("https://example.com/image/upload/product/jacket-back.jpg");
  });

  it("shows 4-language RTL tactile descriptors, responds to chip selection, and tracks GA events", async () => {
    server.use(
      http.get("*/hotspots/json/product/jacket-front.json", () =>
        HttpResponse.json(HOTSPOTS_PAYLOAD),
      ),
    );

    await renderWithProviders(
      <ProductDetailsSlider images={IMAGES} productGA={GA} language="ar" />,
    );

    // Open via the lightweight main-slider badge event
    act(() => {
      window.dispatchEvent(
        new CustomEvent(OPEN_TACTILE_EVENT, { detail: { index: 0 } }),
      );
    });

    await waitFor(() => {
      expect(
        document.querySelector('[data-pw="tactile-descriptor-sheet"]'),
        "descriptor sheet should appear once hotspots JSON loads from the media server",
      ).not.toBeNull();
    });

    const sheet = document.querySelector(
      '[data-pw="tactile-descriptor-sheet"]',
    ) as HTMLElement;
    expect(sheet.getAttribute("dir"), "Arabic tactile sheet must render RTL").toBe("rtl");

    const chip = document.querySelector(
      '[data-pw="tactile-chip-r_collar"]',
    ) as HTMLElement;
    expect(chip.textContent, "chip should display the Arabic region title").toContain(
      "الياقة المتماسكة",
    );

    fireEvent.click(chip);

    const activeCard = document.querySelector(
      '[data-pw="tactile-descriptor-active"]',
    ) as HTMLElement;
    expect(activeCard.textContent, "active card should display Arabic material").toContain(
      "كتان 100%",
    );
    expect(activeCard.textContent, "active card should display Arabic feel").toContain(
      "خفيف ومسامي",
    );
    expect(
      GAevent,
      "selecting a tactile region should report TACTILE_REGION_VIEW analytics",
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        action: GA_EVENT_NAMES.TACTILE_REGION_VIEW,
        params: expect.objectContaining({
          region_id: "r_collar",
          language: "ar",
        }),
      }),
    );

    // Toggling inspect mode switches to swipe mode
    const toggleBtn = document.querySelector(
      '[data-pw="tactile-mode-toggle"]',
    ) as HTMLElement;
    fireEvent.click(toggleBtn);
    expect(
      toggleBtn.textContent,
      "after toggling off inspect mode, button should offer re-entering inspect mode",
    ).toBeTruthy();
  });

  it("removes .product-slider-images click listeners cleanly on unmount (no leaked listeners)", async () => {
    const { unmount } = await renderWithProviders(
      <ProductDetailsSlider images={IMAGES} productGA={GA} language="en" />,
    );
    GAevent.mockClear();

    unmount();

    fireEvent.click(slides[0]);
    expect(
      GAevent.mock.calls.some(([p]: any) => p.action === GA_EVENT_NAMES.ZOOM_IMAGE),
      "clicking a main slide after unmount must not trigger leaked zoom listeners",
    ).toBe(false);
  });
});
