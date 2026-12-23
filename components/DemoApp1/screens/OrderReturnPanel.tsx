"use client";

import React, { useState } from "react";
import { shouldShowReturnedQty } from "components/setting/orders/returnedQty";
import { LogError } from "utils/functions";
import type { OrderInterface, returnDetails } from "utils/types/OrderInterface";
import { C, ROW, fill, lineBox } from "../demo1Layout";
import { Box, Txt } from "../ui";
import {
  cancelReturnLine,
  cancelReturnRequest,
  showCancelReturn,
  showConfirmReturn,
} from "../orderActions";
import { lineWithReturn, linePhoto, orderMoney, type OrderWords, type ShopCurrency } from "../orderView";
import { loadingStages } from "utils/lateBlur";

type Pack = OrderInterface;
type Line = OrderInterface["details"][number];

/*
  The return request part of the real details (Stage 7e part 3, FR-22): the
  old page's return rules (OrderDetailsWrapper's expanded view and
  OrderRetailsReturnInfo), redrawn as one card per pack with a return
  request, under the items card. The file has no board for it: it uses the
  details' own card (`#FCFCFC`, round 15) and lines.
*/

const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;

/** The steps of a return, with their old words (OrderRetailsReturnInfo). */
const RETURN_STEPS: { value: string; title: string }[] = [
  { value: "pending", title: "Product Return Has Been Requested" },
  { value: "approved", title: "Product Return Request Approved" },
  { value: "out_for_return", title: "Out For Return" },
  { value: "returned_to_location", title: "Product Has Been Returned Successfully" },
  { value: "resolved", title: "Product Has Been Resolved Successfully" },
  { value: "cancelled", title: "Return Request Canceled" },
  { value: "rejected", title: "Return Request Rejected" },
];

/** The steps a return goes through, one after the other, and what each one waits for (the old page's words). */
const RETURN_PATH: Record<string, string | undefined> = {
  pending: "Product Return Request Approve",
  approved: "Product Collection Within 1 Day",
  out_for_return: "Out For Return",
  returned_to_location: undefined,
};

