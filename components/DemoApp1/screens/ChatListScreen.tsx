"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { TRAVEL } from "../barMotion";
import XdIcon from "../../DemoApp/XdIcon";
import { XD_ICON_SIZE, type XdIconName } from "../../DemoApp/xdIcons";
import { CHAT } from "../chat/chatTheme";
import {
  archivedChats,
  contactOf,
  freeContacts,
  matchesPerson,
  orderedChats,
  searchableText,
  type CallKind,
  type CallRow,
  type ChatThread,
  type Contact,
  type InviteContact,
} from "../chat/chatModel";
import ArchivedSheet from "../chat/ArchivedSheet";
import ChatGate from "../chat/ChatGate";
import { usePageDir } from "../rtl";
import { RemindersSheet } from "../chat/ExtraSheets";
import { translateFunction } from "utils/functions";
import { useChat } from "../chat/chatContext";
import PageEdge from "../chat/PageEdge";
import { useDemoNav } from "../screenNav";
import { useDemoCase } from "../demoCase";
import {
  BAND,
  C,
  COLUMN_W,
  EDGE_ANCHOR,
  SAFE_BOTTOM,
  TAB_BAR_TOP,
  fill,
  lineBox,
  paraTop,
  textTop,
} from "../demo1Layout";
import { Icon, ScreenPage, Stroke, Txt } from "../ui";
import { PlusIcon } from "../chat/chatIcons";
import { Skeleton } from "components/Server/Skeleton";
import AskSheet from "./AskSheet";
import { PickRow } from "../chat/PickSheet";
import { shareInvite } from "../chat/chatInvite";
import InviteSheet from "../chat/InviteSheet";
import NewChatSheet, { ContactFace } from "../chat/NewChatSheet";
import Toast, { useToast } from "../chat/Toast";
import { useHorizontalSwipe } from "../chat/useHorizontalSwipe";

/**
 * Chat — XD `Home Page – 41` (the Chats tab), `– 42` (a row swiped left and
 * one swiped right) and `– 43` (the Calls tab).
 *
 * Head 50 .. 150, white, sticky:
 *   - the search field, as on the search screen: 406 x 38 at (12, 56), radius
 *     12, `#F8F8F8`, the glass at (21.5, 65.5), the placeholder at x 52 on
 *     baseline 80, 14 Regular `#8D8D8D`. The strip has the file's shadow
 *     (0 0 3, black at 10%); the white strip under it covers that shadow.
 *   - the Chats | Calls strip, 100 .. 150: the envelope (25 x 25 at 129, 113)
 *     and the phone (265, 113) with their counts 4.26 px after them on
 *     baseline 125, 12 Medium. The block is 172.5 wide and centred. Only the
 *     open tab shows its word, right-aligned 7 px (Chats) or 6 px (Calls)
 *     before its icon, on baseline 135.
 *
 * Chats: rows 430 x 100 from y 152, 2 px apart, white with a 0.3 `#D3D3D3`
 * line; the open chat's row has a 0.5 `#4A31E7` line and a 4 px purple bar
 * at its left edge. The photo is 66 x 76 at (12, 12 in the row), radius 15 (a
 * purple 1 px line on that row); the name 14 Medium at x 90 on baseline 26;
 * the time 11 Medium `#8D8D8D` ending 13 px before the right edge on baseline
 * 23; the preview 12 Regular, 17 px lines, 295 wide from x 90, first baseline
 * 46, two lines at most. Each row then draws one more thing — see ChatRowFace.
 *
 * A row swiped left shows Mute, Delete and Archive (71 x 100 each, 2 px
 * apart, flush right: the row moves 219); swiped right it shows Unread and
 * Pin at x 2 and 75 (the row moves 148). The cell's icon is 25 x 25 at 20
 * from the top; its word 12 Regular on baseline 77, centred. One row is open
 * at a time: swiping another closes it, and while one is open the list holds
 * still and a tap anywhere closes it. The cells act on the chat state
 * (demoChatModel.ts): a pinned chat moves to the top with the pin mark, an
 * archived or deleted one leaves the list, Unread toggles the count, Mute
 * marks the row.
 *
 * Calls: rows 430 x 90 `#FCFCFC` from y 152, the photo 66 x 66, the name 16
 * Medium on baseline 36 (30 on the row that has a second line), and the
 * call's state under it — see CallRowFace. A call the shopper deleted keeps its
 * row, with nothing about the call on it — see DeletedCallRow.
 */
export default function ChatListScreen() {
  const { gate } = useChat();
  if (gate) return <ChatGate kind={gate.kind} onOpen={gate.open} />;
  return <ChatList />;
}

