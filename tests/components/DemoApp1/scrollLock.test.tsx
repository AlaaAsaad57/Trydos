// The page lock of an open layer (components/DemoApp1/ui.tsx, useScrollLock):
// while a sheet is open, a wheel turn that nothing in the sheet can take is
// stopped, so the page under the sheet stays still. A sideways row in the
// sheet (the wallet's ways to pay) must still take Shift + wheel: on a
// desktop mouse that is the sideways scroll, and the browser sends it as a
// vertical turn with Shift held.
import React from "react";
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Layer } from "components/DemoApp1/ui";

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

/** A sideways row with more to show than its width (jsdom draws no boxes). */
async function openRow() {
  render(
    <Layer testId="layer">
      <div data-pw="row" style={{ overflowX: "auto", overflowY: "hidden" }}>
        <span data-pw="tile">tile</span>
      </div>
    </Layer>,
  );
  await waitFor(() => expect(q("row"), "the layer did not draw its row").not.toBeNull());
  const row = q("row")!;
  Object.defineProperty(row, "scrollWidth", { configurable: true, value: 600 });
  Object.defineProperty(row, "clientWidth", { configurable: true, value: 300 });
  return row;
}

const turn = (target: Element, init: WheelEventInit) => {
  const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(wheel);
  return wheel;
};

describe("the page lock of an open sheet", () => {
  it("lets Shift + wheel scroll a sideways row in the sheet", async () => {
    await openRow();

    const wheel = turn(q("tile")!, { deltaY: 100, shiftKey: true });
    expect(wheel.defaultPrevented, "the lock stopped Shift + wheel over the sideways row").toBe(false);
  });

  it("still stops a plain wheel turn that nothing in the sheet can take", async () => {
    await openRow();

    const wheel = turn(q("tile")!, { deltaY: 100 });
    expect(wheel.defaultPrevented, "a plain wheel turn over the row was let through to the page").toBe(true);
  });
});
