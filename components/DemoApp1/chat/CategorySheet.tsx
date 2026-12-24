"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useEffect, useState } from "react";
import { translateFunction } from "utils/functions";
import { MAX_TAG_LENGTH, normalizeTag, type MessageLabel, type ShownLabel } from "./chatModel";
import { C, ROW, fill } from "../demo1Layout";
import { Txt } from "../ui";
import { CheckIcon } from "./chatIcons";
import PickSheet, { PickBox, PickRow } from "./PickSheet";

/**
 * "Category": the sheet the menu's tag opens. One row per tag, its colour as
 * a 14 px dot in the row's box and its name 14 Medium; a tag I put on the
 * message shows a check in its colour at the right. The last row, "None",
 * takes my tags off.
 *
 * On `/demo` a message carries one of the design's 5 labels, and a pick
 * closes the sheet. In the real chat it works as the old chat's tag picker
 * (item 5.8 of UI-MIGRATION-MISSING-FEATURES.md): a message carries several
 * tags, a tap puts one on or takes it off and the sheet stays up, the rows
 * also list every tag the chat's loaded messages carry, and the first row
 * takes the shopper's own words (`onAdd`). The XD file has no board for that
 * row: it is the Remind me sheet's "Your own time" row with a text field.
 */
export default function CategorySheet({
  open,
  labels,
  tags,
  busy = null,
  onPick,
  onAdd,
  onClose,
  t,
}: {
  open: boolean;
  /** The rows: the design's labels, then the chat's other tags. */
  labels: readonly ShownLabel[];
  /** The tags the message carries now. */
  tags: readonly MessageLabel[];
  /** The tag whose change is on its way to the chat backend: the rows wait for it. */
  busy?: string | null;
  onPick: (category: string | null) => void;
  /** Puts the shopper's own words on the message. The real chat only. */
  onAdd?: (tag: string) => void;
  onClose: () => void;
  t: (key: DemoKey) => string;
}) {
  const [own, setOwn] = useState("");
  useEffect(() => {
    if (open) setOwn("");
  }, [open]);
  const ownTag = normalizeTag(own);
  const waiting = busy !== null;
  const add = () => {
    if (!onAdd || !ownTag || waiting) return;
    onAdd(ownTag);
    setOwn("");
  };
  const mine = tags.some((tag) => tag.mine);

  return (
    <PickSheet
      open={open}
      title={t("Category")}
      testId="demo-category-sheet"
      y={onAdd ? 360 : undefined}
      onClose={onClose}
    >
      {onAdd && (
        <form
          data-pw="demo-category-own"
          className="flex items-center shrink-0"
          style={{
            marginTop: 16,
            marginInlineStart: ROW.x,
            width: fill(ROW.x),
            minHeight: 60,
            borderRadius: ROW.radius,
            background: C.card,
          }}
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <PickBox>
            <span className="block" style={{ width: 14, height: 14, borderRadius: 7, background: C.grey }} />
          </PickBox>
          <label className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12 }}>
            <Txt size={14} weight="medium">
              {translateFunction("Your own tag")}
            </Txt>
            <input
              data-pw="demo-category-own-field"
              type="text"
              value={own}
              // The cut is by characters (an emoji is one); `maxLength` counts code units.
              maxLength={MAX_TAG_LENGTH * 2}
              onChange={(e) => setOwn(Array.from(e.target.value).slice(0, MAX_TAG_LENGTH).join(""))}
              placeholder={translateFunction("New tag")}
              enterKeyHint="done"
              className="block bg-transparent outline-none font-normal placeholder:text-[#D3D3D3]"
              style={{ height: 20, padding: 0, border: 0, fontSize: 12, color: C.ink }}
            />
          </label>
          <button
            type="submit"
            data-pw="demo-category-own-add"
            disabled={!ownTag || waiting}
            className="shrink-0 cursor-pointer active:opacity-60 disabled:opacity-30"
            style={{ height: 44, paddingInline: 16 }}
          >
            <Txt size={14} weight="medium" color={C.purple}>
              {translateFunction("Add")}
            </Txt>
          </button>
        </form>
      )}
      {labels.map((label, i) => {
        const tag = tags.find((x) => x.id === label.id);
        return (
          <PickRow
            key={label.id}
            testId={`demo-category-${label.id}`}
            first={i === 0 && !onAdd}
            onClick={() => {
              if (!waiting) onPick(label.id);
            }}
          >
            <PickBox>
              <span className="block" style={{ width: 14, height: 14, borderRadius: 7, background: label.color }} />
            </PickBox>
            {/* A shopper's own tag can be 30 characters: it is cut with "…" before the row's end. */}
            <span className="flex flex-col min-w-0 grow" style={{ marginInline: 12, opacity: busy === label.id ? 0.4 : 1 }}>
              <Txt size={14} weight="medium" className="overflow-hidden" style={{ textOverflow: "ellipsis" }}>
                {label.known ? t(label.name as DemoKey) : label.name}
              </Txt>
            </span>
            {/* The other person put it on: how many people did, as the old picker shows. */}
            {tag && tag.count > (tag.mine ? 1 : 0) && (
              <Txt
                size={12}
                color={C.grey}
                data-pw="demo-category-count"
                style={{ marginInlineEnd: tag.mine ? 8 : 20 }}
              >
                {tag.count}
              </Txt>
            )}
            {tag?.mine && (
              <span data-pw="demo-category-chosen" className="flex shrink-0" style={{ marginInlineEnd: 16 }}>
                <CheckIcon color={label.color} />
              </span>
            )}
          </PickRow>
        );
      })}
      <PickRow
        testId="demo-category-none"
        onClick={() => {
          if (!waiting) onPick(null);
        }}
      >
        <PickBox>
          <span
            className="block"
            style={{ width: 14, height: 14, borderRadius: 7, border: `1.5px solid ${C.line}` }}
          />
        </PickBox>
        <Txt size={14} weight="medium" color={C.grey} ml={12} style={{ opacity: onAdd && !mine ? 0.4 : 1 }}>
          {t("None")}
        </Txt>
      </PickRow>
    </PickSheet>
  );
}