function ChatList() {
  const { navigate, locale } = useDemoNav();

  const { t } = useDemoCase();
  const { state, dispatch, newChat, addContact, notice, paging, extras } = useChat();
  /** The reminders sheet is up (the real chat only). */
  const [showReminders, setShowReminders] = useState(false);
  const reminders = extras?.reminders ?? [];
  const [tab, setTab] = useState<"chats" | "calls">("chats");
  const [query, setQuery] = useState("");
  /** The "New chat" sheet is up. */
  const [starting, setStarting] = useState(false);
  /** Who the invite sheet is up for, on a computer. */
  const [inviting, setInviting] = useState<InviteContact | null>(null);
  /** The "Archived" sheet is up. */
  const [showArchived, setShowArchived] = useState(false);
  /** What the shopper is asked about before it goes: a chat, or a call of the log. */
  const [deleting, setDeleting] = useState<{ chat: string; call?: string } | null>(null);
  const archived = archivedChats(state.chats);
  /** The row whose action cells show, if any. */
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [toast, showToast] = useToast();

  /** A row is being dragged, and when the last drag ended: the click a mouse fires after a drag is not a tap. */
  const drag = useRef({ on: false, endedAt: 0 });

  // A tap anywhere closes an open row, and so does a scroll of the list: the
  // list is not held still, an up-down finger scrolls it as always.
  useEffect(() => {
    if (!openRow) return;
    const close = () => {
      if (drag.current.on || Date.now() - drag.current.endedAt < 300) return;
      setOpenRow(null);
    };
    const scrolled = () => setOpenRow(null);
    document.addEventListener("click", close);
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      document.removeEventListener("click", close);
      window.removeEventListener("scroll", scrolled);
    };
  }, [openRow]);

  const needle = query.trim().toLowerCase();
  // The field finds a chat by the contact's name, by what the row shows, or
  // by the words of any message in it.
  // In a search the archived chats come too.
  const rows = (needle ? [...orderedChats(state.chats), ...archived] : orderedChats(state.chats)).filter(
    (chat) =>
      matchesPerson(contactOf(state, chat), needle) ||
      (chat.preview ?? "").toLowerCase().includes(needle) ||
      chat.messages.some((m) => searchableText(m).toLowerCase().includes(needle)),
  );

  // Then the people with no chat yet, and the phone-book people to invite.
  const people = needle ? freeContacts(state.contacts, state.chats).filter((c) => matchesPerson(c, needle)) : [];
  const strangers = needle ? (extras?.invites ?? []).filter((c) => matchesPerson(c, needle)) : [];

  /** Opens the chat with a contact — the one there is, or a new one — and goes to it. */
  const startChat = (contact: string) => {
    setStarting(false);
    newChat(contact);
    navigate("chat/conversation");
  };

  /** Opens the phone's own share, or the invite sheet where there is none. */
  const invite = (contact: InviteContact) => {
    void shareInvite(contact).then((shared) => {
      if (shared) return;
      setStarting(false);
      setInviting(contact);
    });
  };

  const act = (chat: ChatThread, label: DemoKey) => {
    switch (label) {
      case "Pin":
        dispatch({ type: "pin", chat: chat.id });
        return;
      case "Unread":
        dispatch({ type: "unread", chat: chat.id });
        return;
      case "Mute":
        dispatch({ type: "mute", chat: chat.id });
        showToast(t(chat.muted ? "Unmuted" : "Muted"));
        return;
      case "Archive":
        dispatch({ type: chat.archived ? "unarchive" : "archive", chat: chat.id });
        showToast(t(chat.archived ? "Unarchived" : "Archived"));
        return;
      case "Delete":
        setDeleting({ chat: chat.id });
        return;
    }
  };

  const openChat = (chat: ChatThread) => {
    dispatch({ type: "open", chat: chat.id });
    navigate("chat/conversation");
  };

  const header = (
    <header
      className="relative w-full flex flex-col"
      style={{ height: 100, background: C.white }}
    >
      <div
        className="relative flex shrink-0"
        style={{ height: 50, boxShadow: "0 0 3px rgba(0,0,0,0.1)" }}
      >
        <div
          className="flex items-start shrink-0"
          style={{
            marginInlineStart: 12,
            marginTop: 6,
            width: fill(12),
            height: 38,
            borderRadius: 12,
            background: C.field,
          }}
        >
          <Icon name="searchGlass" ml={9.5} mt={9.5} />
          <input
            data-pw="demo-chat-search"
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Search, Chat, Contact, Start New Chat")}
            aria-label={t("Search, Chat, Contact, Start New Chat")}
            className="block bg-transparent outline-none font-normal placeholder:text-[#8D8D8D]"
            // Text left 52 on the artboard; baseline 80 → box top 66 at 14 px.
            style={{
              marginInlineStart: 40 - (9.5 + XD_ICON_SIZE.searchGlass.w),
              marginTop: 7,
              marginInlineEnd: 12,
              flex: "1 1 0",
              minWidth: 0,
              height: 24,
              fontSize: 14,
              color: C.ink,
              padding: 0,
              border: 0,
            }}
          />
        </div>
      </div>

      {/* White, and after the search strip in the DOM: it covers the strip's shadow. */}
      <div
        className="relative flex shrink-0 justify-center"
        style={{ height: 50, background: C.white }}
      >
        <div className="relative shrink-0" style={{ width: 172.5, height: 50 }}>
          <TabButton
            testId="demo-chat-tab-chats"
            icon="chatTabChats"
            count={state.counts.chats}
            label="Chats"
            labelGap={7}
            left={0}
            on={tab === "chats"}
            onClick={() => setTab("chats")}
            t={t}
          />
          <TabButton
            testId="demo-chat-tab-calls"
            icon="chatTabCalls"
            count={state.counts.calls}
            label="Calls"
            labelGap={6}
            left={265 - 129}
            on={tab === "calls"}
            onClick={() => setTab("calls")}
            t={t}
          />
        </div>
      </div>
    </header>
  );

  return (
    <ScreenPage testId="demo-chat" header={header} tabBar>
      {tab === "chats" ? (
        <>
        <AnimatePresence initial={false}>
          {/* The archived chats' row, over the list while there are any: the
              swipe cell's archive mark where the photo column is, "Archived"
              14 Medium at x 90, the count 14 grey at the right. A tap opens
              the archived sheet. */}
          {archived.length > 0 && !needle && (
            <motion.button
              key="archived"
              type="button"
              data-pw="demo-chat-archived-row"
              layout
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 50, opacity: 1 }}
              exit={{ height: 0, opacity: 0, transition: { duration: 0.22 } }}
              transition={TRAVEL}
              whileTap={{ scale: 0.985 }}
              onClick={() => setShowArchived(true)}
              className="flex items-center w-full shrink-0 overflow-hidden cursor-pointer text-start"
              style={{ marginTop: 2, background: C.page }}
            >
              <XdIcon name="swipeArchive" style={{ marginInlineStart: 12 + (66 - 25) / 2 }} />
              <Txt size={14} weight="medium" ml={90 - (12 + (66 - 25) / 2 + 25)}>
                {t("Archived")}
              </Txt>
              <Txt size={14} color={C.grey} className="ms-auto" style={{ marginInlineEnd: 13 }}>
                {String(archived.length)}
              </Txt>
            </motion.button>
          )}
          {/* My reminders, under the archived row while there are any (D-36b,
              no XD board): the same row, with the remind mark. */}
          {reminders.length > 0 && !needle && (
            <motion.button
              key="reminders"
              type="button"
              data-pw="demo-chat-reminders-row"
              layout
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 50, opacity: 1 }}
              exit={{ height: 0, opacity: 0, transition: { duration: 0.22 } }}
              transition={TRAVEL}
              whileTap={{ scale: 0.985 }}
              onClick={() => setShowReminders(true)}
              className="flex items-center w-full shrink-0 overflow-hidden cursor-pointer text-start"
              style={{ marginTop: 2, background: C.page }}
            >
              <XdIcon name="menuRemind" style={{ marginInlineStart: 12 + (66 - 25) / 2 }} />
              <Txt size={14} weight="medium" ml={90 - (12 + (66 - 25) / 2 + 25)}>
                {translateFunction("Reminders")}
              </Txt>
              <Txt size={14} color={C.grey} className="ms-auto" style={{ marginInlineEnd: 13 }}>
                {String(reminders.length)}
              </Txt>
            </motion.button>
          )}
          {rows.map((chat) => (
            <motion.div
              key={chat.id}
              layout
              className="w-full shrink-0 overflow-hidden"
              // The browser draws only the rows near the screen; a row off it
              // keeps its last height (step 4).
              style={{ contentVisibility: "auto", containIntrinsicSize: "auto 92px" }}
              exit={{ height: 0, opacity: 0, transition: { duration: 0.22 } }}
              transition={TRAVEL}
            >
              <SwipeRow
                id={chat.id}
                active={openRow === chat.id}
                onActivate={() => {
                  drag.current.on = true;
                  setOpenRow(chat.id);
                }}
                onRelease={() => {
                  drag.current = { on: false, endedAt: Date.now() };
                }}
                onRest={() => setOpenRow((now) => (now === chat.id ? null : now))}
                onOpen={() => openChat(chat)}
                onAct={(label) => act(chat, label)}
                // A cell says what its tap does now.
                words={{
                  ...(chat.unread > 0 ? { Unread: "Read" as const } : {}),
                  ...(chat.pinned ? { Pin: "Unpin" as const } : {}),
                  ...(chat.muted ? { Mute: "Unmute" as const } : {}),
                  ...(chat.archived ? { Archive: "Unarchive" as const } : {}),
                }}
                t={t}
              >
                <ChatRowFace
                  row={chat}
                  contact={contactOf(state, chat)}
                  selected={state.active === chat.id}
                  t={t}
                />
              </SwipeRow>
            </motion.div>
          ))}
        </AnimatePresence>
        {people.map((contact) => (
          <PickRow key={contact.id} testId={`demo-chat-found-contact-${contact.id}`} onClick={() => startChat(contact.id)}>
            <ContactFace contact={contact} />
          </PickRow>
        ))}
        {strangers.map((contact) => (
          <PickRow key={contact.id} testId={`demo-chat-found-invite-${contact.id}`} onClick={() => invite(contact)}>
            <ContactFace contact={contact} />
            <Txt size={14} weight="medium" color={CHAT.callBlue} style={{ marginInlineEnd: 16 }}>
              {translateFunction("Invite")}
            </Txt>
          </PickRow>
        ))}
        {needle && rows.length + people.length + strangers.length === 0 && (
          <Txt center size={14} color={C.grey} mt={24} data-pw="demo-chat-no-results">
            {t("No results")}
          </Txt>
        )}
        {paging?.loadingChats && <ChatRowsSkeleton />}
        {/* The next page of chats, near the end of the list (the real chat only). */}
        {paging?.moreChats && !needle && (
          <PageEdge onReach={paging.loadMoreChats} count={rows.length} testId="demo-chat-more" />
        )}
        </>
      ) : (
        <>
          {state.calls.map((row) =>
            row.deleted ? (
              <DeletedCallRow key={row.id} id={row.id} />
            ) : (
              <CallSwipe
                key={row.id}
                id={row.id}
                // The `/demo` rows have no chat behind them, and nothing to delete.
                on={!!row.chat}
                active={openRow === `call-${row.id}`}
                onActivate={() => {
                  drag.current.on = true;
                  setOpenRow(`call-${row.id}`);
                }}
                onRelease={() => {
                  drag.current = { on: false, endedAt: Date.now() };
                }}
                onRest={() => setOpenRow((now) => (now === `call-${row.id}` ? null : now))}
                onDelete={() => row.chat && setDeleting({ chat: row.chat, call: row.id })}
                t={t}
              >
              <CallRowFace
                row={row}
                contact={state.contacts.find((c) => c.id === row.contact) ?? { id: row.contact, name: "", phone: "", initials: "" }}
                // A real call opens its chat; the `/demo` rows open the mock call.
                onOpen={() => {
                  if (!row.chat) return navigate("chat/call");
                  dispatch({ type: "open", chat: row.chat });
                  navigate("chat/conversation");
                }}
                t={t}
              />
              </CallSwipe>
            ),
          )}
          {/* The older calls, near the end of the log (the real chat only). */}
          {paging?.moreCalls && (
            <PageEdge onReach={paging.loadMoreCalls} count={state.calls.length} testId="demo-chat-more-calls" />
          )}
        </>
      )}
      <Toast text={notice ?? toast} bottom={`calc(${TAB_BAR_TOP + 9}px - ${BAND})`} fixed />

      {/* The round purple button that starts a chat: 52 px, 20 px from the
          right edge, 16 px over the tab bar. It hangs on a 0 x 0 anchor at
          the bottom of the window, as the toast and the tab bar do (see
          EDGE_ANCHOR). Only on the Chats tab. */}
      <AnimatePresence>
        {tab === "chats" && (
          <div
            key="new-chat"
            style={{
              ...EDGE_ANCHOR,
              top: undefined,
              bottom: `calc(${TAB_BAR_TOP + 16}px - ${BAND} + ${SAFE_BOTTOM})`,
              zIndex: 30,
            }}
          >
            <motion.button
              type="button"
              data-pw="demo-chat-new"
              aria-label={t("New chat")}
              onClick={(e) => {
                e.stopPropagation();
                setStarting(true);
              }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 420, damping: 26 }}
              whileTap={{ scale: 0.9 }}
              className="absolute flex items-center justify-center cursor-pointer"
              style={{
                bottom: 0,
                insetInlineEnd: `calc(20px - ${COLUMN_W} / 2)`,
                width: 52,
                height: 52,
                borderRadius: 26,
                background: C.purple,
                boxShadow: "0 4px 12px rgba(74,49,231,0.35)",
              }}
            >
              <PlusIcon color={C.white} size={26} />
            </motion.button>
          </div>
        )}
      </AnimatePresence>

      <NewChatSheet
        open={starting}
        contacts={state.contacts}
        onPick={startChat}
        onAdd={async (name, phone) => {
          const contact = await addContact(name, phone);
          // Saved, but not on Trydos (or the save failed): no chat to open.
          if (contact) startChat(contact);
          else setStarting(false);
        }}
        onSync={extras?.syncContacts}
        ownPhone={extras?.ownPhone}
        invites={extras?.invites}
        onInvite={invite}
        onClose={() => setStarting(false)}
        t={t}
      />
      <AskSheet
        open={deleting !== null}
        title={t(deleting?.call ? "Delete this call?" : "Delete Chat")}
        text={t(deleting?.call ? "It goes away from your calls." : "Are you sure you want to delete this chat?")}
        main={{
          label: t("Delete"),
          onPress: () => {
            if (deleting?.call) dispatch({ type: "deleteMessage", chat: deleting.chat, id: deleting.call });
            else if (deleting) dispatch({ type: "deleteChat", chat: deleting.chat });
            setDeleting(null);
            showToast(t("Deleted"));
          },
          testId: "demo-chat-delete-confirm",
        }}
        other={{ label: t("Cancel"), onPress: () => setDeleting(null), testId: "demo-chat-delete-cancel" }}
        onClose={() => setDeleting(null)}
        testId="demo-chat-delete-ask"
      />
      {extras && (
        <InviteSheet
          contact={inviting}
          onClose={() => setInviting(null)}
          onCopied={() => showToast(translateFunction("Link copied to clipboard!"))}
        />
      )}
      {extras && (
        <RemindersSheet
          open={showReminders}
          reminders={reminders}
          locale={locale}
          onOpen={(r) => {
            setShowReminders(false);
            void extras.openMessage(r.chat, r.message).then((ok) => {
              if (ok) navigate("chat/conversation");
            });
          }}
          onCancel={(r) => extras.cancelReminder(r)}
          onClose={() => setShowReminders(false)}
        />
      )}
      <ArchivedSheet
        open={showArchived}
        chats={state.chats}
        contacts={state.contacts}
        onOpen={(id) => {
          setShowArchived(false);
          dispatch({ type: "open", chat: id });
          navigate("chat/conversation");
        }}
        onUnarchive={(id) => {
          dispatch({ type: "unarchive", chat: id });
          if (archived.length <= 1) setShowArchived(false);
        }}
        onClose={() => setShowArchived(false)}
        t={t}
      />
    </ScreenPage>
  );
}

