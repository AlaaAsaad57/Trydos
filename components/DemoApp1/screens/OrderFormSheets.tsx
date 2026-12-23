"use client";

import React, { useEffect, useRef, useState } from "react";
import UploadImageComponent from "components/Orders/UploadImageComponent";
import Order from "services/order";
import { useAppStore } from "store";
import { showErrorNotification, showSuccessNotification } from "store/notifications/reducer";
import { fetchData } from "utils/fetchData";
import { LogError, RoundPrice } from "utils/functions";
import { ORDER_REPORT_POINTS, type ReportPointSelection } from "utils/orderReportOptions";
import { REQUESTS_DATA } from "utils/Requests";
import { findVariation, GetAddressString, GetImageUrl, isSameColor } from "utils/tinyUtils";
import { getConfiguredImage } from "utils/functions";
import type { OrderInterface, OrderRatingData, returnDetails } from "utils/types/OrderInterface";
import XdIcon from "../../DemoApp/XdIcon";
import { C, lineBox } from "../demo1Layout";
import { Sheet, Stroke, Txt } from "../ui";
import { westernDigits } from "../westernDigits";
import { Skeleton } from "components/Server/Skeleton";
import { MainAnswer } from "./AskSheet";
import { ACTION_Z, Chip, SHEET_TOP, SheetTitle } from "./OrderActionSheets";
import {
  isLineInReturn,
  rateLine,
  reportLine,
  type ReturnDraft,
  type VariantChange,
} from "../orderActions";
import { lineVariation, linePhoto, orderMoney, type OrderWords, type ShopCurrency } from "../orderView";

type Pack = OrderInterface;
type Line = OrderInterface["details"][number];

/*
  The orders' forms in the new style (Stage 7e part 3, plan Step 7; S7d-11):
  report, return, change product, address & note, and the comment sheet. The
  file has no board for them; they use the design's sheet, its title, the
  reason chips, the sheets' dark button and the profile's fields.

  This file is its own chunk (F-2): AppOrderDetail loads it with next/dynamic
  on the first tap, and asks for it in idle time after the details paint.

  A form never asks its own question: it hands what the shopper chose to
  AppOrderDetail (`onDone`), which opens the confirmation of the old page
  (OrderConfirmSheet). The report and the comment have no confirmation: they
  send at once, as before.
*/

/** The form on show. */
export type OrderForm =
  | { kind: "report"; pack: Pack; line: Line }
  | { kind: "return"; pack: Pack; line: Line; returns: returnDetails | null }
  | { kind: "change"; pack: Pack; line: Line }
  | { kind: "address"; pack: Pack }
  | { kind: "comment"; pack: Pack; line: Line; saved?: OrderRatingData; stars: number };

/** What a form hands back. */
export type OrderFormResult =
  /** `rated`: the stars the comment form just saved for a line. */
  | { kind: "refresh"; rated?: { lineId: number; stars: number } }
  | { kind: "returnDraft"; pack: Pack; draft: ReturnDraft }
  | { kind: "cancelQty"; pack: Pack; line: Line; qty: number }
  | { kind: "variant"; line: Line; change: VariantChange }
  | { kind: "address"; pack: Pack; addressId: number; note: string };

const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;
const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;

/** The old report photo rules: JPEG, PNG or WebP, 4 MB at most. */
const REPORT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/jpg", "image/webp"];
const REPORT_IMAGE_MAX_KB = 4096;

