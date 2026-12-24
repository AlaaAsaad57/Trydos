"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "framer-motion";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import XdIcon from "../../DemoApp/XdIcon";
import type { XdIconName } from "../../DemoApp/xdIcons";
import { BUBBLE_RADIUS, CHAT, corners } from "./chatTheme";
import {
  fileSize,
  type CallMessage,
  type Category,
  type FileMessage as FileMessageData,
  type LocationMessage as LocationMessageData,
  type ProductMessage as ProductMessageData,
  type Side,
  type Status,
} from "./chatModel";
import { coordsLabel, mapsUrl, tileUrl, tilesFor } from "../../DemoApp/demoMap";
import { C, fill, lineBox, textTop } from "../demo1Layout";
import { Stroke, Txt } from "../ui";
import { translateFunction } from "utils/functions";
import { downloadFile } from "components/Chat/downloadFile";
import { cancelUpload, useUploadRunning } from "components/Chat/uploadCancel";
import { FileIcon, OpenIcon, PinIcon } from "./chatIcons";
import AnimatedEmoji from "./AnimatedEmoji";
import { dropReactionFly, peekReactionFly } from "./reactionFly";

/**
 * The messages of a conversation, as `Home Page – 44` draws them. Every
 * block here is the one the first build of the screen drew; the only change
 * is that each reads its words, its side and its status from a message in
 * the chat state (demoChatModel.ts) instead of a constant.
 *
 * A message that comes in is a `#4A31E7` bubble from x 12 with corners
 * 2 / 50 / 2 / 30 and a 4 px dot at x 5; one I sent is `#8D00E5` ending at
 * x 418 with corners 50 / 2 / 30 / 2 and a `#883BF2` dot at x 421. The words
 * are 13 Regular white on 18 px lines (the file spaces the letters of the
 * incoming ones by 0.012 em), first baseline 21 under the bubble's top; the
 * time 9 Regular on a baseline 10 above the bubble's bottom, at the right of
 * a bubble that came in and at the left (after the ticks) of one I sent.
 */

export const SPACED = { letterSpacing: "0.012em" } as const;

/**
 * The ticks before the time of a message I sent. The file draws Bold `||` in
 * `#388CFF` on every one (all read); on the way there a message shows one
 * white tick (sent) and then two (delivered), as the chat rows do.
 */
export function Mark({ status = "read" }: { status?: Status }) {
  // Not on the chat backend yet: a small clock, never a tick (no XD board).
  if (status === "sending")
    return (
      <span data-pw="demo-chat-mark" data-status={status}>
        <svg
          viewBox="0 0 10 10"
          width={8}
          height={8}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.2}
          strokeLinecap="round"
          aria-hidden="true"
          className="inline-block align-baseline"
        >
          <circle cx="5" cy="5" r="4.2" />
          <path d="M5 2.8V5l1.5 1" />
        </svg>{" "}
      </span>
    );
  return (
    <span
      data-pw="demo-chat-mark"
      data-status={status}
      className="font-bold"
      style={{
        color: status === "read" ? CHAT.callBlue : C.white,
        transition: "color 0.3s",
      }}
    >
      {status === "sent" ? "|" : "||"}{" "}
    </span>
  );
}

/** The 4 px dot beside a bubble (the file draws it as a 4 x 4 box with radius 15). */
export function Dot({
  color,
  ml,
  mr,
  mt = 0,
  size = 4,
}: {
  color: string;
  ml?: number;
  mr?: number;
  mt?: number;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="block shrink-0"
      style={{
        marginInlineStart: ml,
        marginInlineEnd: mr,
        marginTop: mt,
        width: size,
        height: size,
        borderRadius: 15,
        background: color,
      }}
    />
  );
}

/** A 25 x 25 photo, radius 12, with the white line the file draws round it. */
export function SmallPhoto({
  src,
  initials,
  ml,
  line,
}: {
  src?: string;
  /** The grey box with these letters, for a contact with no picture. */
  initials?: string;
  ml: number | "auto";
  line: number;
}) {
  return (
    <span
      className="relative flex flex-col shrink-0 overflow-hidden"
      style={{
        marginInlineStart: ml,
        width: 25,
        height: 25,
        borderRadius: 12,
        background: src ? undefined : C.field,
      }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <Txt center size={9} weight="medium" mt={textTop(16, 9)}>
          {initials}
        </Txt>
      )}
      <Stroke color={C.white} width={line} radius={12} />
    </span>
  );
}

/**
 * A 1 px line on the inside of a box whose corners are not all the same —
 * `Stroke` draws one radius. A plain CSS border, which Safari draws evenly
 * (the uneven line was the 0.5 px inset shadow, not a border).
 */
function Edge({ color, radius }: { color: string; radius: string }) {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none"
      style={{ border: `1px solid ${color}`, ...corners(radius) }}
    />
  );
}

/**
 * The held message stays exactly as it is: WhatsApp on the iPhone lifts it
 * above the dimmed chat without growing it (the video of 2026-10-21). The
 * hook is kept so a lift can be tried again in one place.
 */
export const liftOf = (_open: boolean, inn: boolean) => ({
  animate: { scale: 1 },
  transition: { type: "spring" as const, stiffness: 420, damping: 26 },
  style: { transformOrigin: inn ? "left center" : "right center" },
});

/** A text message, in (left) or out (right). */
export function Bubble({
  side,
  text,
  time,
  status,
  replied = false,
  edited = false,
  forwarded = false,
  open = false,
  t,
}: {
  side: Side;
  text: string;
  time: string;
  status?: Status;
  /** The white reply mark before the time (`– 44`, the last message). */
  replied?: boolean;
  edited?: boolean;
  forwarded?: boolean;
  /** Its menu is open: the bubble lifts. */
  open?: boolean;
  t: (key: DemoKey) => string;
}) {
  const inn = side === "in";
  const lift = liftOf(open, inn);
  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      className="flex flex-col shrink min-w-0 select-none"
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        // The widest bubble is the row less 86 px: the row (MessageRow) holds that limit.
        padding: inn ? "7px 12px 8px 12px" : "7px 12px 8px 13px",
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        background: inn ? C.purple : CHAT.sent,
        WebkitTouchCallout: "none",
      }}
    >
      {forwarded && (
        <Txt
          data-pw="demo-chat-forwarded"
          size={9}
          color={C.white}
          className="italic"
          style={{ opacity: 0.8, marginBottom: 2, marginInlineStart: inn ? 0 : 30 }}
        >
          {t("Forwarded")}
        </Txt>
      )}
      {/* 13 px on 18 px lines: the first baseline is 21 under the bubble's
          top. The room after (in) or before (out) the words is where the
          file leaves it: 22 px after the words that came in (37 on the
          replied one, whose bubble is 141 wide), 30 before and 9 after
          the ones I sent. */}
      <p
        data-pw="demo-chat-text"
        className="font-normal"
        style={{
          fontSize: 13,
          lineHeight: "18px",
          color: C.white,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          paddingInlineEnd: inn ? (replied ? 37 : 22) : 0,
          paddingInlineStart: inn ? 0 : 30,
          marginInlineEnd: inn ? 0 : -3,
          ...(inn ? SPACED : {}),
        }}
      >
        {text}
      </p>
      <span
        className={`flex items-start ${inn ? "self-end" : "self-start"}`}
        style={{ marginTop: -1 }}
      >
        {inn && replied && (
          <XdIcon name="replyMarkWhite" style={{ marginInlineEnd: 4 }} />
        )}
        <Txt size={9} color={C.white}>
          {!inn && <Mark status={status} />}
          {edited && (
            <span data-pw="demo-chat-edited" style={{ opacity: 0.8 }}>
              {`${t("edited")} `}
            </span>
          )}
          {time}
        </Txt>
      </span>
    </motion.div>
  );
}

