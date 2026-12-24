"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import { AnimatePresence, animate, motion, useMotionValue, type MotionValue } from "framer-motion";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { downloadFile } from "components/Chat/downloadFile";
import { Skeleton } from "components/Server/Skeleton";
import AskSheet from "./AskSheet";
import MediaViewer, { type Viewed } from "../chat/MediaViewer";
import NewChatsSide from "../chat/NewChatsSide";
import PhotoPreview from "../chat/PhotoPreview";
import XdIcon from "../../DemoApp/XdIcon";
import { CHAT } from "../chat/chatTheme";
import {
  chatOnScreen,
  contactOf,
  gapAbove,
  isOpenable,
  labelChoices,
  labelOf,
  labelsOf,
  previewOf,
  reminderLabel,
  searchMessages,
  type ChatMessage,
  type Holdable,
} from "../chat/chatModel";
import ChatWaiting from "../chat/ChatWaiting";
import { translateFunction } from "utils/functions";
import ChatGate from "../chat/ChatGate";
import { mirrorFor, usePageDir } from "../rtl";
import PageEdge from "../chat/PageEdge";
import { XD_ICON_SIZE } from "../../DemoApp/xdIcons";
import CategorySheet from "../chat/CategorySheet";
import { InfoSheet } from "../chat/ExtraSheets";
import ReminderSheet from "../chat/ReminderSheet";
import ReactionSheet from "../chat/ReactionSheet";
import { ChevronDownIcon, ChevronUpIcon, CloseIcon } from "../chat/chatIcons";
import { useChat } from "../chat/chatContext";
import { useDemoNav } from "../screenNav";
import { useDemoCase } from "../demoCase";
import { C, SAFE_BOTTOM, SAFE_TOP, SF_ROUNDED, UNDER_BAR, WINDOW_COVER, sfTop, textBottom, textTop } from "../demo1Layout";
import { Icon, Layer, ScreenPage, Sheet, Stroke, Txt, useFollowTopTint } from "../ui";
import Composer, { type ComposerContext } from "../chat/Composer";
import ForwardSheet from "../chat/ForwardSheet";
import MessageMenu, {
  MENU_BLUR,
  MENU_DIM,
  MENU_DIM_TINT,
  MENU_FADE,
  MENU_GAP,
  MENU_H,
  menuHeight,
  REACTION_BAR_H,
  REACTION_GAP,
  ReactionWarmup,
  type MenuName,
} from "../chat/MessageMenu";
import MessageRow from "../chat/MessageRow";
import {
  Bubble,
  CallCard,
  DeletedBubble,
  ProductCard,
  UploadCancel,
  DayPill,
  Dot,
  FileMessage,
  FlagsLine,
  ReactionChip,
  LocationMessage,
  Note,
  PhotoMessage,
  Quote,
  SmallPhoto,
  TypingBubble,
  VideoMessage,
  VoiceMessage,
  callWords,
} from "../chat/messages";
import Toast, { useToast } from "../chat/Toast";
import { launchReaction } from "../chat/reactionFly";

/** How long the Category sheet waits for the chat backend's answer to a tag change, in ms, before its rows take taps again. */
const TAG_WAIT_MS = 4000;

/**
 * A conversation — XD `Home Page – 44` (430 x 2871; the page is `#FCFCFC`).
 *
 * Header 50 .. 100, white, shadow 0 0 3 (black at 10%): the purple chevron
 * (3 px line, 8 x 20 at 20, 65), the unread count "2" (SF Pro Rounded 18,
 * `#4A31E7`, x 40, baseline 81), the photo 38 x 38 radius 12 at (62, 56), the
 * name 16 Medium at x 112 on baseline 81, the video phone 26 x 26 at (323, 62)
 * and the call phone at (379, 62).
 *
 * Under it, at y 104, each side's 25 x 25 photo (radius 12) with a 6 px dot
 * 4 px from the screen's edge: purple on the contact's side, `#8D00E5` on mine.
 *
 * Then the messages, drawn from the chat state (demoChatModel.ts) by the
 * blocks in ../chat/messages.tsx. The state opens with the file's own
 * conversation, message for message and gap for gap; what the shopper sends
 * follows it, with the composer under the body (../chat/Composer.tsx) — the
 * file draws no composer, so that one is built from the boards' own parts.
 *
 * The gestures are WhatsApp's on the iPhone (../chat/MessageRow.tsx, from
 * the video of 2026-10-21): pull a message right to answer it; hold it to
 * lift it over the dimmed chat and pop its menu (../chat/MessageMenu.tsx).
 * Every message but a day pill has the menu — text, photo, voice, video,
 * file, location, call cards, the note. Its actions work on the state: reply, forward (a sheet
 * picks the chat), copy, delete, edit; Forward is dimmed on a call card or
 * a note, Edit on anything but my own text. Category and Remind me say
 * "Soon available". The body scrolls on its own under the head, opens at
 * its end, the newest message, and holds still while a menu is open; a
 * menu that would not fit moves its message instead of scrolling.
 */
/** While a menu is open, a finger dragged this far (px), or a wheel turned this far (px), closes it. */
const DRAG_CLOSE = 24;
const WHEEL_CLOSE = 60;
/** Only a text I sent can be edited. */
const canEditOf = (m: Holdable) => m.kind === "text" && m.side === "out";
/** How long the search waits after the last key before it asks the chat backend, in ms. */
const FIND_WAIT_MS = 300;
/** The messages in the order they were sent: their ids grow, and one still sending ("m…") is the newest. */
const byId = (a: string, b: string) => (Number(a) || Infinity) - (Number(b) || Infinity) || 0;
/** A call card or a note is not forwarded. */
const canForwardOf = (m: Holdable) => isOpenable(m);

/** Safari on the iPhone/iPad: the only browser that tints its top area from the page. */
const IOS =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/**
 * Fades the wash to `on`. Safari's top area takes the wash's grey on the
 * iPhone (MENU_DIM_TINT), as dark as the wash on every frame.
 */
