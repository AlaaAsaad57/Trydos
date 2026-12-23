"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useEffect, useState } from "react";
import XdIcon from "../../DemoApp/XdIcon";
import { reminderLabel, reminderOptions } from "./chatModel";
import { C } from "../demo1Layout";
import { Txt } from "../ui";
import { ROW, fill } from "../demo1Layout";
import PickSheet, { PickBox, PickRow } from "./PickSheet";

/** A time as the value a `datetime-local` field takes, in local time. */
const fieldValue = (at: number) => {
  const d = new Date(at - new Date(at).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

/**
 * The last time a reminder can have. The chat backend keeps the time as a
 * 32-bit timestamp, so it refuses 2038-01-19 and later (the old chat's
 * REMINDER_LATEST).
 */
const LATEST = new Date("2038-01-18T23:59:00").getTime();

/**
 * "Remind me": the sheet the menu's Remind me row opens. Its rows — in 20
 * minutes, in 1 or 3 hours, tomorrow at 9, next week at 9, or a time of the
 * shopper's own — with the menu's own bell mark in
 * the row's box and the time the row means, 12 Regular grey, under its
 * words. When the message already carries a reminder, a last row in red
 * takes it off.
 */
export default function ReminderSheet({
  open,
  current,
  locale,
  onPick,
  onClose,
  t,
}: {
  open: boolean;
  /** The reminder the message carries now, in ms since the epoch, if any. */
  current?: number;
  locale: string;
  onPick: (at: number | null) => void;
  onClose: () => void;
  t: (key: DemoKey) => string;
}) {
  const options = reminderOptions();
  /** The shopper's own time, as the field holds it. */
  const [own, setOwn] = useState("");
  useEffect(() => {
    if (open) setOwn("");
  }, [open]);
  const ownAt = own ? new Date(own).getTime() : NaN;
  // A time that has passed cannot remind anyone, and the chat backend refuses one past LATEST.
  const ownReady = ownAt > Date.now() && ownAt <= LATEST;
  return (
    <PickSheet open={open} title={t("Remind me")} testId="demo-reminder-sheet" y={330} onClose={onClose}>
      {options.map((o, i) => (
        <PickRow
          key={o.key}
          testId={`demo-reminder-${o.key.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
          first={i === 0}
          onClick={() => onPick(o.at)}
        >
          <PickBox background={C.purpleTint}>
            <XdIcon name="menuRemind" size={18} />
          </PickBox>
          <span className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12 }}>
            <Txt size={14} weight="medium">
              {t(o.key)}
            </Txt>
            <Txt size={12} color={C.grey}>
              {reminderLabel(o.at, locale)}
            </Txt>
          </span>
        </PickRow>
      ))}
      <div
        className="flex items-center shrink-0"
        style={{ marginTop: 2, marginInlineStart: ROW.x, width: fill(ROW.x), minHeight: 60, borderRadius: ROW.radius, background: C.card }}
      >
        <PickBox background={C.purpleTint}>
          <XdIcon name="menuRemind" size={18} />
        </PickBox>
        <label className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12 }}>
          <Txt size={14} weight="medium">
            {t("Your own time")}
          </Txt>
          <input
            data-pw="demo-reminder-own-time"
            type="datetime-local"
            value={own}
            min={fieldValue(Date.now())}
            max={fieldValue(LATEST)}
            onChange={(e) => setOwn(e.target.value)}
            className="block bg-transparent outline-none font-normal"
            style={{ height: 20, padding: 0, border: 0, fontSize: 12, color: own && !ownReady ? C.red : C.grey }}
          />
        </label>
        <button
          type="button"
          data-pw="demo-reminder-own-set"
          disabled={!ownReady}
          onClick={() => onPick(ownAt)}
          className="shrink-0 cursor-pointer active:opacity-60 disabled:opacity-30"
          style={{ height: 44, paddingInline: 16 }}
        >
          <Txt size={14} weight="medium" color={C.purple}>
            {t("Set")}
          </Txt>
        </button>
      </div>
      {current !== undefined && (
        <PickRow testId="demo-reminder-remove" onClick={() => onPick(null)}>
          <PickBox background="#FFE6E5">
            <XdIcon name="menuRemind" size={18} />
          </PickBox>
          <span className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12 }}>
            <Txt size={14} weight="medium" color={C.red}>
              {t("Remove")}
            </Txt>
            <Txt size={12} color={C.grey}>
              {reminderLabel(current, locale)}
            </Txt>
          </span>
        </PickRow>
      )}
    </PickSheet>
  );
}
