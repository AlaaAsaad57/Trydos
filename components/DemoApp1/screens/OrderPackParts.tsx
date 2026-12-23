"use client";

import React from "react";
import { loadingStages } from "utils/lateBlur";
import { getConfiguredImage } from "utils/functions";
import { GetAddressString, GetImageUrl } from "utils/tinyUtils";
import type { OrderInterface, returnDetails } from "utils/types/OrderInterface";
import DeliveryDot from "../DeliveryDot";
import { C, ROW, fill, lineBox } from "../demo1Layout";
import { chatTarget, draftReturnLines, type ReturnDraft, type VariantChange } from "../orderActions";
import {
  getExpectedDelivery,
  isCancelledPack,
  linePhoto,
  orderMoney,
  shortDate,
  statusView,
  type OrderWords,
  type ShopCurrency,
} from "../orderView";
import { Box, Stroke, Txt } from "../ui";

/*
  Parts of the real order's page that no XD board holds, in the details' own
  card (#FCFCFC, round 15) and lines:
   - PackCards: what the boards' cards say once for the whole order, said for
     each pack, with the button that opens the chat with its delivery worker;
   - VariantPair: the photos and names of a colour or size change;
   - ReturnLines: the products a return confirmation sends, with their money.
*/

type Pack = OrderInterface;
type Line = OrderInterface["details"][number];

const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;

function Row({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex items-start justify-between shrink-0" style={{ marginTop: 8, gap: 16, ...LINE_11 }}>
      <span className="shrink-0 font-normal" style={{ color: C.grey }}>
        {label}
      </span>
      <span data-pw={testId} className="font-normal text-end min-w-0" style={{ color: C.ink, overflowWrap: "anywhere" }}>
        {children}
      </span>
    </div>
  );
}

/** One card for each pack: its status, money, date, way to pay and full address. */
export function PackCards({
  packs,
  returns,
  shop,
  shippingDurationDays,
  words,
  gettingChat,
  onChat,
}: {
  packs: readonly Pack[];
  returns: returnDetails | null;
  shop: ShopCurrency;
  shippingDurationDays: unknown;
  words: OrderWords;
  gettingChat: boolean;
  onChat: (pack: Pack) => void;
}) {
  const { t, tr, language } = words;
  return (
    <>
      {packs.map((pack) => {
        const cancelled = isCancelledPack(pack);
        const money = orderMoney(pack, pack.order_amount, shop, language);
        const { expectedDate, expectedWorkDays } = getExpectedDelivery({
          productsShippingDays: (pack.details ?? []).map((line) => line?.product_details?.shipping_days),
          time: pack.created_at,
          shippingDurationDays,
        });
        const address = pack.shipping_address_data;
        const place = [GetAddressString(address), address?.address_detail].filter((part) => part && part !== "null").join(" . ");
        const kind = [address?.address, address?.address_type].filter((part) => part && part !== "null").join(" . ");
        const chat = chatTarget(pack, returns);
        return (
          <Box
            key={pack.id}
            mt={12}
            ml={12}
            w={fill(12)}
            h={0}
            radius={ROW.radius}
            fill={C.card}
            className="flex flex-col"
            style={{ height: "auto", padding: 12 }}
            data-pw={`app-order-pack-card-${pack.id}`}
          >
            <div className="flex items-center justify-between shrink-0" style={{ gap: 12 }}>
              <Txt size={11} weight="medium">{`${tr("Pack")} ${pack.id}`}</Txt>
              <span
                data-pw={`app-order-pack-status-${pack.id}`}
                className="shrink-0 font-medium"
                style={{ padding: "2px 6px", borderRadius: 6, background: cancelled ? "#F0F0F0" : "#EEEBFF", color: cancelled ? C.grey : C.purple, ...LINE_11 }}
              >
                {cancelled ? tr("Canceled") : statusView(pack.order_status, words).word}
              </span>
            </div>
            <Row label={tr("Total")} testId={`app-order-pack-total-${pack.id}`}>
              <span className="font-medium">{money.amount}</span> {money.symbol}
            </Row>
            {pack.payment_method?.label && <Row label={t("Payment Method")}>{pack.payment_method.label}</Row>}
            {!cancelled && (
              <Row label={t("Expected Delivery Date")} testId={`app-order-pack-date-${pack.id}`}>
                {expectedDate.toLocaleDateString(language || "en", { weekday: "long" })}{" "}
                <span className="font-medium">{shortDate(expectedDate, language)}</span>
                {` | ${expectedWorkDays} ${t("Work Days")}`}
              </Row>
            )}
            {(kind || place) && (
              <Row label={tr("Shipping & Delivery Address")} testId={`app-order-pack-address-${pack.id}`}>
                {kind && <bdi className="block font-medium">{kind}</bdi>}
                <bdi className="block">{place}</bdi>
              </Row>
            )}
            {chat && (
              <button
                type="button"
                data-pw={`app-order-pack-chat-${pack.id}`}
                aria-busy={gettingChat}
                disabled={gettingChat}
                onClick={() => onChat(pack)}
                className="relative flex items-center justify-center shrink-0 font-medium enabled:cursor-pointer enabled:active:opacity-70 [-webkit-tap-highlight-color:transparent]"
                style={{ marginTop: 12, height: 36, borderRadius: 12, background: "#F0F0F0", color: C.ink, opacity: gettingChat ? 0.5 : 1, ...LINE_11 }}
              >
                {tr("Chat with delivery worker")}
                <DeliveryDot order={chat} style={{ top: 13, insetInlineEnd: 12 }} />
              </button>
            )}
          </Box>
        );
      })}
    </>
  );
}