export default function OrderFormSheets({
  form,
  onClose,
  onDone,
  onPickAddress,
  pickedAddressId,
  shop,
  words,
}: {
  form: OrderForm | null;
  onClose: () => void;
  onDone: (result: OrderFormResult) => void;
  /** The address form's "Delivery Address": the checkout's address sheet. */
  onPickAddress: () => void;
  /** The address the address sheet gave. */
  pickedAddressId: number | null;
  shop: ShopCurrency;
  words: OrderWords;
}) {
  // The last form stays drawn while its sheet slides out.
  const last = useRef<OrderForm | null>(form);
  if (form) last.current = form;
  const shown = form ?? last.current;
  const key = shown ? `${shown.kind}-${"line" in shown ? shown.line.id : shown.pack.id}` : "none";
  return (
    <Sheet open={form !== null} onClose={onClose} y={SHEET_TOP} keepHeight z={ACTION_Z} testId="app-order-form">
      <div
        key={key}
        className="flex flex-col w-full shrink-0 overflow-y-auto"
        style={{ maxHeight: "calc(100dvh - 120px)", paddingBottom: 30 }}
      >
        {shown?.kind === "report" && <ReportForm form={shown} onClose={onClose} onDone={onDone} words={words} />}
        {shown?.kind === "return" && <ReturnForm form={shown} onClose={onClose} onDone={onDone} shop={shop} words={words} />}
        {shown?.kind === "change" && <ChangeForm form={shown} onClose={onClose} onDone={onDone} words={words} />}
        {shown?.kind === "address" && (
          <AddressForm form={shown} onDone={onDone} onPick={onPickAddress} picked={pickedAddressId} words={words} />
        )}
        {shown?.kind === "comment" && <CommentForm form={shown} onClose={onClose} onDone={onDone} words={words} />}
      </div>
    </Sheet>
  );
}

/** The product's photo over a form's title. */
function LinePhoto({ line }: { line: Line }) {
  return (
    <img
      src={linePhoto(line, 104, 144)}
      alt=""
      draggable={false}
      className="block self-center object-cover"
      style={{ marginTop: 20, width: 80, height: 120, borderRadius: 6 }}
    />
  );
}

/** A grey label over a group of the form. */
function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <Txt size={12} color={C.grey} mt={18} style={{ paddingInline: 20 }}>
      {children}
    </Txt>
  );
}

/** A text box in the profile's field style. */
function TextBox({
  value,
  onChange,
  placeholder,
  max,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  max?: number;
  testId: string;
}) {
  return (
    <div className="relative shrink-0" style={{ marginTop: 8, marginInline: 12, borderRadius: 15, background: C.card }}>
      <textarea
        data-pw={testId}
        value={value}
        rows={3}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => onChange(max ? e.target.value.slice(0, max) : e.target.value)}
        className="block w-full bg-transparent outline-none resize-none font-normal placeholder:text-[#D3D3D3]"
        style={{ padding: 12, color: C.ink, border: 0, ...LINE_13 }}
      />
      <Stroke color={C.line} width={0.5} radius={15} />
      {max && (
        <span className="absolute font-normal" style={{ insetInlineEnd: 12, bottom: 6, color: C.hint, ...LINE_11 }}>
          {`${value.length}/${max}`}
        </span>
      )}
    </div>
  );
}

