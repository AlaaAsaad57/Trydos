"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Order from "services/order";
import auth from "services/auth";
import { useAppStore } from "store";
import { showErrorNotification } from "store/notifications/reducer";
import { fetchData } from "utils/fetchData";
import { getUserChat, LogError, translateFunction } from "utils/functions";
import {
  OPEN_DELIVERY_CHAT_EVENT,
  REFRESH_ORDER_DETAILS_EVENT,
} from "utils/notificationEvents";
import { ORDER_MGMT_EVENTS, trackOrderMgmt } from "utils/orderFunnel";
import { REQUESTS_DATA } from "utils/Requests";
import type {
  orderChatDetails,
  OrderInterface,
  OrderRatingData,
  returnDetails,
} from "utils/types/OrderInterface";
import { chatHref } from "./chat/chatPaths";
import { chatTarget } from "./orderActions";

type Pack = OrderInterface;

/**
 * The real details' data (Stage 7e part 3, plan Step 6): the old details
 * page's logic (OrderDetailsWrapper), moved with its requests and rules as
 * they were. Only the drawing is new (AppOrderDetail).
 *
 *  - The order group's packs; none, a failed read (null) or an error is
 *    "Order Not Found" (FR-17, F-1).
 *  - The active pack (`22de7f5e9`): `?order_id=` or the first pack, and the
 *    shopper's choice survives a refresh (`activePackIdRef`).
 *  - The return details and the saved ratings, read together.
 *  - The delivery chat (`?chat_id=`, the push's open-chat event, the
 *    three-dots row) and `order_details_viewed` once.
 */
