// The order details page (components/setting/orders/OrderDetailsWrapper.tsx).
//
// The page loads one order group, shows the active pack, and opens the
// delivery-worker chat when the pack is on its way (or a return is being
// collected). The heavy children — the chat, the option menus, the return
// confirmation, the items list — are stubbed: each stub exposes the callbacks
// the page hands it as buttons, so a test can drive the page the way the child
// would. Nothing here talks to a network: the order service and fetchData are
// replaced.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const orderService = vi.hoisted(() => ({
  getOrderDetails: vi.fn(),
  GetReturnDetailsForOrderGroup: vi.fn(),
  CancelReturnRequest: vi.fn(),
}));
vi.mock("services/order", () => ({ default: orderService }));

const fetchDataMock = vi.hoisted(() => vi.fn());
vi.mock("utils/fetchData", () => ({
  fetchData: fetchDataMock,
  abortInFlightForLogout: vi.fn(),
}));

vi.mock("services/auth", () => ({ default: { UserID: () => 7 } }));

const trackOrderMgmt = vi.hoisted(() => vi.fn());
vi.mock("utils/orderFunnel", () => ({
  ORDER_MGMT_EVENTS: { ORDER_DETAILS_VIEWED: "order_details_viewed" },
  trackOrderMgmt,
}));

const showErrorNotification = vi.hoisted(() => vi.fn());
vi.mock("store/notifications/reducer", async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, showErrorNotification };
});

const logError = vi.hoisted(() => vi.fn());
vi.mock("utils/functions", async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, LogError: logError };
});

vi.mock("components/skeleton/loaders/OrderDetailsSkeleton", () => ({
  default: () => <div data-testid="order-details-skeleton" />,
}));

vi.mock("components/Chat/ChatWidget", () => ({
  default: ({ isOpen, onClose }: any) => (
    <div data-testid="chat-widget" data-open={String(isOpen)}>
      <button onClick={onClose}>close chat</button>
    </div>
  ),
}));

vi.mock("components/settings/OrderChatIcon", () => ({
  default: ({ getChatWithShipping, id }: any) => (
    <button data-testid="order-chat-icon" data-id={String(id)} onClick={getChatWithShipping}>
      open delivery chat
    </button>
  ),
}));

vi.mock("components/setting/orders/OrderOptionsMenu", () => ({
  default: ({ update, close, onHidden, order }: any) => (
    <div data-testid="order-options-menu" data-order={order.id}>
      <button onClick={() => update()}>menu update</button>
      <button onClick={close}>menu close</button>
      <button onClick={onHidden}>menu hidden</button>
    </div>
  ),
}));

vi.mock("components/setting/orders/OrderItemOptions", () => ({
  default: ({
    close,
    update,
    onOrderEmptied,
    orderItem,
    parentOrder,
    setActivePack,
    setShouldConfirmReturn,
  }: any) => (
    <div
      data-testid="order-item-options"
      data-item={orderItem?.id}
      data-parent-order={String(parentOrder?.id ?? "")}
      data-return-req={String(parentOrder?.return_request_id ?? "")}
    >
      <button onClick={close}>item close</button>
      <button onClick={() => update()}>item update</button>
      <button onClick={onOrderEmptied}>item emptied</button>
      <button
        onClick={() =>
          setActivePack({ ...parentOrder, return_request_id: 83 })
        }
      >
        item set pack return
      </button>
      <button onClick={() => setShouldConfirmReturn({ item: orderItem })}>
        item ask confirm return
      </button>
    </div>
  ),
}));

vi.mock(
  "components/setting/orders/confirmations/OrderItemReturnConfirmationWindow",
  () => ({
    default: ({ callback, close, orderItem }: any) => (
      <div
        data-testid="return-confirmation"
        data-order={String(orderItem?.id ?? "")}
        data-return-req={String(orderItem?.return_request_id ?? "")}
      >
        <button onClick={() => callback()}>confirm return done</button>
        <button onClick={close}>confirm return close</button>
      </div>
    ),
  }),
);

vi.mock("components/Orders/OrderRetailsReturnInfo", () => ({
  default: ({ product, price, callback, return_request_id }: any) => (
    <div
      data-testid="return-info"
      data-status={product.return_status?.value}
      data-price={String(price)}
      data-return-id={String(return_request_id)}
    >
      <button onClick={callback}>return info refresh</button>
    </div>
  ),
}));

vi.mock("components/settings/cards/RateOrderButton", () => ({
  default: ({ setExpanded }: any) => (
    <button onClick={() => setExpanded()}>rate order</button>
  ),
}));

vi.mock("components/settings/cards/OrderItemsList", () => ({
  default: (props: any) => (
    <div data-testid="order-items-list">
      <button onClick={() => props.setExpanded(true)}>expand</button>
      <button onClick={() => props.getOrderDetails()}>list refresh</button>
      <span data-testid="product-url">
        {props.items.map((item: any) => props.getProductUrl(item)).join("|")}
      </span>
      <span data-testid="product-comment">
        {JSON.stringify(props.getProductComment(1001, 1) ?? null)}
      </span>
      <span data-testid="should-show-chat">{String(props.shouldShowChat())}</span>
      <div data-testid="chats">{props.showChats()}</div>
    </div>
  ),
}));

import OrderDetailsWrapper from "components/setting/orders/OrderDetailsWrapper";
import {
  OPEN_DELIVERY_CHAT_EVENT,
  REFRESH_ORDER_DETAILS_EVENT,
  REFRESH_RETURN_DETAILS_EVENT,
} from "utils/notificationEvents";
import { buildOrder, buildOrderLine } from "../../../fixtures/order";
import { routerSpies } from "../../../mocks/nextNavigation";
import { renderWithProviders, screen, userEvent, waitFor, fireEvent } from "../../../render";
import { useAppStore } from "store";

const LOCAL = "gb-en";

function returnEntry(overrides: any = {}) {
  return {
    order_id: 1,
    return_request_id: 50,
    total_returnable_amount: 0,
    description_returnable_amount_less_than_0: "",
    return_request_destination_id: 1,
    status: { name: "pending", value: "pending" },
    order_details: [
      {
        detail_id: 1,
        return_request_id: 50,
        already_return: true,
        return_request_product_id: 900,
        return_request_product_quantity: "1",
      },
    ],
    ...overrides,
  };
}

