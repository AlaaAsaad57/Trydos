"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import CustomQRCode from "components/Login/Enhanced/ui/CustomQRCode";
import { useDemoNav } from "../Demo1Shell";
import { C, fill, gapTo, lineBox } from "../demo1Layout";
import { Box, Icon, Stroke, Txt, fromCentre } from "../ui";
import type { XdIconName } from "../../DemoApp/xdIcons";
import { WALLET_BRAND } from "../../DemoApp/demoWallet";
import { Brand, SheetButton } from "./WalletCashOutSheet";

/**
 * The parts of the XD wallet boards, for the real wallet's screens that have
 * no board of their own (WalletLiveSheets.tsx, WalletLiveTools.tsx).
 *
 * Owner's rule (2026-12-11): every wallet screen uses the design's parts
 * first. The design screens place these parts at fixed board positions, so
 * the real wallet draws its own copies here, with the same sizes, colours and
 * words. Each part names the board it comes from. The /demo screens do not use
 * this file, so they do not change.
 */

// ---------- Texts ----------

/** The orange words of a code that ran out (`Home Page – 37`): 12 px on 18, centred. */
export function OrangeText({
  children,
  mt = 12,
  testId,
}: {
  children: React.ReactNode;
  mt?: number;
  testId?: string;
}) {
  return (
    <p
      data-pw={testId}
      className="shrink-0 font-normal text-center"
      style={{
        marginTop: mt,
        marginInline: 40,
        fontSize: 12,
        lineHeight: "18px",
        color: C.expiry,
      }}
    >
      {children}
    </p>
  );
}

/**
 * The orange note on a pale box (`Home Page – 27`, "Only The Named Person May
 * Receive The Amount !"; `– 20`, "Your Balance Is Insufficient"): 11 px,
 * centred, 20 px from both edges.
 */
export function OrangeNote({
  children,
  mt = 12,
  testId,
  dashed = false,
}: {
  children: React.ReactNode;
  mt?: number;
  testId?: string;
  /** A dashed line round the box, in the colour of the words (a frozen wallet). */
  dashed?: boolean;
}) {
  return (
    <div
      data-pw={testId}
      className="relative shrink-0 text-center"
      style={{
        marginTop: mt,
        marginInline: 20,
        padding: dashed ? "10px 12px" : "6px 12px",
        borderRadius: 8,
        background: C.noteTint,
        color: C.expiry,
        fontSize: 11,
        lineHeight: "16px",
      }}
    >
      {children}
      {dashed && <Stroke color={C.expiry} radius={8} dash="3 3" />}
    </div>
  );
}

// ---------- Skeletons: the shape of what is on its way ----------

/** One bar of a skeleton, in place of a text or a picture. */
function Bone({ w, h, mt, radius = 4 }: { w: number; h: number; mt?: number; radius?: number }) {
  return (
    <span
      className="block shrink-0"
      style={{ width: w, maxWidth: "100%", height: h, marginTop: mt, borderRadius: radius, background: C.line, opacity: 0.5 }}
    />
  );
}

/** The frame of a skeleton: it pulses, and a screen reader skips it. */
function Bones({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <div
      data-pw={testId}
      aria-hidden="true"
      className="flex flex-col shrink-0 animate-pulse motion-reduce:animate-none"
    >
      {children}
    </div>
  );
}

/** Statement lines (`Home Page – 11`): 50 tall, the picture, two lines of text and the amount. */
export function LinesSkeleton({ rows, mt, gap = 4, testId }: { rows: number; mt: number; gap?: number; testId: string }) {
  return (
    <Bones testId={testId}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="flex items-start shrink-0"
          style={{ marginTop: i === 0 ? mt : gap, marginInline: 12, height: 50, padding: "10px 12px 0", borderRadius: 15, background: C.card }}
        >
          <Bone w={16} h={16} radius={8} />
          <div className="flex flex-col" style={{ marginInlineStart: 8 }}>
            <Bone w={110} h={12} />
            <Bone w={70} h={9} mt={9} />
          </div>
          <div className="ms-auto">
            <Bone w={56} h={12} />
          </div>
        </div>
      ))}
    </Bones>
  );
}

