"use client";

import DeliveryDot from "../DeliveryDot";
import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { fetchHiddenOrders } from "services/orders";
import { LogError } from "utils/functions";
import type { OrderInterface } from "utils/types/OrderInterface";
import { C, ROW, lineBox } from "../demo1Layout";
import { OrderCardsSkeleton } from "../ScreenSkeleton";
import { Sheet, Stroke, Txt } from "../ui";
import AskSheet, { ASK_Z, MainAnswer, type AskAnswer } from "./AskSheet";
import {
  groupHiddenOrders,
  restoreLine,
  restoreOrder,
  trackHiddenOpened,
  type HiddenOrderCard,
} from "../orderActions";
import { linePhoto, orderDate, orderMoney, type OrderWords, type ShopCurrency } from "../orderView";
import { loadingStages } from "utils/lateBlur";

/*
  The orders' action sheets in the new style (Stage 7e part 3, plan Step 7;
  S7d-11). The file has no board for them, so they are built from the
  design's own parts, as AskSheet is:

   - the bottom sheet with its handle (`Sheet`, the wallet sheet's corners);
   - the title and the line under it, centred, in the sheets' ink and grey;
   - one row per action: the profile's 60 px grey rows (MenuRow), with the
     old page's second line under the label;
   - the main answer: the sheets' dark "Done" (MainAnswer), the other answer
     a word under it.

  These are small and open at once, so they are in the details screen's own
  chunk. The forms (OrderFormSheets) load on first need (F-2).
*/

/** Over the details screen; a question (ASK_Z) comes over these. */
export const ACTION_Z = 45;

/**
 * The highest a sheet's top goes. Each sheet is as tall as its content and
 * rests on the bottom (`keepHeight`, as the sign-in request sheet): `fit`
 * would keep its top at `y`, with white under the last row.
 */
export const SHEET_TOP = 120;

const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;
const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;

/** The title and the line under it, centred. */
export function SheetTitle({ title, text, testId }: { title: string; text?: string; testId?: string }) {
  return (
    <div className="flex flex-col items-center w-full shrink-0" style={{ paddingInline: 30 }}>
      <h2
        data-pw={testId ? `${testId}-title` : undefined}
        className="m-0 text-center font-bold"
        style={{ marginTop: 22, fontSize: 18, lineHeight: `${lineBox(18)}px`, color: C.ink }}
      >
        {title}
      </h2>
      {text && (
        <p className="m-0 text-center font-normal" style={{ marginTop: 8, color: C.grey, ...LINE_13 }}>
          {text}
        </p>
      )}
    </div>
  );
}

export type ActionItem = {
  key: string;
  label: string;
  /** The old row's second line. */
  hint?: string;
  onPress?: () => void;
  /** Drawn as a line that answers, not an action ("We received your report"). */
  passive?: boolean;
  busy?: boolean;
  danger?: boolean;
  /** A new message from the delivery worker of this order waits behind it. */
  dotFor?: string | number | null;
  /** The choice on show (the pack choice's active pack). */
  current?: boolean;
  testId: string;
};

/** One action: a 60 px grey row, 12 from both edges, the label and its hint. */
export function ActionRow({ item }: { item: ActionItem }) {
  const off = item.passive || item.busy;
  return (
    <motion.button
      type="button"
      data-pw={item.testId}
      disabled={off}
      aria-busy={item.busy || undefined}
      aria-current={item.current || undefined}
      onClick={item.onPress}
      whileTap={off ? undefined : { scale: 0.985 }}
      className="relative flex flex-col justify-center shrink-0 text-start [-webkit-tap-highlight-color:transparent] enabled:cursor-pointer"
      style={{
        marginTop: 6,
        marginInline: ROW.x,
        minHeight: 60,
        padding: "10px 16px",
        borderRadius: ROW.radius,
        background: C.card,
        opacity: item.busy ? 0.6 : 1,
        transition: "opacity 0.2s",
      }}
    >
      <span className="font-medium" style={{ color: item.danger ? C.red : C.ink, fontSize: 14, lineHeight: `${lineBox(14)}px` }}>
        {item.label}
      </span>
      {item.dotFor != null && <DeliveryDot order={item.dotFor} style={{ top: "calc(50% - 5px)", insetInlineEnd: 16 }} />}
      {item.hint && (
        <span className="font-normal" style={{ marginTop: 2, color: C.grey, ...LINE_11 }}>
          {item.hint}
        </span>
      )}
    </motion.button>
  );
}

