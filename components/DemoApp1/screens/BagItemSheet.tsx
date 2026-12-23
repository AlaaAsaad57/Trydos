"use client";

import type { BagItemView } from "../bagView";
import { OrderMenuSheet, type ActionItem } from "./OrderActionSheets";
import type { T } from "./ListingParts";

/**
 * What else can be done with an item of the bag, opened by its three dots.
 * The file has no board for it, so it is the orders' own actions sheet
 * (OrderMenuSheet) with the old bag's actions:
 *
 *  - in the bag: open the product, "Reschedule" (move it to Out of Bag), and
 *    take the whole line out (the bin takes one piece at a time);
 *  - out of the bag: open the product, put it back, or hide it.
 */
export default function BagItemSheet({
  open: shown,
  item,
  out,
  onClose,
  onOpen,
  onReschedule,
  onRemove,
  onAddAgain,
  onHide,
  t,
  body,
}: {
  open: boolean;
  /** The item the sheet is for (kept while the sheet slides out). */
  item: BagItemView;
  out: boolean;
  onClose: () => void;
  onOpen: () => void;
  onReschedule: () => void;
  onRemove: () => void;
  onAddAgain: () => void;
  onHide: () => void;
  t: T;
  body: T;
}) {
  const open: ActionItem[] = item.href
    ? [{ key: "open", label: t("Open product"), onPress: onOpen, testId: "bag-item-open" }]
    : [];
  const items: ActionItem[] = out
    ? [
        ...open,
        { key: "again", label: t("ADD AGAIN"), onPress: onAddAgain, testId: "bag-item-add-again" },
        { key: "hide", label: t("Hide"), onPress: onHide, danger: true, testId: "bag-item-hide" },
      ]
    : [
        ...open,
        {
          key: "reschedule",
          label: t("Reschedule"),
          hint: body("Move it to Out of Bag and decide later"),
          onPress: onReschedule,
          testId: "bag-item-reschedule",
        },
        {
          key: "remove",
          label: t("Remove from bag"),
          hint: body("Take all pieces of this item out of the bag"),
          onPress: onRemove,
          danger: true,
          testId: "bag-item-remove",
        },
      ];
  return (
    <OrderMenuSheet
      open={shown}
      onClose={onClose}
      title={item.name.join(" . ")}
      items={items}
      testId="bag-item-sheet"
    />
  );
}