/**
 * The 300 x 300 photo (`– 44`, y 667) with the bubble's corners and a 1 px
 * line in the sender's colour. One I sent is the mirror image, with the
 * time and ticks on it.
 */
export function PhotoMessage({
  side,
  src,
  time,
  status,
  open = false,
  forwarded = false,
  stamp = false,
  onView,
  t,
}: {
  side: Side;
  src: string;
  time: string;
  status?: Status;
  open?: boolean;
  /** The forwarded mark, at the picture's top. */
  forwarded?: boolean;
  /** The time also on a photo that came in (the real chat; the board draws none). */
  stamp?: boolean;
  /** A tap shows the photo on the whole screen. */
  onView?: () => void;
  t: (key: DemoKey) => string;
}) {
  const inn = side === "in";
  const lift = liftOf(open, inn);
  const tap = useTap(() => onView?.());
  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      data-pw={`demo-chat-photo-${side}`}
      className={`relative shrink min-w-0 overflow-hidden select-none ${onView ? "cursor-pointer" : ""}`}
      {...(onView ? tap : {})}
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        width: 300,
        aspectRatio: "1 / 1",
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        WebkitTouchCallout: "none",
      }}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover"
      />
      <Edge color={inn ? C.purple : CHAT.sent} radius={inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out} />
      {forwarded && <ForwardedPill t={t} />}
      {(!inn || stamp) && <PictureTime time={time} status={status} mine={!inn} />}
    </motion.div>
  );
}

/** The five waves' width: where the voice message's sound runs. */
const WAVES_W = 5 * 51.72;