/** A count with − and + (the old quantity steppers). */
function Stepper({
  value,
  min,
  max,
  onChange,
  testId,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  testId: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const button = (label: string, next: number, off: boolean, id: string) => (
    <button
      type="button"
      data-pw={`${testId}-${id}`}
      disabled={off}
      onClick={() => onChange(next)}
      className="flex items-center justify-center shrink-0 font-medium bg-transparent enabled:cursor-pointer disabled:opacity-30"
      style={{ width: 36, height: 36, borderRadius: 12, background: C.card, color: C.ink, fontSize: 18 }}
    >
      {label}
    </button>
  );
  return (
    <div className="flex items-center self-center shrink-0" style={{ marginTop: 10, gap: 16 }}>
      {button("−", Math.max(min, value - 1), value <= min, "minus")}
      {/* The number can be typed too. Empty while typing: the last number stays until a digit comes. */}
      <input
        data-pw={`${testId}-value`}
        type="text"
        inputMode="numeric"
        value={typed ?? String(value)}
        onChange={(e) => {
          const text = westernDigits(e.target.value).replace(/\D/g, "").slice(0, 4);
          if (text === "") {
            setTyped("");
            return;
          }
          // The box shows the number that is kept, not one past the limits.
          const next = Math.min(max, Math.max(min, Number(text)));
          setTyped(String(next));
          onChange(next);
        }}
        onBlur={() => setTyped(null)}
        className="font-medium bg-transparent outline-none"
        style={{ width: 44, padding: 0, border: 0, textAlign: "center", color: C.ink, fontSize: 16 }}
      />
      {button("+", Math.min(max, value + 1), value >= max, "plus")}
    </div>
  );
}

/* --------------------------------------------------------------- report */

function ReportForm({
  form,
  onClose,
  onDone,
  words,
}: {
  form: Extract<OrderForm, { kind: "report" }>;
  onClose: () => void;
  onDone: (r: OrderFormResult) => void;
  words: OrderWords;
}) {
  const { tr } = words;
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // A preview of the picked photo, freed when it changes or the form closes.
  useEffect(() => {
    if (!image) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!REPORT_IMAGE_TYPES.includes(file.type)) {
      showErrorNotification(tr("Please choose a JPEG, PNG or WebP image"));
      return;
    }
    if (file.size > REPORT_IMAGE_MAX_KB * 1024) {
      showErrorNotification(tr("The photo must be 4 MB or less"));
      return;
    }
    setImage(file);
  };

  const toggle = (point: string, value: string) =>
    setSelections((prev) => {
      const current = prev[point] ?? [];
      return { ...prev, [point]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] };
    });

  const count = Object.values(selections).reduce((sum, arr) => sum + arr.length, 0);
  const canSubmit = count > 0 || note.trim().length > 0;

  const submit = async () => {
    if (!canSubmit || busy) return;
    const points: ReportPointSelection[] = ORDER_REPORT_POINTS.map((p) => ({
      point: p.key,
      values: selections[p.key] ?? [],
    })).filter((p) => p.values.length > 0);
    try {
      setBusy(true);
      await reportLine(form.pack, form.line, { points, note: note.trim(), image });
      showSuccessNotification(tr("We received your report. Thanks for your thoughts"));
      onDone({ kind: "refresh" });
    } catch (error) {
      showErrorNotification(tr("Could not submit your report. Please try again"));
      LogError({ error, scenario: "Error In submit in ReportForm" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SheetTitle title={tr("Report This Product")} text={tr("Tell us what went wrong so we can improve your experience")} testId="app-order-report" />
      {ORDER_REPORT_POINTS.map((point) => (
        <React.Fragment key={point.key}>
          <GroupLabel>{tr(point.titleLabel)}</GroupLabel>
          <div className="flex flex-wrap" style={{ marginTop: 8, gap: 8, paddingInline: 12 }}>
            {point.options.map((opt) => (
              <Chip
                key={opt.value}
                label={tr(opt.label)}
                active={(selections[point.key] ?? []).includes(opt.value)}
                onPress={() => toggle(point.key, opt.value)}
                testId="app-order-report-option"
              />
            ))}
          </div>
        </React.Fragment>
      ))}
      <GroupLabel>{`${tr("Additional notes")} (${tr("Optional")})`}</GroupLabel>
      <TextBox value={note} onChange={setNote} placeholder={tr("Write more details here")} testId="app-order-report-note" />
      <GroupLabel>{`${tr("Add a photo")} (${tr("Optional")})`}</GroupLabel>
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/jpg,image/webp" className="hidden" onChange={pick} />
      {image && preview ? (
        <button
          type="button"
          onClick={() => setImage(null)}
          className="relative self-start shrink-0 overflow-hidden bg-transparent p-0 cursor-pointer"
          style={{ marginTop: 8, marginInline: 12, width: 64, height: 64, borderRadius: 12 }}
        >
          <img src={preview} alt={tr("Report photo")} className="block w-full h-full object-cover" />
        </button>
      ) : (
        <button
          type="button"
          data-pw="app-order-report-photo"
          onClick={() => fileInput.current?.click()}
          className="self-start shrink-0 font-normal bg-transparent cursor-pointer"
          style={{ marginTop: 8, marginInline: 12, padding: "8px 14px", borderRadius: 12, background: C.card, color: C.ink, ...LINE_13 }}
        >
          {tr("Add Photo")}
        </button>
      )}
      <MainAnswer
        answer={{ label: tr("Submit Report"), onPress: submit, busy, disabled: !canSubmit, testId: "app-order-report-submit" }}
        mt={24}
      />
      <CloseWord label={tr("Cancel")} onPress={onClose} />
    </>
  );
}

/** The other answer: a word under the main one. */
function CloseWord({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="self-center shrink-0 font-normal bg-transparent cursor-pointer active:opacity-60"
      style={{ marginTop: 18, padding: "6px 20px", color: C.grey, ...LINE_13 }}
    >
      {label}
    </button>
  );
}

/* --------------------------------------------------------------- return */

type ReturnReason = { id: number; reason_ae_en?: string; is_cost_by_system?: number; cost?: number };

function ReturnForm({
  form,
  onClose,
  onDone,
  shop,
  words,
}: {
  form: Extract<OrderForm, { kind: "return" }>;
  onClose: () => void;
  onDone: (r: OrderFormResult) => void;
  shop: ShopCurrency;
  words: OrderWords;
}) {
  const { tr, language } = words;
  const { pack, line, returns } = form;
  const returnLine = returns?.return_requests_data
    ?.find((s) => s.order_id === pack.id)
    ?.order_details?.find((s) => s.detail_id === line.id);
  const update = isLineInReturn(pack, line, returns);
  const [reasons, setReasons] = useState<ReturnReason[] | null>(null);
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [images, setImages] = useState<string[]>(returnLine?.img ?? []);
  const [uploading, setUploading] = useState(false);
  const [qty, setQty] = useState<number>(
    (returnLine?.return_request_product_quantity && parseInt(String(returnLine.return_request_product_quantity))) ||
      Number(line.qty),
  );

  useEffect(() => {
    (async () => {
      try {
        const response = await Order.getReturnReasons();
        const list: ReturnReason[] = response?.data?.return_reasons ?? [];
        setReasons(list);
        if (returnLine?.return_request_product_reason_id)
          setReason(list.find((s) => s.id === returnLine.return_request_product_reason_id) ?? null);
      } catch (error) {
        LogError({ error, scenario: "Error In getReasons in ReturnForm" });
        setReasons([]);
      }
    })();
  }, []);

  const unitPrice = (Number(line.offer_price || line.price) || 0) / (Number(line.qty) || 1);
  const fee = reason?.is_cost_by_system === 0 ? Number(reason.cost) || 0 : 0;
  const refund = orderMoney(pack, unitPrice * qty - fee, shop, language);
  const ready = Boolean(reason) && images.length > 0;

  return (
    <>
      <LinePhoto line={line} />
      <SheetTitle
        title={update ? tr("Update Return Request For This Product") : tr("Return This Product")}
        text={`${tr("You Can Return The Product Without Any Conditions According To The Return Policy And Get A Refund")} ${refund.amount} ${refund.symbol} ${tr("To Your Account")}.`}
        testId="app-order-return"
      />
      <GroupLabel>{tr("enter number of pieces you want to return")}</GroupLabel>
      <Stepper value={qty} min={1} max={Number(line.qty) || 1} onChange={setQty} testId="app-order-return-qty" />
      <GroupLabel>{tr("Why Was The Product Return?")}</GroupLabel>
      <div className="flex flex-wrap" style={{ marginTop: 8, gap: 8, paddingInline: 12 }}>
        {reasons === null ? (
          // The reasons' chips, as grey boxes.
          [120, 90, 150, 110].map((width) => (
            <Skeleton key={width} width={width} height={34} borderRadius={12} />
          ))
        ) : (
          reasons.map((option) => {
            const tooDear =
              option.is_cost_by_system === 0 && Number(option.cost) > Number(line.product_details?.offer_price);
            const cost = option.is_cost_by_system === 0 ? orderMoney(pack, option.cost, shop, language) : null;
            return (
              <Chip
                key={option.id}
                label={cost ? `${option.reason_ae_en} (${cost.amount} ${cost.symbol})` : String(option.reason_ae_en ?? "")}
                active={reason?.id === option.id}
                disabled={tooDear}
                onPress={() => setReason(reason?.id === option.id ? null : option)}
                testId="app-order-return-reason"
              />
            );
          })
        )}
      </div>
      {reason && (
        <div className="shrink-0" style={{ marginTop: 14, paddingInline: 12 }}>
          <UploadImageComponent
            images={images}
            setImages={setImages}
            loading={uploading}
            setLoading={setUploading}
            removeImageAction={async (img: string) => {
              if (returnLine?.return_request_product_id)
                await Order.removeImage({ return_request_product_id: returnLine.return_request_product_id, img });
            }}
          />
        </div>
      )}
      <MainAnswer
        answer={{
          label: ready ? tr("Return Request") : tr("Close"),
          busy: uploading,
          testId: "app-order-return-submit",
          onPress: () => {
            if (uploading) return;
            if (!ready || !reason) {
              onClose();
              return;
            }
            onDone({
              kind: "returnDraft",
              pack,
              draft: {
                line: { ...line, qty } as Line,
                qty,
                images,
                reason,
                update,
                returnRequestProductId: returnLine?.return_request_product_id,
              },
            });
          },
        }}
        mt={24}
      />
    </>
  );
}

/* --------------------------------------------------------------- change */

type ProductData = {
  variation?: { type?: string; offer_price?: number }[];
  variations?: unknown;
  sync_color_images?: { color_name?: string; color_option?: string; images?: string[] }[];
  sizes?: string[];
  colors?: { name?: string; option?: string }[];
  offer_price?: number;
};

type ChangeTab = "Change Color" | "Change Size" | "Change Qty";

function ChangeForm({
  form,
  onClose,
  onDone,
  words,
}: {
  form: Extract<OrderForm, { kind: "change" }>;
  onClose: () => void;
  onDone: (r: OrderFormResult) => void;
  words: OrderWords;
}) {
  const { tr, language } = words;
  const { pack, line } = form;
  const current = lineVariation(line);
  const tabs: ChangeTab[] = [
    ...(current.color ? (["Change Color"] as const) : []),
    ...(current.size ? (["Change Size"] as const) : []),
    "Change Qty",
  ];
  const [tab, setTab] = useState<ChangeTab>(tabs[0]);
  const [color, setColor] = useState(current.color);
  const [size, setSize] = useState(current.size);
  const [qty, setQty] = useState(Number(line.qty));
  const [product, setProduct] = useState<ProductData | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const read = async (url: string, reqTitle: { reqTitle: string; code: number }) => {
          const response = await fetchData({ url, reqTitle, method: "GET", server: "market" });
          if (!response?.success) throw new Error(response?.message);
          return response;
        };
        const [a, b] = await Promise.all([
          read(`/web/product/qtyPriceDetails/${line?.product_slug}`, REQUESTS_DATA.GET_PRODUCT_VARIANTS),
          read(`/web/product/globalDetails/${line?.product_slug}`, REQUESTS_DATA.GET_PRODUCT_GLOBAL_DETAILS),
        ]);
        setProduct({ ...a.data, ...b.data });
      } catch (error) {
        LogError({ error, scenario: "Error in getProductDetails in ChangeForm" });
        // No product, no form: the grey boxes must not stay for ever.
        showErrorNotification(tr("Something went wrong"));
        onClose();
      }
    })();
  }, []);

  if (!product)
    return (
      <>
        <SheetTitle title={tr("Change Product Request")} />
        {/* The colour row, the size row and the stepper, as grey boxes. */}
        <div className="flex flex-col items-center w-full" data-pw="app-order-change-skeleton" style={{ marginTop: 20, gap: 16, paddingInline: 12 }}>
          <Skeleton width="100%" height={60} borderRadius={15} />
          <Skeleton width="100%" height={60} borderRadius={15} />
          <Skeleton width={130} height={36} borderRadius={12} />
        </div>
      </>
    );

  const colorOf = (name?: string) =>
    product.sync_color_images?.map((s) => ({ color_name: s.color_name, color_option: s.color_option })).find(
      (s) => name === s.color_name || name === s.color_option,
    );
  const changed =
    (product.sync_color_images && !isSameColor(colorOf(color), colorOf(current.color))) ||
    size !== current.size ||
    qty !== Number(line.qty);
  const qtyOnly = qty !== Number(line.qty);
  const variant = (() => {
    if (!product.variation || product.variation.length === 0) return product;
    const text = [color, size].filter(Boolean).join("-").toLowerCase();
    return product.variation.find((s) => s.type?.toLowerCase() === text);
  })();
  const newPrice = RoundPrice({ charged: true, num: (variant?.offer_price ?? 0) * qty, language });

  const otherColors = (product.sync_color_images ?? []).filter(
    (s) => s.color_name !== current.color && s.color_option !== current.color,
  );
  const otherSizes = (product.sizes ?? []).filter((s) => s !== current.size);
  const lacks = (variation: { qty?: number } | null | undefined) => Number(variation?.qty) < Number(line.qty);

  const submit = () => {
    if (qtyOnly) {
      onDone({ kind: "cancelQty", pack, line, qty: Number(line.qty) - qty });
      return;
    }
    if (!changed) return;
    onDone({
      kind: "variant",
      line,
      change: {
        type: tab === "Change Size" ? "Size" : "Color",
        currentColor: current.color,
        currentSize: current.size,
        newColor: color,
        newSize: size,
        productDetails: product,
        detailId: line.id,
      },
    });
  };

  return (
    <>
      <LinePhoto line={line} />
      <SheetTitle
        title={tr("Change Product Request")}
        text={tr("You Can Change Size, Color, Qty Of  The Product Without Any Conditions According To The Change Policy")}
        testId="app-order-change"
      />
      {changed && (
        <Txt center size={13} weight="medium" mt={8} data-pw="new-price-after-change-label">
          {`${tr("New Price")}: ${newPrice}`}
        </Txt>
      )}
      <div className="flex justify-center flex-wrap" style={{ marginTop: 14, gap: 8, paddingInline: 12 }}>
        {tabs.map((name) => (
          <Chip
            key={name}
            label={tr(name)}
            active={tab === name}
            disabled={changed && tab !== name}
            onPress={() => (changed ? showErrorNotification(tr("Confirm the Changes First")) : setTab(name))}
            testId="app-order-change-tab"
          />
        ))}
      </div>
      {tab === "Change Color" && (
        <>
          <GroupLabel>{`${tr("Change From")} ${current.color ?? ""} ${tr("To New Color?")}`}</GroupLabel>
          <div className="flex overflow-x-auto" style={{ marginTop: 10, gap: 10, paddingInline: 12 }}>
            {otherColors.map((s) => {
              const off = lacks(findVariation(product.variations, product.sync_color_images, product.sizes ?? [], s.color_name, current.size));
              const active = color === s.color_option || color === s.color_name;
              return (
                <OptionTile
                  key={s.color_name}
                  photo={getConfiguredImage({ src: GetImageUrl(s.images?.[0]), width: 70, height: 70, q: 100 })}
                  label={String(s.color_name ?? "")}
                  active={active}
                  off={off}
                  onPress={() =>
                    off
                      ? showErrorNotification(tr("this option dosent have enough quantity"))
                      : setColor(active ? current.color : s.color_option)
                  }
                />
              );
            })}
          </div>
        </>
      )}
      {tab === "Change Size" && (
        <>
          <GroupLabel>{`${tr("Change From")} ${current.size ?? ""} ${tr("To New Size?")}`}</GroupLabel>
          <div className="flex overflow-x-auto" style={{ marginTop: 10, gap: 10, paddingInline: 12 }}>
            {otherSizes.map((s) => {
              const off = lacks(findVariation(product.variations, product.sync_color_images, product.sizes ?? [], current.color, s));
              const active = size === s;
              return (
                <OptionTile
                  key={s}
                  photo={linePhoto(line, 70, 70)}
                  label={s}
                  active={active}
                  off={off}
                  onPress={() =>
                    off ? showErrorNotification(tr("this option dosent have enough quantity")) : setSize(active ? current.size : s)
                  }
                />
              );
            })}
          </div>
        </>
      )}
      {tab === "Change Qty" && (
        <>
          <GroupLabel>{tr("Select quantity")}</GroupLabel>
          <Stepper value={qty} min={0} max={Number(line.qty)} onChange={setQty} testId="app-order-change-qty" />
        </>
      )}
      <MainAnswer
        answer={{ label: tr("Change Request"), onPress: submit, disabled: !changed, testId: "app-order-change-submit" }}
        mt={24}
      />
    </>
  );
}