function storeSpies() {
  return {
    openChat: vi.fn(),
    setIsNavigating: vi.fn(),
    showNotificationIndicator: vi.fn(),
    showNotificaionCircle: [
      { order_id: 999, order_group_id: "other-group" },
      { order_id: 1, order_group_id: "test-order-group" },
    ],
    currency: { symbol: "$" },
    userChat: { id: 5, name: "Me" },
    settings: { starting_setting: { shipping_duration_days: 2 } },
  };
}

async function renderPage(props: Partial<any> = {}, store: any = {}) {
  const spies = storeSpies();
  const result = await renderWithProviders(
    <OrderDetailsWrapper
      order_id={"order_id" in props ? props.order_id : 1}
      isRtl={props.isRtl ?? false}
      local={props.local ?? LOCAL}
      order_group_id={props.order_group_id ?? "test-order-group"}
      order_chat_id={props.order_chat_id ?? null}
    />,
    {
      store: { ...spies, ...store },
      language: props.language ?? "en",
      path: "/settings/orders/test-order-group",
    },
  );
  return { ...result, spies: { ...spies, ...store } };
}

beforeEach(() => {
  orderService.getOrderDetails.mockReset();
  orderService.GetReturnDetailsForOrderGroup.mockReset();
  orderService.CancelReturnRequest.mockReset();
  fetchDataMock.mockReset();
  trackOrderMgmt.mockReset();
  logError.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("an order group that cannot be loaded", () => {
  it("shows the not-found state when the request fails, and its button goes back to the orders list", async () => {
    orderService.getOrderDetails.mockResolvedValue(null);
    await renderPage();

    expect(
      await screen.findByText("Order Not Found"),
      "a failed order request did not show the not-found state",
    ).toBeInTheDocument();

    await userEvent.setup().click(screen.getByText("Go To My Orders"));
    expect(
      routerSpies.replace,
      "the not-found button did not send the shopper to the orders list",
    ).toHaveBeenCalledWith(`/${LOCAL}/settings/orders`);
  });

  it("shows the not-found state for an empty group, in right-to-left for Arabic", async () => {
    orderService.getOrderDetails.mockResolvedValue([]);
    await renderPage({ isRtl: true, local: "gb-ar", language: "ar" });

    await screen.findByText("الذهاب إلى طلباتي");
    const state = document.querySelector('[data-pw="order-not-found"]') as HTMLElement;
    expect(
      state.style.direction,
      "the not-found state is not right-to-left for an Arabic shopper",
    ).toBe("rtl");
  });
});

describe("a pending order group", () => {
  it("shows the skeleton first, then the active pack, and tracks the view once", async () => {
    const orders = [
      buildOrder({ id: 1 }),
      buildOrder({ id: 2, order_group_status: null as any }),
    ];
    orderService.getOrderDetails.mockResolvedValue(orders);
    await renderPage({ order_id: 2 });

    expect(
      screen.getByTestId("order-details-skeleton"),
      "the skeleton is not shown while the order loads",
    ).toBeInTheDocument();
    await screen.findByTestId("order-items-list");

    expect(
      trackOrderMgmt,
      "opening the details page did not record a details-viewed event for pack 2",
    ).toHaveBeenCalledWith("order_details_viewed", expect.objectContaining({ order_id: 2 }));
    expect(
      fetchDataMock,
      "ratings were requested for an order that is not delivered",
    ).not.toHaveBeenCalled();
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "return details were requested for an order with no return request",
    ).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("should-show-chat").textContent,
      "a pending pack offered the delivery chat",
    ).toBe("false");

    // Switching pack from the pack bar.
    await userEvent.setup().click(screen.getByText("1", { selector: "span.bold" }));
    expect(
      screen.getByText("1", { selector: "span.bold" }).parentElement?.className,
      "the tapped pack is not marked as the active one",
    ).toContain("border-[#402cdd]");
  });

  it("builds the product link with colour and size, or plain when there is no variation", async () => {
    const withVariation = buildOrderLine({
      id: 1,
      product_slug: "",
      product_variation_id: 9,
      variation: [{ id: 9, color: { name: "red" }, size: "M" }] as any,
    });
    const variationWithoutValues = buildOrderLine({
      id: 2,
      product_slug: "second",
      product_variation_id: 9,
      variation: [{ id: 8 }] as any,
    });
    const plain = buildOrderLine({ id: 3, product_slug: "third" });
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ details: [withVariation, variationWithoutValues, plain] }),
    ]);
    await renderPage();

    const urls = (await screen.findByTestId("product-url")).textContent?.split("|");
    expect(urls?.[0], "the colour and size did not reach the product link").toBe(
      `/${LOCAL}/products/test-product?color=red&size=M`,
    );
    expect(urls?.[1], "a variation with no colour or size left stray params").toBe(
      `/${LOCAL}/products/second?`,
    );
    expect(urls?.[2], "a product with no variation did not get a plain link").toBe(
      `/${LOCAL}/products/third`,
    );
  });

  it("refetches when the store asks for an update", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    const { store } = await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      store.setState({ shouldUpdateOrders: 1 } as any);
    });

    await waitFor(() =>
      expect(
        orderService.getOrderDetails,
        "a store update request did not reload the order",
      ).toHaveBeenCalledTimes(2),
    );
    expect(
      trackOrderMgmt,
      "a reload recorded a second details-viewed event",
    ).toHaveBeenCalledTimes(1);
  });

  it("logs and recovers when a follow-up request throws", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ order_status: { value: "delivered", label: "Delivered" } }),
    ]);
    fetchDataMock.mockRejectedValue(new Error("ratings down"));
    await renderPage();

    await screen.findByTestId("order-items-list");
    expect(logError, "a failed ratings request was not logged").toHaveBeenCalledWith(
      expect.objectContaining({
        scenario: "Error In getOrderDetails in OrderDetailsWrapper",
      }),
    );
  });
});