function WashFade({
  dim,
  on,
  onGone,
}: {
  dim: MotionValue<number>;
  on: boolean;
  /** Runs once the wash has faded out. */
  onGone: () => void;
}) {
  useFollowTopTint(IOS ? MENU_DIM_TINT : undefined, dim);
  useEffect(() => {
    const fade = animate(dim, on ? 1 : 0, {
      duration: MENU_FADE,
      ease: "easeOut",
      onComplete: on ? undefined : onGone,
    });
    return () => fade.stop();
  }, [on, dim]);
  return null;
}

/**
 * The conversation, once its chat is there. A reload of one chat's URL
 * comes up before the chat is loaded: the page waits for that chat (see
 * chatOnScreen) and draws the conversation, and opens it, only then.
 */
export default function ConversationScreen() {
  const { state, gate } = useChat();
  const onScreen = chatOnScreen(state);
  const id = onScreen?.id;
  // Another chat (the side column, a forward) starts a fresh page. A new chat
  // (`ch-<user id>`) that gets its real id with its first message is still the
  // same page: it is the chat with the same person. Any other chat after a new
  // chat is a fresh page too, or the words typed in the new chat stay in the
  // field of the other one.
  const [shown, setShown] = useState({ id, page: 0 });
  if (id && id !== shown.id) {
    const sameTalk = !shown.id || shown.id === `ch-${onScreen?.contact}`;
    setShown({ id, page: sameTalk ? shown.page : shown.page + 1 });
  }
  if (gate) return <ChatGate kind={gate.kind} onOpen={gate.open} />;
  if (!id) return <ChatWaiting />;
  return <Conversation key={shown.page} />;
}