/** Fields (`Home Page – 23`): 55 tall, the label over the value. */
export function FieldsSkeleton({ rows, mt, testId }: { rows: number; mt: number; testId: string }) {
  return (
    <Bones testId={testId}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="shrink-0"
          style={{ marginTop: i === 0 ? mt : 16, marginInline: 20, height: 55, padding: "11px 12px 0", borderRadius: 15, background: C.card }}
        >
          <Bone w={80} h={10} />
          <Bone w={180} h={12} mt={10} />
        </div>
      ))}
    </Bones>
  );
}

/** The ways to pay: the big card (`WayCard`), two tiles and the info card. */
export function WaysSkeleton({ testId }: { testId: string }) {
  const card = { borderRadius: 15, background: C.card };
  return (
    <Bones testId={testId}>
      <div
        className="flex flex-col items-center justify-center"
        style={{ ...card, marginTop: 16, marginInline: 20, height: 188 }}
      >
        <Bone w={170} h={28} />
        <Bone w={158} h={22} mt={16} radius={8} />
      </div>
      <div className="flex" style={{ marginTop: 9, marginInline: 20, gap: 8 }}>
        <div style={{ ...card, width: 125, height: 125 }} />
        <div style={{ ...card, width: 125, height: 125 }} />
      </div>
      <div className="flex flex-col items-center" style={{ ...card, marginTop: 22, marginInline: 20, height: 110, paddingTop: 18 }}>
        <Bone w={90} h={10} />
        <Bone w={240} h={10} mt={14} />
        <Bone w={200} h={10} mt={18} />
      </div>
    </Bones>
  );
}

/** The code page (`Home Page – 101`): its two head lines and the six 60 px boxes. */
export function CodeSkeleton({ testId }: { testId: string }) {
  return (
    <Bones testId={testId}>
      <div style={{ marginInlineStart: 40, marginTop: 36 }}>
        <Bone w={130} h={12} />
        <Bone w={190} h={26} mt={14} />
        <Bone w={150} h={14} mt={18} />
      </div>
      <div className="flex" style={{ marginInlineStart: fromCentre(20, 430), marginTop: 30, gap: 6 }}>
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} w={60} h={60} radius={15} />
        ))}
      </div>
    </Bones>
  );
}

/** The code of a top-up (`Home Page – 37`): the 232 px picture, its line, the time left and the code's field. */
export function PictureSkeleton({ testId }: { testId: string }) {
  return (
    <Bones testId={testId}>
      <div className="flex flex-col items-center" style={{ marginTop: 16 }}>
        <Bone w={232} h={232} radius={15} />
        <Bone w={140} h={14} mt={11} />
        <Bone w={110} h={10} mt={13} />
      </div>
      <div style={{ marginTop: 18, marginInline: 20, height: 55, padding: "11px 12px 0", borderRadius: 15, background: C.card }}>
        <Bone w={80} h={10} />
        <Bone w={120} h={12} mt={10} />
      </div>
    </Bones>
  );
}

/** How far before the end of a list the next page starts to load. */
const LOAD_AHEAD = "0px 0px 600px 0px";

/**
 * The end of a list that loads on scroll: near the screen, it asks for the
 * next page, and shows a skeleton line until the lines are there. Draw it only
 * while the list has a next page.
 */
export function LoadOnScroll({ load, testId }: { load: () => Promise<unknown>; testId: string }) {
  const end = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (busy || !end.current) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        setBusy(true);
        load().finally(() => setBusy(false));
      },
      { rootMargin: LOAD_AHEAD },
    );
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [busy, load]);

  return (
    <div ref={end} className="shrink-0" style={{ height: 54 }}>
      {busy && <LinesSkeleton rows={1} mt={4} testId={testId} />}
    </div>
  );
}

/** The blue time left of a code (`Home Page – 37`, "Within 29:59 Minutes"): 12 px, centred. */
export function TimeLeft({ text, mt = 8, testId }: { text: string; mt?: number; testId?: string }) {
  return (
    <Txt center size={12} color={C.cryptoBlue} mt={mt} data-pw={testId}>
      {text}
    </Txt>
  );
}

/**
 * The text of the code page (`Home Page – 101`), 40 px in: the line over the
 * title (14), the title (30 Bold, "Verification !"), and the line under it
 * (16 Medium).
 */
