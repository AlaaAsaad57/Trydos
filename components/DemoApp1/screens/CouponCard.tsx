"use client";

import React, { useEffect, useRef, useState } from "react";
import { applyCoupon } from "components/Cart/bagActions";
import { pollinateInput } from "utils/tinyUtils";
import { C, lineBox } from "../demo1Layout";
import { Field, FieldInput, Txt } from "../ui";
import type { T } from "./ListingParts";

/** Where a `?coupon=CODE` link keeps its code until the checkout uses it (CartProvider). */
const SAVED_CODE = "coupon-number";

const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;

/**
 * The discount coupon on the checkout, under the payment card. The file has
 * no board for it, so it is the design's own form field (`Field`, the address
 * form's) with the blue word "Apply" at its end.
 *
 *  - A code that came with a `?coupon=` link is applied by itself, once.
 *  - Applied: the field is full, it says so under its label with the code,
 *    and what the coupon takes off is at its end.
 *  - Refused: the core backend's reason, in red under the field.
 */
export default function CouponCard({
  applied,
  currency,
  t,
}: {
  /** The coupon the cart already has. */
  applied: { code: string; amount: string } | null;
  currency: string;
  t: T;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tried = useRef(false);

  const apply = async (value: string) => {
    const wanted = value.trim();
    if (!wanted || busy) return;
    setBusy(true);
    setError("");
    setError((await applyCoupon(wanted)) ?? "");
    setBusy(false);
  };

  useEffect(() => {
    if (tried.current || applied) return;
    tried.current = true;
    const saved = localStorage.getItem(SAVED_CODE);
    if (!saved) return;
    setCode(saved);
    void apply(saved);
  }, []);

  const off = busy || code.trim() === "";
  return (
    <div className="flex flex-col shrink-0" data-pw="demo-checkout-coupon">
      <Field mt={4} label={t("Discount Coupon")} editing={!applied} line>
        {applied ? (
          <div className="flex items-start shrink-0" style={{ marginTop: 6, gap: 8 }} data-pw="demo-checkout-coupon-applied">
            <Txt size={13} className="min-w-0 truncate">
              {t("Your coupon has been applied")} <span className="font-medium">{applied.code}</span>
            </Txt>
            <Txt size={13} weight="medium" color={C.blue} className="ms-auto" data-pw="demo-checkout-coupon-amount">
              {`- ${applied.amount} ${currency}`}
            </Txt>
          </div>
        ) : (
          <div className="flex items-start">
            {/* The input is as wide as its box: this one leaves room for "Apply". */}
            <div className="grow min-w-0">
              <FieldInput
                testId="demo-checkout-coupon-code"
                value={code}
                onChange={(value) => {
                  setCode(pollinateInput(value));
                  setError("");
                }}
                editing={!busy}
                placeholder={t("Coupon No")}
              />
            </div>
            <button
              type="button"
              data-pw="demo-checkout-coupon-apply"
              disabled={off}
              aria-busy={busy || undefined}
              onClick={() => void apply(code)}
              className="shrink-0 font-medium whitespace-nowrap enabled:cursor-pointer enabled:active:opacity-60 [-webkit-tap-highlight-color:transparent]"
              style={{ padding: "6px 8px", marginInlineEnd: -8, color: off ? C.hint : C.blue, ...LINE_13 }}
            >
              {busy ? t("Applying...") : t("Apply")}
            </button>
          </div>
        )}
      </Field>
      {error && (
        <Txt size={11} color={C.red} mt={6} ml={24} data-pw="demo-checkout-coupon-error">
          {error}
        </Txt>
      )}
    </div>
  );
}