/** A colour or size to pick: its photo and its name. */
function OptionTile({
  photo,
  label,
  active,
  off,
  onPress,
}: {
  photo: string;
  label: string;
  active: boolean;
  off: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onPress}
      className="flex flex-col items-center shrink-0 bg-transparent cursor-pointer"
      style={{ opacity: off ? 0.5 : 1 }}
    >
      <span className="relative block overflow-hidden" style={{ width: 70, height: 70, borderRadius: 12 }}>
        <img src={photo} alt="" draggable={false} className="block w-full h-full object-cover" />
        <Stroke color={active ? C.purple : C.line} width={active ? 1 : 0.5} radius={12} />
      </span>
      <span className={active ? "font-medium" : "font-normal"} style={{ marginTop: 6, color: active ? C.purple : C.inkSoft, ...LINE_13 }}>
        {label}
      </span>
    </button>
  );
}

/* -------------------------------------------------------------- address */

function AddressForm({
  form,
  onDone,
  onPick,
  picked,
  words,
}: {
  form: Extract<OrderForm, { kind: "address" }>;
  onDone: (r: OrderFormResult) => void;
  onPick: () => void;
  picked: number | null;
  words: OrderWords;
}) {
  const { tr } = words;
  const { pack } = form;
  const { addressLists } = useAppStore();
  const [note, setNote] = useState("");
  const chosen = picked ?? Number(pack.shipping_address);
  const fromList = addressLists?.find((s: { id?: number }) => s.id === chosen);
  const shown = fromList
    ? `${fromList.address ?? ""} ${GetAddressString(fromList.region_details)}`.trim()
    : `${pack.shipping_address_data?.address ?? ""} ${GetAddressString(pack.shipping_address_data)}`.trim();
  const changed = chosen !== Number(pack.shipping_address) || note !== "";

  // The old sheet read the address list on open, for the confirmation's addresses.
  useEffect(() => {
    Order.GetAddressList();
  }, []);

  return (
    <>
      <SheetTitle
        title={tr("Change Delivery Address & Note")}
        text={tr("You Can Change Your Shipping Address And Delivery Notes")}
        testId="app-order-address"
      />
      <GroupLabel>{tr("Delivery Address")}</GroupLabel>
      <button
        type="button"
        data-pw="app-order-address-pick"
        onClick={onPick}
        className="relative flex items-center justify-between shrink-0 text-start bg-transparent cursor-pointer"
        style={{ marginTop: 8, marginInline: 12, minHeight: 55, padding: "8px 12px", borderRadius: 15, background: C.card, gap: 10 }}
      >
        <span className="font-normal" style={{ color: C.ink, ...LINE_13 }}>
          {shown}
        </span>
        <span className="shrink-0 font-medium" style={{ color: C.blue, ...LINE_13 }}>
          {tr("Your Address List")}
        </span>
        <Stroke color={C.line} width={0.5} radius={15} />
      </button>
      <GroupLabel>{tr("Delivery Note")}</GroupLabel>
      <TextBox value={note} onChange={setNote} placeholder={tr("Add delivery instructions...")} max={200} testId="app-order-address-note" />
      <MainAnswer
        answer={{
          label: tr("Change Request"),
          disabled: !changed,
          testId: "change-address-submit",
          onPress: () => changed && onDone({ kind: "address", pack, addressId: chosen, note }),
        }}
        mt={24}
      />
    </>
  );
}