describe("the menus on the page", () => {
  it("opens the order menu from the back bar, and the menu can refresh, close, and hide the order", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();

    await user.click(document.querySelector('[data-pw="screen-options-button"]')!);
    expect(
      screen.getByTestId("order-options-menu"),
      "the options icon did not open the order menu",
    ).toBeInTheDocument();

    await user.click(screen.getByText("menu update"));
    expect(
      orderService.getOrderDetails,
      "the order menu update did not reload the order",
    ).toHaveBeenCalledTimes(2);

    await screen.findByTestId("order-items-list");
    await user.click(screen.getByText("menu close"));
    expect(
      screen.queryByTestId("order-options-menu"),
      "closing the order menu left it on screen",
    ).not.toBeInTheDocument();

    await user.click(document.querySelector('[data-pw="screen-options-button"]')!);
    await user.click(screen.getByText("menu hidden"));
    expect(
      routerSpies.replace,
      "hiding the order did not leave for the orders list",
    ).toHaveBeenCalledWith(`/${LOCAL}/settings/orders`);
  });

  it("the back arrow first collapses the expanded view, and only then navigates", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();

    await user.click(screen.getByText("expand"));
    await user.click(document.querySelector('[data-pw="order-details-screen-back-button"]')!);
    expect(
      routerSpies.push,
      "the back arrow navigated while the details were still expanded",
    ).not.toHaveBeenCalled();

    await user.click(document.querySelector('[data-pw="order-details-screen-back-button"]')!);
    expect(
      routerSpies.push,
      "the back arrow did not go back to the orders list once collapsed",
    ).toHaveBeenCalledWith(`/${LOCAL}/settings/orders`);
  });
});

describe("the expanded view", () => {
  it("lists every product with colour, size, cancelled state and the wallet refund note", async () => {
    const cancelled = buildOrderLine({
      id: 1,
      qty: 0,
      product_variation_id: 9,
      variation: [{ id: 9, color: { name: "red" }, size: "M" }] as any,
    });
    const noOffer = buildOrderLine({ id: 2, offer_price: -1 as any });
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({
        payment_method: { value: "wallet", label: "Wallet" },
        details: [cancelled, noOffer],
      }),
    ]);
    await renderPage({ local: "gb-en" });
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    expect(screen.getByText("red"), "the colour of the variation is not shown").toBeInTheDocument();
    expect(screen.getByText("M"), "the size of the variation is not shown").toBeInTheDocument();
    expect(
      screen.getByText("Canceled"),
      "a line with quantity 0 is not marked as cancelled",
    ).toBeInTheDocument();
    expect(
      screen.getByText("Back To Your Wallet"),
      "a cancelled line on a paid order does not say the money goes back to the wallet",
    ).toBeInTheDocument();
    expect(
      document.querySelectorAll('[data-pw="order-product-offer-price"]').length,
      "a line with no offer price still shows a struck-through price",
    ).toBe(1);

    await user.click(document.querySelectorAll('[data-pw="order-item-options"]')[0]);
    expect(
      screen.getByTestId("order-item-options").dataset.item,
      "the item options did not open for the tapped line",
    ).toBe("1");

    await user.click(screen.getByText("item update"));
    expect(
      orderService.getOrderDetails,
      "the item options update did not reload the order",
    ).toHaveBeenCalledTimes(2);
  });

  it("the item options can close and can send the shopper away when the order is emptied", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    await renderPage({ isRtl: true, local: "gb-ar", language: "ar" });
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    await user.click(document.querySelector('[data-pw="order-item-options"]')!);
    await user.click(screen.getByText("item close"));
    expect(
      screen.queryByTestId("order-item-options"),
      "closing the item options left them on screen",
    ).not.toBeInTheDocument();

    await user.click(document.querySelector('[data-pw="order-item-options"]')!);
    await user.click(screen.getByText("item emptied"));
    expect(
      routerSpies.replace,
      "emptying the order did not leave for the orders list",
    ).toHaveBeenCalledWith("/gb-ar/settings/orders");
  });

  it("offers to cancel and to confirm a return, and cancelling calls the service with every request id", async () => {
    const order = buildOrder({
      edit_return_request: true,
      order_has_return_request: true,
      return_request_id: 50,
    } as any);
    orderService.getOrderDetails.mockResolvedValue([order]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [
        returnEntry({ status: { name: "draft", value: null } }),
      ],
    });
    let resolveCancel: () => void = () => {};
    orderService.CancelReturnRequest.mockImplementation(
      () => new Promise<void>((resolve) => (resolveCancel = resolve)),
    );
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    expect(
      screen.getByTestId("return-info").dataset.returnId,
      "the return info did not get the return line id",
    ).toBe("900");

    await user.click(screen.getByText("Confirm Return Request"));
    expect(
      screen.getByTestId("return-confirmation"),
      "the confirm-return link did not open the confirmation",
    ).toBeInTheDocument();
    await user.click(screen.getByText("confirm return close"));
    expect(
      screen.queryByTestId("return-confirmation"),
      "closing the confirmation left it on screen",
    ).not.toBeInTheDocument();

    await user.click(screen.getByText("Confirm Return Request"));
    fireEvent.click(document.querySelector(".opacity-40")!);
    expect(
      screen.queryByTestId("return-confirmation"),
      "tapping the backdrop did not close the confirmation",
    ).not.toBeInTheDocument();

    await user.click(screen.getByText("Confirm Return Request"));
    await user.click(screen.getByText("confirm return done"));
    await waitFor(() =>
      expect(
        orderService.getOrderDetails,
        "finishing the confirmation did not reload the order",
      ).toHaveBeenCalledTimes(2),
    );
    await screen.findByTestId("order-items-list");
    await user.click(screen.getByText("expand"));

    await user.click(screen.getByText("Cancel Return Request"));
    expect(
      orderService.CancelReturnRequest,
      "cancelling the return did not send every return request id",
    ).toHaveBeenCalledWith({ return_request_id: [50] });
    await act(async () => resolveCancel());
    await waitFor(() =>
      expect(
        orderService.getOrderDetails,
        "cancelling the return did not reload the order",
      ).toHaveBeenCalledTimes(3),
    );

    await screen.findByTestId("order-items-list");
    await user.click(screen.getByText("expand"));
    await user.click(screen.getByText("return info refresh"));
    expect(
      orderService.getOrderDetails,
      "the return info refresh did not reload the order",
    ).toHaveBeenCalledTimes(4);
  });

  it("logs a failed return cancel and does not offer confirm when every pack forbids edits", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ edit_return_request: true, order_has_return_request: true, return_request_id: 50 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [returnEntry({ status: { name: "x", value: null } })],
    });
    orderService.CancelReturnRequest.mockRejectedValue(new Error("cancel refused"));
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    await user.click(screen.getByText("Cancel Return Request"));
    await waitFor(() =>
      expect(logError, "a refused return cancel was not logged").toHaveBeenCalledWith(
        expect.objectContaining({
          scenario: "Error In CancelReturnRequest in OrderDetailsWrapper",
        }),
      ),
    );
    expect(
      screen.getByText("Cancel Return Request"),
      "the cancel link did not come back after the cancel failed",
    ).toBeInTheDocument();
  });

  it("hides confirm and cancel when no pack may edit its return, and a return with no ids cancels nothing", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ edit_return_request: false, return_request_id: 50 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [
        returnEntry({
          status: { name: "x", value: null },
          order_details: [{ detail_id: 1, already_return: true, return_request_id: null }],
        }),
      ],
    });
    await renderPage();
    await screen.findByTestId("order-items-list");
    await userEvent.setup().click(screen.getByText("expand"));

    expect(
      screen.queryByText("Confirm Return Request"),
      "confirm was offered although no pack may edit its return",
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Cancel Return Request"),
      "cancel was offered although the pack may not edit its return",
    ).not.toBeInTheDocument();
  });

  it("shows Back To Your Wallet beside the price when product is returned to location", async () => {
    const returned = buildOrderLine({ id: 1, qty: 1 });
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({
        return_request_id: 50,
        order_has_return_request: true,
        details: [returned],
      } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [
        returnEntry({
          order_id: 1,
          status: { name: "returned_to_location", value: "returned_to_location" },
          order_details: [{ detail_id: 1, already_return: true, return_request_id: 99 }],
        }),
      ],
    });
    await renderPage({ local: "gb-en" });
    await screen.findByTestId("order-items-list");
    await userEvent.setup().click(screen.getByText("expand"));

    expect(screen.getByText("Back To Your Wallet")).toBeInTheDocument();
  });
});

