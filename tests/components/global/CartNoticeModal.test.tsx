// The modal for a cart product the seller disabled in the dashboard
// (push type "product no longer available").
//
// A toast fades after a few seconds and could sit behind an open sheet, so the
// shopper could miss that an item left the cart. The modal must stay until the
// shopper closes it, and it must be painted above any sheet or modal that is
// already open. The browser clamps every z-index above 2147483647 to that
// number, so "above" means: the same clamped layer, and later in the document
// (see tests/components/global/NotificationsContainer.test.tsx).
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BottomSheet from "components/global/BottomSheet";
import CartNoticeModal from "components/global/CartNoticeModal";
import { fireEvent, renderWithProviders, screen } from "tests/render";
import { showCartNotice, useNotificationStore } from "store/notifications/reducer";

const MAX_Z_INDEX = 2147483647;

const modal = () =>
  document.querySelector<HTMLElement>('[data-pw="cart-notice-modal"]');
const byPw = (name: string) =>
  document.querySelector<HTMLElement>(`[data-pw="${name}"]`);

beforeEach(() => {
  useNotificationStore.getState().clearCartNotices();
});

describe("the cart-notice modal", () => {
  it("is painted above a bottom sheet that was already open", () => {
    // The real order: the sheet is open first, then the push arrives.
    render(<CartNoticeModal />);
    render(
      <BottomSheet isOpen onClose={() => {}}>
        <p>add to cart</p>
      </BottomSheet>,
    );
    act(() => {
      showCartNotice("Dress is no longer available");
    });

    const sheet = document.querySelector<HTMLElement>(
      "div.fixed.inset-0.z-9999999999",
    );
    expect(
      sheet,
      "the bottom sheet did not render its overlay, so this test never compared anything",
    ).not.toBeNull();

    const layer = modal()?.closest<HTMLElement>("div[style*='z-index']");
    expect(
      layer,
      "the cart-notice modal did not reach the page after showCartNotice",
    ).toBeInstanceOf(HTMLElement);
    expect(
      Number(layer!.style.zIndex),
      `the cart-notice modal is not on the top z-index layer (it asks for ${layer!.style.zIndex})`,
    ).toBe(MAX_Z_INDEX);
    expect(
      Boolean(
        sheet!.compareDocumentPosition(layer!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
      "the cart-notice modal comes before the open bottom sheet in the document, so the sheet covers it",
    ).toBe(true);
  });

  it("shows the text of every disabled product that arrived", async () => {
    await renderWithProviders(<CartNoticeModal />);
    act(() => {
      showCartNotice("Red dress is no longer available");
      showCartNotice("Blue shoes are no longer available");
    });

    expect(
      screen.getByText("Red dress is no longer available"),
      "the first disabled product is missing from the modal",
    ).toBeInTheDocument();
    expect(
      screen.getByText("Blue shoes are no longer available"),
      "the second disabled product is missing from the modal, so a burst of pushes lost one",
    ).toBeInTheDocument();
  });

  it("does not fade on its own", async () => {
    vi.useFakeTimers();
    try {
      await renderWithProviders(<CartNoticeModal />);
      act(() => {
        showCartNotice("Dress is no longer available");
      });
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(
        modal(),
        "the cart-notice modal closed by itself after a minute, like a toast",
      ).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens the cart and closes when the shopper taps View cart", async () => {
    const enableCart = vi.fn();
    await renderWithProviders(<CartNoticeModal />, { store: { enableCart } });
    act(() => {
      showCartNotice("Dress is no longer available");
    });

    fireEvent.click(byPw("cart-notice-view-cart")!);

    expect(enableCart, "View cart did not open the cart").toHaveBeenCalledWith(true);
    expect(modal(), "the modal stayed open after View cart").toBeNull();
  });

  it("closes from the close button and from Escape", async () => {
    const enableCart = vi.fn();
    await renderWithProviders(<CartNoticeModal />, { store: { enableCart } });

    act(() => {
      showCartNotice("Dress is no longer available");
    });
    fireEvent.click(byPw("cart-notice-close")!);
    expect(modal(), "the close button did not close the modal").toBeNull();

    act(() => {
      showCartNotice("Dress is no longer available");
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(modal(), "Escape did not close the modal").toBeNull();

    expect(enableCart, "closing the modal opened the cart").not.toHaveBeenCalled();
  });

  it("shows its title and buttons in Arabic", async () => {
    await renderWithProviders(<CartNoticeModal />, { language: "ar" });
    act(() => {
      showCartNotice("Dress is no longer available");
    });

    expect(
      screen.getByText("لم يعد متوفراً"),
      "the modal title is not translated to Arabic",
    ).toBeInTheDocument();
    expect(
      byPw("cart-notice-view-cart")?.textContent,
      "the View cart button is not translated to Arabic",
    ).toBe("عرض السلة");
  });
});