/** Seconds as "01:20". */
export const clock = (sec: number) =>
  `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** The voice or video message playing now, so starting one stops the other. */
let playingNow: HTMLMediaElement | null = null;

/** "Forwarded" in the time's dark pill, at a picture's top (no XD board). */
export function ForwardedPill({ t }: { t: (key: DemoKey) => string }) {
  return (
    <span
      data-pw="demo-chat-forwarded"
      className="absolute flex items-center pointer-events-none"
      style={{ insetInlineStart: 14, top: 8, padding: "1px 6px", gap: 4, borderRadius: 8, background: "rgba(0,0,0,0.35)" }}
    >
      <XdIcon name="forwardMark" size={9} />
      <Txt size={9} color={C.white}>
        {t("Forwarded")}
      </Txt>
    </span>
  );
}

/** My ticks and the time in the dark pill at a picture's bottom right, as the sent photo has it. */
function PictureTime({ time, status, mine }: { time: string; status?: Status; mine: boolean }) {
  return (
    <span
      className="absolute flex items-start pointer-events-none"
      style={{
        insetInlineEnd: 14,
        bottom: 8,
        padding: "1px 6px",
        borderRadius: 8,
        background: "rgba(0,0,0,0.35)",
      }}
    >
      <Txt size={9} color={C.white}>
        {mine && <Mark status={status} />}
        {time}
      </Txt>
    </span>
  );
}

/**
 * A tap on a message that also answers the row's hold and pull: the tap
 * counts only when the finger neither rested long enough for the menu nor
 * moved far enough to pull. The row's own handlers still see the pointer.
 */
function useTap(onTap: () => void) {
  const down = useRef<{ at: number; x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      down.current = { at: Date.now(), x: e.clientX, y: e.clientY };
    },
    onClick: (e: React.MouseEvent) => {
      const d = down.current;
      down.current = null;
      const held = d ? Date.now() - d.at : 0;
      const moved = d ? Math.hypot(e.clientX - d.x, e.clientY - d.y) : 0;
      if (held >= 400 || moved > 8) {
        e.preventDefault();
        return;
      }
      onTap();
    },
  };
}

/**
 * A video message: a 300 x 225 frame with the bubble's corners and a 1 px
 * line in the sender's colour, like the photo. In its middle a white disc
 * with the voice message's play mark; the length "00:12" in a dark pill at
 * the bottom left, and on one I sent the ticks and the time at the bottom
 * right, as on a sent photo. A tap plays it in place (one voice or video at
 * a time); a tap on the playing video pauses it, and the disc comes back.
 */
export function VideoMessage({
  side,
  src,
  seconds,
  time,
  status,
  open = false,
  forwarded = false,
  stamp = false,
  onView,
  t,
}: {
  side: Side;
  src: string;
  seconds: number;
  time: string;
  status?: Status;
  open?: boolean;
  forwarded?: boolean;
  /** The time also on a video that came in (the real chat; the board draws none). */
  stamp?: boolean;
  /** The mark at the top end shows the video on the whole screen. */
  onView?: () => void;
  t: (key: DemoKey) => string;
}) {
  const inn = side === "in";
  const lift = liftOf(open, inn);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState(seconds);
  // Only the decoder can say: an H.264 .mov plays and an HEVC .mov may not,
  // and both have the same name. A video it refuses is offered as a download.
  const [cannotPlay, setCannotPlay] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const onStop = () => {
      setPlaying(false);
      if (playingNow === v) playingNow = null;
    };
    // The length comes from the file itself when the sender gave none.
    const onMeta = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) setLength(v.duration);
    };
    v.addEventListener("pause", onStop);
    v.addEventListener("ended", onStop);
    v.addEventListener("loadedmetadata", onMeta);
    if (v.readyState >= 1) onMeta();
    return () => {
      v.removeEventListener("pause", onStop);
      v.removeEventListener("ended", onStop);
      v.removeEventListener("loadedmetadata", onMeta);
      v.pause();
      if (playingNow === v) playingNow = null;
    };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (cannotPlay) return void downloadFile(src);
    if (!v) return;
    if (!v.paused) {
      v.pause();
      return;
    }
    if (playingNow && playingNow !== v) playingNow.pause();
    playingNow = v;
    setPlaying(true);
    void v.play().catch(() => setPlaying(false));
  };
  const tap = useTap(toggle);

  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      data-pw={`demo-chat-video-${side}`}
      data-playing={playing}
      className="relative shrink min-w-0 overflow-hidden select-none cursor-pointer"
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        width: 300,
        aspectRatio: "4 / 3",
        background: C.ink,
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        WebkitTouchCallout: "none",
      }}
      {...tap}
    >
      <video
        ref={video}
        src={src}
        playsInline
        preload="metadata"
        onError={() => setCannotPlay(true)}
        className="absolute inset-0 w-full h-full object-cover"
      />
      <Edge color={inn ? C.purple : CHAT.sent} radius={inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out} />
      {forwarded && <ForwardedPill t={t} />}
      {onView && !cannotPlay && (
        <button
          type="button"
          data-pw={`demo-chat-video-view-${side}`}
          aria-label={t("Full screen")}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            video.current?.pause();
            onView();
          }}
          className="absolute flex items-center justify-center cursor-pointer active:opacity-60"
          style={{ insetInlineEnd: 4, top: 0, width: 40, height: 40 }}
        >
          <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke={C.white} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 2h4v4M14 2 9.5 6.5M6 14H2v-4M2 14l4.5-4.5" />
          </svg>
        </button>
      )}
      {cannotPlay && (
        <span
          data-pw={`demo-chat-video-cannot-play-${side}`}
          className="absolute text-center pointer-events-none"
          style={{ insetInline: 20, top: "calc(50% + 36px)", fontSize: 11, lineHeight: "15px", color: C.white }}
        >
          {t("This video cannot play here. Tap to download it.")}
        </span>
      )}
      <AnimatePresence initial={false}>
        {!playing && (
          <motion.span
            key="play"
            data-pw={`demo-chat-video-play-${side}`}
            aria-label={t(cannotPlay ? "Download" : "Play")}
            role="img"
            className="absolute flex items-center justify-center"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            style={{
              insetInlineStart: "50%",
              top: "50%",
              width: 56,
              height: 56,
              marginInlineStart: -28,
              marginTop: -28,
              borderRadius: 28,
              background: C.white,
              boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
            }}
          >
            {cannotPlay ? (
              <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke={inn ? C.purple : CHAT.sent} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
              </svg>
            ) : (
              <XdIcon name={inn ? "playPurple" : "playMagenta"} style={{ marginLeft: 3 }} />
            )}
          </motion.span>
        )}
      </AnimatePresence>
      <span
        data-pw="demo-chat-video-length"
        className="absolute flex items-start pointer-events-none"
        style={{
          insetInlineStart: 14,
          bottom: 8,
          padding: "1px 6px",
          borderRadius: 8,
          background: "rgba(0,0,0,0.35)",
        }}
      >
        <Txt size={9} color={C.white}>
          {clock(length)}
        </Txt>
      </span>
      {(!inn || stamp) && <PictureTime time={time} status={status} mine={!inn} />}
    </motion.div>
  );
}

/** "PDF" from "report.pdf", or the type's last part ("pdf") when the name has none. */
const fileKind = (m: FileMessageData) => {
  const dot = m.name.lastIndexOf(".");
  const ext = dot > 0 ? m.name.slice(dot + 1) : m.mime?.split("/")[1] ?? "";
  return ext.slice(0, 5).toUpperCase();
};

/**
 * A file message: the call card's shape (50 tall, the bubble's corners, the
 * grey card) with the paper mark in the 40 x 42 box, the file's name 13
 * Medium on one line, and under it its size and kind, 11 Regular, with the
 * time (and my ticks) at the far end. A tap downloads the file.
 */
export function FileMessage({
  message: m,
  open = false,
  t,
}: {
  message: FileMessageData;
  open?: boolean;
  t: (key: DemoKey) => string;
}) {
  const inn = m.side === "in";
  const tint = inn ? C.purple : CHAT.sent;
  const lift = liftOf(open, inn);
  const kind = fileKind(m);
  // A tap saves the file. The media server is on another origin, where the
  // browser ignores `download` and only opens a tab, so the link is not followed.
  const tap = useTap(() => void downloadFile(m.src, m.name));
  const box = (
    <span
      className="flex items-center justify-center shrink-0"
      style={{
        width: 40,
        height: 42,
        ...corners(inn ? BUBBLE_RADIUS.iconBoxIn : BUBBLE_RADIUS.iconBoxOut),
        background: inn ? CHAT.incomingIconBox : CHAT.outgoingIconBox,
      }}
    >
      <FileIcon color={tint} />
    </span>
  );
  const column = (
    <span
      className="flex flex-col grow min-w-0"
      style={{
        marginInlineStart: inn ? 8 : 4,
        marginInlineEnd: inn ? 4 : 8,
        marginTop: textTop(21, 13) - 4,
      }}
    >
      <Txt
        size={13}
        weight="medium"
        className="overflow-hidden whitespace-nowrap"
        style={{ textOverflow: "ellipsis", ...SPACED }}
      >
        {m.name}
      </Txt>
      <span
        className="flex items-start"
        style={{ marginTop: textTop(39, 11) - (textTop(21, 13) + lineBox(13)) }}
      >
        <Txt size={11} color={C.inkSoft} className="grow whitespace-nowrap" style={SPACED}>
          {/* The chat backend sends no size (A-8: the size is left out). */}
          {[m.bytes === undefined ? null : fileSize(m.bytes), kind, m.forwarded ? t("Forwarded") : null].filter(Boolean).join(" · ")}
        </Txt>
        <Txt size={9} ml={10} mt={textTop(40, 9) - textTop(39, 11)} className="whitespace-nowrap">
          {!inn && <Mark status={m.status} />}
          {m.time}
        </Txt>
      </span>
    </span>
  );
  return (
    <motion.a
      href={m.src}
      download={m.name}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${t("Download")}: ${m.name}`}
      data-pw={`demo-chat-file-${m.side}`}
      animate={lift.animate}
      transition={lift.transition}
      className="flex items-start shrink min-w-0 select-none cursor-pointer active:opacity-70"
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        width: 260,
        height: 50,
        padding: inn ? "4px 9px 0 4px" : "4px 4px 0 9px",
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        background: CHAT.callCard,
        WebkitTouchCallout: "none",
      }}
      {...tap}
      onClick={(e) => {
        e.preventDefault();
        tap.onClick(e);
      }}
    >
      {inn ? box : column}
      {inn ? column : box}
    </motion.a>
  );
}

/** The map's window in a location message. */
const MAP_W = 300;
const MAP_H = 160;