describe("the delivery chat", () => {
  const outForDelivery = () =>
    buildOrder({ order_status: { value: "out_for_delivery", label: "Out" } });

  it("offers the chat for a pack out for delivery and opens an existing channel with the worker renamed", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    fetchDataMock.mockResolvedValue({
      success: true,
      data: {
        chat_participant: { id: 77 },
        channel: {
          id: "c1",
          channel_members: [
            { user_id: 5, user: { name: "Me" } },
            { user_id: 8, user: { name: "Real Name", phone: "x" } },
          ],
          messages: [
            { id: "late", created_at: "2030-01-02" },
            { id: "early", created_at: "2030-01-01" },
          ],
        },
      },
    });
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");

    await userEvent.setup().click(screen.getByTestId("order-chat-icon"));

    await waitFor(() =>
      expect(spies.openChat, "the delivery chat was not opened").toHaveBeenCalled(),
    );
    const chat = spies.openChat.mock.calls[0][0];
    expect(
      chat.channel_members[1].user.name,
      "the delivery worker is not shown under the neutral name",
    ).toBe("Delivery Worker");
    expect(chat.channel_members[0].user.name, "the shopper's own name was replaced").toBe("Me");
    expect(
      chat.messages.map((m: any) => m.id),
      "the chat messages are not sorted oldest first",
    ).toEqual(["early", "late"]);
    expect(
      spies.showNotificationIndicator,
      "the notification dot for this order was not cleared, or another order's dot was dropped",
    ).toHaveBeenCalledWith([{ order_id: 999, order_group_id: "other-group" }]);
    expect(
      screen.getByTestId("chat-widget").dataset.open,
      "the chat widget is not open",
    ).toBe("true");
    expect(routerSpies.replace, "the chat query was not cleared from the address").toHaveBeenCalled();

    await userEvent.setup().click(screen.getByText("close chat"));
    expect(
      screen.getByTestId("chat-widget").dataset.open,
      "closing the chat did not close it",
    ).toBe("false");
  });

  it("builds a new chat when the worker has no channel yet, and handles a channel with no messages", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    fetchDataMock.mockResolvedValueOnce({
      success: true,
      data: { chat_participant: { id: 77 }, recipient: { id: 8 }, channel: null },
    });
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByTestId("order-chat-icon"));

    await waitFor(() => expect(spies.openChat).toHaveBeenCalled());
    const chat = spies.openChat.mock.calls[0][0];
    expect(chat.id, "a new chat did not get its participant-based id").toBe("ch-77");
    expect(
      chat.channel_members[1].user_id,
      "the new chat does not name the delivery worker as recipient",
    ).toBe(8);

    fetchDataMock.mockResolvedValueOnce({
      success: true,
      data: { chat_participant: { id: 77 }, channel: { channel_members: [] } },
    });
    await user.click(screen.getByTestId("order-chat-icon"));
    await waitFor(() => expect(spies.openChat).toHaveBeenCalledTimes(2));
    expect(
      spies.openChat.mock.calls[1][0].messages,
      "a channel with no messages did not get an empty list",
    ).toEqual([]);
  });

  it("logs a refused chat request, and stays quiet on an aborted one", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    fetchDataMock.mockResolvedValueOnce({ success: false, message: "no worker" });
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByTestId("order-chat-icon"));

    await waitFor(() =>
      expect(logError, "a refused chat request was not logged").toHaveBeenCalledWith(
        expect.objectContaining({
          scenario: "Error In getChatWithShipping in OrderDetailsWrapper",
        }),
      ),
    );

    logError.mockClear();
    const abort = new Error("aborted");
    abort.name = "AbortError";
    fetchDataMock.mockRejectedValueOnce(abort);
    await user.click(screen.getByTestId("order-chat-icon"));
    await waitFor(() => expect(fetchDataMock).toHaveBeenCalledTimes(2));
    expect(logError, "an aborted chat request was logged as an error").not.toHaveBeenCalled();
    expect(spies.openChat, "a failed chat request opened a chat").not.toHaveBeenCalled();
  });

  it("tells the shopper when the chat backend refuses inside a 200 (isSuccessful: false)", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    // fetchData calls any 2xx a success, so the refusal arrives with
    // `success: true`. Only `isSuccessful` says what happened.
    fetchDataMock.mockResolvedValueOnce({
      success: true,
      isSuccessful: false,
      hasContent: false,
      code: 404,
      message: "Recipient user not found",
      data: false,
    });
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");
    await userEvent.setup().click(screen.getByTestId("order-chat-icon"));

    // translateFunction title-cases English, so the case is not checked.
    await waitFor(() =>
      expect(
        showErrorNotification,
        "the shopper saw no error when the chat backend refused to find the delivery worker",
      ).toHaveBeenCalledWith(expect.stringMatching(/^could not open the chat$/i)),
    );
    expect(
      fetchDataMock.mock.calls[0][0].noMessage,
      "fetchData may show the backend's English text as a success toast beside the error",
    ).toBe(true);
    expect(spies.openChat, "a refused chat request opened a chat").not.toHaveBeenCalled();
  });

  it("opens the chat on load when the address names an out-for-delivery pack", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    fetchDataMock.mockResolvedValue({
      success: true,
      data: { chat_participant: { id: 1 }, recipient: { id: 8 } },
    });
    const { spies } = await renderPage({ order_chat_id: 1 });

    await waitFor(() =>
      expect(spies.openChat, "the chat named in the address did not open").toHaveBeenCalled(),
    );
    const body = JSON.parse(fetchDataMock.mock.calls[0][0].body);
    expect(body, "the chat request did not ask for this order").toEqual({
      original_user_id: 7,
      order_id: 1,
    });
  });

  it("opens the return chat on load for a return being collected, and offers it on the pack", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ return_request_id: 50 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [returnEntry({ status: { name: "out", value: "out_for_return" } })],
    });
    fetchDataMock.mockResolvedValue({
      success: true,
      data: { chat_participant: { id: 1 }, recipient: { id: 8 } },
    });
    const { spies } = await renderPage({ order_chat_id: 50 });

    await waitFor(() => expect(spies.openChat).toHaveBeenCalled());
    const body = JSON.parse(fetchDataMock.mock.calls[0][0].body);
    expect(body, "the return chat did not name the return and its parent pack").toEqual({
      original_user_id: 7,
      order_id: 50,
      parent_order_id: 1,
    });
    expect(
      screen.getByTestId("should-show-chat").textContent,
      "a return out for collection did not offer the chat with its return id",
    ).toBe("50");
  });

  it("does nothing for an address chat id that names no pack, or a pack not on its way", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    await renderPage({ order_chat_id: 404 });
    await screen.findByTestId("order-items-list");

    window.dispatchEvent(
      new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
        detail: { order_group_id: "test-order-group", chat_id: 1 },
      }),
    );
    window.dispatchEvent(
      new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
        detail: { order_group_id: "other-group", chat_id: 1 },
      }),
    );
    window.dispatchEvent(new CustomEvent(OPEN_DELIVERY_CHAT_EVENT));
    expect(fetchDataMock, "a chat was requested for a pack that is not on its way").not.toHaveBeenCalled();
  });

  it("opens the chat when the service worker asks the open tab to", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    fetchDataMock.mockResolvedValue({
      success: true,
      data: { chat_participant: { id: 1 }, recipient: { id: 8 } },
    });
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
          detail: { order_group_id: "test-order-group", chat_id: 1 },
        }),
      );
    });
    await waitFor(() =>
      expect(spies.openChat, "the service-worker event did not open the chat").toHaveBeenCalled(),
    );
  });

  it(
    "BUG-settings-1: the address chat id for a second pack's return opens that return's chat, not the first return's status",
    async () => {
      orderService.getOrderDetails.mockResolvedValue([
        buildOrder({ id: 1, return_request_id: 50 } as any),
        buildOrder({ id: 2, return_request_id: 60 } as any),
      ]);
      orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
        return_requests_data: [
          returnEntry({ order_id: 1, return_request_id: 50, status: { name: "p", value: "pending" } }),
          returnEntry({ order_id: 2, return_request_id: 60, status: { name: "o", value: "out_for_return" } }),
        ],
      });
      fetchDataMock.mockResolvedValue({
        success: true,
        data: { chat_participant: { id: 1 }, recipient: { id: 8 } },
      });
      const { spies } = await renderPage({ order_id: 1, order_chat_id: 60 });
      await screen.findByTestId("order-items-list");

      await waitFor(() =>
        expect(
          spies.openChat,
          "the chat for pack 2's return, which is out for collection, did not open",
        ).toHaveBeenCalled(),
      );
    },
  );

  it("refreshes return details in place when a delivery-worker message arrives while the return is still pending", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({
        id: 1,
        return_request_id: 50,
        order_has_return_request: true,
        edit_return_request: true,
      } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
      ],
    }).mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
      ],
    });
    await renderPage();
    await screen.findByTestId("order-items-list");
    await userEvent.setup().click(screen.getByText("expand"));

    expect(
      screen.getByTestId("should-show-chat").textContent,
      "chat icon should stay hidden while return is pending",
    ).toBe("false");
    expect(screen.getByTestId("return-info").dataset.status).toBe("pending");
    expect(
      screen.getByText("Cancel Return Request"),
      "cancel link should be visible while return is pending and editable",
    ).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });

    await waitFor(() =>
      expect(
        screen.getByTestId("should-show-chat").textContent,
        "return status refresh did not reveal the delivery chat button",
      ).toBe("50"),
    );
    expect(screen.getByTestId("return-info").dataset.status).toBe("out_for_return");
    expect(
      screen.queryByText("Cancel Return Request"),
      "stale edit_return_request left Cancel Return Request visible after moving to out_for_return",
    ).not.toBeInTheDocument();
    expect(
      orderService.getOrderDetails,
      "refreshing return details should not reload the entire order",
    ).toHaveBeenCalledTimes(1);
    expect(orderService.GetReturnDetailsForOrderGroup).toHaveBeenCalledTimes(2);

    // Another message once already `out_for_return` should not refetch again.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "an already out_for_return request triggered a redundant refetch",
    ).toHaveBeenCalledTimes(2);
  });

  it("ignores return-refresh events for other order groups, non-return packs, cross-table ID collisions, and terminal statuses, and deduplicates in-flight refreshes", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({
        id: 50,
        order_status: { value: "out_for_delivery", label: "Out for delivery" },
      } as any),
      buildOrder({ id: 51, return_request_id: 50 } as any),
      buildOrder({ id: 52, return_request_id: 60 } as any),
    ]);
    let resolveRefresh!: (val: any) => void;
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 51, return_request_id: 50, status: { name: "pending", value: "pending" } }),
        returnEntry({ order_id: 52, return_request_id: 60, status: { name: "returned_to_location", value: "returned_to_location" } }),
      ],
    }).mockImplementationOnce(
      () => new Promise((resolve) => (resolveRefresh = resolve)),
    );
    await renderPage({ order_id: 50 });
    await screen.findByTestId("order-items-list");

    await act(async () => {
      // Other group
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "other-group", order_id: 51, chat_id: 50 },
        }),
      );
      // Cross-table ID collision: Pack 50 (out_for_delivery, no return) has
      // id === Pack 51's return_request_id (50). Must NOT refresh Pack 51.
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 50, chat_id: 50 },
        }),
      );
      // Terminal return status on Pack 52 must NOT refetch
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 52, chat_id: 60 },
        }),
      );
    });
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "unrelated, colliding, or terminal return events triggered a refetch",
    ).toHaveBeenCalledTimes(1);

    // Two messages arriving back-to-back for Pack 51's pending return share one in-flight request.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 51, chat_id: 50 },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 51, chat_id: 50 },
        }),
      );
    });
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "back-to-back messages did not share one in-flight refresh",
    ).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh({
        return_requests_data: [
          returnEntry({ order_id: 51, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
          returnEntry({ order_id: 52, return_request_id: 60, status: { name: "returned_to_location", value: "returned_to_location" } }),
        ],
      });
    });
    await userEvent.setup().click(screen.getByText("51"));
    await waitFor(() =>
      expect(screen.getByTestId("should-show-chat").textContent).toBe("50"),
    );
  });

  it("does not refetch return details for a normal out_for_delivery order with no return request", async () => {
    orderService.getOrderDetails.mockResolvedValue([outForDelivery()]);
    await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 1 },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group" },
        }),
      );
    });
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "a normal out_for_delivery order with no return request fetched return details",
    ).not.toHaveBeenCalled();
  });

  it("refreshes a second pack's pending return when chat_id is omitted and the first pack is already out_for_return", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ id: 1, return_request_id: 50 } as any),
      buildOrder({ id: 2, return_request_id: 60 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
        returnEntry({ order_id: 2, return_request_id: 60, status: { name: "pending", value: "pending" } }),
      ],
    }).mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
        returnEntry({ order_id: 2, return_request_id: 60, status: { name: "out_for_return", value: "out_for_return" } }),
      ],
    });
    await renderPage({ order_id: 2 });
    await screen.findByTestId("order-items-list");
    expect(screen.getByTestId("should-show-chat").textContent).toBe("false");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group" },
        }),
      );
    });

    await waitFor(() =>
      expect(
        screen.getByTestId("should-show-chat").textContent,
        "omitted chat_id stopped at pack 1 instead of refreshing pack 2's pending return",
      ).toBe("60"),
    );
  });

  it("keeps existing return data when refresh returns null/undefined, malformed object, or rejects", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ id: 1, return_request_id: 50 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
      ],
    })
      .mockResolvedValueOnce(undefined as any)
      .mockResolvedValueOnce({} as any)
      .mockRejectedValueOnce(new Error("return api down"));
    await renderPage();
    await screen.findByTestId("order-items-list");
    await userEvent.setup().click(screen.getByText("expand"));

    for (let i = 0; i < 3; i++) {
      await act(async () => {
        window.dispatchEvent(
          new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
            detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
          }),
        );
      });
    }

    await waitFor(() =>
      expect(logError).toHaveBeenCalledWith(
        expect.objectContaining({
          scenario: "Error In refreshReturnDetails in OrderDetailsWrapper",
        }),
      ),
    );
    expect(
      screen.getByTestId("return-info").dataset.status,
      "an empty, malformed, or failed refresh wiped existing return data",
    ).toBe("pending");
  });

  it("does not let a slower initial getOrderDetails() overwrite a fresher out_for_return refresh", async () => {
    let resolveRatings!: (val: any) => void;
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({
        id: 1,
        order_status: { value: "delivered", label: "Delivered" },
        return_request_id: 50,
      } as any),
    ]);
    fetchDataMock.mockImplementationOnce(
      () => new Promise((resolve) => (resolveRatings = resolve)),
    );
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
      ],
    }).mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
      ],
    });

    await renderPage();
    // Wait until getOrderDetails() has kicked off returnPromise AND React has
    // committed setOrderData(data) while ratingsPromise is still pending.
    await waitFor(() =>
      expect(orderService.GetReturnDetailsForOrderGroup).toHaveBeenCalledTimes(1),
    );
    await act(async () => {
      await Promise.resolve();
    });

    // Delivery-worker message arrives while initial ratingsPromise is still in flight.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });
    await waitFor(() =>
      expect(orderService.GetReturnDetailsForOrderGroup).toHaveBeenCalledTimes(2),
    );

    // Now the slower initial getOrderDetails() finishes with the older `pending` return response.
    await act(async () => {
      resolveRatings({ data: { comments: [] } });
    });
    await screen.findByTestId("order-items-list");

    expect(
      screen.getByTestId("should-show-chat").textContent,
      "slower getOrderDetails() reverted out_for_return back to pending",
    ).toBe("50");
  });

  it("refreshes a stale pending return before opening chat on OPEN_DELIVERY_CHAT_EVENT, shares in-flight refresh, avoids duplicate opens, and preserves live notification dots", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ id: 1, return_request_id: 50 } as any),
    ]);
    let resolveRefresh!: (val: any) => void;
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
      ],
    }).mockImplementationOnce(
      () => new Promise((resolve) => (resolveRefresh = resolve)),
    );
    let resolveChatFetch!: (val: any) => void;
    fetchDataMock.mockImplementationOnce(
      () => new Promise((resolve) => (resolveChatFetch = resolve)),
    );
    const { spies } = await renderPage();
    await screen.findByTestId("order-items-list");

    // Foreground message starts a refresh; two rapid OS notification clicks arrive while it is in flight.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_RETURN_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });
    expect(
      orderService.GetReturnDetailsForOrderGroup,
      "OPEN_DELIVERY_CHAT_EVENT did not reuse the in-flight return refresh",
    ).toHaveBeenCalledTimes(2);

    // Another order's notification dot arrives while the refresh is in flight.
    useAppStore.setState({
      showNotificaionCircle: [
        { order_id: 999, chat_id: 999, order_group_id: "other-group" },
        { order_id: 888, chat_id: 888, order_group_id: "third-group" },
        { order_id: 50, chat_id: 50, order_group_id: "test-order-group" },
      ],
    });

    await act(async () => {
      resolveRefresh({
        return_requests_data: [
          returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
        ],
      });
    });

    await waitFor(() =>
      expect(
        fetchDataMock,
        "rapid OPEN_DELIVERY_CHAT_EVENT clicks should only trigger one chat fetch",
      ).toHaveBeenCalledTimes(1),
    );
    expect(
      spies.showNotificationIndicator,
      "clearing this order's dot dropped another order's dot added while refreshing",
    ).toHaveBeenCalledWith([
      { order_id: 999, chat_id: 999, order_group_id: "other-group" },
      { order_id: 888, chat_id: 888, order_group_id: "third-group" },
    ]);

    await act(async () => {
      resolveChatFetch({
        success: true,
        data: { chat_participant: { id: 1 }, recipient: { id: 8 } },
      });
    });

    await waitFor(() =>
      expect(
        spies.openChat,
        "stale pending return did not refresh and open chat on OPEN_DELIVERY_CHAT_EVENT",
      ).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByTestId("should-show-chat").textContent).toBe("50");
  });

  it("does not open chat on OPEN_DELIVERY_CHAT_EVENT when refreshed status is still pending or after unmount", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ id: 1, return_request_id: 50 } as any),
    ]);
    let resolveUnmountedRefresh!: (val: any) => void;
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValueOnce({
      return_requests_data: [
        returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
      ],
    })
      .mockResolvedValueOnce({
        return_requests_data: [
          returnEntry({ order_id: 1, return_request_id: 50, status: { name: "pending", value: "pending" } }),
        ],
      })
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveUnmountedRefresh = resolve)),
      );
    const { spies, unmount } = await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });
    expect(
      fetchDataMock,
      "chat opened although refreshed return status is still pending",
    ).not.toHaveBeenCalled();

    // Trigger another refresh and unmount before it resolves.
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(OPEN_DELIVERY_CHAT_EVENT, {
          detail: { order_group_id: "test-order-group", order_id: 1, chat_id: 50 },
        }),
      );
    });
    unmount();
    await act(async () => {
      resolveUnmountedRefresh({
        return_requests_data: [
          returnEntry({ order_id: 1, return_request_id: 50, status: { name: "out_for_return", value: "out_for_return" } }),
        ],
      });
    });
    expect(
      spies.openChat,
      "chat opened after the order details page unmounted",
    ).not.toHaveBeenCalled();
  });
});

