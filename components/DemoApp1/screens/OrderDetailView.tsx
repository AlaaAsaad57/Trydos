"use client";

import React from "react";
import { motion } from "framer-motion";
import XdIcon from "../../DemoApp/XdIcon";
import type { DemoKey } from "../../DemoApp/demoKeys";
import { storeBySlug } from "../../DemoApp/demoStores";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type {
  OrderChipView,
  OrderDetailData,
  OrderItemView,
  OrderStage,
  TimelineStage,
} from "../orderTypes";
import {
  C,
  CTA,
  SAFE_BOTTOM,
  fill,
  paraTop,
  textBottom,
  textTop,
} from "../demo1Layout";
import { Box, ScreenPage, Stroke, Txt } from "../ui";
import { Rule } from "./CartParts";
import { StoreMark } from "./ListingParts";
import { OrderHeader } from "./OrderListView";
import OrderTimelineWidget from "./OrderTimelineWidget";
import { loadingStages } from "utils/lateBlur";

/**
 * Profile | Orders Details — XD `Home Page – 60`, `– 62`, `– 61`, `– 64`
 * and `– 66` (Delivered + Rate & Get Money). Draws only its props: `/demo`
 * (OrderDetailScreen) gives a demo order and its stage menu, the real
 * details (AppOrderDetail) the shopper's order and its actions.
 *
 *  - The three summary tiles (Order Number, Order Date, Order Invoice).
 *  - The delivered stage's "Rate & Get Money" card.
 *  - "Order Details & Status": the chips and one row per item, each with its
 *    own status; on the delivered stage the stars and "Add Comment…".
 *  - The timeline card (OrderTimelineWidget).
 *  - "Shipping & Delivery".
 *
 * With two items (the boards' count) and no note under a row, the items
 * card keeps the boards' exact height; any other count grows with its rows.
 */