export function useOrderDetails({
  groupId,
  startPackId,
  chatId,
  locale,
}: {
  groupId: string;
  startPackId: string | null;
  chatId: string | null;
  locale: string;
}) {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [activePack, setActivePack] = useState<Pack | null>(null);
  const [returns, setReturns] = useState<returnDetails | null>(null);
  const [ratings, setRatings] = useState<OrderRatingData[]>([]);
  const [gettingChat, setGettingChat] = useState(false);
  // getOrderDetails re-runs on every refresh; only the first load is a "details viewed".
  const tracked = useRef(false);
  // The pack the shopper chose (or `?order_id=`), so a refresh keeps it
  // instead of going back to the first pack.
  const activePackIdRef = useRef<number | string | null>(startPackId ?? null);
  const {
    setShouldUpdateOrders,
    shouldUpdateOrders,
    showNotificationIndicator,
    showNotificaionCircle,
    setIsNavigating,
    openChat,
  } = useAppStore();
  const router = useRouter();
  const pathname = usePathname();

  const selectActivePack = (pack: Pack | null) => {
    activePackIdRef.current = pack?.id ?? null;
    setActivePack(pack);
    if (pack) setPacks((prev) => prev.map((o) => (String(o.id) === String(pack.id) ? pack : o)));
  };

  /** The pack an item belongs to (its own pack, not the active one). */
  const resolvePackForItem = (
    item?: { id?: number | string; order_id?: number | string } | null,
  ): Pack | null => {
    if (!item) return activePack;
    return (
      packs.find(
        (o) =>
          (item.order_id != null && String(o.id) === String(item.order_id)) ||
          o.details?.some((d) => String(d.id) === String(item.id)),
      ) ?? activePack
    );
  };

  const getChatWithShipping = async ({
    order_id,
    parent_order_id,
    is_return,
  }: {
    order_id: number | string;
    parent_order_id: number | string;
    is_return: unknown;
  }) => {
    setGettingChat(true);
    showNotificationIndicator([
      ...(showNotificaionCircle ?? []).filter(
        (s) =>
          s?.order_id !== chatTarget(activePack, returns) &&
          s?.order_group_id !== groupId,
      ),
    ]);
    try {
      const response: orderChatDetails = await fetchData({
        url: "/api/v1/channels/orderChatParticipant/get-recipient",
        reqTitle: REQUESTS_DATA.GET_CHAT_WITH_DELEIVERY,
        method: "POST",
        server: "chat",
        // The backend's text is English and, on a refusal inside a 200, would
        // show as a success toast. The catch below shows our own error.
        noMessage: true,
        body: JSON.stringify({
          original_user_id: auth.UserID(),
          order_id,
          ...(is_return ? { parent_order_id } : {}),
        }),
      });
      // The chat backend can refuse inside a 200 (`isSuccessful: false`).
      if (
        !response.success ||
        (response as { isSuccessful?: boolean })?.isSuccessful === false ||
        (!response?.data?.channel && !response.data?.recipient)
      ) {
        throw new Error(response.message);
      }
      if (response.data.channel) {
        const chat = {
          ...response.data.channel,
          order_chat_participant_id: response?.data.chat_participant?.id,
          channel_members: response.data.channel.channel_members.map((s) =>
            String(s.user_id) === String(getUserChat()?.id)
              ? s
              : { ...s, user: { ...s.user, name: "Delivery Worker", phone: "" } },
          ),
          messages:
            response.data.channel.messages?.sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
            ) || [],
        };
        openChat(chat);
        setIsNavigating(false);
      } else {
        const chat = {
          order_chat_participant_id: response?.data.chat_participant?.id,
          // "ch-order-", not "ch-<number>": a reload on a new chat's address reads
          // the number as a contact's user id, and a participant id is not one.
          // With this id the reload finds no contact and says the chat is lost.
          id: `ch-order-${response?.data.chat_participant?.id}`,
          channel_members: [
            { ...getUserChat(), user: getUserChat(), user_id: getUserChat()?.id },
            {
              user_id: response?.data?.recipient?.id,
              name: "Delivery Worker",
              phone: "",
              user: { id: response?.data.recipient?.id, name: "Delivery Worker", phone: "" },
            },
          ],
          messages: [],
        };
        openChat(chat);
        setIsNavigating(false);
      }
      setGettingChat(false);
      // The address's chat query goes now, by hand: the push below would
      // cancel a router.replace on its way, and back from the conversation
      // would then open the chat again.
      window.history.replaceState(null, "", pathname);
      // The order's chat opens in the new conversation screen (D-36c); the
      // store holds it (openChat above), and the way back is this order.
      const opened = useAppStore.getState().activeChat?.id;
      if (opened != null) router.push(chatHref(locale, "chat/conversation", String(opened)));
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return;
      showErrorNotification(translateFunction("Could not open the chat"));
      LogError({ error, scenario: "Error In getChatWithShipping in useOrderDetails" });
      setGettingChat(false);
    }
  };

  /** Opens a pack's delivery chat (the three-dots row, CL-3). */
  const openPackChat = (pack: Pack) =>
    getChatWithShipping({
      order_id: pack?.return_request_id ?? pack?.id,
      parent_order_id: pack?.id,
      is_return: pack?.return_request_id,
    });

  // On mount with fresh data, and when an open tab is asked to show the chat
  // (OPEN_DELIVERY_CHAT_EVENT). Only for out_for_delivery / out_for_return.
  const openShippingChatForChatId = (
    id: string | null | undefined,
    source?: { packs?: Pack[]; returns?: returnDetails | null },
  ) => {
    if (!id) return;
    const data = source?.packs ?? packs;
    const rets = source?.returns ?? returns;
    const pack = data?.find(
      (o) => String(o.id) === String(id) || String(o.return_request_id) === String(id),
    );
    if (!pack) return;
    const outForDelivery = pack?.order_status?.value === "out_for_delivery";
    const outForReturn =
      rets?.return_requests_data?.find((r) => String(r.order_id) === String(pack?.id))?.status
        ?.value === "out_for_return";
    if (outForDelivery || outForReturn) openPackChat(pack);
  };

  const load = async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const data: Pack[] = await Order.getOrderDetails(groupId);
      // A failed read returns null and an unknown order group an empty list:
      // neither is an order, so the screen says "Order Not Found".
      if (!Array.isArray(data) || data.length === 0) {
        setNotFound(true);
        setPacks([]);
        activePackIdRef.current = null;
        setActivePack(null);
        setShouldUpdateOrders(0);
        setLoading(false);
        return;
      }

      // Ratings and return details both depend only on `data`: read together.
      const delivered = data.find((o) => o?.order_status?.value === "delivered");
      const ratingsPromise = delivered
        ? fetchData({
            url: "/api/products/comments/order_rating",
            method: "POST",
            body: JSON.stringify({
              order_detail_ids: data.flatMap((o) => o.details.map((d) => d.id)),
              user_id: auth.UserID(),
            }),
            server: "local",
            reqTitle: REQUESTS_DATA.GET_ORDER_RATING,
          })
        : null;
      const returnPromise = data.filter((s) => s.return_request_id)?.length
        ? Order.GetReturnDetailsForOrderGroup({ order_group_id: groupId })
        : null;

      setPacks(data);
      const target = activePackIdRef.current ?? startPackId;
      const active = data.find((o) => String(o.id) === String(target)) ?? data[0];
      activePackIdRef.current = active?.id ?? null;
      setActivePack(active);

      if (!tracked.current && active) {
        tracked.current = true;
        trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_DETAILS_VIEWED, {
          order_id: active.id,
          order_group_id: active.order_group_id,
          order_status: active.order_status?.value,
          item_count: active.details?.length,
        });
      }

      const [ratingAnswer, returnAnswer]: [any, any] = await Promise.all([
        ratingsPromise,
        returnPromise,
      ]);
      if (ratingAnswer) setRatings(ratingAnswer.data?.comments ?? []);
      if (returnAnswer) setReturns(returnAnswer);

      openShippingChatForChatId(chatId, { packs: data, returns: returnAnswer });
      setShouldUpdateOrders(0);
    } catch (error) {
      LogError({ error, scenario: "Error In load in useOrderDetails" });
      // A read error is not an order either (F-1): never a blank screen.
      if (packs.length === 0) setNotFound(true);
      setShouldUpdateOrders(0);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [groupId]);

  useEffect(() => {
    if (shouldUpdateOrders > 0) load();
  }, [shouldUpdateOrders]);

  // The service worker focused this open tab for a delivery worker's message.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      if (String(detail.order_group_id) !== String(groupId)) return;
      openShippingChatForChatId(detail.chat_id);
    };
    window.addEventListener(OPEN_DELIVERY_CHAT_EVENT, handler);
    return () => window.removeEventListener(OPEN_DELIVERY_CHAT_EVENT, handler);
  }, [packs, returns, groupId]);

  // The service worker focused this open tab for a status push about this group.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      if (String(detail.order_group_id) !== String(groupId)) return;
      load();
    };
    window.addEventListener(REFRESH_ORDER_DETAILS_EVENT, handler);
    return () => window.removeEventListener(REFRESH_ORDER_DETAILS_EVENT, handler);
  }, [groupId]);

  return {
    loading,
    notFound,
    packs,
    activePack,
    returns,
    ratings,
    gettingChat,
    selectActivePack,
    resolvePackForItem,
    openPackChat,
    reload: load,
  };
}