/**
 * One tab of the strip: the icon at `left` in the 172.5 block, its count
 * 4.26 after it, and — when open — its word hanging to the left of the icon.
 * The icons never move; only the word comes and goes.
 */
function TabButton({
  testId,
  icon,
  count,
  label,
  labelGap,
  left,
  on,
  onClick,
  t,
}: {
  testId: string;
  icon: XdIconName;
  count: string;
  label: DemoKey;
  labelGap: number;
  left: number;
  on: boolean;
  onClick: () => void;
  t: (key: DemoKey) => string;
}) {
  return (
    <button
      type="button"
      data-pw={testId}
      aria-pressed={on}
      onClick={onClick}
      className="absolute flex items-start cursor-pointer"
      // The strip starts at design y 100; the icons sit at 113.
      style={{ insetInlineStart: left, top: 13, height: 25 }}
    >
      {on && (
        <Txt
          size={12}
          weight="medium"
          className="absolute"
          // Baseline 135 → box top 123, 10 under the icon's top.
          style={{
            insetInlineEnd: `calc(100% + ${labelGap}px)`,
            top: textTop(135, 12) - 113,
            letterSpacing: "0.02em",
          }}
        >
          {t(label)}
        </Txt>
      )}
      <XdIcon name={icon} />
      {/* Baseline 125 at 12 px → box top 113, level with the icon's top. */}
      <Txt
        size={12}
        weight="medium"
        ml={158.26 - 154}
        style={{ letterSpacing: "0.02em" }}
      >
        {count}
      </Txt>
    </button>
  );
}

