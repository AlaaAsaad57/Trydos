import type { CSSProperties } from "react";

/**
 * The look of the photo viewer, taken from the demo screens: a white page, a
 * white sheet with 30 px top corners, small rounded chips, #1D1D1D words, and
 * purple only for the thing that is chosen.
 */
export const INK = "#1D1D1D";
export const PURPLE = "#4A31E7";

/** The demo's sheet: 30 px top corners and a soft shadow on its top edge. */
export const SHEET_SURFACE: CSSProperties = {
  background: "#FFFFFF",
  borderRadius: "30px 30px 0 0",
  boxShadow: "0 -3px 10px rgba(0,0,0,0.1)",
};

/** A chip, 28 tall. The `before` box makes the touch target 44 tall. */
export const CHIP =
  "relative inline-flex h-[28px] shrink-0 cursor-pointer items-center justify-center gap-[6px] whitespace-nowrap rounded-[6px] text-[12px] text-[#1D1D1D] transition-[background-color,box-shadow] duration-200 active:opacity-60 [-webkit-tap-highlight-color:transparent] before:absolute before:inset-x-0 before:inset-y-[-8px] before:content-['']";

/** The chosen chip has a thin purple line; the others a thin grey one. */
export const chipLine = (selected: boolean): CSSProperties => ({
  background: selected ? "#F5F4FF" : "#FCFCFC",
  boxShadow: `inset 0 0 0 ${selected ? 1 : 0.5}px ${selected ? PURPLE : "#D3D3D3"}`,
});
