"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { DemoKey } from "../../DemoApp/demoKeys";
import {
  DEMO_ORDERS,
  ORDER_PHOTO_PAJAMA,
  ORDER_PHOTO_SHIRT,
  orderById,
  parseOrderStage,
  type DemoOrder,
} from "../../DemoApp/demoOrders";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type {
  OrderChipView,
  OrderDetailData,
  OrderStage,
  OrderTimelineView,
} from "../orderTypes";
import { useDemoNav } from "../screenNav";
import { C } from "../demo1Layout";
import { ScreenPage } from "../ui";
import OrderDetailView from "./OrderDetailView";
import OrderTimelineWidget from "./OrderTimelineWidget";
import OrderPickupSheet from "./OrderPickupSheet";

/** The three lines under the timeline's pills, as each board writes them. */
function demoSubs(stage: OrderStage, t: (key: DemoKey) => string): OrderTimelineView["subs"] {
  return [
    stage === "preparing" ? (
      <>
        {"14:58 | "}
        <span className="font-medium" style={{ color: C.blue }}>
          10:12
        </span>
      </>
    ) : (
      "14:58 | 16:20"
    ),
    stage === "preparing"
      ? t("EST Today In 6 Hours")
      : stage === "pickup" || stage === "delivered"
        ? "17:10 | 19:00"
        : `17:10 | ${t("On Way")}`,
    stage === "delivered" ? `${t("Picked")} 19:21` : t("EST Tomorrow 14:00"),
  ];
}

/** The timeline's data on the boards. */
function demoTimeline(stage: OrderStage, t: (key: DemoKey) => string): OrderTimelineView {
  return {
    photos: [ORDER_PHOTO_SHIRT, ORDER_PHOTO_PAJAMA],
    preparingCount: 1,
    shippedCount: 1,
    subs: demoSubs(stage, t),
    remaining: t("Remaining 1 Day"),
    packing: t("Packing"),
    shipping: t("Shipping Operations"),
  };
}

/** The chips of "Order Details & Status" on each board. */
function demoChips(order: DemoOrder, stage: OrderStage, t: (key: DemoKey) => string): OrderChipView[] {
  const items: OrderChipView = { key: "items", count: order.items.length, label: t("Item"), bg: "#F0F0F0", width: 44 };
  if (stage === "split")
    return [
      items,
      { key: "preparing", count: 1, label: t("Preparing"), bg: "#EEEBFF", width: 69 },
      { key: "shipped", count: 1, label: t("Shipped"), bg: "#EEEBFF", width: 60 },
    ];
  return [
    items,
    {
      key: "preparing",
      count: 2,
      label: t("Preparing"),
      bg: "#EEEBFF",
      width: stage === "preparing" ? 72 : 71,
      allBold: stage === "preparing",
    },
  ];
}

/** A demo order on one board, as the details view draws it. */
function demoDetail(
  order: DemoOrder,
  stage: OrderStage,
  ratings: Record<string, number>,
  t: (key: DemoKey) => string,
): OrderDetailData {
  const isDelivered = stage === "delivered";
  const isPickup = stage === "pickup";
  const hasShipmentId = stage === "shipped" || stage === "pickup" || stage === "delivered";
  const itemStatusFor = (idx: number): { label: DemoKey; icon?: XdIconName } => {
    if (stage === "preparing") return { label: "Preparing", icon: "orderWorkSmall" };
    if (stage === "split")
      return idx === 0
        ? { label: "Shipped", icon: "orderRocketUpSmall" }
        : { label: "Preparing", icon: "orderWorkSmall" };
    if (stage === "shipped" || stage === "pickup") return { label: "Shipped", icon: "orderRocketDownSmall" };
    return { label: "Delivered" };
  };
  return {
    number: order.id,
    dayText: t("Today"),
    timeText: order.dateLabel,
    total: String(order.totalUsd),
    currency: t("USD"),
    chips: demoChips(order, stage, t),
    items: order.items.map((item, idx) => {
      const st = itemStatusFor(idx);
      return {
        id: item.id,
        photo: item.photo,
        hasBorder: item.hasBorder,
        storeSlug: item.brandSlug,
        title: (
          <>
            {t("Women")} <span className="font-medium">.</span> {t("Pajama")}{" "}
            <span className="font-medium">.</span> {t("Pantaloon")}
          </>
        ),
        color: t("Denim Blue"),
        size: t("Medium 38"),
        pieces: t("1 Piece"),
        qty: "1",
        qtyWord: "item",
        price: String(item.priceUsd),
        currency: t("usd"),
        statusLabel: t(st.label),
        statusIcon: st.icon,
        // The boards show the stars on the delivered order only.
        rateable: isDelivered,
        rating: ratings[item.id] ?? 0,
      };
    }),
    timeline: demoTimeline(stage, t),
    shipping: {
      banner: isDelivered
        ? `${t("Picked By")} ${order.recipient} ${order.pickedTime}`
        : t("Pick Up Your Shipment Yourself"),
      packages: `1 ${t("Packages")} . ${order.items.length} ${t("Item")}`,
      shipmentId: hasShipmentId ? order.id : undefined,
      expectedDay: "Monday",
      expectedDate: order.expectedDate,
      expectedDays: order.expectedDays,
      note: isDelivered
        ? `${t("Picked")} ${order.pickedDate} | ${order.pickedTime} By ${order.recipient}`
        : isPickup
          ? t("You Can Pickup Now")
          : t("Will Send To You Notification When The Shipment Ready To Collect"),
      address: order.pickupCenter,
      recipient: order.recipient,
      phone: order.recipientPhone,
    },
  };
}