/** What changes, and into what: the two photos and the two names. */
export function VariantPair({ line, change, tr }: { line: Line; change: VariantChange; tr: OrderWords["tr"] }) {
  const size = change.type === "Size";
  const colorOf = (name?: string) =>
    change.productDetails?.sync_color_images?.find((s) => {
      const wanted = name?.toLowerCase();
      return s.color_name?.toLowerCase() === wanted || s.color_option?.toLowerCase() === wanted;
    });
  const side = (label: string, name: string | undefined, fresh: boolean) => {
    // The backend's option can be a code; the shopper reads the colour's name.
    const color = size ? undefined : colorOf(name);
    const photo = color?.images?.[0]
      ? getConfiguredImage({ src: GetImageUrl(color.images[0]), width: 160, height: 240, q: 75 })
      : linePhoto(line, 160, 240);
    return (
      <div className="flex flex-col items-center min-w-0" style={{ width: 110 }}>
        <Txt center size={11} color={C.grey} style={{ whiteSpace: "normal" }}>
          {label}
        </Txt>
        <span className="relative block overflow-hidden shrink-0" style={{ marginTop: 6, width: 80, height: 120, borderRadius: 6 }}>
          <img src={photo} {...loadingStages(photo, "large")} alt="" draggable={false} className="block w-full h-full object-cover" />
          <Stroke color={fresh ? C.purple : C.line} width={fresh ? 1 : 0.5} radius={6} />
        </span>
        <Txt center size={13} weight="medium" mt={6} color={fresh ? C.purple : C.ink} data-pw={fresh ? "change-variant-to" : "change-variant-from"}>
          {(size ? name : (color?.color_name ?? name)) || "-"}
        </Txt>
      </div>
    );
  };
  return (
    <div className="flex justify-center shrink-0" style={{ marginTop: 16, gap: 16 }}>
      {side(tr(size ? "Change Below Size" : "Change Below Color"), size ? change.currentSize : change.currentColor, false)}
      {side(tr(size ? "To New Size" : "To New Color"), size ? change.newSize : change.newColor, true)}
    </div>
  );
}

/** Every product a return confirmation sends: this one, and the ones already in the open requests. */
export function ReturnLines({
  packs,
  returns,
  draft,
  shop,
  words,
}: {
  packs: readonly Pack[];
  returns: returnDetails | null;
  draft: ReturnDraft | null;
  shop: ShopCurrency;
  words: OrderWords;
}) {
  const lines = draftReturnLines(packs, returns, draft);
  if (lines.length === 0) return null;
  const refund = (pack: Pack | undefined, line: Line, qty: number) =>
    // The return form's own sum: the offer price, or the price when there is no offer.
    orderMoney(pack, ((Number(line.offer_price || line.price) || 0) / (Number(line.qty) || 1)) * qty, shop, words.language);
  return (
    <div className="flex flex-col shrink-0" data-pw="app-order-return-lines" style={{ marginTop: 16, marginInline: 12, padding: 12, borderRadius: 15, background: C.card }}>
      {lines.map(({ pack, line, qty }, i) => {
        const one = refund(pack, line, 1);
        const all = refund(pack, line, qty);
        return (
          <div key={line.id} className="flex items-center" style={{ marginTop: i === 0 ? 0 : 10, gap: 10 }}>
            <img
              src={linePhoto(line, 80, 120)}
              {...loadingStages(linePhoto(line, 80, 120), "large")}
              alt=""
              draggable={false}
              className="block shrink-0 object-cover"
              style={{ width: 40, height: 60, borderRadius: 6 }}
            />
            <div className="flex flex-col min-w-0 grow">
              <Txt size={11} className="truncate">
                {line.product_details?.name}
              </Txt>
              {line.variant && (
                <Txt size={11} color={C.grey} mt={2} className="truncate">
                  {line.variant}
                </Txt>
              )}
              <Txt size={11} color={C.grey} mt={2}>{`${qty} x ${one.amount} ${one.symbol}`}</Txt>
            </div>
            <Txt size={11} weight="medium" className="shrink-0" data-pw={`app-order-return-money-${line.id}`}>
              {`${all.amount} ${all.symbol}`}
            </Txt>
          </div>
        );
      })}
    </div>
  );
}
