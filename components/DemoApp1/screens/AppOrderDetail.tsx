"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { rememberBaseScroll } from "components/ModalRoute/overlayScroll";
import { slidePage } from "components/ModalRoute/pageSlide";
import SheetSkeleton from "components/skeleton/SheetSkeleton";
import { useAppStore } from "store";
import { showErrorNotification } from "store/notifications/reducer";
import { LogError, translateFunction } from "utils/functions";
import { GetAddressString } from "utils/tinyUtils";
import type { OrderInterface } from "utils/types/OrderInterface";
import Toast, { useToast } from "../chat/Toast";
import { idOfScreen, isIdScreen } from "../appScreenPaths";
import { useDemoNav } from "../screenNav";
import { useOrderDetails } from "../useOrderDetails";
import {
  cancelLine,
  cancelPack,
  changeAddress,
  changeVariant,
  chatTarget,
  hideLine,
  hidePack,
  isLastLine,
  leavesAfterLineHide,
  lineActions,
  packActions,
  rateLine,
  returnWindow,
  startReturn,
  submitReturn,
  trackLineHide,
  trackLineOptions,
  trackLineReport,
  trackPackHide,
  trackPackOptions,
  variantChanged,
  type ReturnDraft,
  type VariantChange,
} from "../orderActions";
import { firstUnrated, lineProductHref, linePhoto, orderDetail, orderMoney, ratingOf, type OrderWords } from "../orderView";
import { C, gapTo, textBottom } from "../demo1Layout";
import { Icon, ScreenPage, Txt } from "../ui";
import { OrderDetailBodySkeleton } from "../ScreenSkeleton";
import AskSheet, { MainAnswer } from "./AskSheet";
import OrderDetailView from "./OrderDetailView";
import { OrderHeader } from "./OrderListView";
import { PackCards, ReturnLines, VariantPair } from "./OrderPackParts";
import OrderReturnPanel, { returnLineNote } from "./OrderReturnPanel";
import {
  CancelReasonsSheet,
  OrderConfirmSheet,
  OrderMenuSheet,
  PackChoiceSheet,
  type ActionItem,
} from "./OrderActionSheets";
import type { OrderForm, OrderFormResult } from "./OrderFormSheets";
import { loadingStages } from "utils/lateBlur";

type Pack = OrderInterface;
type Line = OrderInterface["details"][number];

/*
  The forms and the checkout's address sheet load on first need (F-2, P-1):
  they are not in this screen's chunk. A tap before their code is here shows
  the sheet skeleton (never a null loader).
*/
const OrderFormSheets = dynamic(() => import("./OrderFormSheets"), {
  loading: () => <SheetSkeleton />,
});
const CartAddressSheet = dynamic(() => import("./CartAddressSheet"), {
  loading: () => <SheetSkeleton />,
});

