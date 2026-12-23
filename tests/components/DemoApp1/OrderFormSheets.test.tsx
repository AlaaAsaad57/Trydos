// The orders' forms (Stage 7e part 3, components/DemoApp1/screens/
// OrderFormSheets): the comment sheet sends the stars, the comment and the
// photos to the comments backend, as the old rating sheet did (FR-26).
import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ RateOrderWithhComment: vi.fn(async () => undefined) }));
const track = vi.hoisted(() => vi.fn());

vi.mock("services/order", () => ({ default: api }));
vi.mock("utils/orderFunnel", async (load) => ({
  ...(await load<typeof import("utils/orderFunnel")>()),
  trackOrderMgmt: track,
}));
// The old photo picker (kept, D-6) uploads to the media server; here a button
// stands in for a finished upload of one photo.
vi.mock("components/Orders/UploadImageComponent", () => ({
  default: ({ images, setImages }: { images: string[]; setImages: (v: string[]) => void }) => (
    <button type="button" data-pw="fake-upload" onClick={() => setImages([...images, "rating_orders/one.jpg"])}>
      upload
    </button>
  ),
}));

import OrderFormSheets from "components/DemoApp1/screens/OrderFormSheets";

const line = { id: 11, product_id: 110, variant: "Red-M", image: "p.jpg", product_details: { id: 110, name: "Shirt" } } as any;
const pack = { id: 1, order_group_id: "G-1", owner_id: 3, owner_type: "shop", details: [line] } as any;

const words = { t: (k: string) => k, tr: (k: string) => k, language: "en" } as any;

beforeEach(() => vi.clearAllMocks());

describe("the comment sheet", () => {
  it("the comment sheet saves the comment and one photo", async () => {
    const onDone = vi.fn();
    render(
      <OrderFormSheets
        form={{ kind: "comment", pack, line, stars: 0 }}
        onClose={vi.fn()}
        onDone={onDone}
        onPickAddress={vi.fn()}
        pickedAddressId={null}
        shop={null}
        words={words}
      />,
    );
    const pw = (id: string) => document.querySelector(`[data-pw="${id}"]`) as HTMLElement;
    await waitFor(() => expect(pw("app-order-comment-text"), "the comment sheet should open").not.toBeNull());
    expect(pw("app-order-comment-submit").hasAttribute("disabled"), "with no stars and no comment there is nothing to send").toBe(true);

    fireEvent.click(pw("app-order-comment-star-5"));
    fireEvent.change(pw("app-order-comment-text"), { target: { value: "Great fit" } });
    fireEvent.click(pw("fake-upload"));
    fireEvent.click(pw("app-order-comment-submit"));

    await waitFor(() =>
      expect(api.RateOrderWithhComment, "the sheet should send the rating, the comment and the photo to the comments backend").toHaveBeenCalledWith({
        comment: "Great fit",
        star_rating: 5,
        order_detail_id: 11,
        productId: 110,
        id: null,
        variant: "Red-M",
        owner_id: 3,
        owner_type: "shop",
        images: ["rating_orders/one.jpg"],
      }),
    );
    expect(
      track.mock.calls.find(([e]) => e === "order_item_rated")?.[1],
      "the save should fire order_item_rated with the comment and one photo",
    ).toMatchObject({ star_rating: 5, has_comment: true, image_count: 1, is_edit: false });
    await waitFor(() =>
      expect(
        onDone,
        "after the save the details should read the order again, and the form should hand on the 5 stars it saved for line 11: without them the row keeps the stars of an earlier tap",
      ).toHaveBeenCalledWith({ kind: "refresh", rated: { lineId: 11, stars: 5 } }),
    );
  });
});