/** The actions a row swiped left shows (right side) and swiped right shows (left side). */
const RIGHT_ACTIONS: { icon: XdIconName; label: DemoKey }[] = [
  { icon: "swipeMute", label: "Mute" },
  { icon: "swipeDelete", label: "Delete" },
  { icon: "swipeArchive", label: "Archive" },
];
const LEFT_ACTIONS: { icon: XdIconName; label: DemoKey }[] = [
  { icon: "swipeUnread", label: "Unread" },
  { icon: "swipePin", label: "Pin" },
];

/** The one action of a call's row. */
const CALL_ACTIONS: typeof RIGHT_ACTIONS = [{ icon: "swipeDelete", label: "Delete" }];

const CELL_W = 71;
const CELL_GAP = 2;
/** How far the row moves to show all of its right actions (3 cells) or left actions (2 cells). */
export const OPEN_LEFT = -(RIGHT_ACTIONS.length * (CELL_W + CELL_GAP));
export const OPEN_RIGHT = LEFT_ACTIONS.length * (CELL_W + CELL_GAP) + CELL_GAP;

/**
 * A chat row that slides sideways over its action cells (`Home Page – 42`).
 * Drag it, and it snaps open past half way; a tap on an open row closes it,
 * a tap on a closed row opens the conversation.
 *
 * The list owns which row is open: a row says when it starts to move
 * (`onActivate`), when the finger lets go (`onRelease`) and when it rests
 * closed again (`onRest`), and a row that is no longer the `active` one
 * slides shut on its own.
 */