export default function OrderDetailView({
  testId,
  stage,
  data,
  t,
  onBack,
  onMore,
  onSelectStage,
  onPickup,
  showQr,
  onShowMap,
  onAddRecipient,
  onCopyNumber,
  onItem,
  onRate,
  onComment,
  onRateCta,
  overlay,
  footer,
  afterItems,
  contentHeight,
}: {
  testId: string;
  stage: TimelineStage;
  data: OrderDetailData;
  t: (key: DemoKey) => string;
  onBack: () => void;
  onMore?: () => void;
  /** `/demo` only: the timeline's pills step through the stages. */
  onSelectStage?: (next: OrderStage) => void;
  /** "Pickup Now" and the shipment QR mark. */
  onPickup?: () => void;
  /** The QR mark beside the shipment pill. */
  showQr: boolean;
  onShowMap?: () => void;
  onAddRecipient?: () => void;
  /** A tap on the order number's tile copies it. Left out: the tile takes no tap (/demo). */
  onCopyNumber?: () => void;
  /** A tap on an item's row (the real details: the item's actions). */
  onItem?: (id: string) => void;
  onRate?: (id: string, stars: number) => void;
  onComment?: (id: string) => void;
  onRateCta?: () => void;
  /** Over the page's top (the demo's stage menu). */
  overlay?: React.ReactNode;
  /** Layers over the page (sheets). */
  footer?: React.ReactNode;
  /** Under the items card (the real return request part). */
  afterItems?: React.ReactNode;
  /** The page's design height; none lets it grow with its content. */
  contentHeight?: number;
}) {
  const isDelivered = stage === "delivered";
  const isPickup = stage === "pickup";
  const { shipping } = data;
  const hasShipmentId = Boolean(shipping.shipmentId);
  // The boards' card height holds exactly two rows with nothing under them.
  const exactItems =
    data.items.length === 2 &&
    data.items.every((item) => !item.note && (isDelivered || !item.rateable));

  return (
    <ScreenPage
      testId={testId}
      contentHeight={contentHeight}
      header={
        <OrderHeader
          crumbRight="Orders Details"
          nudge={0.58}
          onBack={onBack}
          onMore={onMore}
          t={t}
        />
      }
      footer={
        <>
          {isPickup && (
            <motion.button
              type="button"
              data-pw="demo-order-pickup-now"
              whileTap={{ scale: 0.985 }}
              onClick={onPickup}
              className="absolute flex justify-center cursor-pointer [-webkit-tap-highlight-color:transparent]"
              style={{
                left: CTA.x,
                width: fill(CTA.x),
                height: CTA.height,
                bottom: `calc(${932 - (CTA.y + CTA.height)}px + ${SAFE_BOTTOM})`,
                borderRadius: CTA.radius,
                background: C.purple,
                paddingLeft: 2,
              }}
            >
              <Txt
                size={16}
                weight="medium"
                color={C.white}
                mt={textTop(872, 16) - CTA.y}
              >
                {t("Pickup Now")}
              </Txt>
            </motion.button>
          )}
          {footer}
        </>
      }
    >
      {/* Left-edge 4 px vertical purple accent strip: x 0, y 112..930 (h 818).
          Positioned on ScreenPage (which starts at y 50), so top is 112 - 50 = 62. */}
      <div
        aria-hidden="true"
        className="absolute left-0 pointer-events-none"
        style={{
          top: 112 - 50,
          width: 4,
          height: 818,
          background: C.purple,
        }}
      />

      {overlay}

      {/* Top 3 summary tiles: y 112..192 (h 80, gap 4) */}
      <ul
        className="flex shrink-0 p-0 list-none"
        style={{ marginTop: 112 - 100, marginLeft: 12, marginRight: 12, gap: 4 }}
      >
        <SummaryTile
          grow={133}
          icon="orderNumber"
          iconX={25.66 - 12}
          labelX={24.17 - 12}
          valueX={23.9 - 12}
          label={t("Order Number")}
          testId="demo-order-detail-number"
          onPress={onCopyNumber}
        >
          <span className="font-medium">{`# ${data.number}`}</span>
        </SummaryTile>

        <SummaryTile
          grow={132}
          icon="orderDate"
          iconX={161 - 149}
          labelX={161.64 - 149}
          valueX={161.75 - 149}
          label={t("Order Date")}
          testId="demo-order-detail-date"
        >
          {data.dayText}
          <span className="font-bold">{" "}</span>
          {`| ${data.timeText}`}
        </SummaryTile>

        <SummaryTile
          grow={133}
          icon="payInvoice"
          iconX={297.11 - 285}
          labelX={297.06 - 285}
          valueX={297 - 285}
          label={t("Order Invoice")}
          rightIcon="orderWalletSmall"
          testId="demo-order-detail-invoice"
        >
          <span className="font-bold">{data.total}</span>
          {` ${data.currency}`}
        </SummaryTile>
      </ul>

      {/* Delivered-only "Rate & Get Money" card (`Home Page – 66`, y 204..359, h 155) */}
      {isDelivered && (
        <Box
          mt={204 - 192}
          ml={12}
          w={fill(12)}
          h={155}
          radius={15}
          fill={C.card}
          stroke="#402CDD"
          strokeWidth={0.5}
          className="flex flex-col"
          data-pw="demo-order-rate-card"
        >
          <XdIcon
            name="orderRateStarsCard"
            className="shrink-0"
            style={{ marginLeft: 12, marginTop: 214.35 - 204 }}
          />
          <Txt
            size={13}
            weight="medium"
            color={C.ink}
            ml={12}
            mt={textTop(258, 13) - (214.35 + 20.1)}
          >
            {t("Rate & Get Money")}
          </Txt>
          <p
            className="shrink-0 font-normal"
            style={{
              margin: 0,
              paddingLeft: 12,
              paddingRight: 24,
              paddingTop: paraTop(278, 11, 16) - textBottom(258, 13),
              fontSize: 11,
              lineHeight: "16px",
              color: C.ink,
            }}
          >
            {t(
              "Your Accurate Rating Of The Products You Receive Helps Us Improve Quality And Helps Other Customers Purchase.",
            )}
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            data-pw="demo-order-rate-cta"
            onClick={onRateCta}
            className="absolute flex items-center justify-center cursor-pointer [-webkit-tap-highlight-color:transparent]"
            style={{
              left: 12,
              right: 12,
              top: 309 - 204,
              height: 42,
              borderRadius: 12,
              background: "#402CDD",
              paddingLeft: 2,
            }}
          >
            <XdIcon
              name="orderRateStarsBtn"
              style={{ marginRight: 7.51, marginTop: -0.94 }}
            />
            <Txt size={13} weight="medium" color={C.card}>
              {t("Rate & Get Money")}
            </Txt>
            <XdIcon
              name="orderRateStarsBtn"
              style={{ marginLeft: 8.56, marginTop: -0.94 }}
            />
          </motion.button>
        </Box>
      )}

      {/* Order Details & Status card (`y 204`, h 338 on 60..64; `y 371`, h 382 on 66) */}
      <Box
        mt={12}
        ml={12}
        w={fill(12)}
        h={isDelivered ? 382 : 338}
        radius={15}
        fill={C.card}
        className="flex flex-col"
        data-pw="demo-order-items-card"
        data-status={data.status}
        style={
          exactItems
            ? undefined
            : { height: "auto", paddingBottom: isDelivered ? 12 : 8 }
        }
      >
        <Txt
          size={11}
          color={C.grey}
          ml={12}
          mt={textTop(223, 11) - 204}
        >
          {t("Order Details & Status")}
        </Txt>

        {/* Status chips row: y +28 (232), h 18 */}
        <div
          className="flex items-center shrink-0"
          style={{
            marginTop: 232 - textBottom(223, 11),
            marginLeft: 12,
            gap: 4,
          }}
        >
          {data.chips.map((chip) => (
            <StatusChip key={chip.key} chip={chip} />
          ))}
        </div>

        {/* Hairline 1: y +54 (258), drawn as an XD 0.5 px SVG line centred on its y */}
        <Rule color={C.line} mt={258 - (232 + 18)} />

        {/* Line items */}
        {data.items.map((item, idx) => (
          <React.Fragment key={item.id}>
            {idx > 0 && (
              <Rule color={C.line} mt={isDelivered ? 32 - 20 : 12} />
            )}
            <ItemRow
              item={item}
              t={t}
              onTap={onItem && (() => onItem(item.id))}
            />
            {item.note}
            {/* Delivered rating + Add Comment row (`Home Page – 66`) */}
            {/* A delivered pack is rated while another one is on its way (FR-25). */}
            {item.rateable && (
              <RateRow
                item={item}
                t={t}
                onRate={onRate}
                onComment={onComment}
              />
            )}
          </React.Fragment>
        ))}
      </Box>

      {afterItems}

      {/* Order Timeline Widget (`y 554` on 60..64; `y 765` on 66) */}
      <OrderTimelineWidget
        stage={stage}
        view={data.timeline}
        mt={12}
        onSelectStage={onSelectStage}
        t={t}
      />

      {/* Shipping & Delivery card (`y 664` on 60..64; `y 875` on 66; h 388) */}
      <Box
        mt={12}
        ml={12}
        w={fill(12)}
        h={388}
        radius={15}
        fill={C.card}
        className="mb-[37px]"
        data-pw="demo-order-shipping-card"
      >
        {/* Header icons + "Shipping & Delivery" + help mark */}
        <XdIcon
          name="orderTruckSmall"
          className="absolute"
          style={{ left: 23.94 - 12, top: 674.87 - 664 }}
        />
        <XdIcon
          name="orderPinSmall"
          className="absolute"
          style={{ left: 41 - 12, top: 672.1 - 664 }}
        />
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 61 - 12, top: textTop(683, 11) - 664 }}
        >
          {t("Shipping & Delivery")}
        </Txt>
        <XdIcon
          name="orderHelpDark"
          className="absolute"
          style={{ left: 166 - 12, top: 672 - 664 }}
        />

        {/* Purple pickup point banner pill (y 692, h 18, r 6) */}
        <div
          className="absolute flex items-start"
          style={{
            left: 12,
            top: 692 - 664,
            minWidth: isDelivered ? 261 : 241,
            height: 18,
            paddingLeft: 6,
            paddingRight: 6,
            borderRadius: 6,
            background: C.purple,
          }}
        >
          <Txt size={11} color={C.card} mt={textTop(705, 11) - 692}>
            <span className="font-medium">{`${t("Pickup Point")} . `}</span>
            {shipping.banner}
          </Txt>
        </div>

        {/* Total Packages You Will Pickup (bl 733 & 753) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(733, 11) - 664 }}
        >
          {t("Total Packages You Will Pickup")}
        </Txt>
        <Txt
          size={11}
          color={C.ink}
          className="absolute"
          style={{ left: 12, top: textTop(753, 11) - 664 }}
        >
          {shipping.packages}
        </Txt>

        {/* Package Shipment Company & ID (bl 779, pill y 788) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(779, 11) - 664 }}
        >
          {t("Package Shipment Company & ID")}
        </Txt>
        <div
          className="absolute flex items-start"
          style={{
            left: 12,
            top: 788 - 664,
            minWidth: hasShipmentId ? 116 : 200,
            height: 18,
            paddingLeft: 6,
            paddingRight: 6,
            borderRadius: 6,
            background: hasShipmentId ? C.ink : C.grey,
          }}
        >
          <Txt size={11} color={C.card} mt={textTop(801, 11) - 788}>
            <span className="font-bold">try</span>
            {"dos # "}
            {shipping.shipmentId ?? t("Waiting Shipment Number…")}
          </Txt>
        </div>
        {showQr && (
          <button
            type="button"
            aria-label={t("Pickup Order")}
            data-pw="demo-order-shipment-qr"
            onClick={onPickup}
            className="absolute cursor-pointer active:opacity-70 [-webkit-tap-highlight-color:transparent]"
            style={{
              // Beside the shipment pill: the board's x with an id, after the
              // wider waiting pill without one.
              left: hasShipmentId ? 146.08 - 12 : 12 + 200 + 6,
              top: 788.06 - 664,
            }}
          >
            <XdIcon name="orderQrSmall" />
          </button>
        )}

        {/* Expected Delivery Date (bl 829, pill y 838, note bl 873) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(829, 11) - 664 }}
        >
          {t("Expected Delivery Date")}
        </Txt>
        <div
          className="absolute flex items-start"
          style={{
            left: 12,
            top: 838 - 664,
            minWidth: 157,
            height: 18,
            paddingLeft: 6,
            paddingRight: 6,
            borderRadius: 6,
            background: C.ink,
          }}
        >
          <Txt size={11} color={C.card} mt={textTop(851, 11) - 838}>
            {`${shipping.expectedDay} `}
            <span className="font-medium">{shipping.expectedDate}</span>
            {shipping.expectedDays && ` | ${shipping.expectedDays}`}
          </Txt>
        </div>
        <Txt
          size={11}
          color={C.ink}
          className="absolute"
          style={{ left: 12, top: textTop(873, 11) - 664 }}
        >
          {shipping.note}
        </Txt>

        {/* Delivery Pickup Address (bl 899 & 919) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(899, 11) - 664 }}
        >
          {t("Delivery Pickup Address")}
        </Txt>
        <Txt
          size={11}
          color={C.ink}
          className="absolute truncate"
          style={{ left: 12, right: 12, top: textTop(919, 11) - 664 }}
        >
          {`${shipping.address} `}
          <span
            role={onShowMap ? "button" : undefined}
            data-pw="demo-order-show-map"
            onClick={onShowMap}
            className={onShowMap ? "cursor-pointer" : undefined}
            style={{ color: C.blue }}
          >
            {t("Show In Map")}
          </span>
        </Txt>

        {/* Recipient (bl 939 & 959) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(939, 11) - 664 }}
        >
          {t("Recipient")}
        </Txt>
        <Txt
          size={11}
          color={C.ink}
          className="absolute"
          style={{ left: 12, top: textTop(959, 11) - 664 }}
          data-pw="demo-order-recipient"
        >
          {shipping.recipient}
        </Txt>

        {/* Recipient Contact (bl 979 & 999) */}
        <Txt
          size={11}
          color={C.grey}
          className="absolute"
          style={{ left: 12, top: textTop(979, 11) - 664 }}
        >
          {t("Recipient Contact")}
        </Txt>
        <Txt
          size={11}
          color={C.ink}
          className="absolute"
          style={{ left: 12, top: textTop(999, 11) - 664 }}
        >
          {shipping.phone}
        </Txt>

        {/* Bottom button: "+ Add Authorized Recipient The Shipment" (y 1014, h 30) */}
        <button
          type="button"
          data-pw="demo-order-add-recipient"
          onClick={onAddRecipient}
          className="absolute flex justify-center cursor-pointer active:opacity-75 [-webkit-tap-highlight-color:transparent]"
          style={{
            left: 12,
            right: 12,
            top: 1014 - 664,
            height: 30,
            borderRadius: 12,
            background: "#F4F4F4",
            paddingLeft: 0.7,
          }}
        >
          <Txt size={11} color={C.ink} mt={textTop(1033, 11) - 1014}>
            <span className="font-medium">{`${t("+ Add")} `}</span>
            {t("Authorized Recipient")}
            <span className="font-medium">{" "}</span>
            {t("The Shipment")}
          </Txt>
        </button>
      </Box>
    </ScreenPage>
  );
}