// The service worker sends this when the shopper clicks an order-status
// notification and this tab is already open on that order: the tab must load
// the order again, so it shows the status the notification is about.
describe("a refresh request from the service worker", () => {
  it("reloads the order and shows the new status when the service worker asks this tab to refresh", async () => {
    orderService.getOrderDetails
      .mockResolvedValueOnce([buildOrder()])
      .mockResolvedValueOnce([
        buildOrder({ order_group_status: { value: "shipped", label: "Shipped" } }),
      ]);
    await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_ORDER_DETAILS_EVENT, {
          detail: { order_group_id: "test-order-group" },
        }),
      );
    });

    await waitFor(() =>
      expect(
        orderService.getOrderDetails,
        "the refresh request did not load the order again",
      ).toHaveBeenCalledTimes(2),
    );
    expect(
      orderService.getOrderDetails.mock.calls[1]?.[0],
      "the refresh loaded a different order group than the one on screen",
    ).toBe("test-order-group");
    expect(
      await screen.findByText("Shipped"),
      "after the refresh the page still does not show the new status",
    ).toBeInTheDocument();
  });

  it("ignores a refresh request for another order group", async () => {
    orderService.getOrderDetails.mockResolvedValue([buildOrder()]);
    await renderPage();
    await screen.findByTestId("order-items-list");

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(REFRESH_ORDER_DETAILS_EVENT, {
          detail: { order_group_id: "other-group" },
        }),
      );
      window.dispatchEvent(new CustomEvent(REFRESH_ORDER_DETAILS_EVENT));
    });

    expect(
      orderService.getOrderDetails,
      "the page reloaded for a refresh request about another order group",
    ).toHaveBeenCalledTimes(1);
  });
});

