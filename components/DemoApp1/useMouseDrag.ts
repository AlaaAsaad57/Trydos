"use client";

import { useRef } from "react";

/** A mouse moved less than this, in px, is a click. */
const CLICK_PX = 5;

/**
 * Moves a sideways row with the mouse: hold and pull, as a finger does. A
 * touch is left alone, the browser scrolls it. The click at the end of a pull
 * is stopped, so it opens nothing. Spread the result on the box that scrolls.
 */
export function useMouseDrag<T extends HTMLElement>() {
  const pull = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const pulled = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent<T>) => {
      pulled.current = false;
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const row = e.currentTarget;
      pull.current = { x: e.clientX, left: row.scrollLeft, moved: false };
      const move = (ev: PointerEvent) => {
        const held = pull.current;
        if (!held) return;
        const by = ev.clientX - held.x;
        if (Math.abs(by) > CLICK_PX) held.moved = true;
        if (held.moved) row.scrollLeft = held.left - by;
      };
      const up = () => {
        pulled.current = !!pull.current?.moved;
        pull.current = null;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    onDragStart: (e: React.DragEvent<T>) => e.preventDefault(),
    onClickCapture: (e: React.MouseEvent<T>) => {
      if (!pulled.current) return;
      pulled.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