/** One item: the 80 x 120 photo and its lines (11.5 under the 1 px Rule box = exact 12 px pitch). */
function ItemRow({
  item,
  t,
  onTap,
}: {
  item: OrderItemView;
  t: (key: DemoKey) => string;
  onTap?: () => void;
}) {
  const store = item.storeSlug ? storeBySlug(item.storeSlug) : undefined;
  const icon = item.statusIcon;
  return (
    <div
      className={`flex items-start shrink-0${onTap ? " cursor-pointer" : ""}`}
      data-order-item={item.id}
      role={onTap ? "button" : undefined}
      tabIndex={onTap ? 0 : undefined}
      onClick={onTap}
      onKeyDown={
        onTap &&
        ((e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onTap();
          }
        })
      }
      style={{
        marginTop: 11.5,
        marginLeft: 12,
        marginRight: 12,
        height: 120,
      }}
    >
      <div
        className="relative shrink-0 overflow-hidden"
        style={{ width: 80, height: 120, borderRadius: 6 }}
      >
        <img
          src={item.photo}
          {...loadingStages(item.photo, "large")}
          alt=""
          draggable={false}
          className="block w-full h-full object-cover"
        />
        {item.hasBorder && <Stroke color={C.line} width={0.5} radius={6} />}
      </div>

      {/* Logical side: in `ar` the lines keep their gap from the photo (A-13). */}
      <div className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12 }}>
        <div className="shrink-0" style={{ marginTop: 6, height: 7.72 }}>
          {store && <StoreMark store={store} h={7.72} maxW={220} />}
        </div>
        <Txt size={11} color={C.ink} mt={6.28} className="truncate">
          {item.title}
        </Txt>
        <Txt size={11} color={C.ink} mt={6} className="truncate">
          <span style={{ color: C.grey }}>{`${t("Color")} `}</span>
          <span className="font-medium">.</span>{" "}
          <span className="font-medium">{item.color ?? "-"}</span>
        </Txt>
        <Txt size={11} color={C.ink} mt={6} className="truncate">
          <span style={{ color: C.grey }}>{`${t("Size")} `}</span>
          <span className="font-medium">.</span>{" "}
          <span className="font-medium">{item.size ?? "-"}</span>
        </Txt>
        <Txt size={11} color={C.ink} mt={6} className="truncate">
          <span style={{ color: C.grey }}>{`${t("Composed Of")} `}</span>
          <span className="font-medium">.</span>{" "}
          <span className="font-medium">{item.pieces}</span>
        </Txt>

        {/* Bottom price + Item Status line (baseline +111 -> mt 6) */}
        <div
          className="flex items-center justify-between shrink-0"
          style={{ marginTop: 6 }}
        >
          <Txt size={11} color={C.ink}>
            <span className="font-medium">{item.qty}</span>{" "}
            {`${item.qtyWord} `}
            <span className="font-medium">.</span>{" "}
            {item.was && (
              <>
                <s data-pw={`demo-order-item-was-${item.id}`} style={{ color: C.grey }}>
                  {item.was}
                </s>{" "}
              </>
            )}
            <span className="font-medium">{item.price}</span>{" "}
            {item.currency}
          </Txt>

          <div
            className="flex items-center shrink-0"
            data-pw={`demo-order-item-status-${item.id}`}
            style={{
              gap: icon === "orderWorkSmall" ? 3.68 : 4.35,
              marginRight:
                icon === "orderWorkSmall" ? -0.29 : icon ? 0.11 : 0,
            }}
          >
            <Txt size={11} color={C.ink}>
              <span style={{ color: C.grey }}>{`${t("Item Status")} `}</span>
              <span className="font-medium">.</span>{" "}
              <span className="font-medium">{item.statusLabel}</span>
            </Txt>
            {icon && (
              <XdIcon
                name={icon}
                className="shrink-0"
                style={{
                  marginTop:
                    icon === "orderWorkSmall"
                      ? -0.28
                      : icon === "orderRocketUpSmall"
                        ? 0.62
                        : -0.56,
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The delivered row under an item (`Home Page – 66`): "10 Point" with its
 * stars, the five rating stars, a hairline and "Add Comment…". A tap on a
 * star or on "Add Comment…" stays here: it never reaches the item's row
 * (review follow-up S-2).
 */
function RateRow({
  item,
  t,
  onRate,
  onComment,
}: {
  item: OrderItemView;
  t: (key: DemoKey) => string;
  onRate?: (id: string, stars: number) => void;
  onComment?: (id: string) => void;
}) {
  return (
    <div
      className="relative shrink-0"
      style={{ height: 20, width: "100%" }}
      data-pw={`demo-order-rate-row-${item.id}`}
    >
      {/* 10 Point with star cluster at (34, 564.32) -> rel (22, 7.32) */}
      <XdIcon
        name="orderRateStarsPoint"
        className="absolute"
        style={{ left: 34 - 12, top: 564.32 - 557 }}
      />
      <Txt
        size={11}
        color="#402CDD"
        className="absolute"
        style={{
          left: 54 - 12,
          top: textTop(574, 11) - 557,
        }}
      >
        <span className="font-bold">10</span>
        {` ${t("Point")}`}
      </Txt>

      {/* 5 interactive rating stars at x 115.69 + i * 20 */}
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`Rate ${star} stars`}
          data-pw={`demo-order-star-${item.id}-${star}`}
          data-filled={star <= item.rating || undefined}
          onClick={(e) => {
            e.stopPropagation();
            onRate?.(item.id, star);
          }}
          className="absolute flex items-center justify-center cursor-pointer active:scale-110 transition-transform [-webkit-tap-highlight-color:transparent]"
          style={{
            left: 115.69 - 12 + (star - 1) * 20 - 2,
            top: 562.7 - 557 - 2,
            width: 18.61,
            height: 18.61,
          }}
        >
          <XdIcon
            name={star <= item.rating ? "orderStarFilled" : "orderStarOutline"}
          />
        </button>
      ))}

      {/* Vertical hairline at x 218 -> rel 206, y 563..577 */}
      <svg
        aria-hidden="true"
        className="absolute pointer-events-none"
        style={{
          left: 218 - 12 - 0.5,
          top: 563 - 557,
          width: 1,
          height: 14,
        }}
      >
        <line
          x1="0.5"
          x2="0.5"
          y1="0"
          y2="14"
          stroke={C.hint}
          strokeWidth={0.5}
        />
      </svg>

      {/* Comment icon + "Add Comment…" at x 226 / 246 */}
      <button
        type="button"
        data-pw={`demo-order-comment-${item.id}`}
        onClick={(e) => {
          e.stopPropagation();
          onComment?.(item.id);
        }}
        className="absolute flex items-center cursor-pointer active:opacity-70 [-webkit-tap-highlight-color:transparent]"
        style={{
          left: 226 - 12,
          top: 563 - 557,
          gap: 6,
        }}
      >
        <XdIcon name="orderCommentDots" />
        <Txt size={11} color={C.hint}>
          {t("Add Comment…")}
        </Txt>
      </button>
    </div>
  );
}