/**
 * Profile | Orders Details on `/demo` — XD `Home Page – 60`, `– 62`, `– 61`,
 * `– 64`, `– 65` (Pickup Order QR sheet), `– 66` (Delivered + Rate & Get
 * Money), and `– 63` (all-icons timeline showcase). OrderDetailView draws it
 * with a demo order (DemoApp/demoOrders.ts); the real details are
 * AppOrderDetail.
 *
 * Interactive controls:
 *  - Tap the timeline pills (`Preparing`, `Shipped`, `Delivered`) to step
 *    through every stage.
 *  - Tap `Pickup Now` (`– 64`) or the shipment QR mark (`– 61`/`– 64`/`– 66`)
 *    to open the Pickup Order QR sheet (`– 65`).
 *  - Tap the `⋯` menu in the header to jump directly to any stage or play the
 *    full 6-icon animated timeline journey.
 *  - Also reads `?stage=` and `?sheet=pickup` for direct deep-linking.
 */
export default function OrderDetailScreen({ id }: { id: string }) {
  const { t, back } = useDemoNav();
  const searchParams = useSearchParams();
  const order = orderById(id) ?? DEMO_ORDERS[0];

  const paramStage = parseOrderStage(searchParams.get("stage"));
  const paramSheet = searchParams.get("sheet") === "pickup";

  const [stage, setStage] = useState<OrderStage>(
    paramStage ?? order.defaultStage,
  );
  const [pickupOpen, setPickupOpen] = useState(paramSheet);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ratings, setRatings] = useState<Record<string, number>>({});

  useEffect(() => {
    if (paramStage) setStage(paramStage);
  }, [paramStage]);

  useEffect(() => {
    if (paramSheet) setPickupOpen(true);
  }, [paramSheet]);

  // `Home Page – 63`: standalone timeline widget showcase (white page, card at y 538)
  if (stage === "showcase") {
    return (
      <ScreenPage testId="demo-order-showcase" contentHeight={1089} scrollTop={50}>
        <OrderTimelineWidget
          stage="showcase"
          view={demoTimeline("showcase", t)}
          mt={538 - 50}
          onSelectStage={(next) => setStage(next)}
          t={t}
        />
      </ScreenPage>
    );
  }

  const isDelivered = stage === "delivered";
  const data = demoDetail(order, stage, ratings, t);

  return (
    <OrderDetailView
      testId={`demo-order-detail-${stage}`}
      stage={stage}
      data={data}
      t={t}
      contentHeight={isDelivered ? 1280 : 1089}
      onBack={back}
      onMore={() => setMenuOpen((v) => !v)}
      onSelectStage={(next) => setStage(next)}
      onPickup={() => setPickupOpen(true)}
      showQr={Boolean(data.shipping.shipmentId)}
      onRate={(itemId, star) =>
        setRatings((prev) => ({ ...prev, [itemId]: star }))
      }
      footer={
        <OrderPickupSheet
          open={pickupOpen}
          onClose={() => setPickupOpen(false)}
          order={order}
          t={t}
        />
      }
      overlay={
        // Optional compact stage-switcher popover opened via header `⋯`
        menuOpen && (
          <div
            data-pw="demo-order-stage-menu"
            className="absolute z-20 flex flex-col bg-white shadow-lg"
            style={{
              right: 12,
              top: 4,
              width: 210,
              borderRadius: 12,
              border: `0.5px solid ${C.line}`,
              padding: 6,
            }}
          >
            {(
              [
                ["preparing", "Preparing (HP 60)"],
                ["split", "1 Preparing · 1 Shipped (HP 62)"],
                ["shipped", "Shipped · Remaining 1 Day (HP 61)"],
                ["pickup", "Waiting Pickup (HP 64)"],
                ["delivered", "Delivered & Rate (HP 66)"],
                ["showcase", "Timeline Icons (HP 63)"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStage(key);
                  setMenuOpen(false);
                }}
                className="text-left px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium cursor-pointer"
                style={{
                  background: stage === key ? "#EEEBFF" : "transparent",
                  color: stage === key ? C.purple : C.ink,
                }}
              >
                {label}
              </button>
            ))}
            <div className="my-1" style={{ height: 0.5, background: C.line }} />
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setPickupOpen(true);
              }}
              className="text-left px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium cursor-pointer"
              style={{ color: C.ink }}
            >
              Open Pickup QR Sheet (HP 65)
            </button>
          </div>
        )
      }
    />
  );
}