describe("a delivered order", () => {
  it("fetches the ratings, shows the rate button instead of the address, and matches a comment to its line", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ order_status: { value: "delivered", label: "Delivered" } }),
    ]);
    fetchDataMock.mockResolvedValue({
      data: { comments: [{ product_id: 1001, order_details_id: "1", comment: "good" }] },
    });
    await renderPage();
    await screen.findByTestId("order-items-list");

    const body = JSON.parse(fetchDataMock.mock.calls[0][0].body);
    expect(body, "the ratings request did not name every line and the user").toEqual({
      order_detail_ids: [1],
      user_id: 7,
    });
    await waitFor(() =>
      expect(
        JSON.parse(screen.getByTestId("product-comment").textContent!)?.comment,
        "the shopper's comment was not matched to the delivered line",
      ).toBe("good"),
    );
  });

  it("treats a ratings answer with no comments as none", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ order_status: { value: "delivered", label: "Delivered" } }),
    ]);
    fetchDataMock.mockResolvedValue({ data: {} });
    await renderPage();
    await screen.findByTestId("order-items-list");
    expect(
      screen.getByTestId("product-comment").textContent,
      "a ratings answer with no comments still matched a comment",
    ).toBe("null");
  });

  it("the rate button keeps the details collapsed, and the list can ask for a reload", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ order_status: { value: "delivered", label: "Delivered" } }),
    ]);
    fetchDataMock.mockResolvedValue({ data: { comments: [] } });
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();

    await user.click(screen.getByText("rate order"));
    expect(
      screen.getByText("rate order"),
      "the rate button disappeared, so the details were expanded",
    ).toBeInTheDocument();

    await user.click(screen.getByText("list refresh"));
    expect(
      orderService.getOrderDetails,
      "the items list reload did not fetch the order again",
    ).toHaveBeenCalledTimes(2);
  });
});

