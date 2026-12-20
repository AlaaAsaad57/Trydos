"use client";

import { useEffect, useState } from "react";

/** How far the mouse moves, in px, before a press is a drag and not a click. */
const DRAG_START = 4;

/**
 * A sideways row (`overflow-x: auto`) that a mouse can drag. A finger and a
 * trackpad already scroll such a row; a mouse cannot, because the row hides
 * its scroll bar. So a press and move of the mouse's main button scrolls it.
 *
 *  - A move under DRAG_START px is still a click (a tap on a tile).
 *  - After a drag, the click that ends it is stopped, so the drag does not
 *    also choose the tile under the mouse.
 *  - Touch and pen are left to the browser.
 *  - `scrollLeft` goes the same way in a right-to-left row, so the row
 *    follows the mouse in both directions.
 *
 * Returns the ref for the row (a callback, so a row React draws again is
 * watched again).
 */
export function useMouseDragScroll<E extends HTMLElement>() {
  const [row, setRow] = useState<E | null>(null);
  useEffect(() => {
    if (!row) return;
    let press: { x: number; left: number; id: number } | null = null;
    let dragged = false;

    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      press = { x: e.clientX, left: row.scrollLeft, id: e.pointerId };
      dragged = false;
    };
    const move = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x;
      if (!dragged && Math.abs(dx) < DRAG_START) return;
      if (!dragged) {
        dragged = true;
        // The row keeps the mouse while the drag lasts, also outside its box.
        row.setPointerCapture?.(e.pointerId);
      }
      row.scrollLeft = press.left - dx;
    };
    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      press = null;
      if (row.hasPointerCapture?.(e.pointerId)) row.releasePointerCapture(e.pointerId);
    };
    const click = (e: MouseEvent) => {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // A picture in a tile would start the browser's own drag of the picture.
    const noPictureDrag = (e: DragEvent) => e.preventDefault();

    row.addEventListener("pointerdown", down);
    row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", up);
    row.addEventListener("pointercancel", up);
    row.addEventListener("click", click, true);
    row.addEventListener("dragstart", noPictureDrag);
    return () => {
      row.removeEventListener("pointerdown", down);
      row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", up);
      row.removeEventListener("pointercancel", up);
      row.removeEventListener("click", click, true);
      row.removeEventListener("dragstart", noPictureDrag);
    };
  }, [row]);
  return setRow;
}