/** The way of a return: the done steps, the one it is at, and the next ones in grey. */
function ReturnPath({ at, tr }: { at: string; tr: OrderWords["tr"] }) {
  const path = RETURN_STEPS.filter((step) => step.value in RETURN_PATH);
  const now = path.findIndex((step) => step.value === at);
  return (
    <ol className="flex flex-col shrink-0 list-none p-0" data-pw="app-order-return-steps" style={{ marginTop: 10 }}>
      {path.map((step, i) => {
        const done = i <= now;
        const wait = i === now ? RETURN_PATH[step.value] : undefined;
        return (
          <li
            key={step.value}
            aria-current={i === now ? "step" : undefined}
            className="relative flex"
            style={{ gap: 8, paddingBottom: i === path.length - 1 ? 0 : 10 }}
          >
            {i < path.length - 1 && (
              <span aria-hidden="true" className="absolute" style={{ insetInlineStart: 3.5, top: 10, bottom: -3, width: 1, background: i < now ? C.purple : C.line }} />
            )}
            <span aria-hidden="true" className="relative shrink-0 rounded-full" style={{ marginTop: 3, width: 8, height: 8, background: done ? C.purple : C.line }} />
            <span className="flex flex-col min-w-0" style={LINE_11}>
              <span className={i === now ? "font-medium" : "font-normal"} style={{ color: done ? C.ink : C.hint }}>
                {tr(step.title)}
              </span>
              {wait && (
                <span className="font-normal" style={{ marginTop: 2, color: C.grey }}>
                  <span style={{ color: C.blue }}>{tr("Waiting…")}</span> {tr(wait)}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The return request of a pack, from the group's return details. */
const requestOf = (returns: returnDetails | null, pack: Pack) =>
  returns?.return_requests_data?.find((s) => s.order_id === pack.id);

/** True when the line came back and its money went back (the old ProductCard's rule). */
function returnedToWallet(returns: returnDetails | null, pack: Pack, line: Line) {
  const merged = lineWithReturn(returns, pack, line) as Line & {
    already_return?: boolean;
    is_returned?: boolean;
    return_request_product_status?: { value?: string };
    return_status?: { value?: string };
  };
  const status = requestOf(returns, pack)?.status;
  return (
    Boolean(merged?.already_return || merged?.is_returned) &&
    (status?.value?.toLowerCase() === "returned_to_location" ||
      merged?.return_request_product_status?.value?.toLowerCase() === "returned_to_location" ||
      merged?.return_status?.value?.toLowerCase() === "returned_to_location")
  );
}

/**
 * What shows under an item's row (FR-22): "Returned: n" (the old rule,
 * shouldShowReturnedQty) and "Back to your wallet" for a cancelled line of a
 * paid order or a line that came back. Null when there is nothing.
 */
export function returnLineNote(
  pack: Pack,
  line: Line,
  returns: returnDetails | null,
  { tr }: OrderWords,
): React.ReactNode {
  const merged = lineWithReturn(returns, pack, line) as Line & {
    already_return?: boolean;
    return_request_product_quantity?: string | number;
  };
  const returnedQty = Number(merged?.return_request_product_quantity);
  const showQty = shouldShowReturnedQty({
    alreadyReturn: merged?.already_return,
    requestStatus: requestOf(returns, pack)?.status,
    returnedQty,
  });
  // COD orders are never paid up-front: a cancel has nothing to give back.
  const wallet =
    (Number(line?.qty) === 0 && pack?.payment_method?.value?.toLowerCase() !== "cash_on_delivery") ||
    returnedToWallet(returns, pack, line);
  if (!showQty && !wallet) return null;
  return (
    <div
      data-pw={`app-order-line-note-${line.id}`}
      className="flex items-center shrink-0"
      style={{ marginTop: 6, marginInlineStart: 104, gap: 8 }}
    >
      {showQty && (
        <span className="font-medium" style={{ padding: "1px 6px", borderRadius: 6, background: "#FFF3C4", color: "#946C00", ...LINE_11 }}>
          {`${tr("Returned")}: ${returnedQty}`}
        </span>
      )}
      {wallet && (
        <span className="font-normal" style={{ color: C.blue, ...LINE_11 }}>
          {tr("Back to your wallet")}
        </span>
      )}
    </div>
  );
}

/**
 * One card per pack with a return request: each returned line with its step
 * and refund, the line's "Cancel Return Request", and the pack's "Confirm
 * Return Request" and "Cancel Return Request" under the old rules.
 */
export default function OrderReturnPanel({
  packs,
  returns,
  shop,
  words,
  onConfirm,
  onChanged,
}: {
  packs: readonly Pack[];
  returns: returnDetails | null;
  shop: ShopCurrency;
  words: OrderWords;
  /** "Confirm Return Request": the return confirmation, with no line. */
  onConfirm: (pack: Pack) => void;
  /** A cancel went through: read the order again. */
  onChanged: () => void;
}) {
  const { tr } = words;
  const [busy, setBusy] = useState<string | null>(null);
  const withRequest = packs.filter((p) => requestOf(returns, p));
  if (withRequest.length === 0) return null;

  const run = async (key: string, job: () => Promise<unknown>) => {
    if (busy) return;
    try {
      setBusy(key);
      await job();
      onChanged();
    } catch (error) {
      LogError({ error, scenario: `Error In ${key} in OrderReturnPanel` });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {withRequest.map((pack) => {
        const request = requestOf(returns, pack);
        const step = RETURN_STEPS.find(
          (s) => s.value === request?.status?.value?.toLowerCase(),
        );
        const lines = (pack.details ?? [])
          .map((line) => ({ line, merged: lineWithReturn(returns, pack, line) as Line & Record<string, any> }))
          .filter(({ merged }) => merged.already_return);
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
            data-pw={`app-order-return-${pack.id}`}
          >
            <Txt size={11} color={C.grey}>
              {`${tr("Pack")} ${pack.id}`}
            </Txt>
            {step && (
              <Txt size={13} weight="medium" mt={4} data-pw={`app-order-return-status-${pack.id}`}>
                {tr(step.title)}
              </Txt>
            )}
            {step && step.value in RETURN_PATH && <ReturnPath at={step.value} tr={tr} />}
            {lines.map(({ line, merged }) => {
              const qty = Number(merged.return_request_product_quantity);
              const unit = (Number(line.offer_price) || 0) / (Number(line.qty) || 1);
              const refund = orderMoney(pack, unit * (qty || 0), shop, words.language);
              return (
                <div key={line.id} className="flex items-center shrink-0" style={{ marginTop: 10, gap: 10 }}>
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
                    <Txt size={11} color={C.grey} mt={2}>
                      {`${tr("Returned")}: ${qty || 0} . ${refund.amount} ${refund.symbol}`}
                    </Txt>
                    {request?.status?.value === "returned_to_location" && (
                      <Txt size={11} color={C.blue} mt={2}>
                        {`${tr("Back To Your Wallet")} ${refund.amount} ${refund.symbol}`}
                      </Txt>
                    )}
                  </div>
                  {pack.edit_return_request && merged.return_request_product_id && (
                    <button
                      type="button"
                      data-pw={`app-order-return-line-cancel-${line.id}`}
                      disabled={busy !== null}
                      onClick={() =>
                        run(`line-${line.id}`, () => cancelReturnLine(merged.return_request_product_id))
                      }
                      className="shrink-0 font-normal underline bg-transparent enabled:cursor-pointer"
                      style={{ color: C.red, opacity: busy === `line-${line.id}` ? 0.5 : 1, ...LINE_11 }}
                    >
                      {tr("Cancel Return Request")}
                    </button>
                  )}
                </div>
              );
            })}
            {(showConfirmReturn(pack, packs, returns) || showCancelReturn(pack, returns)) && (
              <div className="flex items-center justify-center shrink-0" style={{ marginTop: 14, gap: 20 }}>
                {showConfirmReturn(pack, packs, returns) && (
                  <button
                    type="button"
                    data-pw={`app-order-return-confirm-${pack.id}`}
                    disabled={busy !== null}
                    onClick={() => onConfirm(pack)}
                    className="font-medium underline bg-transparent enabled:cursor-pointer"
                    style={{ color: "#2BAF0B", fontSize: 12, lineHeight: `${lineBox(12)}px` }}
                  >
                    {tr("Confirm Return Request")}
                  </button>
                )}
                {showCancelReturn(pack, returns) && (
                  <button
                    type="button"
                    data-pw={`app-order-return-cancel-${pack.id}`}
                    disabled={busy !== null}
                    onClick={() => run("request", () => cancelReturnRequest(packs, returns))}
                    className="font-normal underline bg-transparent enabled:cursor-pointer"
                    style={{
                      color: C.red,
                      opacity: busy === "request" ? 0.5 : 1,
                      fontSize: 12,
                      lineHeight: `${lineBox(12)}px`,
                    }}
                  >
                    {tr("Cancel Return Request")}
                  </button>
                )}
              </div>
            )}
          </Box>
        );
      })}
    </>
  );
}