export function CodeHead({
  over,
  title,
  under,
}: {
  over?: React.ReactNode;
  title: React.ReactNode;
  under?: React.ReactNode;
}) {
  return (
    <>
      {over && (
        <Txt size={14} ml={40} mt={32}>
          {over}
        </Txt>
      )}
      <Txt size={30} weight="bold" ml={40} mt={over ? 8 : 32} as="h2">
        {title}
      </Txt>
      {under && (
        <Txt size={16} weight="medium" ml={40} mt={12} style={{ marginInlineEnd: 40, whiteSpace: "normal" }}>
          {under}
        </Txt>
      )}
    </>
  );
}

/** A small grey line of the code page (`Home Page – 101`, "We Have Sent A Verification Code …"): 12 px, 40 px in. */
export function SmallLine({
  children,
  mt = 8,
  color = C.ink,
  testId,
}: {
  children: React.ReactNode;
  mt?: number;
  color?: string;
  testId?: string;
}) {
  return (
    <p
      data-pw={testId}
      className="shrink-0 font-normal"
      style={{ marginTop: mt, marginInline: 40, fontSize: 12, lineHeight: "18px", color }}
    >
      {children}
    </p>
  );
}

// ---------- Fields and notes ----------

/**
 * A grey field (`Home Page – 23`, `– 24`, `– 25`): 15 round, `#FCFCFC`, the
 * label 12 grey, the value 14. It grows when the value wraps. `half` is one
 * of two side by side (`– 24`, "Amount" and "Reference | ID").
 */
export function GreyField({
  label,
  children,
  mt = 8,
  half = false,
  mark,
  testId,
  valueTestId,
}: {
  label: React.ReactNode;
  children?: React.ReactNode;
  mt?: number;
  half?: boolean;
  /** The grey eye at the right (`– 23`); a button when it has a tap. */
  mark?: { onClick?: () => void; testId?: string };
  testId?: string;
  valueTestId?: string;
}) {
  return (
    <div
      data-pw={testId}
      className="flex items-start shrink-0"
      style={{
        marginTop: half ? 0 : mt,
        marginInline: half ? 0 : 20,
        flex: half ? 1 : undefined,
        minWidth: 0,
        minHeight: 55,
        borderRadius: 15,
        background: C.card,
        padding: "8px 12px",
      }}
    >
      <div className="flex flex-col min-w-0">
        <Txt size={12} color={C.grey}>
          {label}
        </Txt>
        <Txt size={14} mt={4} data-pw={valueTestId} style={{ overflowWrap: "anywhere", whiteSpace: "normal" }}>
          {children}
        </Txt>
      </div>
      {mark &&
        (mark.onClick ? (
          <button
            type="button"
            data-pw={mark.testId}
            onClick={mark.onClick}
            className="shrink-0 cursor-pointer"
            style={{ marginInlineStart: "auto", marginTop: 12, padding: 0 }}
          >
            <Icon name="eyeGrey" />
          </button>
        ) : (
          <Icon name="eyeGrey" mt={12} style={{ marginInlineStart: "auto" }} />
        ))}
    </div>
  );
}

/** Two grey fields side by side, 8 apart (`Home Page – 24`). */
export function FieldPair({ children, mt = 8 }: { children: React.ReactNode; mt?: number }) {
  return (
    <div className="flex shrink-0" style={{ marginTop: mt, marginInline: 20, gap: 8 }}>
      {children}
    </div>
  );
}

/**
 * The note at the end of a request (`Home Page – 24`, `– 26`, "Your Withdrawal
 * Request Ready To Collect !"): `#FCFCFC` with a `#D3D3D3` line, 15 round,
 * the title 11 Medium and the text 11 on 16.
 */
export function Notice({
  title,
  children,
  mt = 12,
  testId,
}: {
  title?: React.ReactNode;
  children?: React.ReactNode;
  mt?: number;
  testId?: string;
}) {
  return (
    <div
      data-pw={testId}
      className="relative flex flex-col shrink-0"
      style={{
        marginTop: mt,
        marginInline: 20,
        padding: "12px 12px 14px",
        borderRadius: 15,
        background: C.card,
      }}
    >
      {title && (
        <Txt size={11} weight="medium" style={{ whiteSpace: "normal" }}>
          {title}
        </Txt>
      )}
      {children && (
        <p className="font-normal" style={{ marginTop: title ? 6 : 0, fontSize: 11, lineHeight: "16px", color: C.ink }}>
          {children}
        </p>
      )}
      <Stroke color={C.line} radius={15} />
    </div>
  );
}