function Conversation() {
  const { navigate, back, locale } = useDemoNav();
  const { t } = useDemoCase();
  const dir = usePageDir();
  const {
    state,
    dispatch,
    sendText,
    sendPhoto,
    sendVoice,
    sendVideo,
    sendFile,
    sendLocation,
    forward,
    forwardToContact,
    typing,
    recording,
    notice,
    search,
    setSearch,
    paging,
    call,
    extras,
  } = useChat();
  // ConversationScreen draws this only when there is a chat.
  const chat = chatOnScreen(state)!;
  const contact = contactOf(state, chat);
  /** The real chat (the `/demo` preview starts no calls): it can delete for everyone. */
  const canDeleteForAllOf = (m: Holdable) => !!call && m.kind !== "note" && m.kind !== "call" && m.side === "out";
  /** The real chat: a held photo or video can be saved (a file saves on a tap). */
  /** The delivery worker's chat of an order: nothing goes out of it. */
  const forwardable = (m: Holdable) => canForwardOf(m) && !chat.orderChat;
  const canDownloadOf = (m: Holdable) => !!call && (m.kind === "photo" || m.kind === "video");
  const [menu, setMenu] = useState<string | null>(null);
  /** A picked photo, shown before it is sent (D-36b, no XD board). */
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const dropPhoto = () => {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
  };
  const sendPicked = (file: File) => {
    sendPhoto(chat.id, file, answering());
    dropPhoto();
  };
  /** The photo or video on the whole screen. */
  const [viewed, setViewed] = useState<Viewed | null>(null);
  /** The message the shopper is asked about before it goes. */
  const [deleting, setDeleting] = useState<{ id: string; forAll: boolean } | null>(null);

  // The message above the blur: it stays up until the blur has faded out.
  const [lifted, setLifted] = useState<string | null>(null);
  // How dark the wash is, 0 to 1. The wash over the page, the wash under
  // Safari's bar and Safari's top area all follow this one value, so they
  // fade as one piece (WashFade runs the fade). Each with a fade of its own,
  // the part under the bar and the top showed fully dark at once while the
  // page was still fading in.
  const dim = useMotionValue(0);
  // How far the held message is moved so it and its menu are on the screen.
  const [shift, setShift] = useState(0);
  const [context, setContext] = useState<ComposerContext | null>(null);
  /** A file sent while a reply is up answers that message, as a text does. */
  const answering = () => {
    if (context?.kind !== "reply") return undefined;
    setContext(null);
    return { id: context.id };
  };
  const [forwarding, setForwarding] = useState<string | null>(null);
  const [toast, showToast] = useToast();
  /** The message whose Category sheet is up, and the one whose Remind me sheet is up. */
  const [tagging, setTagging] = useState<Holdable | null>(null);
  /** The real chat: the tag whose change is on its way to the chat backend (the sheet's rows wait for it). */
  const [tagBusy, setTagBusy] = useState<string | null>(null);
  /** "Message info": the message that was pulled for its times; its id stays while the sheet goes down. */
  const [info, setInfo] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [reminding, setReminding] = useState<Holdable | null>(null);
  /** The message whose expanded reactions sheet is up (opened by "+" button). */
  const [reactingMore, setReactingMore] = useState<Holdable | null>(null);
  // The message search: the field in the head, the up / down bar at the
  // bottom. It opens on its own when the contact screen's Search sent us.
  const [searching, setSearching] = useState(search);
  const [query, setQuery] = useState("");
  /** The current match, once the shopper stepped to one; else the search picks it. */
  const [hit, setHit] = useState<string | null>(null);
  /** The matches in the chat's whole history, for the words they were asked for. */
  /** `failed`: the chat backend did not answer, so "no results" is not known. */
  const [found, setFound] = useState<{ query: string; ids: string[]; failed?: boolean } | null>(null);
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (search) {
      setSearching(true);
      setSearch(false);
    }
  }, [search]);
  const body = useRef<HTMLDivElement>(null);
  /** The message a tapped quote went to, lit up; `n` counts the taps so a second one lights it again. */
  const [flash, setFlash] = useState<{ id: string; n: number } | null>(null);
  /** The messages on the page when it opened: only later ones pop in. */
  const atStart = useRef<Set<string> | null>(null);
  if (atStart.current === null)
    atStart.current = new Set(chat?.messages.map((m) => m.id));

  // The chat is on the screen: its unread count clears, and a message that
  // comes in now is read at once.
  useEffect(() => {
    dispatch({ type: "open", chat: chat.id });
    return () => dispatch({ type: "leave" });
    // Once, for the chat the screen opened with.
  }, []);

  // Open at the newest message, before the first paint.
  useLayoutEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // A new message scrolls into view: always for one I sent, and for one that
  // came in when the end of the chat was already in view.
  const messages = chat?.messages ?? [];
  const lastId = messages[messages.length - 1]?.id;

  // The Category sheet reads the message as it is now, not as it was when its
  // menu opened: in the real chat a pick changes its tags and the sheet stays up.
  const tagged = tagging ? messages.find((m) => m.id === tagging.id) : undefined;
  const taggedLabels = tagged && tagged.kind !== "day" && tagged.kind !== "deleted" ? labelsOf(tagged) : [];
  const tagsKey = taggedLabels.map((x) => `${x.id}:${x.count}:${x.mine ? 1 : 0}`).join("|");
  // The chat backend answered (the message's tags changed), or it took too
  // long: the sheet's rows take taps again.
  useEffect(() => {
    setTagBusy(null);
  }, [tagsKey, tagging?.id]);
  useEffect(() => {
    if (tagBusy === null) return;
    const wait = setTimeout(() => setTagBusy(null), TAG_WAIT_MS);
    return () => clearTimeout(wait);
  }, [tagBusy]);
  /** The times "Message info" shows: read from the message now, so a "seen" that comes in shows at once. */
  const infoMessage = info.id ? messages.find((m) => m.id === info.id) : undefined;
  const infoTimes = infoMessage && infoMessage.kind !== "day" ? infoMessage.info : undefined;

  // Older messages (step 4) come in above the ones on the page. They do not
  // pop in as new ones do, and the messages on the screen stay where they
  // are: the scroll moves down by the height the new ones take.
  const firstKnown = messages.findIndex((m) => atStart.current?.has(m.id));
  const older = new Set(firstKnown > 0 ? messages.slice(0, firstKnown).map((m) => m.id) : []);
  const settled = (id: string) => !!atStart.current?.has(id) || older.has(id);
  const firstId = messages[0]?.id;
  const above = useRef({ firstId, lastId, height: 0 });
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    // This moves the scroll itself, so the browser must not move it too
    // (Chrome's scroll anchoring; Safari has none).
    el.style.overflowAnchor = "none";
    const was = above.current;
    if (was.firstId && firstId !== was.firstId && lastId === was.lastId)
      el.scrollTop += el.scrollHeight - was.height;
    above.current = { firstId, lastId, height: el.scrollHeight };
  });
  const typingNow = !!chat?.typingNow;
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const last = messages[messages.length - 1];
    const own = last && isOpenable(last) && last.side === "out";
    const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 240;
    if (own || nearEnd)
      requestAnimationFrame(() =>
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }),
      );
    // Only when the end of the chat changes.
  }, [lastId, typingNow]);

  // The chat holds still while a menu is open, as on the iPhone: the finger
  // and the wheel are stopped. Not by switching the body to
  // `overflow: hidden`: on the iPhone that takes the chat's scroll layer
  // down and builds it again, so the whole chat is drawn again on the frame
  // the menu opens and again when it closes, and the menu stuttered.
  // `passive: false`: a passive listener cannot stop the scroll.
  // A small push on the chat changes nothing, but a real scroll (a finger
  // dragged past DRAG_CLOSE px, or a wheel turned past WHEEL_CLOSE px in one
  // go) closes the menu, as on WhatsApp.
  useEffect(() => {
    const el = body.current;
    if (!el || !menu) return;
    const shut = () => {
      setMenu(null);
      setShift(0);
    };
    let startY = 0;
    let wheeled = 0;
    let wheelAt = 0;
    const down = (e: TouchEvent) => {
      startY = e.touches[0]?.clientY ?? 0;
    };
    const hold = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      if (e.type === "touchmove") {
        const y = (e as TouchEvent).touches[0]?.clientY ?? startY;
        if (Math.abs(y - startY) > DRAG_CLOSE) shut();
      } else {
        // The turns of one scroll add up; a pause of 250 ms starts afresh.
        const now = Date.now();
        wheeled = now - wheelAt > 250 ? 0 : wheeled;
        wheelAt = now;
        wheeled += Math.abs((e as WheelEvent).deltaY);
        if (wheeled > WHEEL_CLOSE) shut();
      }
    };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", hold, { passive: false });
    el.addEventListener("wheel", hold, { passive: false });
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", hold);
      el.removeEventListener("wheel", hold);
    };
  }, [menu]);

  /**
   * How far a message moves while its menu is open. A menu that would run
   * under the screen's end (or a message held while it is half above the
   * head) moves the message, as WhatsApp does: the chat itself stays where
   * it is. Worked out before the menu opens, from the row's box and the
   * menu's known height, so the menu opens in one render: measuring the
   * menu once it was on the page set the shift in a second render of the
   * whole chat, on the same frame, and the menu stuttered.
   */
  const shiftFor = (m: Holdable) => {
    const el = body.current;
    const row = el?.querySelector<HTMLElement>(`[data-pw="demo-chat-message-${m.id}"]`);
    if (!el || !row) return 0;
    const page = el.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    // The menu hangs MENU_GAP under the row (`top: 100%`).
    const menuBottom =
      box.bottom + MENU_GAP + menuHeight(canEditOf(m), forwardable(m), canDeleteForAllOf(m), canDownloadOf(m));
    let move = 0;
    if (menuBottom > page.bottom - 8) move = page.bottom - 8 - menuBottom;
    // The emoji bar over the message must stay in view too.
    const barTop = box.top - REACTION_GAP - REACTION_BAR_H;
    if (barTop + move < page.top + 8) move = page.top + 8 - barTop;
    return Math.round(move);
  };

  const close = () => {
    setMenu(null);
    setShift(0);
  };

  /**
   * A tap on a quote: the chat scrolls the quoted message to its middle, and
   * once the scroll stops the message lights up and fades, as on WhatsApp.
   * Only the chat's own body scrolls, never the page under it. Nothing
   * happens when the quoted message is gone.
   */
  // A message picked elsewhere (a reminder, the "Media & Files" sheet):
  // scroll to it once it is drawn, then forget it.
  const jumpTarget = extras?.jump ?? null;
  useEffect(() => {
    if (!jumpTarget || !messages.some((m) => m.id === jumpTarget)) return;
    jumpTo(jumpTarget);
    extras?.setJump(null);
  }, [jumpTarget, messages.length]);

  const jumpTo = (id: string) => {
    // Older than the loaded pages: the real chat loads up to it, then jumps.
    if (extras && !messages.some((m) => m.id === id)) {
      void extras.openMessage(chat.id, id);
      return;
    }
    const el = body.current;
    const row = el?.querySelector<HTMLElement>(`[data-pw="demo-chat-message-${id}"]`);
    if (!el || !row) return;
    const page = el.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    const middle = box.top - page.top + el.scrollTop - (el.clientHeight - box.height) / 2;
    const top = Math.max(0, Math.min(Math.round(middle), el.scrollHeight - el.clientHeight));
    const light = () => setFlash((f) => ({ id, n: (f?.n ?? 0) + 1 }));
    if (Math.abs(top - el.scrollTop) < 2) {
      light();
      return;
    }
    // The light waits for the scroll to stop: no scroll event for 120 ms.
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => {
        el.removeEventListener("scroll", settle);
        light();
      }, 120);
    };
    el.addEventListener("scroll", settle, { passive: true });
    settle();
    el.scrollTo({ top, behavior: "smooth" });
  };

  // The matches of the search, and the current one scrolled into the middle.
  // The real chat asks its backend too, which knows the whole history; the
  // loaded messages stay in, because the backend finds whole words only.
  const words = query.trim();
  const findAll = extras?.findInChat;
  useEffect(() => {
    if (!searching || !words || !findAll) return;
    let gone = false;
    const timer = setTimeout(() => {
      void findAll(chat.id, words).then((ids) => {
        if (!gone) setFound({ query: words, ids: ids ?? [], failed: ids === null });
      });
    }, FIND_WAIT_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [searching, words, chat.id]);
  /** The chat backend has not answered for these words yet. */
  const finding = searching && !!words && !!findAll && found?.query !== words;
  const loadedMatches = searching ? searchMessages(chat, query) : [];
  const farMatches = searching && words && found?.query === words ? found.ids : [];
  const matches = farMatches.length
    ? [...new Set([...loadedMatches, ...farMatches])].sort(byId)
    : loadedMatches;
  // The first match of the real chat is the newest, where the shopper is.
  const start = extras ? matches.length - 1 : 0;
  const at = hit !== null && matches.includes(hit) ? matches.indexOf(hit) : start;
  const current = matches[at] ?? null;
  useEffect(() => {
    if (!current) return;
    if (extras && !messages.some((m) => m.id === current)) {
      void extras.openMessage(chat.id, current);
      return;
    }
    body.current
      ?.querySelector(`[data-pw="demo-chat-message-${current}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current]);
  useEffect(() => {
    if (searching) searchField.current?.focus();
  }, [searching]);
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
    setHit(null);
  };
  /** The next match up (-1) or down (+1); a step past the end goes round. */
  const step = (by: 1 | -1) => {
    if (!matches.length) return;
    setHit(matches[(at + by + matches.length) % matches.length]);
  };

  /** What a message says when it is quoted or previewed. */
  const wordsOf = (m: Holdable) =>
    m.kind === "call"
      ? callWords(m, t)
      : m.kind === "note"
        ? m.text
        : m.kind === "product"
          ? m.name
          : previewOf(m, {
            photo: t("Photo"),
            voice: t("voice message"),
            video: t("Video"),
            file: t("File"),
            location: t("Location"),
          });

  const act = (name: MenuName, m: Holdable) => {
    close();
    switch (name) {
      case "Reply":
        setContext({
          kind: "reply",
          id: m.id,
          name: m.kind !== "note" && m.side === "out" ? t("You") : contact.name,
          text: wordsOf(m),
        });
        return;
      case "Forward":
        if (isOpenable(m)) setForwarding(m.id);
        return;
      case "copy":
        // A product's copy is its link, so it opens where it is pasted.
        void navigator.clipboard
          ?.writeText(
            m.kind === "product" && m.slug
              ? `${window.location.origin}/${locale}/products/${encodeURIComponent(m.slug)}`
              : wordsOf(m),
          )
          .catch(() => {});
        showToast(t("Copied"));
        return;
      case "Delete":
        setDeleting({ id: m.id, forAll: false });
        return;
      case "Delete for everyone":
        setDeleting({ id: m.id, forAll: true });
        return;
      case "Edit":
        if (m.kind === "text" && m.side === "out")
          setContext({ kind: "edit", id: m.id, text: m.text });
        return;
      case "Category":
        setTagging(m);
        return;
      case "Remind me":
        setReminding(m);
        return;
      case "Download":
        if (m.kind === "photo" || m.kind === "video") void downloadFile(m.src);
        return;
      default:
        showToast(t("Soon available"));
    }
  };

  const send = (text: string) => {
    if (context?.kind === "edit") {
      dispatch({ type: "editMessage", chat: chat.id, id: context.id, text });
    } else {
      const replyTo =
        context?.kind === "reply" ? { id: context.id, text: context.text } : undefined;
      sendText(chat.id, text, replyTo);
    }
    setContext(null);
  };

  // The unread count of the other chats; the file's sample "2" until the state has one.
  const others = state.chats
    .filter((c) => c.id !== chat?.id)
    .reduce((n, c) => n + c.unread, 0);

  /** What the contact does now, or when they were last here (the real chat only). */
  const busyNow = extras && (chat.typingNow || chat.doing);
  const presence = !extras
    ? null
    : chat.doing
      ? translateFunction(chat.doing === "recording" ? "Recording..." : "Sending file...")
      : chat.typingNow
        ? t("Typing…")
        : chat.presence === "online"
          ? t("Online")
          : chat.presence
            ? t("Last seen {time}").replace("{time}", chat.presence.seen)
            : null;

  /**
   * The head while the search is up: the purple chevron closes it, and the
   * list's search field (38 tall, radius 12, `#F8F8F8`, the glass) takes the
   * rest, with a close mark in it once there are words.
   */
  const searchHeader = (
    <header
      data-pw="demo-chat-search-head"
      className="relative w-full flex items-start"
      style={{ height: 50, background: C.white, boxShadow: "0 0 3px rgba(0,0,0,0.1)" }}
    >
      <button
        type="button"
        data-pw="demo-chat-search-close"
        aria-label={t("Close")}
        onClick={closeSearch}
        className="flex shrink-0 cursor-pointer active:opacity-60"
        style={{ marginInlineStart: 18.5, marginTop: 13.5 }}
      >
        <XdIcon name="chatBackPurple" style={mirrorFor(dir)} />
      </button>
      <div
        className="flex items-start grow min-w-0"
        style={{
          marginInlineStart: 40 - (18.5 + 8),
          marginInlineEnd: 12,
          marginTop: 6,
          height: 38,
          borderRadius: 12,
          background: C.field,
        }}
      >
        <Icon name="searchGlass" ml={9.5} mt={9.5} />
        <input
          ref={searchField}
          data-pw="demo-chat-search-input"
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              step(e.shiftKey ? -1 : 1);
            }
            if (e.key === "Escape") closeSearch();
          }}
          placeholder={t("Search messages")}
          aria-label={t("Search messages")}
          className="block bg-transparent outline-none font-normal placeholder:text-[#8D8D8D]"
          style={{
            marginInlineStart: 40 - (9.5 + XD_ICON_SIZE.searchGlass.w),
            marginTop: 7,
            flex: "1 1 0",
            minWidth: 0,
            height: 24,
            fontSize: 14,
            color: C.ink,
            padding: 0,
            border: 0,
          }}
        />
        {query && (
          <button
            type="button"
            data-pw="demo-chat-search-clear"
            aria-label={t("Close")}
            onClick={() => {
              setQuery("");
              setHit(null);
              searchField.current?.focus();
            }}
            className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60"
            style={{ width: 38, height: 38 }}
          >
            <CloseIcon color={C.grey} />
          </button>
        )}
      </div>
    </header>
  );

  const chatHeader = (
    <header
      className="relative w-full flex items-start"
      style={{
        height: 50,
        background: C.white,
        boxShadow: menu ? "none" : "0 0 3px rgba(0,0,0,0.1)",
      }}
    >
      {/* The full-screen backdrop in `bottom` covers the header too. */}
      <button
        type="button"
        data-pw="demo-back"
        aria-label={t("Back")}
        onClick={back}
        className="flex shrink-0 cursor-pointer active:opacity-60"
        style={{ marginInlineStart: 18.5, marginTop: 13.5 }}
      >
        <XdIcon name="chatBackPurple" style={mirrorFor(dir)} />
      </button>
      {/* "2" from x 40 to the photo at 62; SF Pro Rounded 18 on baseline 81. */}
      <span
        data-pw="demo-chat-unread-count"
        className="block shrink-0"
        style={{
          marginInlineStart: 40 - (18.5 + 11),
          marginTop: sfTop(81 - 50, 18, 22),
          width: 62 - 40,
          fontFamily: SF_ROUNDED,
          fontSize: 18,
          lineHeight: "22px",
          color: C.purple,
        }}
      >
        {others > 0 ? String(others) : state.counts.unread}
      </span>
      <button
        type="button"
        data-pw="demo-chat-open-contact"
        // The delivery worker has no contact page.
        disabled={chat.orderChat}
        onClick={() => navigate("chat/contact")}
        className="flex items-start grow shrink min-w-0 enabled:cursor-pointer enabled:active:opacity-60 text-start"
      >
        <span
          className="relative flex flex-col shrink-0 overflow-hidden"
          style={{
            marginTop: 6,
            width: 38,
            height: 38,
            borderRadius: 12,
            background: contact.photo ? undefined : C.field,
          }}
        >
          {contact.photo ? (
            <img
              src={contact.photo}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <Txt center size={12} weight="medium" mt={textTop(24, 12)}>
              {contact.initials}
            </Txt>
          )}
          <Stroke color={C.white} width={1} radius={12} />
        </span>
        <span className="flex flex-col min-w-0" style={{ marginInlineStart: 12, marginInlineEnd: 8 }}>
          {/* The board's baseline; with a line under it (no XD board) the name goes up to make room. */}
          <Txt
            size={16}
            weight="medium"
            mt={textTop((presence ? 73 : 81) - 50, 16)}
            className="overflow-hidden whitespace-nowrap"
            style={{ textOverflow: "ellipsis" }}
          >
            {contact.name}
          </Txt>
          {presence && (
            <Txt
              data-pw="demo-chat-presence"
              size={11}
              color={chat.presence === "online" || busyNow ? C.blue : C.grey}
              mt={textTop(88 - 50, 11) - textBottom(73 - 50, 16)}
              className="overflow-hidden whitespace-nowrap"
              style={{ textOverflow: "ellipsis" }}
            >
              {presence}
            </Txt>
          )}
        </span>
      </button>
      {!chat.orderChat && (
        <button
          type="button"
          data-pw="demo-chat-video-call"
          aria-label={t("Video")}
          onClick={() => (call ? call(chat.id, true) : navigate("chat/call"))}
          className="flex shrink-0 ms-auto cursor-pointer active:opacity-60"
          style={{ marginTop: 12 }}
        >
          <XdIcon name="chatHeaderVideo" />
        </button>
      )}
      <button
        type="button"
        data-pw="demo-chat-voice-call"
        aria-label={t("Call")}
        onClick={() => (call ? call(chat.id, false) : navigate("chat/call"))}
        className="flex shrink-0 cursor-pointer active:opacity-60"
        style={{ marginInlineStart: 379 - 349, marginInlineEnd: 430 - 405, marginTop: 12 }}
      >
        <XdIcon name="chatHeaderCall" />
      </button>
    </header>
  );

  const header = searching ? searchHeader : chatHeader;

  /** The menu of a message, when it is this message's. */
  const menuOf = (m: Holdable) => (
    <AnimatePresence>
      {menu === m.id && (
        <MessageMenu
          key="menu"
          side={m.kind === "note" ? "in" : m.side}
          canEdit={canEditOf(m)}
          canForward={forwardable(m)}
          canDeleteForAll={canDeleteForAllOf(m)}
          canDownload={canDownloadOf(m)}
          reaction={m.reaction}
          onPick={(name) => act(name, m)}
          onReact={(emoji, from) => {
            // A new emoji flies from the bar to its chip on the message.
            if (m.reaction !== emoji) launchReaction({ id: m.id, emoji, ...from });
            close();
            dispatch({ type: "react", chat: chat.id, id: m.id, emoji });
          }}
          onMore={() => {
            close();
            setReactingMore(m);
          }}
          t={t}
        />
      )}
    </AnimatePresence>
  );

  const open = (m: Holdable) => {
    setShift(shiftFor(m));
    setMenu(m.id);
    setLifted(m.id);
  };

  /** The row every message but a day pill sits in: it holds the gestures and the menu. */
  const rowProps = (m: Holdable, gap: number) => ({
    id: m.id,
    side: m.kind === "note" ? ("in" as const) : m.side,
    gap,
    lifted: lifted === m.id,
    held: menu === m.id,
    shift: menu === m.id ? shift : 0,
    layoutKey: messages,
    faded: searching && query.trim() !== "" && !matches.includes(m.id),
    marked: current === m.id,
    flash: flash?.id === m.id ? flash.n : 0,
    fresh: !settled(m.id),
    onReply: () => act("Reply", m),
    // A message I sent, in the real chat: pulled the other way, it shows its times (item 5.12).
    onInfo: m.info ? () => setInfo({ open: true, id: m.id }) : undefined,
    onHold: () => open(m),
    menu: menuOf(m),
  });

  /**
   * The flags over a message (its categories, its reminder), when it has any:
   * the block goes into a column with the flags line over it, on its side.
   * A message with none keeps the row as it was.
   */
  const withFlags = (m: Holdable, wide: boolean, node: React.ReactNode) => {
    // Every tag on the message, mine and the other person's. A design label
    // and a tag the old chat suggested are translated; own words show as written.
    const categories = labelsOf(m).map((tag) => {
      const label = labelOf(tag.id, state.categories);
      return { id: label.id, color: label.color, name: label.known ? t(label.name as DemoKey) : label.name };
    });
    const reminder = m.reminderAt !== undefined ? reminderLabel(m.reminderAt, locale) : undefined;
    if (categories.length === 0 && !reminder && !m.reaction) return node;
    const inn = m.kind === "note" || m.side === "in";
    return (
      <div className={`flex flex-col min-w-0 max-w-full ${wide ? "w-full" : ""} ${inn ? "items-start" : "items-end"}`}>
        <FlagsLine
          side={inn ? "in" : "out"}
          categories={categories}
          reminder={reminder}
        />
        {wide ? node : <div className="flex items-start min-w-0 max-w-full">{node}</div>}
        {m.reaction && <ReactionChip id={m.id} side={inn ? "in" : "out"} emoji={m.reaction} />}
      </div>
    );
  };

  /** The quoted message's time, for the quote above a reply. */
  const timeOf = (id: string, fallback: string) =>
    messages.find((m) => m.id === id)?.time ?? fallback;

  const draw = (m: ChatMessage, i: number) => {
    const gap = gapAbove(messages, i);
    if (m.kind === "day")
      return (
        <motion.div
          key={m.id}
          layout="position"
          layoutDependency={messages}
          className="flex w-full shrink-0 justify-center"
          style={{ marginTop: gap }}
          initial={settled(m.id) ? false : { opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <DayPill label={m.label ? t(m.label) : m.date} />
        </motion.div>
      );
    if (m.kind === "note")
      return (
        <MessageRow key={m.id} {...rowProps(m, gap)} wide>
          {withFlags(m, true, <Note text={m.text} />)}
        </MessageRow>
      );
    if (m.kind === "call")
      return (
        <MessageRow key={m.id} {...rowProps(m, gap)} wide>
          {withFlags(m, true, <CallCard message={m} t={t} />)}
        </MessageRow>
      );
    // A deleted message (the real chat only): a placeholder with no menu (D-36b).
    if (m.kind === "deleted")
      return (
        <motion.div
          key={m.id}
          data-pw={`demo-chat-message-${m.id}`}
          layout="position"
          layoutDependency={messages}
          className={`flex w-full shrink-0 ${m.side === "in" ? "justify-start" : "justify-end"}`}
          style={{ marginTop: gap, paddingInline: 4 }}
          initial={settled(m.id) ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <DeletedBubble side={m.side} time={m.time} />
        </motion.div>
      );
    const inn = m.side === "in";
    const isOpen = menu === m.id;
    /** The block between the dots: a bubble, a picture, a player or a card. */
    const block = () => {
      switch (m.kind) {
        case "text":
          return (
            <Bubble
              side={m.side}
              text={m.text}
              time={m.time}
              status={m.status}
              replied={m.repliedTo}
              edited={m.edited}
              forwarded={m.forwarded}
              open={isOpen}
              t={t}
            />
          );
        case "photo":
          return (
            <PhotoMessage
              side={m.side}
              src={m.src}
              time={m.time}
              status={m.status}
              open={isOpen}
              forwarded={m.forwarded}
              stamp={!!extras}
              onView={() => setViewed({ kind: "photo", src: m.src })}
              t={t}
            />
          );
        case "video":
          return (
            <VideoMessage
              side={m.side}
              src={m.src}
              seconds={m.seconds}
              time={m.time}
              status={m.status}
              open={isOpen}
              forwarded={m.forwarded}
              stamp={!!extras}
              onView={() => setViewed({ kind: "video", src: m.src })}
              t={t}
            />
          );
        case "file":
          return <FileMessage message={m} open={isOpen} t={t} />;
        case "location":
          return <LocationMessage message={m} open={isOpen} t={t} />;
        case "product":
          return <ProductCard message={m} open={isOpen} locale={locale} t={t} />;
        default:
          return null;
      }
    };
    const row = (
      <MessageRow
        key={m.id}
        {...rowProps(m, m.replyTo ? 0 : gap)}
        wide={m.kind === "voice"}
      >
        {m.kind === "voice"
          ? withFlags(
              m,
              true,
              <span className="relative flex w-full">
                <VoiceMessage
                  side={m.side}
                  src={m.src}
                  seconds={m.seconds}
                  time={m.time}
                  status={m.status}
                  open={isOpen}
                  forwarded={m.forwarded}
                  t={t}
                />
                {!inn && <UploadCancel id={m.id} />}
              </span>,
            )
          : withFlags(
              m,
              false,
              <>
                {inn && <Dot color={C.purple} ml={5} />}
                {inn ? (
                  block()
                ) : (
                  // A file still going up: the spinning ring with its cancel (D-36b).
                  <span className="relative flex shrink min-w-0">
                    {block()}
                    <UploadCancel id={m.id} />
                  </span>
                )}
                {!inn && <Dot color={CHAT.sentDot} mr={5} />}
              </>,
            )}
      </MessageRow>
    );
    // The quote above a reply is its own row, so the list's presence
    // animation sees one motion block per entry.
    if (m.replyTo)
      return [
        <motion.div
          key={`${m.id}-quote`}
          layout="position"
          layoutDependency={messages}
          className="w-full shrink-0"
          style={{ marginTop: gap }}
          initial={settled(m.id) ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
        >
          <Quote
            text={m.replyTo.text}
            time={timeOf(m.replyTo.id, m.time)}
            onOpen={() => jumpTo(m.replyTo!.id)}
          />
        </motion.div>,
        row,
      ];
    return row;
  };

  /** The search's bar in the composer's place: up, down and "n of m". */
  const searchBar = (
    <div
      data-pw="demo-chat-search-bar"
      className="flex items-center w-full shrink-0"
      style={{
        height: 54,
        padding: "0 12px",
        paddingBottom: SAFE_BOTTOM,
        background: C.white,
        boxShadow: "0 0 3px rgba(0,0,0,0.1)",
      }}
    >
      <button
        type="button"
        data-pw="demo-chat-search-up"
        aria-label={t("Previous")}
        onClick={() => step(-1)}
        disabled={!matches.length}
        className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60 disabled:opacity-30"
        style={{ width: 38, height: 38 }}
      >
        <ChevronUpIcon color={C.purple} />
      </button>
      <button
        type="button"
        data-pw="demo-chat-search-down"
        aria-label={t("Next")}
        onClick={() => step(1)}
        disabled={!matches.length}
        className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60 disabled:opacity-30"
        style={{ width: 38, height: 38 }}
      >
        <ChevronDownIcon color={C.purple} />
      </button>
      <Txt
        size={13}
        weight="medium"
        color={matches.length ? C.ink : C.grey}
        className="ms-auto"
        data-pw="demo-chat-search-count"
      >
        {!words ? (
          ""
        ) : matches.length ? (
          t("{n} of {m}")
            .replace("{n}", String(at + 1))
            .replace("{m}", String(matches.length))
        ) : finding ? (
          <span className="block" data-pw="demo-chat-search-loading">
            <Skeleton width={56} height={12} borderRadius={6} />
          </span>
        ) : found?.query === words && found.failed ? (
          // The search of the whole history failed: only the loaded messages were looked at.
          <span data-pw="demo-chat-search-failed">{t("Something went wrong")}</span>
        ) : (
          t("No results")
        )}
      </Txt>
    </div>
  );

  const bottom = (
    <>
      {lifted && (
        <motion.div
          data-pw="demo-chat-menu-backdrop"
          className="absolute inset-0 z-10"
          style={{
            opacity: dim,
            background: MENU_DIM,
            backdropFilter: `blur(${MENU_BLUR}px)`,
            WebkitBackdropFilter: `blur(${MENU_BLUR}px)`,
          }}
          onClick={close}
        />
      )}
      {/* The same wash under Safari's bottom bar, past the screen's end (a
          sheet in the wallet does the same: see UNDER_BAR). Kept mounted while
          the menu fades, then it goes with the row's lift. */}
      {lifted && (
        <Layer
          z={1}
          testId="demo-chat-menu-backdrop-bar"
          className="pointer-events-none"
        >
          {/* The message goes back under the wash once the wash is gone. */}
          <WashFade dim={dim} on={!!menu} onGone={() => setLifted(null)} />
          <motion.div
            aria-hidden="true"
            style={{
              opacity: dim,
              position: "absolute",
              top: "100%",
              left: WINDOW_COVER.left,
              width: WINDOW_COVER.width,
              height: UNDER_BAR,
              pointerEvents: "none",
              background: MENU_DIM,
              backdropFilter: `blur(${MENU_BLUR}px)`,
              WebkitBackdropFilter: `blur(${MENU_BLUR}px)`,
            }}
          />
        </Layer>
      )}
      <div className="relative shrink-0 w-full">
        {/* Above the composer, whatever its height is. */}
        <Toast text={notice ?? toast} bottom="calc(100% + 12px)" />
        {searching ? searchBar : chat.blockedEitherWay ? (
          // One of us blocked the other: no one can send (D-36a). The XD
          // file has no such state; the composer's white strip says so.
          <div
            data-pw="demo-chat-blocked"
            className="flex items-center justify-center w-full"
            style={{ minHeight: 60, paddingBottom: SAFE_BOTTOM, paddingInline: 20, background: C.white, boxShadow: "0 0 3px rgba(0,0,0,0.1)" }}
          >
            <Txt center size={13} color={C.grey}>
              {translateFunction("You cannot send messages or calls to this user")}
            </Txt>
          </div>
        ) : (
        <Composer
          context={context}
          onCancelContext={() => setContext(null)}
          onSend={send}
          onSendPhoto={(file) => setPhoto({ file, url: URL.createObjectURL(file) })}
          onSendVoice={(audio, seconds) => sendVoice(chat.id, audio, seconds, answering())}
          onSendVideo={(file, seconds) => sendVideo(chat.id, file, seconds, answering())}
          onSendFile={(file) => sendFile(chat.id, file, answering())}
          onSendLocation={(point) => sendLocation(chat.id, point)}
          onTyping={() => typing(chat.id)}
          onRecording={(on) => recording?.(chat.id, on)}
          onToast={showToast}
          t={t}
        />
        )}
      </div>
    </>
  );

  return (
    <ScreenPage
      testId="demo-conversation"
      bg={C.page}
      header={header}
      scrollBody
      bodyRef={body}
      bottom={bottom}
    >
      <div data-pw="demo-conversation-body" data-chat-id={chat.id} className="relative flex flex-col w-full">
        <ReactionWarmup />
        {/* Older messages, near the top of the chat (the real chat only). */}
        {paging?.moreOlder(chat.id) && (
          <PageEdge
            onReach={() => paging.loadOlder(chat.id)}
            count={messages.length}
            root={body}
            testId="demo-chat-older"
          />
        )}
        <div
          className="flex items-start w-full shrink-0"
          style={{ marginTop: 4 }}
        >
          <Dot color={C.purple} ml={4} mt={10} />
          <SmallPhoto src={contact.photo} initials={contact.initials} ml={2} line={1} />
          <SmallPhoto src={state.me.photo} initials={state.me.initials} ml="auto" line={0.5} />
          <Dot color={CHAT.sent} ml={2} mr={4} mt={10} />
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {messages.flatMap(draw)}
          {typingNow && (
            <motion.div
              key="typing"
              layout="position"
              layoutDependency={messages}
              className="w-full shrink-0"
              style={{ marginTop: 12, transformOrigin: "left bottom" }}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.15 } }}
            >
              <TypingBubble />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Room for the last message's menu under its bubble. */}
        <div className="shrink-0" style={{ height: MENU_GAP + MENU_H + 8 }} />
      </div>

      {/* The picked photo before it goes: Cancel or Send. */}
      <Sheet open={photo !== null} onClose={dropPhoto} y={140} fit testId="demo-chat-photo-preview">
        {photo && (
          <PhotoPreview file={photo.file} url={photo.url} onCancel={dropPhoto} onSend={sendPicked} t={t} />
        )}
      </Sheet>
      <ForwardSheet
        open={forwarding !== null}
        chats={state.chats}
        contacts={state.contacts}
        more={paging?.moreChats}
        onMore={paging?.loadMoreChats}
        onPickContact={
          forwardToContact &&
          ((contact) => {
            const id = forwarding;
            setForwarding(null);
            if (id) forwardToContact(chat.id, id, contact);
          })
        }
        onPick={(to) => {
          if (forwarding) forward(chat.id, forwarding, to);
          setForwarding(null);
          showToast(t("Forwarded"));
        }}
        onClose={() => setForwarding(null)}
        t={t}
      />
      <CategorySheet
        open={tagging !== null}
        labels={labelChoices(state.categories, messages)}
        tags={taggedLabels}
        busy={tagBusy}
        onPick={(category) => {
          if (!tagging) return;
          dispatch({ type: "category", chat: chat.id, id: tagging.id, category });
          // `/demo` carries one label, and "None" ends the visit: the sheet goes
          // down. In the real chat it stays up for the next tag (item 5.8).
          if (!extras || category === null) setTagging(null);
          else setTagBusy(category);
        }}
        onAdd={
          extras &&
          ((tag) => {
            // A tag I already have stays: a toggle would take it off.
            if (!tagging || taggedLabels.some((x) => x.id === tag && x.mine)) return;
            dispatch({ type: "category", chat: chat.id, id: tagging.id, category: tag, add: true });
            setTagBusy(tag);
          })
        }
        onClose={() => setTagging(null)}
        t={t}
      />
      <InfoSheet
        open={info.open}
        times={infoTimes}
        onClose={() => setInfo((now) => ({ ...now, open: false }))}
      />
      <ReminderSheet
        open={reminding !== null}
        current={reminding?.reminderAt}
        locale={locale}
        onPick={(at) => {
          if (reminding) dispatch({ type: "remind", chat: chat.id, id: reminding.id, at });
          setReminding(null);
          if (at !== null) showToast(t("Reminder"));
        }}
        onClose={() => setReminding(null)}
        t={t}
      />
      <AskSheet
        open={deleting !== null}
        title={t("Do you want to delete this message?")}
        text={t(deleting?.forAll ? "It goes away for everyone in this chat." : "It goes away for you only.")}
        main={{
          label: t(deleting?.forAll ? "Delete for everyone" : "Delete"),
          onPress: () => {
            if (deleting)
              dispatch({ type: "deleteMessage", chat: chat.id, id: deleting.id, ...(deleting.forAll ? { forAll: true } : {}) });
            setDeleting(null);
            showToast(t("Deleted"));
          },
          testId: "demo-chat-delete-confirm",
        }}
        other={{ label: t("Cancel"), onPress: () => setDeleting(null), testId: "demo-chat-delete-cancel" }}
        onClose={() => setDeleting(null)}
        testId="demo-chat-delete-ask"
      />
      <MediaViewer item={viewed} onClose={() => setViewed(null)} t={t} />
      {extras && (
        <NewChatsSide
          chats={state.chats.filter((c) => c.id !== chat.id && !c.archived && c.unread > 0)}
          contacts={state.contacts}
          onOpen={(id) => dispatch({ type: "open", chat: id })}
        />
      )}
      <ReactionSheet
        open={reactingMore !== null}
        currentReaction={reactingMore?.reaction}
        onPick={(emoji, from) => {
          if (reactingMore) {
            if (reactingMore.reaction !== emoji) {
              launchReaction({ id: reactingMore.id, emoji, ...from });
            }
            dispatch({ type: "react", chat: chat.id, id: reactingMore.id, emoji });
          }
          setReactingMore(null);
        }}
        onClose={() => setReactingMore(null)}
        t={t}
      />
    </ScreenPage>
  );
}