describe("return links that find no return ids", () => {
  it("offers no confirm when the returned line carries no return id, and cancel sends nothing", async () => {
    orderService.getOrderDetails.mockResolvedValue([
      buildOrder({ edit_return_request: true, order_has_return_request: true, return_request_id: 50 } as any),
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [
        returnEntry({
          status: { name: "x", value: null },
          order_details: [{ detail_id: 1, already_return: true, return_request_id: null }],
        }),
      ],
    });
    await renderPage();
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    expect(
      screen.queryByText("Confirm Return Request"),
      "confirm was offered for a return with no return id",
    ).not.toBeInTheDocument();
    await user.click(screen.getByText("Cancel Return Request"));
    expect(
      orderService.CancelReturnRequest,
      "a cancel was sent although there is no return id to cancel",
    ).not.toHaveBeenCalled();
  });

  it("keeps the selected second pack active across refreshes and scopes confirm/cancel away from non-returnable packs", async () => {
    const pack1283 = buildOrder({
      id: 1283,
      can_return_order: false,
      order_has_return_request: false,
      edit_return_request: false,
      return_request_id: null as any,
      details: [
        buildOrderLine({
          id: 1510,
          order_id: 1283,
          can_return_product: false,
          return_days_limit: 0,
        }),
      ],
    });
    const pack1284 = buildOrder({
      id: 1284,
      can_return_order: true,
      order_has_return_request: true,
      edit_return_request: true,
      return_request_id: 83,
      details: [
        buildOrderLine({
          id: 1511,
          order_id: 1284,
          can_return_product: true,
          return_days_limit: 14,
        }),
      ],
    });
    const lockedPack = buildOrder({
      id: 1285,
      can_return_order: false,
      order_has_return_request: true,
      edit_return_request: false,
      return_request_id: 50,
      details: [buildOrderLine({ id: 1512, order_id: 1285 })],
    });

    orderService.getOrderDetails.mockResolvedValue([
      pack1283,
      pack1284,
      lockedPack,
    ]);
    orderService.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [
        returnEntry({
          order_id: 1284,
          return_request_id: 83,
          status: { name: "draft", value: null },
          order_details: [
            {
              detail_id: 1511,
              return_request_id: 83,
              already_return: true,
              return_request_product_id: 901,
              return_request_product_quantity: "1",
            },
          ],
        }),
        returnEntry({
          order_id: 1285,
          return_request_id: 50,
          status: { name: "returned_to_location", value: "returned_to_location" },
          order_details: [
            {
              detail_id: 1512,
              return_request_id: 50,
              already_return: true,
              return_request_product_id: 902,
              return_request_product_quantity: "1",
            },
          ],
        }),
      ],
    });

    await renderPage({ order_id: undefined });
    await screen.findByTestId("order-items-list");
    const user = userEvent.setup();
    await user.click(screen.getByText("expand"));

    // On pack 1283 (default data[0]), neither Confirm nor Cancel should leak from 1284.
    expect(
      screen.queryByText("Confirm Return Request"),
      "Confirm Return Request leaked onto non-returnable pack 1283",
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Cancel Return Request"),
      "Cancel Return Request leaked onto non-returnable pack 1283",
    ).not.toBeInTheDocument();

    // Switch to pack 1284, open item options, and trigger update().
    await user.click(screen.getByText("1284", { selector: "span.bold" }));
    expect(
      screen.getByText("Confirm Return Request"),
      "Confirm Return Request did not show on editable draft pack 1284",
    ).toBeInTheDocument();
    expect(
      screen.getByText("Cancel Return Request"),
      "Cancel Return Request did not show on editable draft pack 1284",
    ).toBeInTheDocument();

    await user.click(document.querySelector('[data-pw="order-item-options"]')!);
    expect(
      screen.getByTestId("order-item-options").dataset.parentOrder,
      "OrderItemOptions did not receive pack 1284",
    ).toBe("1284");

    await user.click(screen.getByText("item set pack return"));
    await user.click(screen.getByText("item update"));
    await waitFor(() =>
      expect(
        orderService.getOrderDetails,
        "item update did not refetch order details",
      ).toHaveBeenCalledTimes(2),
    );
    await screen.findByTestId("order-items-list");

    // Pack 1284 stays selected after refetch (does not snap back to 1283).
    expect(
      screen.getByTestId("order-item-options").dataset.parentOrder,
      "refetch snapped OrderItemOptions parentOrder back to pack 1283",
    ).toBe("1284");

    await user.click(screen.getByText("item ask confirm return"));
    expect(
      screen.getByTestId("return-confirmation").dataset.order,
      "OrderItemReturnConfirmationWindow received pack 1283 instead of 1284",
    ).toBe("1284");
    expect(
      screen.getByTestId("return-confirmation").dataset.returnReq,
      "OrderItemReturnConfirmationWindow lost pack 1284's return_request_id",
    ).toBe("83");
    await user.click(screen.getByText("confirm return close"));
    await user.click(screen.getByText("item close"));

    // Cancelling on pack 1284 only sends editable request [83], excluding locked [50].
    await user.click(screen.getByText("Cancel Return Request"));
    expect(
      orderService.CancelReturnRequest,
      "CancelReturnRequest included a locked sibling pack's return_request_id",
    ).toHaveBeenCalledWith({ return_request_id: [83] });
  });
});