/**
 * "- Remove Authorized Recipient" (`Home Page – 25`, `– 27`): 356 x 30,
 * `#FCFCFC`, 12 round, 11 px words, centred under the field above it.
 */
export function SmallAction({
  label,
  onClick,
  disabled = false,
  mt = 8,
  testId,
}: {
  label: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  mt?: number;
  testId?: string;
}) {
  return (
    <motion.button
      type="button"
      data-pw={testId}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      className="flex flex-col shrink-0 self-center cursor-pointer"
      style={{ marginTop: mt, width: fill(37), height: 30, borderRadius: 12, background: C.card }}
    >
      <Txt center size={11} color={disabled ? C.hint : C.ink} mt={gapTo(0, 19, 11)}>
        {label}
      </Txt>
    </motion.button>
  );
}

/**
 * "- Remove" on a trusted device, with a question first. The first tap only
 * asks; "Yes, remove" removes the device, "Cancel" puts the button back.
 * A removed device cannot be used again until it is trusted again with a
 * WhatsApp code, so one tap must not do it.
 *
 * `testId` is the "- Remove" button; `confirmTestId` the question, with
 * `-yes` and `-cancel` for its two buttons.
 */
export function RemoveDevice({
  busy,
  onRemove,
  testId,
  confirmTestId,
}: {
  busy: boolean;
  onRemove: () => void;
  testId: string;
  confirmTestId: string;
}) {
  const { t } = useDemoNav();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <SmallAction
        label={`- ${t("Remove")}`}
        disabled={busy}
        onClick={() => setAsking(true)}
        testId={testId}
      />
    );
  return (
    <div data-pw={confirmTestId} className="flex flex-col shrink-0">
      <OrangeNote mt={8}>
        {t("Remove this device? To use it for your wallet again, you must trust it again.")}
      </OrangeNote>
      <SmallAction
        label={t("Yes, remove")}
        disabled={busy}
        onClick={onRemove}
        testId={`${confirmTestId}-yes`}
      />
      <SmallAction
        label={t("Cancel")}
        disabled={busy}
        onClick={() => setAsking(false)}
        testId={`${confirmTestId}-cancel`}
      />
    </div>
  );
}

// ---------- Buttons ----------

/** The buttons at the end of a step, 35 px above the screen's end. */
export function Bottom({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col shrink-0 mt-auto" style={{ paddingTop: 24, paddingBottom: 35, gap: 8 }}>
      {children}
    </div>
  );
}

/** The dark 60 px button (`Home Page – 27`, `– 32`, `– 35`): `#404040`; grey while it cannot be used. */
export function DarkButton({
  label,
  onClick,
  disabled = false,
  testId,
}: {
  label: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <SheetButton
      label={label}
      fill={disabled ? C.hint : C.inkSoft}
      onClick={disabled ? undefined : onClick}
      testId={testId}
    />
  );
}

/** "Back" (`Home Page – 30`): white, a dashed `#5D5C5D` line, ink words. */
export function BackButton({
  label,
  onClick,
  disabled = false,
  testId,
}: {
  label: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <SheetButton
      label={label}
      fill={C.white}
      color={disabled ? C.hint : C.ink}
      stroke={C.lineDark}
      dash="4 4"
      onClick={disabled ? undefined : onClick}
      testId={testId}
    />
  );
}

/**
 * "I Agree" and "I Disagree & Cancel" (`Home Page – 39`): the blue 60 px
 * button 30 px from both edges with its green line, then the 16 px words
 * under it.
 */
export function AgreeButtons({
  agree,
  cancel,
  onAgree,
  onCancel,
  testId,
}: {
  agree: React.ReactNode;
  cancel: React.ReactNode;
  onAgree: () => void;
  onCancel: () => void;
  /** `<testId>` is the blue button, `<testId>-cancel` the words under it. */
  testId: string;
}) {
  return (
    <div className="flex flex-col shrink-0 mt-auto" style={{ paddingTop: 24, paddingBottom: 35 }}>
      <motion.button
        type="button"
        data-pw={testId}
        onClick={onAgree}
        whileTap={{ scale: 0.98 }}
        className="relative flex flex-col shrink-0 cursor-pointer"
        style={{ marginInlineStart: 30, width: fill(30), height: 60, borderRadius: 20, background: C.cryptoBlue }}
      >
        <Txt center size={16} color={C.white} mt={gapTo(0, 36, 16)}>
          {agree}
        </Txt>
        <Stroke color={C.agreeLine} radius={20} />
      </motion.button>
      <motion.button
        type="button"
        data-pw={`${testId}-cancel`}
        onClick={onCancel}
        whileTap={{ scale: 0.98 }}
        className="flex flex-col shrink-0 cursor-pointer"
        style={{ marginTop: gapTo(803 + 60, 891, 16) }}
      >
        <Txt center size={16} style={{ letterSpacing: "0.025em" }}>
          {cancel}
        </Txt>
      </motion.button>
    </div>
  );
}