function StatusChip({ chip }: { chip: OrderChipView }) {
  return (
    <span
      className="flex items-start shrink-0"
      style={{
        minWidth: chip.width,
        height: 18,
        paddingLeft: 6,
        paddingRight: 6,
        borderRadius: 6,
        background: chip.bg,
      }}
    >
      <Txt size={11} color={C.ink} mt={textTop(245, 11) - 232}>
        {chip.allBold ? (
          <span className="font-medium">{`${chip.count} ${chip.label}`}</span>
        ) : (
          <>
            <span className="font-medium">{`${chip.count} `}</span>
            {chip.label}
          </>
        )}
      </Txt>
    </span>
  );
}

function SummaryTile({
  grow,
  icon,
  iconX,
  labelX,
  valueX,
  label,
  rightIcon,
  testId,
  onPress,
  children,
}: {
  grow: number;
  icon: XdIconName;
  iconX: number;
  labelX: number;
  valueX: number;
  label: string;
  rightIcon?: XdIconName;
  testId: string;
  /** A tap on the whole tile. */
  onPress?: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="relative flex min-w-0" style={{ flex: `${grow} 1 0px` }} data-pw={testId}>
      <Box
        w="100%"
        h={80}
        radius={15}
        fill={C.card}
        className="flex flex-col overflow-hidden"
      >
        <XdIcon
          name={icon}
          className="shrink-0"
          style={{ marginLeft: iconX, marginTop: 120 - 112 }}
        />
        {rightIcon && (
          <XdIcon
            name={rightIcon}
            className="absolute"
            style={{ right: 418 - (386.03 + 19.93), top: 120 - 112 }}
          />
        )}
        <Txt
          size={11}
          color={C.grey}
          ml={labelX}
          mt={textTop(159, 11) - (120 + 20)}
          className="truncate"
        >
          {label}
        </Txt>
        <Txt
          size={13}
          ml={valueX}
          mt={textTop(181, 13) - textBottom(159, 11)}
          className="truncate"
        >
          {children}
        </Txt>
      </Box>
      {onPress && (
        <button
          type="button"
          aria-label={label}
          onClick={onPress}
          className="absolute inset-0 cursor-pointer [-webkit-tap-highlight-color:transparent]"
        />
      )}
    </li>
  );
}