/* -------------------------------------------------------------- comment */

function CommentForm({
  form,
  onClose,
  onDone,
  words,
}: {
  form: Extract<OrderForm, { kind: "comment" }>;
  onClose: () => void;
  onDone: (r: OrderFormResult) => void;
  words: OrderWords;
}) {
  const { tr } = words;
  const { pack, line, saved } = form;
  const savedImages: string[] = saved?.comments_images_customer ?? [];
  const [stars, setStars] = useState<number>(form.stars || Number(saved?.star_rating ?? 0));
  const [comment, setComment] = useState(saved?.comment ?? "");
  const [images, setImages] = useState<string[]>(savedImages);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  // The old sheet's rule: nothing to send when the saved comment is unchanged.
  const unchanged =
    Boolean(saved?.comment) &&
    saved?.comment === comment &&
    stars === Number(saved?.star_rating) &&
    JSON.stringify(images) === JSON.stringify(savedImages);
  const disabled = !comment.trim() || !(stars > 0) || busy || unchanged;

  const submit = async () => {
    if (disabled) return;
    try {
      setBusy(true);
      await rateLine(pack, line, { stars, comment, images, ratingId: saved?.id ?? null });
      onDone({ kind: "refresh", rated: { lineId: line.id, stars } });
    } catch (error) {
      LogError({ error, scenario: "Error in submit in CommentForm" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SheetTitle title={tr("Rate Your Experience")} text={tr("Share your thoughts about this product")} testId="app-order-comment" />
      <div className="flex justify-center shrink-0" style={{ marginTop: 16, gap: 10 }}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            aria-label={`Rate ${star} stars`}
            data-pw={`app-order-comment-star-${star}`}
            disabled={busy}
            onClick={() => setStars(star)}
            className="flex items-center justify-center bg-transparent cursor-pointer"
            style={{ width: 34, height: 34 }}
          >
            <XdIcon name={star <= stars ? "orderStarFilled" : "orderStarOutline"} size={28} />
          </button>
        ))}
      </div>
      <GroupLabel>{tr("Your Comment")}</GroupLabel>
      <TextBox value={comment} onChange={setComment} placeholder={tr("Add your comment")} testId="app-order-comment-text" />
      <div className="shrink-0" style={{ marginTop: 14, paddingInline: 12 }}>
        <UploadImageComponent
          images={images}
          setImages={setImages}
          isForRating
          loading={uploading}
          setLoading={setUploading}
          removeImageAction={async (img: string) => setImages(images.filter((im) => im !== img))}
        />
      </div>
      <MainAnswer
        answer={{
          label: saved?.comment ? tr("Update Rating") : tr("Submit Rating"),
          onPress: submit,
          busy: busy || uploading,
          disabled,
          testId: "app-order-comment-submit",
        }}
        mt={24}
      />
      <CloseWord label={tr("Cancel")} onPress={onClose} />
    </>
  );
}
