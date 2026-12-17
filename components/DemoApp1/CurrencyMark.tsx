"use client";

import React from "react";
import { Icon } from "./ui";
import type { XdIconName } from "../DemoApp/xdIcons";
import type { WalletBalance } from "../DemoApp/demoWallet";

/**
 * A currency's mark: the design's picture (`dollarWhite`, `flagSy`, …), or,
 * in the real wallet, the sign of a currency the design has no card for
 * ("€"), drawn as text in the same 20 px box.
 */
export type CurrencyMarkValue = XdIconName | { symbol: string };

/** The 20 px mark beside a sheet's title. */
export const markOf = (balance: WalletBalance): CurrencyMarkValue =>
  balance.symbol ? { symbol: balance.symbol } : balance.mark;

/** The 20 px picture at the card's top left. */
export const iconOf = (balance: WalletBalance): CurrencyMarkValue =>
  balance.symbol ? { symbol: balance.symbol } : balance.icon;

export function CurrencyMark({
  value,
  color,
  mt,
  ml,
}: {
  value: CurrencyMarkValue;
  /** The sign's colour: white on a card, ink on a sheet. */
  color: string;
  mt?: number;
  ml?: number;
}) {
  if (typeof value === "string") return <Icon name={value} mt={mt} ml={ml} />;
  return (
    <span
      className="shrink-0 inline-flex items-center justify-center font-bold"
      style={{
        minWidth: 20,
        height: 20,
        marginTop: mt,
        marginInlineStart: ml,
        fontSize: 18,
        lineHeight: "20px",
        color,
        whiteSpace: "nowrap",
      }}
    >
      {value.symbol}
    </span>
  );
}