/** Metres one map px covers at the message's zoom, at this latitude. */
const metresPerPx = (lat: number) =>
  (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** 16;

/**
 * A location message: a 300 x 160 window of the map, centred on the point,
 * with the pin in the sender's colour standing on it (and, when the device
 * said how close the fix is, a soft ring of that size round it); under the
 * map the card's grey strip with "Location" 13 Medium, the point's numbers
 * 11 Regular, the time (and my ticks) and "Open in Maps". The bubble's
 * corners and a 1 px line in the sender's colour round all of it. A tap
 * opens the point in the phone's maps app.
 */
export function LocationMessage({
  message: m,
  open = false,
  t,
}: {
  message: LocationMessageData;
  open?: boolean;
  t: (key: DemoKey) => string;
}) {
  const inn = m.side === "in";
  const tint = inn ? C.purple : CHAT.sent;
  const lift = liftOf(open, inn);
  const tiles = tilesFor(m.lat, m.lng, MAP_W, MAP_H);
  const ring =
    m.accuracy && m.accuracy > 15
      ? Math.min(70, m.accuracy / metresPerPx(m.lat))
      : 0;
  const tap = useTap(() => {
    window.open(mapsUrl(m.lat, m.lng), "_blank", "noopener,noreferrer");
  });
  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      data-pw={`demo-chat-location-${m.side}`}
      role="link"
      aria-label={`${t("Open in Maps")}: ${coordsLabel(m.lat, m.lng)}`}
      className="relative flex flex-col shrink min-w-0 overflow-hidden select-none cursor-pointer"
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        width: MAP_W,
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        background: CHAT.callCard,
        WebkitTouchCallout: "none",
      }}
      {...tap}
    >
      <span
        className="relative block w-full overflow-hidden"
        style={{ height: MAP_H, background: "#EAE6E0" }}
      >
        {tiles.map((tile) => (
          <img
            key={`${tile.x}-${tile.y}`}
            src={tileUrl(tile)}
            alt=""
            draggable={false}
            loading="lazy"
            className="absolute pointer-events-none"
            style={{ left: tile.left, top: tile.top, width: 256, height: 256 }}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ))}
        {ring > 0 && (
          <span
            aria-hidden="true"
            className="absolute pointer-events-none"
            style={{
              insetInlineStart: "50%",
              top: "50%",
              width: ring * 2,
              height: ring * 2,
              marginInlineStart: -ring,
              marginTop: -ring,
              borderRadius: "50%",
              background: `${tint}22`,
              border: `1px solid ${tint}66`,
            }}
          />
        )}
        {/* The pin's tip stands on the point. */}
        <span
          className="absolute pointer-events-none"
          style={{ insetInlineStart: "50%", top: "50%", marginInlineStart: -17, marginTop: -34 }}
        >
          <PinIcon size={34} color={tint} />
        </span>
      </span>
      <span
        className="flex items-start w-full"
        style={{ padding: `${textTop(21, 13) - 4}px 12px 8px 12px` }}
      >
        <span className="flex flex-col grow min-w-0">
          <Txt size={13} weight="medium" style={SPACED}>
            {t("Location")}
          </Txt>
          <Txt size={11} color={C.inkSoft} className="whitespace-nowrap" style={SPACED}>
            {coordsLabel(m.lat, m.lng)}
          </Txt>
        </span>
        <span className="flex flex-col items-end shrink-0" style={{ marginInlineStart: 10 }}>
          <Txt size={9} className="whitespace-nowrap">
            {!inn && <Mark status={m.status} />}
            {m.time}
          </Txt>
          <span className="flex items-center" style={{ marginTop: 3 }}>
            <OpenIcon color={tint} />
            <Txt size={11} weight="medium" color={tint} ml={3} className="whitespace-nowrap">
              {t("Open in Maps")}
            </Txt>
          </span>
        </span>
      </span>
      <Edge color={tint} radius={inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out} />
    </motion.div>
  );
}

/**
 * A shared product (the real chat only; D-36b, no XD board). The location
 * card's frame: the product's picture 300 x 200 over its name, the word
 * "Product" and "View Product" in the sender's colour. A tap opens the
 * product page, as the old product message did.
 */
export function ProductCard({
  message: m,
  open = false,
  locale,
  t,
}: {
  message: ProductMessageData;
  t: (key: DemoKey) => string;
  open?: boolean;
  /** The page's locale segment ("sy-en"), for the product page's path. */
  locale: string;
}) {
  const inn = m.side === "in";
  const tint = inn ? C.purple : CHAT.sent;
  const lift = liftOf(open, inn);
  const href = m.slug ? `/${locale}/products/${encodeURIComponent(m.slug)}` : null;
  const tap = useTap(() => {
    if (href) window.location.assign(href);
  });
  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      data-pw={`demo-chat-product-${m.side}`}
      role="link"
      aria-label={`${translateFunction("View Product")}: ${m.name}`}
      className="relative flex flex-col shrink min-w-0 overflow-hidden select-none cursor-pointer"
      style={{
        ...lift.style,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
        width: MAP_W,
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        background: CHAT.callCard,
        WebkitTouchCallout: "none",
      }}
      {...tap}
    >
      <span className="relative block w-full overflow-hidden" style={{ height: 200, background: C.field }}>
        {m.image && (
          <img
            src={m.image}
            alt=""
            draggable={false}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
        )}
        {m.forwarded && <ForwardedPill t={t} />}
      </span>
      <span className="flex items-start w-full" style={{ padding: `${textTop(21, 13) - 4}px 12px 8px 12px` }}>
        <span className="flex flex-col grow min-w-0">
          <Txt size={13} weight="medium" className="overflow-hidden whitespace-nowrap" style={{ ...SPACED, textOverflow: "ellipsis" }}>
            {m.name}
          </Txt>
          <Txt size={11} color={C.inkSoft} style={SPACED}>
            {translateFunction("Product")}
          </Txt>
        </span>
        <span className="flex flex-col items-end shrink-0" style={{ marginInlineStart: 10 }}>
          <Txt size={9} className="whitespace-nowrap">
            {!inn && <Mark status={m.status} />}
            {m.time}
          </Txt>
          {href && (
            <span className="flex items-center" style={{ marginTop: 3 }}>
              <OpenIcon color={tint} />
              <Txt size={11} weight="medium" color={tint} ml={3} className="whitespace-nowrap">
                {translateFunction("View Product")}
              </Txt>
            </span>
          )}
        </span>
      </span>
      <Edge color={tint} radius={inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out} />
    </motion.div>
  );
}

/**
 * Over a message I send while its file still goes up (D-36b, no XD board):
 * a dark round button with a turning ring, and an X that stops the upload
 * and takes the message away (components/Chat/uploadCancel.ts). The chat
 * backend reports no progress, so the ring only turns. Nothing shows once
 * the upload ended.
 */