/** Asks for the two chunks when the browser is idle, so a first tap seldom waits. */
function prefetchForms() {
  const run = () => {
    import("./OrderFormSheets");
    import("./CartAddressSheet");
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
  // Safari has no requestIdleCallback.
  if (idle) idle(run);
  else setTimeout(run, 1500);
}

/**
 * The id from the address, decoded once (review follow-up S-6). The browser
 * may keep a segment percent-encoded (`a%20b`); getOrderDetails encodes the
 * id again, so it must arrive plain. A bad `%` sequence throws: then the id
 * stays as written, and an id with no order shows "Order Not Found".
 */
export function orderIdFromPath(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

type Ask =
  | { kind: "hidePack"; pack: Pack }
  | { kind: "hideLine"; pack: Pack; line: Line };
type Cancel = { pack: Pack; line?: Line };
type CancelConfirm = { pack: Pack; line?: Line; qty?: number; reasons: string[] };

/**
 * The real order details (Stage 7e part 3, plan Steps 6 to 8): XD
 * `Home Page – 60`..`– 66` drawn by OrderDetailView with the order group's
 * real packs (useOrderDetails, orderView).
 *
 *  - Every item of every pack, each with its own status (FR-9, CL-1).
 *  - The three dots: the pack's actions, with a pack choice first when there
 *    are several (FR-20); a tap on an item's row: its actions, on its own
 *    pack (FR-21). No stage menu, and `?stage=` / `?sheet=` change nothing
 *    (FR-19).
 *  - The pickup parts say "Soon available" (FR-16).
 *  - A star tap saves at once and goes back on a failure (FR-25); "Add
 *    Comment…" opens the comment form (FR-26); "Rate & Get Money" moves to
 *    the first unrated item (FR-27).
 */
export default function AppOrderDetail() {
  const { t, shown, navigate, back, locale } = useDemoNav();
  const language = locale.split("-")[1] ?? "en";
  const { currency, settings } = useAppStore();
  const words: OrderWords = { t, tr: (key) => translateFunction(key, language), language };
  const { tr } = words;
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const groupId = orderIdFromPath(shown && isIdScreen(shown) ? idOfScreen(shown) : "");
  const details = useOrderDetails({
    groupId,
    startPackId: search.get("order_id"),
    chatId: search.get("chat_id"),
    locale,
  });
  const { packs, returns, ratings, activePack } = details;
  const reduceMotion = useReducedMotion();
  const [toast, showToast] = useToast();

  const [packMenu, setPackMenu] = useState<Pack | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [lineMenu, setLineMenu] = useState<{ pack: Pack; line: Line } | null>(null);
  const [startingReturn, setStartingReturn] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [cancel, setCancel] = useState<Cancel | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState<CancelConfirm | null>(null);
  const [returnConfirm, setReturnConfirm] = useState<{ pack: Pack; draft: ReturnDraft | null } | null>(null);
  const [variantConfirm, setVariantConfirm] = useState<{ line: Line; change: VariantChange } | null>(null);
  const [addressConfirm, setAddressConfirm] = useState<{ pack: Pack; addressId: number; note: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<OrderForm | null>(null);
  const [formMounted, setFormMounted] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const [addressMounted, setAddressMounted] = useState(false);
  const [pickedAddress, setPickedAddress] = useState<number | null>(null);
  const [pendingRatings, setPendingRatings] = useState<Record<string, number>>({});

  // After the details paint, fetch the forms' code in idle time (F-2).
  const ready = !details.loading && !details.notFound;
  useEffect(() => {
    if (ready) prefetchForms();
  }, [ready]);

  // While the order loads: the real header (its words paint at once) over the
  // details' skeleton.
  if (details.loading && packs.length === 0)
    return (
      <ScreenPage
        testId="app-order-detail"
        header={<OrderHeader crumbRight="Orders Details" nudge={0.58} onBack={back} onMore={() => {}} t={t} />}
      >
        <OrderDetailBodySkeleton />
      </ScreenPage>
    );
  if (details.notFound) return <OrderNotFound words={words} onBack={back} onList={() => navigate("settings/orders", -1)} />;

  const soon = () => showToast(t("Soon available"));
  const leaveForList = () => navigate("settings/orders", -1);
  const openForm = (next: OrderForm) => {
    setFormMounted(true);
    setForm(next);
  };
  const closeAll = () => {
    setForm(null);
    setLineMenu(null);
    setPackMenu(null);
  };
  /** The product's page, in the colour and the size of the line. It is also how an item is bought again. */
  const openProduct = (line: Line) => {
    const href = lineProductHref(line, locale);
    if (!href) return;
    closeAll();
    rememberBaseScroll(href);
    const store = useAppStore.getState();
    store.setLastPathname(pathname);
    slidePage(href, () => {
      store.setIsNavigating({ is_product: true, ...line.product_details, href });
      router.push(href);
    });
  };
  /** Runs a request with its busy mark; a refusal keeps the sheet open. */
  const run = async (key: string, job: () => Promise<unknown>, done?: () => void) => {
    if (busy) return;
    try {
      setBusy(key);
      await job();
      done?.();
    } catch (error) {
      LogError({ error, scenario: `Error In ${key} in AppOrderDetail` });
    } finally {
      setBusy(null);
    }
  };

  const pairOf = (lineId: string) => {
    for (const pack of packs) {
      const line = pack.details?.find((d) => String(d.id) === lineId);
      if (line) return { pack: details.resolvePackForItem(line) ?? pack, line };
    }
    return null;
  };

  const { stage, data } = orderDetail({
    packs,
    ratings,
    pendingRatings,
    shop: currency,
    shippingDurationDays: settings?.["starting_setting"]?.shipping_duration_days,
    now: new Date(),
    words,
    noteFor: (pack, line) => returnLineNote(pack, line, returns, words),
  });

  const openPackMenu = (pack: Pack) => {
    trackPackOptions(pack);
    setPackMenu(pack);
  };
  const onMore = () => {
    if (packs.length > 1) setChoosing(true);
    else if (packs[0]) openPackMenu(activePack ?? packs[0]);
  };

  const packItems = (pack: Pack): ActionItem[] => {
    const can = packActions(pack);
    const items: ActionItem[] = [];
    if (chatTarget(pack, returns))
      items.push({
        key: "chat",
        label: `${tr("Chat")} . ${tr("Delivery Worker")}`,
        busy: details.gettingChat,
        dotFor: chatTarget(pack, returns),
        onPress: () => {
          setPackMenu(null);
          details.openPackChat(pack);
        },
        testId: "app-order-delivery-chat",
      });
    if (can.changeAddress)
      items.push({
        key: "address",
        label: tr("Change Delivery Address & Note"),
        hint: tr("You Can Change Delivery Address"),
        onPress: () => {
          setPickedAddress(null);
          openForm({ kind: "address", pack });
        },
        testId: "change-address-option",
      });
    items.push({
      key: "hide",
      label: tr("Hide This Pack"),
      hint: tr("Hide This Pack From My List"),
      onPress: () => {
        trackPackHide(pack);
        setAsk({ kind: "hidePack", pack });
      },
      testId: "hide-order-option",
    });
    if (can.cancel)
      items.push({
        key: "cancel",
        label: `${tr("Cancel This Pack")} ${pack.id}`,
        hint: tr("You Can Cancel This Pack And Back Your Money"),
        onPress: () => setCancel({ pack }),
        testId: "cancel-order-option",
      });
    return items;
  };

  const lineItems = (pack: Pack, line: Line): ActionItem[] => {
    const can = lineActions(pack, line, returns);
    const items: ActionItem[] = [];
    if (lineProductHref(line, locale))
      items.push({
        key: "product",
        label: tr("Open product"),
        onPress: () => openProduct(line),
        testId: "open-product-option",
      });
    if (can.change)
      items.push({
        key: "change",
        label: tr("Change Product Request"),
        hint: tr("Change Size, Color, Other"),
        onPress: () => openForm({ kind: "change", pack, line }),
        testId: "change-line-option",
      });
    if (can.cancel)
      items.push({
        key: "cancel",
        label: tr("Cancel This Product"),
        hint: `${tr("Cancel This Product In")} 3 ${tr("Hours")} ${tr("And Back Your Money")}`,
        onPress: () => setCancel({ pack, line }),
        testId: "cancel-line-option",
      });
    if (can.return) {
      const span = returnWindow(line);
      items.push({
        key: "return",
        label: startingReturn
          ? tr("Initializing Return")
          : can.returnIsUpdate
            ? tr("Update Return Request For This Product")
            : tr("Return This Product"),
        hint: span ? `${tr("Return This Product In")} ${span.count} ${tr(span.unit)} ${tr("And Back Your Money")}` : undefined,
        busy: startingReturn,
        onPress: () => beginReturn(pack, line),
        testId: "return-line-option",
      });
    }
    if (can.reported)
      items.push({
        key: "reported",
        label: tr("We received your report"),
        hint: tr("Thanks for your thoughts"),
        passive: true,
        testId: "reported-line-option",
      });
    if (can.report)
      items.push({
        key: "report",
        label: tr("Report This Product"),
        hint: tr("Delivery Time, Delivery Man, Delivery Car"),
        onPress: () => {
          trackLineReport(pack, line);
          openForm({ kind: "report", pack, line });
        },
        testId: "report-line-option",
      });
    items.push({
      key: "hide",
      label: tr("Hide This Product"),
      hint: tr("Hide This Product From My List"),
      onPress: () => {
        trackLineHide(pack, line);
        setAsk({ kind: "hideLine", pack, line });
      },
      testId: "hide-line-option",
    });
    return items;
  };

  /** "Return This Product": a pack with no request opens a draft first (the old initializeReturn). */
  const beginReturn = async (pack: Pack, line: Line) => {
    if (startingReturn) return;
    if (pack.return_request_id) {
      openForm({ kind: "return", pack, line, returns });
      return;
    }
    try {
      setStartingReturn(true);
      const { returnRequestId, allowed } = await startReturn(pack, line);
      const withRequest = { ...pack, return_request_id: returnRequestId };
      details.selectActivePack(withRequest);
      await details.reload();
      if (allowed) openForm({ kind: "return", pack: withRequest, line, returns });
      else showErrorNotification(tr("return this product is not allowed"));
    } catch (error) {
      LogError({ error, scenario: "Error In beginReturn in AppOrderDetail" });
    } finally {
      setStartingReturn(false);
    }
  };

  /** A star tap: shown at once, saved at once, put back on a failure (FR-25). */
  const rate = async (lineId: string, stars: number) => {
    const pair = pairOf(lineId);
    if (!pair) return;
    const saved = ratingOf(ratings, pair.line);
    setPendingRatings((prev) => ({ ...prev, [lineId]: stars }));
    try {
      await rateLine(pair.pack, pair.line, {
        stars,
        comment: saved?.comment ?? "",
        images: saved?.comments_images_customer ?? [],
        ratingId: saved?.id ?? null,
      });
      await details.reload();
    } catch (error) {
      LogError({ error, scenario: "Error In rate in AppOrderDetail" });
      setPendingRatings((prev) => {
        const next = { ...prev };
        delete next[lineId];
        return next;
      });
      showErrorNotification(tr("Something went wrong"));
    }
  };

  const onFormDone = (result: OrderFormResult) => {
    switch (result.kind) {
      case "refresh": {
        // The comment form saved its own stars: they replace the stars of an
        // earlier tap on the row, which would stay on show over the new value.
        const rated = result.rated;
        if (rated) setPendingRatings((prev) => ({ ...prev, [String(rated.lineId)]: rated.stars }));
        closeAll();
        details.reload();
        return;
      }
      case "returnDraft":
        setReturnConfirm({ pack: result.pack, draft: result.draft });
        return;
      case "cancelQty":
        setCancelConfirm({ pack: result.pack, line: result.line, qty: result.qty, reasons: [] });
        return;
      case "variant":
        setVariantConfirm({ line: result.line, change: result.change });
        return;
      case "address":
        setAddressConfirm({ pack: result.pack, addressId: result.addressId, note: result.note });
        return;
    }
  };

  const terms = (link: string, anchor: string) => ({
    before: tr("I Read And Agree To The"),
    link: tr(link),
    href: `/${locale}/privacy-policy#${anchor}`,
  });

  return (
    <>
      <OrderDetailView
        testId="app-order-detail"
        stage={stage}
        data={data}
        t={t}
        onBack={back}
        onMore={onMore}
        onPickup={soon}
        showQr={stage === "shipped" || stage === "delivered"}
        onShowMap={soon}
        onAddRecipient={soon}
        onCopyNumber={() => {
          navigator.clipboard
            ?.writeText(String(data.number))
            .then(() => showToast(tr("Order Number has been Copied")))
            .catch(() => {});
        }}
        onItem={(lineId) => {
          const pair = pairOf(lineId);
          if (!pair) return;
          trackLineOptions(pair.pack, pair.line);
          setLineMenu(pair);
        }}
        onRate={rate}
        onComment={(lineId) => {
          const pair = pairOf(lineId);
          if (!pair) return;
          const saved = ratingOf(ratings, pair.line);
          openForm({ kind: "comment", ...pair, saved, stars: pendingRatings[lineId] ?? Number(saved?.star_rating ?? 0) });
        }}
        onRateCta={() => {
          const item = firstUnrated(data.items);
          if (!item) return;
          document
            .querySelector(`[data-order-item="${item.id}"]`)
            ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        }}
        afterItems={
          <>
            <OrderReturnPanel
              packs={packs}
              returns={returns}
              shop={currency}
              words={words}
              onConfirm={(pack) => setReturnConfirm({ pack, draft: null })}
              onChanged={details.reload}
            />
            <PackCards
              packs={packs}
              returns={returns}
              shop={currency}
              shippingDurationDays={settings?.["starting_setting"]?.shipping_duration_days}
              words={words}
              gettingChat={details.gettingChat}
              onChat={details.openPackChat}
            />
          </>
        }
        footer={<Toast text={toast} bottom={110} fixed />}
      />

      <PackChoiceSheet
        open={choosing}
        onClose={() => setChoosing(false)}
        packs={packs}
        activeId={activePack?.id}
        words={words}
        onChoose={(pack) => {
          setChoosing(false);
          // The choice survives a refresh (activePackIdRef, 22de7f5e9).
          details.selectActivePack(pack);
          openPackMenu(pack);
        }}
      />
      <OrderMenuSheet
        open={packMenu !== null}
        onClose={() => setPackMenu(null)}
        title={tr("Action About Your Order")}
        text={packMenu ? `${tr("Pack")} ${packMenu.id}` : undefined}
        items={packMenu ? packItems(packMenu) : []}
        testId="app-order-pack-menu"
      />
      <OrderMenuSheet
        open={lineMenu !== null}
        onClose={() => setLineMenu(null)}
        title={tr("Action About This Product")}
        items={lineMenu ? lineItems(lineMenu.pack, lineMenu.line) : []}
        testId="app-order-line-menu"
        top={
          lineMenu && (
            <img
              src={linePhoto(lineMenu.line, 104, 144)}
              {...loadingStages(linePhoto(lineMenu.line, 104, 144), "large")}
              alt=""
              draggable={false}
              className="block self-center object-cover"
              style={{ marginTop: 20, width: 80, height: 120, borderRadius: 6 }}
            />
          )
        }
      />

      <CancelReasonsSheet
        open={cancel !== null}
        onClose={() => setCancel(null)}
        title={cancel?.line ? tr("Cancel This Product") : tr("Cancel This Pack")}
        refund={
          cancel
            ? orderMoney(
                cancel.pack,
                cancel.line ? cancel.line.offer_price || cancel.line.price : cancel.pack.order_amount,
                currency,
                language,
              )
            : { amount: "", symbol: "" }
        }
        words={words}
        testId={cancel?.line ? "cancel-line" : "cancel-order"}
        onSubmit={(reasons) =>
          cancel && setCancelConfirm({ pack: cancel.pack, line: cancel.line, qty: cancel.line?.qty, reasons })
        }
        closesWithNoReason={Boolean(cancel?.line)}
        onNoReason={() => {
          // A pack needs a reason; a product with none goes back to its actions, as before.
          if (cancel?.line) setCancel(null);
          else showErrorNotification(tr("Please select a reason for canceling this order"));
        }}
      />
      <OrderConfirmSheet
        open={cancelConfirm !== null}
        onClose={() => setCancelConfirm(null)}
        title={tr("Clarification")}
        text={tr("Cancel This Order")}
        lines={[
          tr("You Will Not Be Charged Any Fees."),
          tr("You Will Receive Your Refund Within 12 Hours."),
          tr("Repeated Cancellations Will Affect Your Rating, Which Will Affect Your Ability To Receive New Offers Or Opportunities From Us."),
        ]}
        terms={terms("Cancellation Terms.", "cancellation-terms")}
        main={{
          label: tr("I Agree & Cancel"),
          busy: busy === "cancel",
          testId: "cancel-order-confirm",
          onPress: () => {
            const c = cancelConfirm;
            if (!c) return;
            run(
              "cancel",
              () => (c.line ? cancelLine(c.pack.id, c.line.id, Number(c.qty)) : cancelPack(c.pack, c.reasons)),
              () => {
                setCancelConfirm(null);
                setCancel(null);
                closeAll();
                details.reload();
              },
            );
          },
        }}
        other={{ label: tr("I Disagree"), onPress: () => setCancelConfirm(null), testId: "cancel-order-disagree" }}
        testId="app-order-cancel-confirm"
      />

      <OrderConfirmSheet
        open={returnConfirm !== null}
        onClose={() => setReturnConfirm(null)}
        title={tr("Clarification")}
        text={tr("About Return Your Product")}
        lines={[
          ...(returnConfirm?.draft?.reason?.is_cost_by_system === 0 ? [] : [tr("You Will Not Be Charged Any Fees.")]),
          tr("You Will Receive Your Refund Within 12 Hours."),
          tr("Repeated Returns Will Affect Your Rating, Which Will Affect Your Ability To Receive New Offers Or Opportunities From Us."),
        ]}
        terms={terms("Return Terms.", "return-terms")}
        main={{
          label: tr("I Agree & Return"),
          busy: busy === "return-confirm",
          testId: "return-confirm",
          onPress: () => sendReturn(true),
        }}
        second={
          returnConfirm?.draft
            ? {
                label: tr("Delay Confirmation. I want to Return more product"),
                busy: busy === "return-later",
                testId: "return-later",
                onPress: () => sendReturn(false),
              }
            : undefined
        }
        other={{ label: tr("I Disagree"), onPress: () => setReturnConfirm(null), testId: "return-disagree" }}
        testId="app-order-return-confirm"
      >
        {returnConfirm && (
          <ReturnLines packs={packs} returns={returns} draft={returnConfirm.draft} shop={currency} words={words} />
        )}
      </OrderConfirmSheet>

      <OrderConfirmSheet
        open={variantConfirm !== null}
        onClose={() => setVariantConfirm(null)}
        title={
          variantConfirm?.change.type === "Size" ? tr("Change Size") : tr("Change Color")
        }
        lines={[
          variantConfirm?.change.type === "Size"
            ? tr("We Will Ignore The First Size And Send Your Order With The New Size.")
            : tr("We Will Ignore The First Color And Send Your Order With The New Color."),
        ]}
        terms={
          variantConfirm?.change.type === "Size"
            ? terms("The Change Size Terms.", "change-size-terms")
            : terms("The Change Color Terms.", "change-color-terms")
        }
        main={{
          label: tr("Yes, I Agree"),
          busy: busy === "variant",
          disabled: variantConfirm ? !variantChanged(variantConfirm.change) : true,
          testId: "change-variant-confirm",
          onPress: () => {
            const v = variantConfirm;
            if (!v) return;
            run("variant", () => changeVariant(v.change, v.line), () => {
              setVariantConfirm(null);
              closeAll();
              details.reload();
            });
          },
        }}
        other={{ label: tr("Cancel"), onPress: () => setVariantConfirm(null), testId: "change-variant-cancel" }}
        testId="app-order-variant-confirm"
      >
        {variantConfirm && <VariantPair line={variantConfirm.line} change={variantConfirm.change} tr={tr} />}
      </OrderConfirmSheet>

      <OrderConfirmSheet
        open={addressConfirm !== null}
        onClose={() => setAddressConfirm(null)}
        title={tr("Clarification")}
        text={tr("change address request")}
        terms={terms("The Change Addres Terms.", "change-address-terms")}
        main={{
          label: tr("Agree & Change"),
          busy: busy === "address",
          testId: "change-address-confirm",
          onPress: () => {
            const a = addressConfirm;
            if (!a) return;
            run("address", () => changeAddress(a.pack, a.addressId, a.note), () => {
              setAddressConfirm(null);
              closeAll();
              details.reload();
            });
          },
        }}
        other={{ label: tr("I Disagree"), onPress: () => setAddressConfirm(null), testId: "change-address-disagree" }}
        testId="app-order-address-confirm"
      >
        {addressConfirm && <AddressPair confirm={addressConfirm} words={words} />}
      </OrderConfirmSheet>

      <AskSheet
        open={ask !== null}
        title={ask?.kind === "hideLine" ? tr("Hide This Product") : tr("Hide This Pack")}
        text={
          ask?.kind === "hideLine"
            ? isLastLine(ask.pack)
              ? tr("This is the only product in this order, so hiding it will hide the whole order.")
              : tr("Are you sure you want to hide this product?")
            : tr("Are you sure you want to hide this order?")
        }
        main={{
          label: tr("Confirm"),
          busy: busy === "hide",
          testId: ask?.kind === "hideLine" ? "confirm-hide-product" : "confirm-hide-order",
          onPress: () => {
            const a = ask;
            if (!a) return;
            if (a.kind === "hidePack")
              run("hide", () => hidePack(a.pack), () => {
                setAsk(null);
                closeAll();
                // A hidden pack leaves the list: back to the list, read fresh there.
                leaveForList();
              });
            else
              run("hide", () => hideLine(a.line), () => {
                setAsk(null);
                closeAll();
                if (leavesAfterLineHide(a.pack, packs)) leaveForList();
                else details.reload();
              });
          },
        }}
        other={{ label: tr("Cancel"), onPress: () => setAsk(null), testId: "confirm-hide-cancel" }}
        onClose={() => setAsk(null)}
        testId="app-order-hide-ask"
      />

      {formMounted && (
        <OrderFormSheets
          form={form}
          onClose={() => setForm(null)}
          onDone={onFormDone}
          onPickAddress={() => {
            setAddressMounted(true);
            setAddressOpen(true);
          }}
          pickedAddressId={pickedAddress}
          shop={currency}
          words={words}
        />
      )}
      {addressMounted && (
        <CartAddressSheet
          open={addressOpen}
          onClose={() => setAddressOpen(false)}
          onChosen={(id) => {
            if (id != null) setPickedAddress(id);
            setAddressOpen(false);
          }}
        />
      )}
    </>
  );

  function sendReturn(confirm: boolean) {
    const r = returnConfirm;
    if (!r) return;
    run(confirm ? "return-confirm" : "return-later", () =>
      submitReturn({ draft: r.draft, target: r.pack, returns, confirm }),
      () => {
        setReturnConfirm(null);
        closeAll();
        details.reload();
      },
    );
  }
}

/** The address change's two addresses: the pack's, and the new one. */
function AddressPair({
  confirm,
  words,
}: {
  confirm: { pack: Pack; addressId: number };
  words: OrderWords;
}) {
  const { tr } = words;
  const { addressLists } = useAppStore();
  const from = confirm.pack.shipping_address_data;
  const to = addressLists?.find((s: { id?: number }) => s.id === confirm.addressId);
  const contact = to?.contact_info;
  const who = (name?: string, phone?: string) => [name, phone].filter(Boolean).join(" . ");
  const block = (label: string, text: string, recipient: string) => (
    <div className="flex flex-col items-center" style={{ marginTop: 12, paddingInline: 30 }}>
      <Txt center size={12} color={C.grey}>
        {label}
      </Txt>
      <Txt center size={13} mt={4} style={{ whiteSpace: "normal" }}>
        {text}
      </Txt>
      {recipient && (
        <Txt center size={12} color={C.grey} mt={4} data-pw="app-order-address-recipient">
          <bdi>{recipient}</bdi>
        </Txt>
      )}
    </div>
  );
  return (
    <>
      {block(tr("Change Below Address"), `${from?.address ?? ""} ${GetAddressString(from)}`.trim(), who(from?.contact_person_name, from?.phone))}
      {block(tr("To New Address"), to ? `${to.address ?? ""} ${GetAddressString(to.region_details)}`.trim() : "", who((contact?.contact_person_name || contact?.name) ?? to?.contact_person_name, contact?.phone ?? to?.phone))}
    </>
  );
}

/**
 * "Order Not Found" (FR-17): no packs, a failed read, or an id with no order
 * (F-1). Drawn as the bag's empty screen under the details' header, with
 * "Go to My Orders" as the sheets' dark button.
 */
function OrderNotFound({
  words,
  onBack,
  onList,
}: {
  words: OrderWords;
  onBack: () => void;
  onList: () => void;
}) {
  const { t, tr } = words;
  return (
    <ScreenPage
      testId="app-order-detail"
      header={<OrderHeader crumbRight="Orders Details" nudge={0.58} onBack={onBack} t={t} />}
    >
      <div data-pw="order-not-found" className="flex flex-col items-center shrink-0" style={{ paddingTop: 300 }}>
        <Icon name="helpBig" />
        <Txt center size={13} weight="medium" color={C.hint} mt={gapTo(451.5, 472, 13)}>
          {tr("Order Not Found")}
        </Txt>
        <Txt
          center
          size={11}
          color={C.hint}
          mt={gapTo(textBottom(472, 13), 492, 11)}
          style={{ whiteSpace: "normal", paddingInline: 30 }}
        >
          {tr("This order doesn't exist or the link is incorrect.")}
        </Txt>
        <MainAnswer answer={{ label: tr("Go to My Orders"), onPress: onList, testId: "order-not-found-list" }} mt={28} />
      </div>
    </ScreenPage>
  );
}