// ---------- The rules (`Home Page – 39`) ----------

/** A dot of the rules: green (done) or amber (take care), in a grey ring. */
function Dot({ big, ok }: { big: boolean; ok: boolean }) {
  const size = big ? 14 : 10;
  const half = size / 2;
  return (
    <svg aria-hidden="true" width={size} height={size} className="block shrink-0" data-dot={ok ? "ok" : "care"}>
      <circle cx={half} cy={half} r={half - 0.25} fill="none" stroke={C.ring} strokeWidth={0.5} />
      <circle cx={half} cy={half} r={big ? 3 : 2} fill={ok ? C.safeGreen : C.safeAmber} />
    </svg>
  );
}

export type Rule = { text: React.ReactNode; ok: boolean; notes: { text: React.ReactNode; ok: boolean }[] };

/**
 * The rules of `Home Page – 39`: the 34 x 40 shield, the title (14 Medium),
 * then each rule (12 on 18, ink, a 14 px dot at x 20) with its notes (12 on
 * 18, Light grey, a 10 px dot 20 px further in).
 */
export function Rules({ title, rules, testId }: { title: React.ReactNode; rules: Rule[]; testId?: string }) {
  return (
    <div data-pw={testId} className="flex flex-col shrink-0">
      <Icon name="shieldSafe" mt={24} style={{ alignSelf: "center" }} />
      <Txt center size={14} weight="medium" mt={8}>
        {title}
      </Txt>
      {rules.map((rule, i) => (
        <React.Fragment key={i}>
          <div className="flex items-start shrink-0" style={{ marginTop: i === 0 ? 20 : 8, marginInline: 20 }}>
            <div className="shrink-0" style={{ marginTop: 2 }}>
              <Dot big ok={rule.ok} />
            </div>
            <span className="block font-normal min-w-0" style={{ marginInlineStart: 6, fontSize: 12, lineHeight: "18px", color: C.ink }}>
              {rule.text}
            </span>
          </div>
          {rule.notes.map((note, n) => (
            <div key={n} className="flex items-start shrink-0" style={{ marginTop: 4, marginInlineStart: 40, marginInlineEnd: 20 }}>
              <div className="shrink-0" style={{ marginTop: 4 }}>
                <Dot big={false} ok={note.ok} />
              </div>
              <span className="block font-light min-w-0" style={{ marginInlineStart: 6, fontSize: 12, lineHeight: "18px", color: C.ring }}>
                {note.text}
              </span>
            </div>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
}

// ---------- The code picture (`Home Page – 26`, `– 31`) ----------

/** The QR of a code, centred, with the 16 px line under it ("trydos Deposit USD"). */
export function CodePicture({
  value,
  caption,
  testId,
}: {
  value: string;
  caption: React.ReactNode;
  testId: string;
}) {
  return (
    <div className="flex flex-col items-center shrink-0" style={{ marginTop: 16 }}>
      <div data-pw={testId}>
        <CustomQRCode value={value} size={232} />
      </div>
      <Txt center size={16} weight="medium" mt={8}>
        {caption}
      </Txt>
    </div>
  );
}

/** "trydos Deposit 5 USD" (`Home Page – 26`): "try" Bold, "dos" Regular, the rest Medium. */
export function DepositCaption({ text }: { text: string }) {
  return (
    <>
      <span className="font-bold">{WALLET_BRAND.start}</span>
      <span className="font-normal">{WALLET_BRAND.rest.split(" ")[0]}</span>
      {` ${text}`}
    </>
  );
}

/**
 * The actions of a code (`Home Page – 26`, `– 37`): a 20 px picture over an
 * 11 px label, side by side and centred.
 */
export function IconActions({
  actions,
  mt = 20,
}: {
  actions: { icon: XdIconName; label: React.ReactNode; onClick: () => void; testId: string }[];
  mt?: number;
}) {
  return (
    <div className="flex justify-center shrink-0" style={{ marginTop: mt, gap: 56 }}>
      {actions.map((action) => (
        <motion.button
          key={action.testId}
          type="button"
          data-pw={action.testId}
          onClick={action.onClick}
          whileTap={{ scale: 0.96 }}
          className="flex flex-col items-center shrink-0 cursor-pointer"
        >
          <Icon name={action.icon} />
          <Txt size={11} mt={8}>
            {action.label}
          </Txt>
        </motion.button>
      ))}
    </div>
  );
}

// ---------- A state (`Home Page – 30`) ----------

/** A state in the middle of the sheet: a line (16), a big value (24) and grey words (13 on 18). */
export function StateBlock({
  icon,
  title,
  value,
  children,
  testId,
}: {
  icon?: XdIconName;
  title: React.ReactNode;
  value?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-pw={testId} className="flex flex-col items-center shrink-0" style={{ marginTop: 40 }}>
      {icon && <Icon name={icon} />}
      {/* Not a `Txt`: its `whitespace-nowrap` wins over an inline style, and a
          long message of the backend was cut at both edges of the screen. */}
      <p className="font-normal text-center" style={{ marginTop: icon ? 16 : 0, marginInline: 32, fontSize: 16, lineHeight: `${lineBox(16)}px`, color: C.ink }}>
        {title}
      </p>
      {value && (
        <Txt center size={24} mt={8}>
          {value}
        </Txt>
      )}
      {children && (
        <p className="font-normal text-center" style={{ marginTop: 14, marginInline: 32, fontSize: 13, lineHeight: "18px", color: C.grey }}>
          {children}
        </p>
      )}
    </div>
  );
}

// ---------- The ways to pay (`Home Page – 21`, `– 22`) ----------

/**
 * The trydos | rdb card (`Home Page – 21`, `– 22`): 390 x 188, the purple
 * line ON its edge, "Recommended" at the top right when the way is the
 * recommended one, the brand (30 px), and the pill under it with the way's
 * words (the design's "Easy . Fast . No Commission").
 */
export function WayCard({
  recommended,
  pill,
  onClick,
  testId,
}: {
  recommended: boolean;
  pill: React.ReactNode;
  onClick?: () => void;
  testId: string;
}) {
  const { t } = useDemoNav();
  return (
    <motion.button
      type="button"
      data-pw={testId}
      onClick={onClick}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      className="shrink-0 cursor-pointer"
      style={{ marginTop: 16, marginInlineStart: 20, width: fill(20) }}
    >
      <Box w="100%" h={188} radius={15} fill={C.card} stroke={C.purple} strokeAlign="center" className="flex flex-col">
        <Box
          w="auto"
          h={22}
          mt={6}
          radius={8}
          fill={recommended ? C.purpleTint : "transparent"}
          className="self-end"
          style={{ marginInlineEnd: 6, minWidth: 94, padding: "0 8px" }}
        >
          {recommended && (
            <Txt center size={11} color={C.purple} mt={gapTo(0, 15, 11)} data-pw={`${testId}-recommended`}>
              {t("Recommended")}
            </Txt>
          )}
        </Box>
        <Brand size={30} mt={gapTo(6 + 22, 106, 30)} nudge={1} />
        <Box
          w="auto"
          h={22}
          mt={8}
          radius={8}
          fill={C.purpleTint}
          stroke={C.purple}
          className="self-center"
          style={{ minWidth: 158, maxWidth: fill(32), padding: "0 8px" }}
        >
          <Txt
            center
            size={11}
            color={C.purple}
            mt={gapTo(0, 15, 11)}
            data-pw={`${testId}-pill`}
            style={{ overflow: "hidden", textOverflow: "ellipsis" }}
          >
            {pill}
          </Txt>
        </Box>
      </Box>
    </motion.button>
  );
}

/** The picture of a way the design draws (`Home Page – 22`), by the backend's code. */
const WAY_PICTURE: Record<string, { icon?: XdIconName; picture?: string }> = {
  cards: { icon: "payCards" },
  crypto: { icon: "payCrypto" },
  sham_cash: { picture: "payShamCash" },
  sham: { picture: "payShamCash" },
  syriatel_cash: { picture: "paySyriatelCash" },
  syriatel: { picture: "paySyriatelCash" },
  irsal: { picture: "payIrsal" },
};

/**
 * A 125 px tile of a way (`Home Page – 22`): the backend's picture (`icon`),
 * else the design's picture for that way, else the way's name. "Soon
 * Available" hangs 9 px over its bottom edge when the way is not open.
 */
export function WayTile({
  code,
  name,
  icon,
  soon,
  chosen,
  onClick,
  testId,
}: {
  code: string;
  name: string;
  icon: string | null;
  soon: boolean;
  chosen: boolean;
  onClick: () => void;
  testId: string;
}) {
  const { t } = useDemoNav();
  const design = WAY_PICTURE[code];
  return (
    <div className="flex flex-col shrink-0" style={{ width: 125 }}>
      <motion.button
        type="button"
        aria-label={name}
        data-pw={testId}
        onClick={onClick}
        whileTap={{ scale: 0.97 }}
        className="shrink-0 cursor-pointer"
      >
        <Box w={125} h={125} radius={15} fill={C.card} stroke={chosen ? C.purple : C.line} strokeAlign="center" style={{ padding: 12 }}>
          {icon || design?.picture ? (
            <img
              src={icon || `/assets/demo/xd/${design!.picture}.jpg`}
              alt=""
              draggable={false}
              width={101}
              height={101}
              className="block object-cover select-none pointer-events-none"
              style={{ width: 101, height: 101, borderRadius: 15 }}
            />
          ) : (
            <Box w={101} h={101} radius={15} fill={C.white} stroke={C.line} strokeAlign="center" className="flex flex-col justify-center">
              {design?.icon ? (
                <Icon name={design.icon} />
              ) : (
                <Txt center size={12} style={{ whiteSpace: "normal" }}>
                  {name}
                </Txt>
              )}
            </Box>
          )}
        </Box>
      </motion.button>
      {soon && (
        <Box w={76} h={19} mt={-9} ml={25} radius={6.8} fill={C.card} stroke={C.hint} data-pw={`${testId}-soon`} className="flex flex-col">
          <Txt center size={9} mt={gapTo(0, 13, 9)}>
            {t("Soon available")}
          </Txt>
        </Box>
      )}
    </div>
  );
}

/**
 * The grey card under the tiles (`Home Page – 22`): 390 wide, `#FCFCFC` with
 * a `#D3D3D3` line, the title (11 Medium grey), the text (11 on 18 grey) and
 * its 366 x 38 buttons.
 */
export function WayInfo({
  title,
  text,
  children,
  testId,
}: {
  title: React.ReactNode;
  text?: React.ReactNode;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <div
      data-pw={testId}
      className="relative flex flex-col shrink-0"
      style={{ marginTop: 22, marginInline: 20, padding: "16px 0 12px", borderRadius: 15, background: C.card }}
    >
      <Txt center size={11} weight="medium" color={C.grey}>
        {title}
      </Txt>
      <p className="font-normal text-center" style={{ marginTop: 8, marginInline: 12, minHeight: 18, fontSize: 11, lineHeight: "18px", color: C.grey }}>
        {text}
      </p>
      {children}
      <Stroke color={C.line} radius={15} />
    </div>
  );
}

/** A 366 x 38 row of the grey card (`Home Page – 22`, "Available Branches"): `#F8F8F8`, 15 round, 11 Medium grey. */
export function WayRow({
  children,
  onClick,
  muted = false,
  testId,
  data,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  muted?: boolean;
  testId: string;
  data?: Record<string, string>;
}) {
  return (
    <motion.button
      type="button"
      data-pw={testId}
      {...data}
      onClick={onClick}
      whileTap={onClick ? { scale: 0.98 } : undefined}
      className={`flex items-center justify-center shrink-0 ${onClick ? "cursor-pointer" : ""}`}
      style={{
        marginTop: 6,
        marginInline: 12,
        minHeight: 38,
        padding: "4px 10px",
        borderRadius: 15,
        background: C.field,
        fontSize: 11,
        fontWeight: 500,
        color: muted ? C.hint : C.grey,
        textAlign: "center",
      }}
    >
      {children}
    </motion.button>
  );
}

/** The small grey tag of a row ("Soon Available"), as the tiles' tag. */
export function RowTag({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="shrink-0"
      style={{ marginInlineStart: 6, padding: "1px 6px", borderRadius: 6.8, border: `1px solid ${C.hint}`, fontSize: 9, color: C.ink }}
    >
      {children}
    </span>
  );
}