function SwipeRow({
  id,
  active,
  onActivate,
  onRelease,
  onRest,
  onOpen,
  onAct,
  words = {},
  call = false,
  t,
  children,
}: {
  id: string;
  /** The word of a cell when it does the opposite now ("Unpin"). */
  words?: Partial<Record<string, DemoKey>>;
  /** A call's row: 90 tall, with Delete alone at its end. */
  call?: boolean;
  active: boolean;
  /** The row started to move under a finger. */
  onActivate: () => void;
  /** The finger let go of the row. */
  onRelease: () => void;
  /** The row rests closed again. */
  onRest: () => void;
  onOpen: () => void;
  onAct: (label: DemoKey) => void;
  t: (key: DemoKey) => string;
  children: React.ReactNode;
}) {
  const height = call ? 90 : 100;
  const right = call ? CALL_ACTIONS : RIGHT_ACTIONS;
  const left = call ? [] : LEFT_ACTIONS;
  const openLeft = call ? -(CELL_W + CELL_GAP) : OPEN_LEFT;
  const openRight = call ? 0 : OPEN_RIGHT;
  const x = useMotionValue(0);
  // Right to left (A-15): the row slides the other way. `open` and the snap
  // points are read along the line of text ("left" = towards its start).
  const sign = usePageDir() === "rtl" ? -1 : 1;
  const [open, setOpen] = useState<"left" | "right" | null>(null);
  /** True from the start of a drag until the next press: a swipe is never a tap. */
  const dragged = useRef(false);
  // The swipe reads the touch itself (see useHorizontalSwipe): Safari and
  // framer both read a thumb's arc as up-down, and the list scrolled instead.
  const swipe = useHorizontalSwipe();

  const snapTo = (target: number) => {
    animate(x, sign * target, TRAVEL);
    const side = target === 0 ? null : target < 0 ? "left" : "right";
    setOpen(side);
    if (side === null) onRest();
  };

  // Another row took the stage, or a tap closed every row: this one shuts.
  useEffect(() => {
    if (!active && (open || x.get() !== 0)) {
      animate(x, 0, TRAVEL);
      setOpen(null);
    }
    // `open` and `x` are read, not followed.
  }, [active]);

  const act = (label: DemoKey) => (e: React.MouseEvent) => {
    e.stopPropagation();
    onAct(label);
    snapTo(0);
  };

  return (
    <div
      data-pw={call ? `demo-call-swipe-${id}` : `demo-chat-row-${id}`}
      data-open={open ?? undefined}
      data-active={active ? "true" : undefined}
      className="relative w-full shrink-0 overflow-hidden"
      style={{ height, marginTop: 2 }}
      onClick={(e) => {
        // A click on an open row is the row's own business (it closes itself).
        if (open) e.stopPropagation();
      }}
    >
      <div
        className="absolute top-0 end-0 flex"
        style={{ height, gap: CELL_GAP }}
        aria-hidden={open !== "left"}
      >
        {right.map((a) => (
          <ActionCell key={a.label} {...a} word={words[a.label]} height={height} onClick={act(a.label)} t={t} />
        ))}
      </div>
      <div
        className="absolute top-0 start-0 flex"
        style={{ height, marginInlineStart: CELL_GAP, gap: CELL_GAP }}
        aria-hidden={open !== "right"}
      >
        {left.map((a) => (
          <ActionCell key={a.label} {...a} word={words[a.label]} height={height} onClick={act(a.label)} t={t} />
        ))}
      </div>
      <motion.div
        {...swipe.handlers}
        ref={swipe.ref}
        data-pw={`demo-chat-row-face-${id}`}
        data-chat-id={call ? undefined : id}
        drag="x"
        dragListener={false}
        dragControls={swipe.controls}
        dragConstraints={sign > 0 ? { left: openLeft, right: openRight } : { left: -openRight, right: -openLeft }}
        dragElastic={0.08}
        dragMomentum={false}
        style={{ x, touchAction: "pan-y" }}
        onPointerDown={(e) => {
          dragged.current = false;
          swipe.handlers.onPointerDown(e);
        }}
        onDragStart={() => {
          dragged.current = true;
          onActivate();
        }}
        onDragEnd={() => {
          onRelease();
          const at = sign * x.get();
          if (at < openLeft / 2) snapTo(openLeft);
          else if (openRight && at > openRight / 2) snapTo(openRight);
          else snapTo(0);
        }}
        // A tap, not the end of a drag: framer can fire onTap after a drag
        // too, so a press that moved the row is ignored here.
        onTap={() => {
          if (dragged.current) return;
          if (open) snapTo(0);
          else onOpen();
        }}
        // A call's face is a button: the click after a drag, or on an open row, is not a tap on it.
        onClickCapture={(e) => {
          if (call && (dragged.current || open)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="relative w-full h-full cursor-pointer"
      >
        {children}
      </motion.div>
    </div>
  );
}

/** A call's row with its Delete cell behind it; only the row itself when it is not `on`. */
function CallSwipe({
  on,
  onDelete,
  children,
  ...swipe
}: {
  id: string;
  on: boolean;
  active: boolean;
  onActivate: () => void;
  onRelease: () => void;
  onRest: () => void;
  onDelete: () => void;
  t: (key: DemoKey) => string;
  children: React.ReactNode;
}) {
  if (!on) return <>{children}</>;
  return (
    <SwipeRow {...swipe} call onOpen={() => {}} onAct={onDelete}>
      {/* The row's own 2 px gap is on the swipe box. */}
      <div style={{ marginTop: -2 }}>{children}</div>
    </SwipeRow>
  );
}

/** Rows of the chat list while the first chats load. */
function ChatRowsSkeleton() {
  return (
    <div data-pw="demo-chat-rows-skeleton" aria-busy="true" className="flex flex-col w-full">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-start shrink-0" style={{ height: 100, marginTop: 2, padding: 12, gap: 12, background: C.white }}>
          <Skeleton width={66} height={76} borderRadius={15} />
          <div className="flex flex-col grow" style={{ gap: 10, paddingTop: 4 }}>
            <Skeleton width="40%" height={14} borderRadius={7} />
            <Skeleton width="80%" height={12} borderRadius={6} />
            <Skeleton width="55%" height={12} borderRadius={6} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** One action cell: 71 x 100, white, a 0.3 line, the icon 20 down and the word on baseline 77. */
function ActionCell({
  icon,
  label,
  word = label,
  height,
  onClick,
  t,
}: {
  icon: XdIconName;
  label: DemoKey;
  /** What the cell says, when it is not its name. */
  word?: DemoKey;
  height: number;
  onClick: (e: React.MouseEvent) => void;
  t: (key: DemoKey) => string;
}) {
  return (
    <button
      type="button"
      data-pw={`demo-chat-action-${label.toLowerCase()}`}
      onClick={onClick}
      className="relative flex flex-col items-center shrink-0 cursor-pointer active:opacity-60"
      style={{ width: CELL_W, height, background: C.white }}
    >
      <XdIcon name={icon} style={{ marginTop: 20 }} />
      <Txt
        size={12}
        mt={textTop(77, 12) - 45}
        style={{ letterSpacing: "0.01em" }}
      >
        {t(word)}
      </Txt>
      <Stroke color={C.line} width={0.3} />
    </button>
  );
}

/** The photo of the contact, `w` x `h`, radius 15, with the line the file draws round it. */
function Photo({
  w,
  h,
  line,
  src,
  initials,
}: {
  w: number;
  h: number;
  line?: string;
  src?: string;
  /** The grey box with these letters instead of the picture. */
  initials?: string;
}) {
  return (
    <div
      className="relative shrink-0 overflow-hidden flex flex-col"
      style={{
        width: w,
        height: h,
        borderRadius: 15,
        background: initials || !src ? C.field : undefined,
      }}
    >
      {initials || !src ? (
        // "MW" 14 Medium on baseline 43 of the 76 box, centred.
        <Txt center size={14} weight="medium" mt={textTop(43, 14)}>
          {initials}
        </Txt>
      ) : (
        <img
          src={src}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      {line && <Stroke color={line} width={1} radius={15} />}
    </div>
  );
}

/** The 11 Medium time at the right of a row, on baseline 23: `mt` from the row it sits in. */
function RowTime({
  right,
  mt = 0,
  time = "",
  muted = false,
  t,
}: {
  right: number;
  mt?: number;
  time?: string;
  /** A muted chat shows the small mute mark before its time. */
  muted?: boolean;
  t: (key: DemoKey) => string;
}) {
  return (
    <span className="flex items-start ms-auto shrink-0" style={{ marginTop: mt, marginInlineEnd: right }}>
      {muted && (
        <XdIcon
          name="swipeMute"
          size={12}
          aria-label={t("Mute")}
          style={{ marginTop: 1, marginInlineEnd: 4, opacity: 0.55 }}
        />
      )}
      <Txt size={11} weight="medium" color={C.grey}>
        {time}
      </Txt>
    </span>
  );
}

/** One "Send …" line of the fourth row: a 15 px icon and the 12 px word 4 px after it. */
function SendLine({
  icon,
  label,
  mt,
  t,
}: {
  icon: XdIconName;
  label: DemoKey;
  mt: number;
  t: (key: DemoKey) => string;
}) {
  return (
    <span className="flex items-start shrink-0" style={{ marginTop: mt }}>
      <XdIcon name={icon} />
      <Txt size={12} color={C.inkSoft} ml={4}>
        {t(label)}
      </Txt>
    </span>
  );
}

/**
 * The face of a chat row: what the file draws on it (`Home Page – 41`).
 *
 *   - the first row: the unread count "1" (`#7756E9`, 11 Medium, baseline 84)
 *     and the open-letter mark 11 x 14 at (407, 73);
 *   - the third: the ink mark 14 x 14 at (90, 74) and "Typing…" 11 `#388CFF`
 *     at x 108, baseline 85 — "Typing" Regular, the dots Bold;
 *   - the fourth: "Send Photo" with its 15 px mark at (90, 36) and, from
 *     x 227, Send Voice / Video / File / Location 19 px apart from y 12 —
 *     until the chat has a message of its own to preview;
 *   - the last three: the preview starts with a Bold `|` (sent, the preview
 *     grey), `||` (delivered) or a blue `||` (read);
 *   - a pinned row (`– 42`, after Pin) shows the pin 10 x 14 at (406, 74).
 *
 * The row reads all of it from its chat: the preview and time of the last
 * message once there is one, the ticks of the last message I sent, the
 * unread count, and whether the contact is typing.
 */
function ChatRowFace({
  row,
  contact,
  selected,
  t,
}: {
  row: ChatThread;
  contact: Contact;
  /** The chat opened last: the purple line and bar. */
  selected: boolean;
  t: (key: DemoKey) => string;
}) {
  const nameTop = textTop(26, 14);
  const nameBottom = nameTop + lineBox(14);
  // The preview's first baseline is 46; its 17 px lines share the extra
  // 2 px above and below, so the box starts 1 px above a plain 12 px line.
  const previewTop = paraTop(46, 12, 17);
  const previewBottom = previewTop + 2 * 17;
  const typing = row.typing || row.typingNow || row.doing;
  // The row's own way of a busy word: the word, then bold dots.
  const typingWord = row.doing
    ? translateFunction(row.doing === "recording" ? "Recording..." : "Sending file...").replace(/(\.\.\.|…)$/, "")
    : t("Typing…").replace(/…$/, "");
  const time = row.time ?? "";
  const preview = row.preview ?? "";
  return (
    <div
      className="relative flex items-start w-full h-full"
      style={{ background: C.white }}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="absolute start-0 top-0 h-full"
          style={{ width: 4, background: C.purple }}
        />
      )}
      <div className="shrink-0" style={{ marginInlineStart: 12, marginTop: 12 }}>
        <Photo
          w={66}
          h={76}
          src={contact.photo}
          initials={row.initials || !contact.photo ? contact.initials : undefined}
          line={selected ? C.purple : undefined}
        />
      </div>

      {row.attachments && row.preview === undefined ? (
        <div
          className="flex items-start min-w-0 grow"
          style={{ marginInlineStart: 12, marginTop: 12 }}
        >
          {/* The left column is 137 wide: from x 90 to the icons at 227. */}
          <div className="flex flex-col shrink-0" style={{ width: 227 - 90 }}>
            <Txt size={14} weight="medium">
              {contact.name}
            </Txt>
            <SendLine
              icon="chatSendPhoto"
              label="Send Photo"
              mt={36 - (12 + lineBox(14))}
              t={t}
            />
          </div>
          <div className="flex flex-col shrink-0">
            <SendLine icon="chatSendVoice" label="Send Voice" mt={0} t={t} />
            <SendLine icon="chatSendVideo" label="Send Video" mt={4} t={t} />
            <SendLine icon="chatSendFile" label="Send File" mt={4} t={t} />
            <SendLine
              icon="chatSendLocation"
              label="Send Location"
              mt={4}
              t={t}
            />
          </div>
          <RowTime right={13} time={time} muted={row.muted} t={t} />
        </div>
      ) : (
        <div
          className="flex flex-col min-w-0 grow"
          style={{ marginInlineStart: 12, marginTop: nameTop }}
        >
          <div className="flex items-start w-full">
            <Txt size={14} weight="medium" className="overflow-hidden whitespace-nowrap" style={{ textOverflow: "ellipsis" }}>
              {contact.name}
            </Txt>
            <RowTime right={13} time={time} muted={row.muted} t={t} />
          </div>
          <p
            data-pw="demo-chat-row-preview"
            className="font-normal"
            style={{
              marginTop: previewTop - nameBottom,
              marginInlineEnd: 45,
              fontSize: 12,
              lineHeight: "17px",
              color: row.mark === "sent" || row.mark === "sending" ? C.grey : C.ink,
              // Two lines, cut plainly: the file shows no "…".
              height: 2 * 17,
              overflow: "hidden",
            }}
          >
            {row.mark && (
              <span
                className="font-bold"
                style={{ color: row.mark === "read" ? CHAT.read : C.ink }}
              >
                {row.mark === "sending" ? "" : row.mark === "sent" ? "|" : "||"}
              </span>
            )}
            {row.mark && row.mark !== "sending" ? ` ${preview}` : preview}
          </p>
          {row.unread > 0 && (
            <span
              data-pw="demo-chat-row-unread-count"
              className="flex items-start ms-auto shrink-0"
              style={{ marginTop: 73 - previewBottom, marginInlineEnd: 12 }}
            >
              {/* "1" on baseline 84 → box top 73, level with the mark. */}
              <Txt size={11} weight="medium" color={CHAT.unreadCount}>
                {String(row.unread)}
              </Txt>
              <XdIcon name="chatUnreadMark" style={{ marginInlineStart: 2 }} />
            </span>
          )}
          {typing && (
            <span
              data-pw="demo-chat-row-typing-mark"
              className="flex items-start shrink-0"
              style={{ marginTop: 74 - previewBottom }}
            >
              <XdIcon name="chatTyping" />
              <Txt size={11} color={CHAT.typing} ml={108 - 104}>
                {typingWord}
                <span className="font-bold">…</span>
              </Txt>
            </span>
          )}
        </div>
      )}

      {row.pinned && (
        <span data-pw="demo-chat-row-pinned" className="absolute" style={{ insetInlineEnd: 430 - 416, top: 74 }}>
          <XdIcon name="chatPinned" />
        </span>
      )}
      <Stroke
        color={selected ? C.purple : C.line}
        width={selected ? 0.5 : 0.3}
      />
    </div>
  );
}

/** What each call row draws under the name (`Home Page – 43`). */
const CALL_STATE: Record<
  CallKind,
  { icon: XdIconName; label: DemoKey; size: number; color: string; iconTop: number; baseline: number; x: number }
> = {
  // The red phone 18 x 18 at (90, 52 in the row); the words 14 Regular, baseline 66, x 114.
  missed: { icon: "callMissed", label: "Missed Voice Call !", size: 14, color: CHAT.red, iconTop: 52, baseline: 66, x: 114 },
  // The purple phone 15 x 15 at (90, 40); the words 12 Regular, baseline 52, x 111.
  incoming: { icon: "callIncoming", label: "Incoming Voice Call !", size: 12, color: C.ink, iconTop: 40, baseline: 52, x: 111 },
  // The violet phone 18 x 18 at (90, 52); the words 14 Regular, baseline 66, x 114.
  noAnswer: { icon: "callOutgoing", label: "No Answer", size: 14, color: C.ink, iconTop: 52, baseline: 66, x: 114 },
  // An answered call I made has no board: drawn as an incoming call, with the violet phone (D-36b).
  outgoing: { icon: "callOutgoing", label: "Outgoing Voice Call !", size: 12, color: C.ink, iconTop: 40, baseline: 52, x: 111 },
};

/** The words of a video call's row; "No Answer" stays. */
const VIDEO_LABEL: Record<CallKind, DemoKey> = {
  missed: "Missed Video Call !",
  incoming: "Incoming Video Call !",
  noAnswer: "No Answer",
  outgoing: "Outgoing Video Call !",
};

/**
 * A call the shopper deleted (D-36b, no XD board): the Calls tab's row with
 * nothing about the call, because they deleted it to hide who and when. A grey
 * box with a crossed-out phone takes the photo's place, so the row lines up
 * with the others; a tap does nothing.
 */
function DeletedCallRow({ id }: { id: string }) {
  const nameTop = textTop(30, 16);
  return (
    <div
      data-pw={`demo-call-deleted-${id}`}
      className="relative flex items-start w-full shrink-0"
      style={{ height: 90, marginTop: 2, background: C.page }}
    >
      <span
        aria-hidden="true"
        className="flex items-center justify-center shrink-0"
        style={{ marginInlineStart: 12, marginTop: 12, width: 66, height: 66, borderRadius: 15, background: C.field }}
      >
        <svg
          viewBox="0 0 24 24"
          width={28}
          height={28}
          fill="none"
          stroke={C.grey}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a1.5 1.5 0 0 1 1.6-.3c.8.3 1.6.5 2.5.6A1.5 1.5 0 0 1 20.8 16.4v2.7a1.5 1.5 0 0 1-1.6 1.5A17.6 17.6 0 0 1 8.6 15.4M5.6 12A17.6 17.6 0 0 1 3.4 4.8 1.5 1.5 0 0 1 4.9 3.2h2.7a1.5 1.5 0 0 1 1.5 1.3c.1.9.3 1.7.6 2.5a1.5 1.5 0 0 1-.3 1.6L8.1 9.9" />
          <path d="M21 3 3 21" />
        </svg>
      </span>
      <div className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12, marginTop: nameTop }}>
        <Txt size={16} weight="medium">
          {translateFunction("Deleted Call")}
        </Txt>
        <Txt size={12} color={C.grey} mt={textTop(52, 12) - (nameTop + lineBox(16))} style={{ letterSpacing: "0.012em" }}>
          {translateFunction("Call details are hidden")}
        </Txt>
      </div>
      <Stroke color={C.line} width={0.3} />
    </div>
  );
}

/**
 * One row of the Calls tab: 90 tall, `#FCFCFC`, the photo 66 x 66, the name
 * 16 Medium on baseline 36, the time on baseline 23, and the call's state —
 * its icon and words, with "16 Min" 11 Regular on baseline 72 under an
 * incoming call.
 */
function CallRowFace({
  row,
  contact,
  onOpen,
  t,
}: {
  row: CallRow;
  contact: Contact;
  onOpen: () => void;
  t: (key: DemoKey) => string;
}) {
  const { id, kind, minutes } = row;
  const state = CALL_STATE[kind];
  const label = row.video ? VIDEO_LABEL[kind] : state.label;
  // The file lifts the name of the row with a second line to baseline 30.
  const nameTop = textTop(minutes ? 30 : 36, 16);
  const nameBottom = nameTop + lineBox(16);
  const stateTop = textTop(state.baseline, state.size);
  return (
    <button
      type="button"
      data-pw={`demo-call-row-${id}`}
      onClick={onOpen}
      className="relative flex items-start w-full shrink-0 cursor-pointer text-start"
      style={{ height: 90, marginTop: 2, background: C.page }}
    >
      <div className="shrink-0" style={{ marginInlineStart: 12, marginTop: 12 }}>
        <Photo w={66} h={66} src={contact.photo} initials={contact.photo ? undefined : contact.initials} />
      </div>
      <div
        className="flex flex-col min-w-0 grow"
        style={{ marginInlineStart: 12, marginTop: nameTop }}
      >
        <div className="flex items-start w-full">
          <Txt size={16} weight="medium" className="overflow-hidden whitespace-nowrap" style={{ textOverflow: "ellipsis" }}>
            {contact.name}
          </Txt>
          <RowTime right={12} mt={textTop(23, 11) - nameTop} time={row.time} t={t} />
        </div>
        <div
          className="flex items-start"
          style={{ marginTop: Math.min(state.iconTop, stateTop) - nameBottom }}
        >
          <XdIcon
            name={state.icon}
            style={{ marginTop: state.iconTop - Math.min(state.iconTop, stateTop) }}
          />
          <div className="flex flex-col">
            <Txt
              size={state.size}
              color={state.color}
              ml={state.x - 90 - XD_ICON_SIZE[state.icon].w}
              mt={stateTop - Math.min(state.iconTop, stateTop)}
              style={{ letterSpacing: "0.012em" }}
            >
              {t(label)}
            </Txt>
            {minutes && (
              <Txt
                size={11}
                ml={state.x - 90 - XD_ICON_SIZE[state.icon].w}
                mt={textTop(72, 11) - (stateTop + lineBox(state.size))}
                style={{ letterSpacing: "0.012em" }}
              >
                {t("{n} Min").replace("{n}", minutes)}
              </Txt>
            )}
          </div>
        </div>
      </div>
      <Stroke color={C.line} width={0.3} />
    </button>
  );
}