export function UploadCancel({ id }: { id: string }) {
  const running = useUploadRunning(id);
  if (!running) return null;
  return (
    <button
      type="button"
      data-pw={`demo-chat-upload-cancel-${id}`}
      aria-label={translateFunction("Cancel")}
      onClick={(e) => {
        e.stopPropagation();
        cancelUpload(id);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-10 flex items-center justify-center cursor-pointer active:opacity-60"
      style={{ top: "50%", insetInlineStart: "50%", width: 44, height: 44, marginInlineStart: -22, marginTop: -22, borderRadius: 22, background: "rgba(0,0,0,0.45)" }}
    >
      <motion.span
        aria-hidden="true"
        className="absolute"
        style={{ inset: 3, borderRadius: "50%", border: "2px solid rgba(255,255,255,0.3)", borderTopColor: C.white }}
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
      />
      <span aria-hidden="true" className="absolute" style={{ width: 16, height: 2, borderRadius: 1, background: C.white, transform: "rotate(45deg)" }} />
      <span aria-hidden="true" className="absolute" style={{ width: 16, height: 2, borderRadius: 1, background: C.white, transform: "rotate(-45deg)" }} />
    </button>
  );
}

/**
 * The place of a deleted message (the real chat only; D-36b, no XD board):
 * a pale bubble with the bubble's corners and "this message was deleted" in
 * grey italics, and its time.
 */
export function DeletedBubble({ side, time }: { side: Side; time: string }) {
  const inn = side === "in";
  return (
    <span
      data-pw={`demo-chat-deleted-${side}`}
      className="flex items-end shrink min-w-0"
      style={{
        padding: "7px 12px 8px 12px",
        ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
        background: C.field,
        marginInlineStart: inn ? 3 : undefined,
        marginInlineEnd: inn ? undefined : 3,
      }}
    >
      <Txt size={13} color={C.grey} style={{ ...SPACED, fontStyle: "italic" }}>
        {translateFunction("this message was deleted")}
      </Txt>
      <Txt size={9} color={C.grey} ml={8} className="whitespace-nowrap">
        {time}
      </Txt>
    </span>
  );
}

/** The pause mark: two round bars in the play mark's 30 x 30 box (the file draws only the play mark). */
function PauseMark({ color }: { color: string }) {
  return (
    <svg width={30} height={30} viewBox="0 0 30 30" aria-hidden="true">
      <rect x={6} y={4} width={7} height={22} rx={3.5} fill={color} />
      <rect x={17} y={4} width={7} height={22} rx={3.5} fill={color} />
    </svg>
  );
}

/**
 * A voice message (`– 44`, y 1015 and 1130). The mark 16 x 16 and the words
 * "Voice Message" 13 Regular on one line; 18 px under it the play mark 30 x 30
 * and five 51.72 x 30 waves (the first in the sender's colour, the rest
 * `#C3C3C3`); the playhead, a 0.5 px line 23 tall, 15.5 down, with the
 * length "01:20" in a 38 x 19 pill (0.4 px line, radius 15) under it; and the
 * time 9 Regular at the waves' right end, 36 down.
 *
 * The play mark plays the message's sound (`src`; `/demo` gives a sample) from
 * its start, for as many seconds as the message is long: the waves take the sender's colour up to
 * the playhead, which moves with the sound, and the pill counts the time
 * played. While it plays, the play mark is a pause mark. A tap or a drag on
 * the waves moves the playhead, so any part can be heard. At rest it is as
 * the file draws it: the first wave coloured, the playhead at 48.5 (in) or
 * 52.2 (out). A second message starting stops the first.
 */
export function VoiceMessage({
  side,
  src,
  seconds: given,
  time,
  status,
  open = false,
  forwarded = false,
  t,
}: {
  side: Side;
  /** Where the sound is. */
  src?: string;
  /** How long it is; 0 when the chat backend did not say, and the sound's own length is read. */
  seconds: number;
  time: string;
  status?: Status;
  open?: boolean;
  forwarded?: boolean;
  t: (key: DemoKey) => string;
}) {
  const inn = side === "in";
  const [read, setRead] = useState(0);
  const total = given > 0 ? given : read;
  const tint = inn ? C.purple : CHAT.sent;
  const label = inn ? C.purple : "#8C01E5";
  const restHead = inn ? 48.5 : 52.2;
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  /** Where the finger holds the playhead, in px from the waves' left edge. */
  const [drag, setDrag] = useState<number | null>(null);

  // The sound's own length, when the message came with none. A recording the
  // browser made has no length in its head (`Infinity`) until it is read to
  // its end, so the playhead goes there once and comes back.
  useEffect(() => {
    const a = audio.current;
    if (!a || given > 0) return;
    const known = () => {
      if (!Number.isFinite(a.duration) || a.duration <= 0) return;
      a.removeEventListener("durationchange", known);
      if (a.currentTime > 0 && a.paused) a.currentTime = 0;
      setRead(a.duration);
    };
    const onMeta = () => {
      if (a.duration !== Infinity) return known();
      a.addEventListener("durationchange", known);
      a.currentTime = 1e101;
    };
    a.addEventListener("loadedmetadata", onMeta);
    if (a.readyState >= 1) onMeta();
    return () => {
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("durationchange", known);
    };
  }, [given]);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    // While it plays, the frame loop below keeps the time.
    const onTime = () => {
      if (a.paused && total > 0) setSeconds(Math.min(total, a.currentTime));
    };
    // The audio says when it stops, also when another message stops it.
    const onStop = () => {
      setPlaying(false);
      setSeconds(Math.min(total, a.currentTime));
      if (playingNow === a) playingNow = null;
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("pause", onStop);
    a.addEventListener("ended", onStop);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("pause", onStop);
      a.removeEventListener("ended", onStop);
      a.pause();
      if (playingNow === a) playingNow = null;
    };
  }, [total]);

  // The playhead and the coloured waves move by transform, from these two
  // values: a transform can stand between pixels, so they glide (80 s over
  // 258 px is only ~3 px a second, and `left` / `width` round to whole
  // pixels, so they stepped). Moving them renders nothing in React.
  const headX = useMotionValue(restHead);
  const fillX = useMotionValue(51.72);
  const fillOuter = useTransform(fillX, (f) => f - WAVES_W);
  const fillInner = useTransform(fillX, (f) => WAVES_W - f);
  const pillX = useTransform(headX, (h) => Math.max(0, h - 19.5));
  const dragging = drag !== null;

  // While it plays (and no finger holds the playhead), read the time every
  // frame and move the playhead; React renders only when the second changes.
  // The dummy sound is longer than most messages: the message ends at its
  // own length.
  useEffect(() => {
    const a = audio.current;
    if (!playing || dragging || !a) return;
    let frame = 0;
    const tick = () => {
      if (total > 0 && a.currentTime >= total) {
        a.pause();
        return;
      }
      const x = total > 0 ? Math.min(WAVES_W, (a.currentTime / total) * WAVES_W) : 0;
      headX.set(x);
      fillX.set(x);
      setSeconds((s) =>
        Math.floor(s) === Math.floor(a.currentTime) ? s : a.currentTime,
      );
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, dragging, headX, fillX, total]);

  /** Runs `fn` once the sound's length is known, loading it first if needed. */
  const whenReady = (fn: () => void) => {
    const a = audio.current;
    if (!a) return;
    if (a.readyState >= 1) return fn();
    a.addEventListener("loadedmetadata", fn, { once: true });
    if (a.networkState !== a.NETWORK_LOADING) a.load();
  };

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) {
      a.pause();
      return;
    }
    if (playingNow && playingNow !== a) playingNow.pause();
    playingNow = a;
    setPlaying(true);
    whenReady(() => {
      // A finished message starts over; a paused or moved one goes on from
      // its playhead (the start, on the first play).
      if (a.ended || (total > 0 && a.currentTime >= total - 0.05)) a.currentTime = 0;
      setStarted(true);
      void a.play().catch(() => setPlaying(false));
    });
  };

  /** The finger's place on the waves, in px from their left edge. */
  const xOf = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * WAVES_W;
    return Math.min(WAVES_W, Math.max(0, x));
  };
  const seek = (x: number) => {
    if (!(total > 0)) return;
    setStarted(true);
    setSeconds((x / WAVES_W) * total);
    whenReady(() => {
      const a = audio.current;
      if (!a) return;
      a.currentTime = (x / WAVES_W) * total;
      setSeconds(a.currentTime);
    });
  };
  const scrub = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      // The waves take the finger: the row under them must not start a
      // swipe or a long press.
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(xOf(e));
      // Start loading now, so the sound is ready when the finger lifts.
      whenReady(() => {});
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (drag !== null) setDrag(xOf(e));
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (drag === null) return;
      seek(xOf(e));
      setDrag(null);
    },
    // The page took the finger to scroll: leave the sound where it was.
    onPointerCancel: () => setDrag(null),
  };

  // Where the sound stands, in px from the waves' left edge.
  const head =
    drag ??
    (started && total > 0 ? Math.min(WAVES_W, (seconds / total) * WAVES_W) : restHead);
  // At rest the whole first wave is coloured, as the file draws it.
  const coloured = started || drag !== null ? head : 51.72;
  // Out of the frame loop (at rest, paused, a finger on it), the playhead
  // stands where the state says.
  useEffect(() => {
    if (playing && !dragging) return;
    headX.set(head);
    fillX.set(coloured);
  }, [playing, dragging, head, coloured, headX, fillX]);
  const shown =
    drag !== null
      ? clock((drag / WAVES_W) * total)
      : started
        ? clock(seconds)
        : clock(total);
  const title = forwarded ? `${t("voice message")} · ${t("Forwarded")}` : t("voice message");
  const waves = (name: XdIconName) =>
    [0, 1, 2, 3, 4].map((i) => <XdIcon key={i} name={name} />);
  const lift = liftOf(open, inn);

  return (
    <motion.div
      animate={lift.animate}
      transition={lift.transition}
      className="flex flex-col w-full"
      style={lift.style}
    >
      <div
        data-pw={`demo-chat-voice-${side}`}
        className={`flex items-start w-full shrink-0 ${inn ? "" : "justify-end"}`}
      >
        {inn ? (
          <>
            <Dot color={C.purple} ml={5} />
            <XdIcon name="voiceMarkPurple" style={{ marginInlineStart: 3 }} />
            <Txt size={13} color={label} ml={4} style={SPACED}>
              {title}
            </Txt>
          </>
        ) : (
          <>
            <Txt size={13} color={label} style={SPACED}>
              {title}
            </Txt>
            <XdIcon name="voiceMarkMagenta" style={{ marginInlineStart: 4 }} />
            <Dot color={CHAT.sentDot} ml={3} mr={5} />
          </>
        )}
      </div>
      {/* The play mark and the waves run left to right on every page: time
          goes that way on a player, and the playhead is placed from the left. */}
      <div
        dir="ltr"
        className={`flex items-start w-full shrink-0 ${inn ? "" : "justify-end"}`}
        style={{ marginTop: 18, height: 57 }}
      >
        <audio ref={audio} src={src || undefined} preload={given > 0 ? "none" : "metadata"} />
        <button
          type="button"
          data-pw={`demo-chat-voice-play-${side}`}
          data-playing={playing}
          aria-label={playing ? t("Pause") : t("Play")}
          onClick={toggle}
          onPointerDown={(e) => e.stopPropagation()}
          className="relative flex shrink-0 cursor-pointer active:opacity-60"
          style={{ marginInlineStart: inn ? 12 : undefined, width: 30, height: 30 }}
        >
          {/* The marks swap with a quick turn and grow. */}
          <AnimatePresence initial={false}>
            <motion.span
              key={playing ? "pause" : "play"}
              className="absolute inset-0 flex"
              initial={{ opacity: 0, scale: 0.5, rotate: -90 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.5, rotate: 90 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              {playing ? (
                <PauseMark color={tint} />
              ) : (
                <XdIcon name={inn ? "playPurple" : "playMagenta"} />
              )}
            </motion.span>
          </AnimatePresence>
        </button>
        <div
          {...scrub}
          data-pw={`demo-chat-voice-waves-${side}`}
          data-head={head.toFixed(1)}
          role="slider"
          aria-label={t("voice message")}
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round((head / WAVES_W) * total)}
          aria-valuetext={shown}
          className="relative flex items-start shrink-0 select-none cursor-pointer"
          style={{
            marginInlineStart: 12,
            marginInlineEnd: inn ? undefined : 12,
            width: WAVES_W,
            height: 57,
            // A sideways drag moves the playhead; an up-down one still scrolls the chat.
            touchAction: "pan-y",
          }}
        >
          {waves("waveGrey")}
          {/* The played part: the coloured waves, cut at the playhead. The
              window slides left by what is not played yet, and the waves in
              it slide back right by the same, so they stay in place. The
              window reaches over the play mark, so it takes no clicks. */}
          <motion.span
            aria-hidden="true"
            className="absolute left-0 top-0 overflow-hidden pointer-events-none"
            style={{ x: fillOuter, width: WAVES_W, height: 30 }}
          >
            <motion.span
              className="flex items-start"
              style={{ x: fillInner }}
            >
              {waves(inn ? "wavePurple" : "waveMagenta")}
            </motion.span>
          </motion.span>
          <motion.span
            aria-hidden="true"
            className="absolute left-0"
            style={{
              x: headX,
              top: 15.5,
              width: 0.5,
              height: 23,
              background: tint,
            }}
          />
          {/* The pill follows the playhead, but never runs out over the
              play mark; it grows a little while the finger holds it. */}
          <motion.span
            className="absolute left-0 flex flex-col"
            animate={{ scale: drag !== null ? 1.15 : 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            style={{
              x: pillX,
              top: 38,
              width: 38,
              height: 19,
              borderRadius: 15,
              background: drag !== null ? C.white : undefined,
            }}
          >
            <Txt
              center
              size={9}
              weight="medium"
              color={tint}
              mt={textTop(13, 9)}
            >
              {shown}
            </Txt>
            {/* The file says radius 15 on a 19 px pill: round ends, 9.5. An
                SVG rect would make 15 x 9.5 elliptical corners of it. */}
            <Stroke color={tint} width={0.4} radius={9.5} />
          </motion.span>
          <span
            className="absolute right-0 flex items-start pointer-events-none"
            style={{ top: 36 }}
          >
            {inn && (
              <XdIcon name="replyMarkPurple" style={{ marginInlineEnd: 4 }} />
            )}
            <Txt size={9}>
              {!inn && <Mark status={status} />}
              {time}
            </Txt>
          </span>
        </div>
      </div>
    </motion.div>
  );
}

const CARD_TONE = {
  missed: {
    icon: "callMissed" as XdIconName,
    title: "Missed Voice Call !" as DemoKey,
    videoTitle: "Missed Video Call !" as DemoKey,
    card: CHAT.missedCard,
    box: CHAT.missedIconBox,
    ink: CHAT.red,
    sub: CHAT.red,
  },
  incoming: {
    icon: "callIncoming" as XdIconName,
    title: "Incoming Voice Call !" as DemoKey,
    videoTitle: "Incoming Video Call !" as DemoKey,
    card: CHAT.callCard,
    box: CHAT.incomingIconBox,
    ink: C.ink,
    sub: C.inkSoft,
  },
  outgoing: {
    icon: "callOutgoing" as XdIconName,
    title: "Outgoing Voice Call !" as DemoKey,
    videoTitle: "Outgoing Video Call !" as DemoKey,
    card: CHAT.callCard,
    box: CHAT.outgoingIconBox,
    ink: C.ink,
    sub: C.ink,
  },
};

/** What a call card says, for a quote or the clipboard. The file words a voice call; a video call says so. */
export const callWords = (m: CallMessage, t: (key: DemoKey) => string) =>
  t(m.video ? CARD_TONE[m.tone].videoTitle : CARD_TONE[m.tone].title);

/**
 * A call card (`– 44`, y 1277 .. 1549): 50 tall with the bubble's corners,
 * a 40 x 42 box 4 px in (corners 2 / 30 / 2 / 30) with the 18 px phone in
 * its middle, the title 13 Medium 4 px after the box on baseline 21, the
 * second line 11 Regular centred under the title on baseline 39, and the
 * time 9 Regular after the title's end on baseline 40, 9 px from the card's
 * far edge. A card I sent is the mirror image, with "||" before its time.
 */
export function CallCard({
  message: m,
  t,
}: {
  message: CallMessage;
  t: (key: DemoKey) => string;
}) {
  const inn = m.side === "in";
  const look = CARD_TONE[m.tone];
  const sub =
    m.sub === "callBack"
      ? t("Tap To Call Back")
      : m.sub === "minutes"
        ? t("{n} Min").replace("{n}", m.minutes ?? "")
        : t("No Answer");
  const time = m.rings
    ? `${m.time} | ${t("{n} Ring").replace("{n}", m.rings)}`
    : m.time;
  const timeText = (
    <>
      {!inn && <Mark />}
      {time}
    </>
  );
  // "12:56 | 3 Ring" has the file's 0.012 em spacing.
  const timeStyle = m.rings ? SPACED : undefined;
  const box = (
    <span
      className="flex items-center justify-center shrink-0"
      style={{
        width: 40,
        height: 42,
        ...corners(inn ? BUBBLE_RADIUS.iconBoxIn : BUBBLE_RADIUS.iconBoxOut),
        background: look.box,
      }}
    >
      <XdIcon name={look.icon} size={18} />
    </span>
  );
  const column = (
    <div
      className="flex flex-col grow min-w-0"
      style={{
        marginInlineStart: inn ? 4 : undefined,
        marginInlineEnd: inn ? undefined : 4,
        marginTop: textTop(21, 13) - 4,
      }}
    >
      <span className="flex items-start">
        {!inn && (
          <Txt size={9} className="invisible" style={timeStyle}>
            {timeText}
          </Txt>
        )}
        <Txt
          size={13}
          weight="medium"
          color={look.ink}
          ml={inn ? 0 : 4}
          style={SPACED}
        >
          {callWords(m, t)}
        </Txt>
        {inn && (
          <Txt size={9} className="invisible" style={timeStyle}>
            {timeText}
          </Txt>
        )}
      </span>
      <span
        className="flex items-start"
        style={{ marginTop: textTop(39, 11) - (textTop(21, 13) + lineBox(13)) }}
      >
        {!inn && (
          <Txt
            size={9}
            color={look.ink}
            mt={textTop(40, 9) - textTop(39, 11)}
            style={timeStyle}
          >
            {timeText}
          </Txt>
        )}
        <Txt
          size={11}
          color={look.sub}
          className="grow text-center"
          ml={inn ? 0 : 4}
          style={SPACED}
        >
          {sub}
        </Txt>
        {inn && (
          <Txt
            size={9}
            color={look.ink}
            mt={textTop(40, 9) - textTop(39, 11)}
            style={timeStyle}
          >
            {timeText}
          </Txt>
        )}
      </span>
    </div>
  );
  return (
    <div
      data-pw={`demo-chat-call-${m.tone}`}
      className={`flex items-start w-full shrink-0 ${inn ? "" : "justify-end"}`}
    >
      {inn && <Dot color={C.purple} ml={5} />}
      <div
        className="flex items-start shrink-0 whitespace-nowrap"
        style={{
          marginInlineStart: inn ? 3 : undefined,
          marginInlineEnd: inn ? undefined : 3,
          width: m.width,
          maxWidth: "calc(100% - 20px)",
          height: 50,
          padding: inn ? "4px 9px 0 4px" : "4px 4px 0 9px",
          ...corners(inn ? BUBBLE_RADIUS.in : BUBBLE_RADIUS.out),
          background: look.card,
        }}
      >
        {inn ? box : column}
        {inn ? column : box}
      </div>
      {!inn && <Dot color={CHAT.sentDot} mr={5} />}
    </div>
  );
}

/** The note under a missed call: 205 x 32 from x 60, the card's pale red, no time. */
export function Note({ text }: { text: string }) {
  return (
    <div className="flex items-start w-full shrink-0">
      <div
        data-pw="demo-chat-note"
        className="shrink-0"
        style={{
          marginInlineStart: 60,
          padding: "8px 12px 8px 12px",
          ...corners(BUBBLE_RADIUS.in),
          background: CHAT.missedCard,
        }}
      >
        <Txt size={13}>{text}</Txt>
      </div>
    </div>
  );
}

/** The "YESTERDAY" pill: 74 x 22 at (168, 633), 10 px left of the screen's centre. */
export function DayPill({ label }: { label: string }) {
  return (
    <div
      data-pw="demo-chat-day"
      className="flex flex-col shrink-0 self-center"
      style={{
        marginInlineStart: -20,
        minWidth: 74,
        height: 22,
        padding: "0 10px",
        borderRadius: 15,
        background: CHAT.callCard,
      }}
    >
      <Txt
        center
        size={11}
        mt={textTop(15, 11)}
        style={{ letterSpacing: "0.01em" }}
      >
        {label}
      </Txt>
    </div>
  );
}

/**
 * A quoted message above a reply (`– 44`, y 1631): a 297 x 43 purple bubble
 * from x 121 whose inside, from 3 px in, is `#EFEBFF`; the quoted words 13
 * Regular `#8D8D8D` at 9 px in; the reply mark and the time at the right.
 * The purple dot sits at x 114, before it. A tap on the bubble (`onOpen`)
 * goes to the quoted message, as WhatsApp does.
 */
export function Quote({
  text,
  time,
  onOpen,
}: {
  text: string;
  time: string;
  onOpen?: () => void;
}) {
  return (
    <div
      data-pw="demo-chat-quote"
      className="flex items-start w-full shrink-0 justify-end"
    >
      <Dot color={C.purple} />
      <div
        role={onOpen ? "button" : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={
          onOpen
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen();
                }
              }
            : undefined
        }
        className={`shrink-0 ${onOpen ? "cursor-pointer active:opacity-70" : ""}`}
        style={{
          marginInlineStart: 3,
          marginInlineEnd: 12,
          width: fill(121, 12),
          height: 43,
          paddingInlineStart: 3,
          ...corners(BUBBLE_RADIUS.in),
          background: C.purple,
        }}
      >
        <div
          className="flex flex-col w-full h-full overflow-hidden"
          style={{ ...corners(BUBBLE_RADIUS.in), background: CHAT.quote }}
        >
          <Txt
            size={13}
            color={C.grey}
            ml={9}
            mt={textTop(21, 13)}
            className="overflow-hidden"
            style={{ marginInlineEnd: 12, textOverflow: "ellipsis", ...SPACED }}
          >
            {text}
          </Txt>
          <span
            className="flex items-start self-end"
            style={{ marginInlineEnd: 12 }}
          >
            <XdIcon
              name="replyQuoteMark"
              style={{ marginTop: 1, marginInlineEnd: 2 }}
            />
            <Txt size={9} color={C.grey}>
              {time}
            </Txt>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The widest pill of one tag, in px: about 20 of a shopper's own 30 characters at 9 Medium. */
const FLAG_MAX_W = 140;

/**
 * The flags over a message: each category as a pill in the category's colour
 * (white 9 Medium words), and its reminder as a grey pill with the menu's
 * bell mark and the time. A 16 px line on the message's side, 3 px over it;
 * nothing when the message carries neither.
 *
 * The real chat's message can carry several tags (item 5.8): the pills go
 * side by side and onto a second line when the row is full, and a long tag
 * of the shopper's own words is cut with "…" at FLAG_MAX_W.
 */
export function FlagsLine({
  side,
  categories = [],
  reminder,
}: {
  side: Side;
  /** The message's tags, with the names as the pills print them. */
  categories?: readonly Category[];
  /** The reminder's time as the flag prints it. */
  reminder?: string;
}) {
  if (categories.length === 0 && !reminder) return null;
  const inn = side === "in";
  return (
    <span
      data-pw="demo-chat-flags"
      className={`flex flex-wrap items-center shrink-0 min-w-0 max-w-full ${inn ? "" : "justify-end"}`}
      style={{ minHeight: 16, marginBottom: 3, marginInlineStart: inn ? 12 : undefined, marginInlineEnd: inn ? undefined : 12, gap: 4 }}
    >
      {categories.map((category) => (
        <span
          key={category.id}
          data-pw="demo-chat-flag-category"
          className="flex items-center min-w-0"
          style={{ height: 16, maxWidth: FLAG_MAX_W, padding: "0 7px", borderRadius: 8, background: category.color }}
        >
          <span className="flex flex-col min-w-0">
            <Txt size={9} weight="medium" color={C.white} className="overflow-hidden" style={{ textOverflow: "ellipsis" }}>
              {category.name}
            </Txt>
          </span>
        </span>
      ))}
      {reminder && (
        <span
          data-pw="demo-chat-flag-reminder"
          className="flex items-center"
          style={{ height: 16, padding: "0 7px 0 5px", borderRadius: 8, background: CHAT.callCard, gap: 3 }}
        >
          <XdIcon name="menuRemind" size={10} />
          <Txt size={9} weight="medium" className="whitespace-nowrap">
            {reminder}
          </Txt>
        </span>
      )}
    </span>
  );
}

/** The chip's emoji, in px, and how big the picked one is in the bar to start with. */
const CHIP_EMOJI = 16;

/**
 * The emoji the shopper put on a message, the way WhatsApp shows it: a small
 * white pill on the message's side, riding up over the bubble's bottom edge.
 *
 * When the emoji was just picked in the bar (see reactionFly.ts) it comes in
 * from there, as on WhatsApp on the iPhone: it starts as big as in the bar, at
 * the bar's emoji's place, and flies to its own place while the message settles
 * back, the pill fading in around it as it lands. Then the emoji plays its
 * animation once, as Telegram's reactions do. A chip that was there already
 * (the chat was opened with it, or its emoji came another way) only pops in.
 */
export function ReactionChip({ side, emoji, id }: { side: Side; emoji: string; id?: string }) {
  const inn = side === "in";
  const box = useRef<HTMLSpanElement>(null);
  // Read in the first draw (and read-only, see peekReactionFly).
  const [fly] = useState(() => (id ? peekReactionFly(id, emoji) : null));
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(fly ? fly.size / CHIP_EMOJI : 0);
  const pill = useMotionValue(fly ? 0 : 1);
  const [played, setPlayed] = useState(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!fly || !el) {
      const pop = animate(scale, 1, { type: "spring", stiffness: 520, damping: 18 });
      return () => pop.stop();
    }
    // Where the chip is on the screen, less what it is moved by now (React may
    // run this twice in development): the offset that puts it on the bar's emoji.
    const at = el.getBoundingClientRect();
    const dx = fly.x - (at.left + at.width / 2 - x.get());
    const dy = fly.y - (at.top + at.height / 2 - y.get());
    dropReactionFly();
    x.set(dx);
    y.set(dy);
    scale.set(fly.size / CHIP_EMOJI);
    pill.set(0);
    const fall = { type: "spring", stiffness: 340, damping: 30, mass: 0.8 } as const;
    const runs = [
      animate(x, 0, fall),
      animate(y, 0, fall),
      animate(scale, 1, { type: "spring", stiffness: 320, damping: 22, mass: 0.8 }),
      animate(pill, 1, { duration: 0.14, delay: 0.14, ease: "easeOut" }),
    ];
    const land = setTimeout(() => setPlayed(1), 220);
    return () => {
      runs.forEach((run) => run.stop());
      clearTimeout(land);
    };
  }, []);

  return (
    <motion.span
      ref={box}
      data-pw="demo-chat-reaction"
      className="relative z-10 flex items-center justify-center shrink-0 select-none"
      style={{
        height: 22,
        padding: "0 7px",
        marginTop: -9,
        marginInlineStart: inn ? 16 : undefined,
        marginInlineEnd: inn ? undefined : 16,
        x,
        y,
        scale,
      }}
    >
      <motion.span
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          borderRadius: 11,
          background: C.white,
          boxShadow: "0 1px 3px rgba(0,0,0,0.18), 0 0 0 0.5px rgba(0,0,0,0.05)",
          opacity: pill,
        }}
      />
      <span className="relative flex" aria-label={emoji}>
        <AnimatedEmoji emoji={emoji} size={CHIP_EMOJI} play={played} />
      </span>
    </motion.span>
  );
}
/**
 * The contact is typing: an incoming bubble with three white dots that rise
 * one after the other (the real chat's TypingIndicator, in the bubble's own
 * colours).
 */
export function TypingBubble() {
  return (
    <div
      data-pw="demo-chat-typing"
      className="flex items-start w-full shrink-0"
    >
      <Dot color={C.purple} ml={5} />
      <div
        className="flex items-center"
        style={{
          marginInlineStart: 3,
          height: 34,
          padding: "0 14px",
          gap: 4,
          ...corners(BUBBLE_RADIUS.in),
          background: C.purple,
        }}
      >
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="block"
            style={{ width: 6, height: 6, borderRadius: 3, background: C.white }}
            animate={{ y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
            transition={{
              duration: 0.9,
              repeat: Infinity,
              ease: "easeInOut",
              delay: i * 0.15,
            }}
          />
        ))}
      </div>
    </div>
  );
}