/** A sheet of actions: the title, then one row per action. */
export function OrderMenuSheet({
  open,
  onClose,
  title,
  text,
  items,
  testId,
  top,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text?: string;
  items: readonly ActionItem[];
  testId: string;
  /** Drawn over the title (the product's photo). */
  top?: React.ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} y={SHEET_TOP} keepHeight z={ACTION_Z} testId={testId}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex flex-col w-full shrink-0" style={{ paddingBottom: 30 }}>
        {top}
        <SheetTitle title={title} text={text} testId={testId} />
        <div className="flex flex-col w-full" style={{ marginTop: 14 }}>
          {items.map((item) => (
            <ActionRow key={item.key} item={item} />
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/** A tick box and its words: the old pages' "I Read And Agree To The … Terms." */
function Agree({
  checked,
  onToggle,
  before,
  link,
  href,
}: {
  checked: boolean;
  onToggle: () => void;
  before: string;
  link: string;
  href: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      data-pw="order-terms-agree"
      onClick={onToggle}
      className="flex items-center self-center cursor-pointer bg-transparent [-webkit-tap-highlight-color:transparent]"
      style={{ marginTop: 22, gap: 8, color: C.ink, ...LINE_13 }}
    >
      <span
        aria-hidden="true"
        className="relative flex items-center justify-center shrink-0"
        style={{ width: 18, height: 18, borderRadius: 5, background: checked ? C.purple : C.white }}
      >
        {!checked && <Stroke color={C.line} width={1} radius={5} />}
        {checked && (
          <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true">
            <path d="M1 4l3 3 5-6" fill="none" stroke={C.white} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className="font-normal text-start">
        {`${before} `}
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="font-medium underline"
          style={{ color: C.ink }}
        >
          {link}
        </a>
      </span>
    </button>
  );
}

/**
 * A confirmation with the old page's lines: the title, the lines, an
 * optional "I Read And Agree To The … Terms." box (the main answers wait for
 * it), the main answer, an optional second dark answer, and the other answer
 * as a word under them.
 */
export function OrderConfirmSheet({
  open,
  onClose,
  title,
  text,
  lines = [],
  terms,
  main,
  second,
  other,
  children,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text?: string;
  lines?: readonly string[];
  terms?: { before: string; link: string; href: string };
  main: AskAnswer;
  second?: AskAnswer;
  other: AskAnswer;
  /** Drawn under the lines (the address change's two addresses). */
  children?: React.ReactNode;
  testId: string;
}) {
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    if (open) setAgreed(false);
  }, [open]);
  const waiting = Boolean(main.busy || second?.busy || other.busy);
  const needs = terms && !agreed;
  return (
    <Sheet open={open} onClose={() => !waiting && onClose()} y={SHEET_TOP} keepHeight z={ASK_Z} testId={testId}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex flex-col w-full shrink-0" style={{ paddingBottom: 30 }}>
        <SheetTitle title={title} text={text} testId={testId} />
        <div className="flex flex-col items-center w-full" style={{ paddingInline: 30 }}>
          {lines.map((line) => (
            <p key={line} className="m-0 text-center font-normal" style={{ marginTop: 10, color: C.ink, ...LINE_13 }}>
              {line}
            </p>
          ))}
        </div>
        {children}
        {terms && <Agree checked={agreed} onToggle={() => setAgreed((v) => !v)} {...terms} />}
        <MainAnswer answer={{ ...main, disabled: main.disabled || needs }} waiting={waiting} mt={24} />
        {second && <MainAnswer answer={{ ...second, disabled: second.disabled || needs }} waiting={waiting} mt={10} />}
        <button
          type="button"
          data-pw={other.testId}
          disabled={waiting}
          onClick={other.onPress}
          className="self-center shrink-0 font-normal whitespace-nowrap bg-transparent [-webkit-tap-highlight-color:transparent] enabled:cursor-pointer enabled:active:opacity-60"
          style={{ marginTop: 18, padding: "6px 20px", color: C.grey, ...LINE_13 }}
        >
          {other.label}
        </button>
      </div>
    </Sheet>
  );
}

/** The old cancel reasons (CancelOrderWrapper, CancelOrderItemWrapper). */
export const CANCEL_REASONS = [
  "I Changed My Mind",
  "I Fear Quality",
  "I Fear The Delivery Time",
  "I’m Afraid Of Sizes",
  "I Saw A Better Price",
] as const;

/** A chip that can be picked: the old pages' reason chips, in the sheets' grey. */
export function Chip({
  label,
  active,
  onPress,
  disabled,
  testId,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-pw={testId}
      aria-pressed={active}
      disabled={disabled}
      onClick={onPress}
      className="relative shrink-0 font-normal bg-transparent [-webkit-tap-highlight-color:transparent] enabled:cursor-pointer"
      style={{
        minHeight: 36,
        padding: "8px 12px",
        borderRadius: 12,
        background: C.card,
        color: active ? C.purple : C.inkSoft,
        opacity: disabled ? 0.5 : 1,
        ...LINE_13,
      }}
    >
      {label}
      {active && <Stroke color={C.purple} width={1} radius={12} />}
    </button>
  );
}

/**
 * Cancel a pack or a product: the refund line, the old reasons and the
 * "Cancel Order" answer. With no reason, `onNoReason`: a pack shows the old
 * error, a product goes back, as before.
 */
export function CancelReasonsSheet({
  open,
  onClose,
  title,
  refund,
  onSubmit,
  onNoReason,
  closesWithNoReason = false,
  words,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  refund: { amount: string; symbol: string };
  onSubmit: (reasons: string[]) => void;
  /** No reason picked: the pack's error, or the product's way back. */
  onNoReason: () => void;
  /** The answer with no reason closes the sheet (a product), so it says "Close". */
  closesWithNoReason?: boolean;
  words: OrderWords;
  testId: string;
}) {
  const { tr } = words;
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (open) setPicked([]);
  }, [open]);
  const toggle = (reason: string) =>
    setPicked((prev) => (prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]));
  return (
    <Sheet open={open} onClose={onClose} y={SHEET_TOP} keepHeight z={ACTION_Z} testId={testId}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex flex-col w-full shrink-0" style={{ paddingBottom: 30 }}>
        <SheetTitle
          title={title}
          text={`${tr("You Can Cancel The Product Without Any Conditions According To The Cancel Policy And Get A Full Refund")} ${refund.amount} ${refund.symbol} ${tr("To Your Account")}.`}
          testId={testId}
        />
        <Txt center size={12} color={C.grey} mt={18}>
          {tr("Why Was The Order Cancelled?")}
        </Txt>
        <div className="flex flex-wrap justify-center" style={{ marginTop: 12, gap: 10, paddingInline: 20 }}>
          {CANCEL_REASONS.map((reason) => (
            <Chip
              key={reason}
              label={tr(reason)}
              active={picked.includes(reason)}
              onPress={() => toggle(reason)}
              testId={`${testId}-reason`}
            />
          ))}
        </div>
        <MainAnswer
          answer={{
            // With no reason picked, a product's sheet only closes: it says so.
            label: picked.length > 0 || !closesWithNoReason ? tr("Cancel Order") : tr("Close"),
            testId: `${testId}-submit`,
            onPress: () => (picked.length > 0 ? onSubmit(picked) : onNoReason()),
          }}
          mt={24}
        />
        <button
          type="button"
          onClick={onClose}
          className="self-center shrink-0 font-normal whitespace-nowrap bg-transparent cursor-pointer active:opacity-60"
          style={{ marginTop: 18, padding: "6px 20px", color: C.grey, ...LINE_13 }}
        >
          {tr("Cancel")}
        </button>
      </div>
    </Sheet>
  );
}

/** The pack choice of the three dots (FR-20): one row per pack. */
export function PackChoiceSheet({
  open,
  onClose,
  packs,
  activeId,
  onChoose,
  words,
}: {
  open: boolean;
  onClose: () => void;
  packs: readonly OrderInterface[];
  /** The active pack: `?order_id=` or the shopper's last choice (it survives a refresh). */
  activeId?: number | string | null;
  onChoose: (pack: OrderInterface) => void;
  words: OrderWords;
}) {
  const { tr } = words;
  return (
    <OrderMenuSheet
      open={open}
      onClose={onClose}
      title={tr("Action About Your Order")}
      testId="app-order-pack-choice"
      items={packs.map((pack) => ({
        key: String(pack.id),
        label: `${tr("Pack")} ${pack.id}`,
        hint: `${pack.details?.length ?? 0} ${tr("Item")} . ${pack.order_status?.label ?? ""}`,
        onPress: () => onChoose(pack),
        current: activeId != null && String(activeId) === String(pack.id),
        testId: `app-order-pack-${pack.id}`,
      }))}
    />
  );
}

/** A restore that waits for its question. */
type Restore = { card: HiddenOrderCard; detailId?: number };

/**
 * "Hidden Orders" (FR-24): every hidden pack and product, each with a
 * restore (the old HiddenOrdersWidget and HiddenOrderItem). A fully hidden
 * group restores as one; a group with hidden products restores each product.
 */
export function HiddenOrdersSheet({
  open,
  onClose,
  onRestored,
  shop,
  words,
}: {
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
  shop: ShopCurrency;
  words: OrderWords;
}) {
  const { tr } = words;
  const [cards, setCards] = useState<HiddenOrderCard[] | null>(null);
  const [ask, setAsk] = useState<Restore | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setCards(null);
      const response = await fetchHiddenOrders();
      setCards(groupHiddenOrders(response?.data || []));
    } catch (error) {
      LogError({ error, scenario: "Error In load in HiddenOrdersSheet" });
      setCards([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    trackHiddenOpened();
    load();
  }, [open]);

  const restore = async () => {
    if (!ask) return;
    try {
      setBusy(true);
      if (ask.detailId === undefined) await restoreOrder(ask.card);
      else await restoreLine(ask.card, ask.detailId);
      setAsk(null);
      onRestored();
      load();
    } catch (error) {
      LogError({ error, scenario: "Error In restore in HiddenOrdersSheet" });
      setAsk(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} y={SHEET_TOP} keepHeight z={ACTION_Z} testId="app-hidden-orders">
        <div role="dialog" aria-modal="true" aria-label={tr("Hidden Orders")} className="flex flex-col w-full shrink-0" style={{ paddingBottom: 30 }}>
          <SheetTitle
            title={tr("Hidden Orders")}
            text={tr("These are orders and products you hid from your history. Tap the eye to restore any of them back to your list.")}
          />
          <div className="flex flex-col w-full overflow-y-auto" style={{ marginTop: 14, maxHeight: "60dvh" }}>
            {cards === null ? (
              <OrderCardsSkeleton />
            ) : cards.length === 0 ? (
              <Txt center size={13} color={C.hint} mt={20} data-pw="hidden-orders-empty">
                {tr("You have no hidden orders.")}
              </Txt>
            ) : (
              cards.map((card) => (
                <HiddenCard
                  key={card.order_group_id}
                  card={card}
                  shop={shop}
                  words={words}
                  onRestore={(detailId) => setAsk({ card, detailId })}
                />
              ))
            )}
          </div>
        </div>
      </Sheet>
      <AskSheet
        open={ask !== null}
        title={ask?.detailId === undefined ? tr("Restore This Order") : tr("Restore This Product")}
        text={
          ask?.detailId === undefined
            ? tr("Are you sure you want to restore this order to your list?")
            : tr("Are you sure you want to restore this product to your list?")
        }
        main={{ label: tr("Confirm"), onPress: restore, busy, testId: "confirm-restore" }}
        other={{ label: tr("Cancel"), onPress: () => setAsk(null), testId: "confirm-restore-cancel" }}
        onClose={() => setAsk(null)}
        testId="app-restore-ask"
      />
    </>
  );
}

/** One hidden group: its number, date, total and photos, and its restore marks. */
function HiddenCard({
  card,
  shop,
  words,
  onRestore,
}: {
  card: HiddenOrderCard;
  shop: ShopCurrency;
  words: OrderWords;
  onRestore: (detailId?: number) => void;
}) {
  const { tr } = words;
  const money = orderMoney(card, card.order_amount, shop, words.language);
  const date = orderDate(card.created_at, new Date(), words);
  return (
    <div
      data-pw="hidden-order-card"
      className="relative flex flex-col shrink-0"
      style={{ marginTop: 6, marginInline: ROW.x, padding: 12, borderRadius: ROW.radius, background: C.card }}
    >
      <div className="flex justify-between" style={{ opacity: card.is_fully_hidden ? 0.5 : 1 }}>
        <Txt size={13} weight="medium">{`# ${card.order_group_id}`}</Txt>
        <Txt size={13}>{`${card.details.length} ${tr("Item")} . ${money.amount} ${money.symbol}`}</Txt>
      </div>
      <Txt size={11} color={C.grey} mt={4} style={{ opacity: card.is_fully_hidden ? 0.5 : 1 }}>
        {`${date.dayText} | ${date.timeText} . ${card.order_group_status?.label ?? ""}`}
      </Txt>
      <div className="flex flex-wrap" style={{ marginTop: 8, gap: 6 }}>
        {card.details.map((line) => {
          const hidden = !card.is_fully_hidden && line?.is_hidden;
          return (
            <button
              key={line.id}
              type="button"
              disabled={!hidden}
              data-pw={hidden ? "restore-hidden-product" : undefined}
              aria-label={hidden ? tr("Restore This Product") : undefined}
              onClick={() => onRestore(line.id)}
              className="relative shrink-0 overflow-hidden bg-transparent p-0 enabled:cursor-pointer"
              style={{ width: 40, height: 60, borderRadius: 6 }}
            >
              <img
                src={linePhoto(line, 80, 120)}
                {...loadingStages(linePhoto(line, 80, 120), "large")}
                alt=""
                draggable={false}
                className="block w-full h-full object-cover"
                style={{ opacity: card.is_fully_hidden || hidden ? 0.4 : 1 }}
              />
              {hidden && <EyeMark />}
            </button>
          );
        })}
      </div>
      {card.is_fully_hidden && (
        <button
          type="button"
          data-pw="restore-hidden-order"
          aria-label={tr("Restore This Order")}
          onClick={() => onRestore()}
          className="absolute inset-0 flex items-center justify-center bg-transparent cursor-pointer"
        >
          <EyeMark big />
        </button>
      )}
    </div>
  );
}

/** The restore mark: an eye on a white disc. */
function EyeMark({ big = false }: { big?: boolean }) {
  const size = big ? 36 : 22;
  return (
    <span
      aria-hidden="true"
      className="absolute flex items-center justify-center"
      style={{
        left: "50%",
        top: "50%",
        width: size,
        height: size,
        marginLeft: -size / 2,
        marginTop: -size / 2,
        borderRadius: size / 2,
        background: C.white,
      }}
    >
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth="1.8">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    </span>
  );
}
