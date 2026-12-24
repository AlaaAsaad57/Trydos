/**
 * The chat screens' data model: the shapes they draw and the pure helpers
 * they use.
 *
 * Nothing here touches React, the store or a backend. The screens read a
 * `ChatState` and send `ChatAction`s. On `/demo` a mock state answers them
 * (components/DemoApp/demoChatState.tsx); in the app the real chat data
 * answers them. The mock seed and the mock rules stay in
 * components/DemoApp/demoChatModel.ts, so shipping code never imports them
 * (A-16).
 */

export type Side = "in" | "out";

/** A message I sent: one tick, two ticks, two blue ticks. */
export type Status = "sending" | "sent" | "delivered" | "read";

export type CallTone = "missed" | "incoming" | "outgoing";

/**
 * The delivery mark before a preview: `|` sent, `||` delivered, a blue `||`
 * read (`– 41`, the last three rows). A `sent` preview is grey.
 */
export type DeliveryMark = "sending" | "sent" | "delivered" | "read";

/**
 * A row of the Calls tab (`Home Page – 43`). The file draws a missed call, an
 * incoming call and "No Answer" (a call I made). An answered call I made has
 * no board: it is drawn like "No Answer" with its own words (D-36b).
 */
export type CallKind = "missed" | "incoming" | "noAnswer" | "outgoing";

/** One call in the Calls tab, newest first. */
export type CallRow = {
  id: string;
  kind: CallKind;
  /** A video call; a voice call when not set. */
  video?: boolean;
  /** How long the call ran ("16"), for "16 Min". */
  minutes?: string;
  /** Who the call was with (a `Contact` id). */
  contact: string;
  time: string;
  /** The chat the call belongs to, which a tap opens. */
  chat?: string;
  /** A call the shopper deleted: the row says so and nothing more (`contact` and `time` are empty). */
  deleted?: boolean;
};

type Base = {
  id: string;
  time: string;
  /**
   * The room above this message, in px, when it is not the usual one. The
   * seed carries the file's own gaps; a new message takes the rule in
   * `gapAbove`.
   */
  gap?: number;
  /** The tag the shopper put on the message (a `Category` id), from the menu's Category. `/demo` only: one per message. */
  category?: string;
  /** Every tag the message carries in the real chat: mine and the other person's, several at once. */
  tags?: MessageLabel[];
  /** When a message I sent went out, arrived and was seen (the real chat only): the "Message info" sheet. */
  info?: MessageTimes;
  /** When the shopper asked to be reminded of it, in ms since the epoch (the menu's Remind me). */
  reminderAt?: number;
  /** The emoji the shopper put on the message, from the bar over the held message. */
  reaction?: string;
  /** A message I sent that the chat backend has not stored yet (sending or uploading). */
  pending?: boolean;
  /** The message was forwarded from another chat. */
  forwarded?: boolean;
  /** The message this one answers (its quote is drawn above it). */
  replyTo?: { id: string; text: string };
};

/** A tag a message can carry: the menu's Category. */
export type Category = { id: string; name: string; color: string };

/** The 5 labels of the design, one per message (D-37). */
export const CHAT_LABELS: readonly Category[] = [
  { id: "orders", name: "Orders", color: "#4A31E7" },
  { id: "payment", name: "Payment", color: "#00DD80" },
  { id: "shipping", name: "Shipping", color: "#388CFF" },
  { id: "question", name: "Question", color: "#F4780E" },
  { id: "important", name: "Important", color: "#FF0508" },
];

/**
 * One tag on a message, as the chat backend holds it: the id of one of the
 * design's labels, or free text. A message can carry several, and either
 * person can put one on.
 */
export type MessageLabel = {
  id: string;
  /** I put this tag on the message. */
  mine: boolean;
  /** How many people put it on the message. */
  count: number;
};

/** The times of a message I sent, as clock words ("14:05"). A step that has not happened yet is not set. */
export type MessageTimes = { sent: string; received?: string; seen?: string };

/** The longest tag the chat backend accepts, in characters (an emoji counts as one). */
export const MAX_TAG_LENGTH = 30;

/** A typed tag, trimmed and cut to the allowed length; "" when nothing is left. */
export const normalizeTag = (text: string) =>
  Array.from(text.trim()).slice(0, MAX_TAG_LENGTH).join("");

/**
 * The tags the old chat suggested. Messages tagged there still carry them, so
 * they keep a name that can be translated. ("important" is one of the
 * design's 5 too.)
 */
const OLD_LABEL_NAMES: Record<string, string> = { urgent: "Urgent", todo: "To do", done: "Done" };

/** The dot and the pill of a tag that is not one of the design's 5: the design's grey (`C.grey`). */
export const OWN_LABEL_COLOR = "#8D8D8D";

/** A tag as a row or a pill draws it. */
export type ShownLabel = Category & {
  /** `name` is a translation key. False for a shopper's own tag: it shows as it was written. */
  known: boolean;
};

/** What a tag shows: a design label, a tag the old chat suggested, or a shopper's own words. */
export function labelOf(id: string, categories: readonly Category[] = CHAT_LABELS): ShownLabel {
  const label = categories.find((c) => c.id === id);
  if (label) return { ...label, known: true };
  const old = Object.prototype.hasOwnProperty.call(OLD_LABEL_NAMES, id) ? OLD_LABEL_NAMES[id] : undefined;
  return { id, name: old ?? id, color: OWN_LABEL_COLOR, known: old !== undefined };
}

/** The tags a message shows, in the real chat and on `/demo` (its one `category`, which is the shopper's). */
export const labelsOf = (m: Pick<Base, "tags" | "category">): MessageLabel[] =>
  m.tags ?? (m.category ? [{ id: m.category, mine: true, count: 1 }] : []);

/** Every tag the messages carry, each once, in the order they are met. */
export function tagsIn(messages: readonly ChatMessage[]): string[] {
  const ids = new Set<string>();
  for (const m of messages) {
    if (m.kind === "day" || m.kind === "deleted") continue;
    for (const tag of labelsOf(m)) ids.add(tag.id);
  }
  return [...ids];
}

/**
 * The rows the Category sheet offers for one message: the design's labels
 * first, then every other tag the chat's loaded messages carry (the old
 * chat's rule: there is no fixed list of own tags).
 */
export function labelChoices(
  categories: readonly Category[],
  messages: readonly ChatMessage[],
): ShownLabel[] {
  const known = new Set(categories.map((c) => c.id));
  return [
    ...categories.map((c) => ({ ...c, known: true })),
    ...tagsIn(messages)
      .filter((id) => !known.has(id))
      .map((id) => labelOf(id, categories)),
  ];
}

export type TextMessage = Base & {
  kind: "text";
  side: Side;
  text: string;
  status?: Status;
  /** Another message answered this one (the white reply mark before its time). */
  repliedTo?: boolean;
  edited?: boolean;
};

export type PhotoMessage = Base & {
  kind: "photo";
  side: Side;
  src: string;
  status?: Status;
};

export type VoiceMessage = Base & {
  kind: "voice";
  side: Side;
  /** How long the sound is, in seconds. */
  seconds: number;
  /** Where the sound is; none on `/demo`, which plays a sample sound. */
  src?: string;
  status?: Status;
};

export type VideoMessage = Base & {
  kind: "video";
  side: Side;
  src: string;
  /** How long the video is, in seconds; 0 while it is not known. */
  seconds: number;
  status?: Status;
};

export type FileMessage = Base & {
  kind: "file";
  side: Side;
  src: string;
  name: string;
  /** The file's size, in bytes, when it is known (the chat backend does not send it). */
  bytes?: number;
  /** The MIME type ("application/pdf"), when the browser knows it. */
  mime?: string;
  status?: Status;
};

export type LocationMessage = Base & {
  kind: "location";
  side: Side;
  lat: number;
  lng: number;
  /** How close the fix is, in metres, when the device says. */
  accuracy?: number;
  status?: Status;
};

export type CallMessage = Base & {
  kind: "call";
  side: Side;
  tone: CallTone;
  /** The card's width in the file (its words are set in XD's own metrics). */
  width: number;
  sub: "callBack" | "minutes" | "noAnswer";
  /** A video call; a voice call when not set. */
  video?: boolean;
  minutes?: string;
  /** "12:56 | 3 Ring" after the time. */
  rings?: string;
};

/** A product shared into the chat (D-36b: kept, no XD board). */
export type ProductMessage = Base & {
  kind: "product";
  side: Side;
  name: string;
  /** The product's picture, as a full URL. */
  image: string;
  /** The product page's slug: `/[lang]/products/<slug>`. */
  slug: string;
  status?: Status;
};

/** The "this message was deleted" placeholder (D-36b: kept, no XD board). */
export type DeletedMessage = Base & { kind: "deleted"; side: Side };

/** The pale red note under a missed call (`– 44`). */
export type NoteMessage = Base & { kind: "note"; text: string };

/**
 * The pill between two days: "TODAY", "YESTERDAY" (the design's two), or the
 * date of an older day, already written in the page's language.
 */
export type DayMessage = Base & { kind: "day" } & (
    | { label: "YESTERDAY" | "TODAY"; date?: undefined }
    | { label?: undefined; date: string }
  );

export type ChatMessage =
  | TextMessage
  | PhotoMessage
  | VoiceMessage
  | VideoMessage
  | FileMessage
  | LocationMessage
  | CallMessage
  | ProductMessage
  | DeletedMessage
  | NoteMessage
  | DayMessage;

/** A message that can be sent, swiped, answered and forwarded. */
export type Openable =
  | TextMessage
  | PhotoMessage
  | VoiceMessage
  | VideoMessage
  | FileMessage
  | LocationMessage;

const OPENABLE_KINDS: ReadonlySet<ChatMessage["kind"]> = new Set([
  "text",
  "photo",
  "voice",
  "video",
  "file",
  "location",
]);

export const isOpenable = (m: ChatMessage): m is Openable =>
  OPENABLE_KINDS.has(m.kind);

/** The words a row or a quote uses for a message that is not text. */
export type PreviewWords = {
  photo: string;
  voice: string;
  video: string;
  file: string;
  location: string;
};

/** A message that can be held for its menu: everything but a day pill and a deleted message. */
export type Holdable = Openable | CallMessage | ProductMessage | NoteMessage;

export const isHoldable = (m: ChatMessage): m is Holdable =>
  m.kind !== "day" && m.kind !== "deleted";

/** A message I sent, whose status can move on. */
export const isOwn = (m: ChatMessage): m is Openable =>
  isOpenable(m) && m.side === "out";

/** Someone the shopper can chat with. */
export type Contact = {
  id: string;
  name: string;
  phone: string;
  /** The contact's picture; none shows the grey box with the initials. */
  photo?: string;
  initials: string;
};

/** A phone-book person who is not on Trydos: no chat, only an invite. */
export type InviteContact = Contact & {
  /** The full number for the WhatsApp and Telegram links; empty when the number is not a real one. */
  fullPhone: string;
};

/** "MW" from "Marie Winter": the first letter of the first two words. */
export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

export type ChatThread = {
  id: string;
  /** Who the chat is with (a `Contact` id). */
  contact: string;
  /** The grey box with the initials instead of the photo (row 2 of `– 41`). */
  initials?: boolean;
  /** Unread messages; the row shows the count and the open-letter mark. */
  unread: number;
  /** The file's "Typing…" row (`– 41`, row 3). */
  typing?: boolean;
  /** The contact is typing right now. */
  typingNow?: boolean;
  /** What the contact does right now, when it is not typing. */
  doing?: "recording" | "sendingFile";
  /** When the contact was last on the app; "online" for now (the real chat only). */
  presence?: "online" | { seen: string };
  /** The chat of an order with its delivery worker: no video call, no contact page, no Forward. */
  orderChat?: boolean;
  /** Row 4 of `– 41`: the "Send …" list in place of a preview. */
  attachments?: boolean;
  /** The delivery mark before the preview, when the last message is mine. */
  mark?: DeliveryMark;
  pinned?: boolean;
  muted?: boolean;
  /** Put away by the swipe cell Archive: out of the list, in the archived sheet. */
  archived?: boolean;
  /** I blocked the contact (`– 45`: Block / UnBlock). */
  blocked?: boolean;
  /** One of us blocked the other: no one can send, so the composer is hidden (D-36a). */
  blockedEitherWay?: boolean;
  /** The contact may not call me (`– 45`: Enable Call / Disable Call). */
  callsDisabled?: boolean;
  /** The preview and time the row shows once the chat moved on from the file's sample. */
  preview?: string;
  time?: string;
  /** Orders the rows: a bigger number is a newer chat. */
  lastAt: number;
  messages: ChatMessage[];
};

export type ChatState = {
  chats: ChatThread[];
  /** The Calls tab. */
  calls: CallRow[];
  /** The numbers on the Chats and Calls tabs; empty shows none. */
  /**
   * The numbers on the Chats and Calls tabs, and the conversation's back
   * number when no other chat is unread; empty shows none.
   */
  counts: { chats: string; calls: string; unread: string };
  /** The shopper: the small photo at the start of the conversation. */
  me: { photo?: string; initials: string };
  /** Everyone the shopper can start a chat with. */
  contacts: Contact[];
  /** The tags a message can carry. */
  categories: Category[];
  /** The chat opened last: its row carries the purple line and bar. */
  active: string;
  /** The chat whose conversation is on the screen now, if any. */
  viewing: string | null;
  /** The clock `lastAt` is read from. */
  tick: number;
};

export type ChatAction =
  | { type: "open"; chat: string }
  | { type: "leave" }
  | {
      type: "send";
      chat: string;
      message: Openable;
      /** The chat the message answers, for the reply mark. */
      replyTo?: string;
    }
  | { type: "receive"; chat: string; message: Openable }
  | { type: "typing"; chat: string; on: boolean }
  | { type: "status"; chat: string; id: string; status: Status }
  | {
      type: "deleteMessage";
      chat: string;
      id: string;
      /** Delete for everyone (the real chat only); for me when not set. */
      forAll?: boolean;
    }
  | { type: "editMessage"; chat: string; id: string; text: string }
  | {
      type: "forward";
      from: string;
      id: string;
      to: string;
      /** The copy's own id and time. */
      as: { id: string; time: string };
    }
  | { type: "pin"; chat: string }
  | { type: "unread"; chat: string }
  | { type: "mute"; chat: string }
  | { type: "block"; chat: string }
  | { type: "calls"; chat: string }
  | { type: "archive"; chat: string }
  | { type: "unarchive"; chat: string }
  | { type: "deleteChat"; chat: string }
  /**
   * Tags a message. On `/demo` the tag replaces the one before, and `null`
   * takes it off. In the real chat a message carries several: the tag is put
   * on, or taken off when I had it; `null` takes all of mine off. `add` only
   * puts on (a typed tag I already have stays).
   */
  | { type: "category"; chat: string; id: string; category: string | null; add?: boolean }
  /** Sets a reminder on a message (ms since the epoch), or clears it with `null`. */
  | { type: "remind"; chat: string; id: string; at: number | null }
  /** Put an emoji on a message; the emoji it already carries takes it off. */
  | { type: "react"; chat: string; id: string; emoji: string }
  | { type: "addContact"; contact: Contact }
  | {
      /** Opens the chat with a contact: the one there is, or a new empty one. */
      type: "newChat";
      contact: string;
      /** The new chat's own id and time, when one is made. */
      as: { id: string; time: string };
    };

/**
 * The contact a chat is with. A chat whose contact is not in the list gets
 * an empty contact with the chat's contact id, never another person.
 */
export function contactOf(state: ChatState, chat: ChatThread): Contact {
  return (
    state.contacts.find((c) => c.id === chat.contact) ?? {
      id: chat.contact,
      name: "",
      phone: "",
      initials: "",
    }
  );
}

/**
 * The chat a screen of one chat shows: the one on screen, else the marked
 * row, else the first chat. When a chat is on screen by id (`viewing`, the
 * chat a URL names) but is not loaded yet, there is none: the screen waits
 * for that chat and never shows another one in its place.
 */
export function chatOnScreen(state: ChatState): ChatThread | undefined {
  const id = state.viewing ?? state.active;
  const chat = state.chats.find((c) => c.id === id);
  if (chat || state.viewing) return chat;
  return state.chats[0];
}

/** Newest first, the pinned ones before the rest. */
const byPlace =(a: ChatThread, b: ChatThread) => {
  if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
  return b.lastAt - a.lastAt;
};

/** The rows in the order the list shows them: pinned first, then the newest. The archived ones are not in it. */
export function orderedChats(chats: ChatThread[]): ChatThread[] {
  return chats.filter((c) => !c.archived).sort(byPlace);
}

/** The archived chats, newest first. */
export function archivedChats(chats: ChatThread[]): ChatThread[] {
  return chats.filter((c) => c.archived).sort(byPlace);
}

/** Does the person's name hold the words, or their number the digits? Everyone matches an empty search. */
export function matchesPerson(person: Contact, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle || person.name.toLowerCase().includes(needle)) return true;
  // "0944…" and "+963 944…" are one number: the zero of the country is left out.
  const digits = /^[\d\s()+-]+$/.test(needle) ? needle.replace(/\D/g, "").replace(/^0+/, "") : "";
  return digits !== "" && person.phone.replace(/\D/g, "").includes(digits);
}

/** The contacts with no chat yet. */
export const freeContacts = (contacts: Contact[], chats: ChatThread[]): Contact[] =>
  contacts.filter((c) => !c.id.startsWith("order-") && !chats.some((chat) => chat.contact === c.id));

/** The words of a message that a search can find. */
export function searchableText(m: ChatMessage): string {
  switch (m.kind) {
    case "text":
    case "note":
      return m.text;
    case "file":
      return m.name;
    default:
      return "";
  }
}

/** The ids of the messages whose words hold `query`, in the chat's order; none for an empty query. */
export function searchMessages(chat: ChatThread, query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return chat.messages
    .filter((m) => searchableText(m).toLowerCase().includes(needle))
    .map((m) => m.id);
}

/** The messages of a chat that carry a reminder, soonest first. */
export function pendingReminders(state: ChatState): { chat: string; id: string; at: number }[] {
  return state.chats
    .flatMap((c) =>
      c.messages
        .filter((m) => m.reminderAt !== undefined)
        .map((m) => ({ chat: c.id, id: m.id, at: m.reminderAt as number })),
    )
    .sort((a, b) => a.at - b.at);
}

/** What a row shows of a message. */
export function previewOf(m: Openable, words: PreviewWords) {
  if (m.kind === "text") return m.text;
  if (m.kind === "file") return `${words.file}: ${m.name}`;
  return words[m.kind];
}

/** The English words used when the screens give none (tests, the seed). */
export const PLAIN_WORDS: PreviewWords = {
  photo: "Photo",
  voice: "voice message",
  video: "Video",
  file: "File",
  location: "Location",
};

/** A size in bytes as "812 KB" / "2.4 MB", the way a file card shows it. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/**
 * The room above a message when the seed gives none: 2 px under a message
 * from the same side, 12 px after anything else.
 */
export function gapAbove(messages: ChatMessage[], i: number): number {
  const m = messages[i];
  if (m.gap !== undefined) return m.gap;
  if (i === 0) return 16;
  const prev = messages[i - 1];
  if (m.kind === "day" || prev.kind === "day") return 12;
  if (m.kind === "note") return 0;
  if ("side" in m && "side" in prev && m.side === prev.side) {
    // A voice or call block is its own group; a text after a text is tight.
    if (m.kind === "text" && prev.kind === "text") return 2;
    return 12;
  }
  return 12;
}

/** Now, as "12:56". */
export const clockNow = (d = new Date()) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** The times the reminder sheet offers, from `now`: in 20 minutes, 1 hour, 3 hours, tomorrow at 9, a week on at 9. */
export function reminderOptions(
  now = new Date(),
): { key: "In 20 minutes" | "In 1 hour" | "In 3 hours" | "Tomorrow" | "Next week"; at: number }[] {
  const at9 = (daysOn: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysOn);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
  };
  return [
    { key: "In 20 minutes", at: now.getTime() + 20 * 60 * 1000 },
    { key: "In 1 hour", at: now.getTime() + 60 * 60 * 1000 },
    { key: "In 3 hours", at: now.getTime() + 3 * 60 * 60 * 1000 },
    { key: "Tomorrow", at: at9(1) },
    { key: "Next week", at: at9(7) },
  ];
}

/** A reminder's time as the flag prints it: "14:30" today, "23 Oct 09:00" on another day. */
export function reminderLabel(at: number, locale = "en", now = new Date()): string {
  const d = new Date(at);
  const time = clockNow(d);
  if (d.toDateString() === now.toDateString()) return time;
  // The day before the month, as the app's English (gb) writes it.
  const lang = locale.split("-").pop() || "en";
  const tag = lang === "en" ? "en-GB" : lang;
  let day: string;
  try {
    day = d.toLocaleDateString(tag, { day: "numeric", month: "short" });
  } catch {
    day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  return `${day} ${time}`;
}

/**
 * The day pill for a message sent at `at`: "TODAY", "YESTERDAY", or the date
 * of an older day ("23 Oct"; "23 Oct 2025" in another year), in the page's
 * language. Decided by the owner on 2026-11-04.
 */
export function dayPill(
  at: number,
  locale = "en",
  now = new Date(),
): { label: "YESTERDAY" | "TODAY" } | { date: string } {
  const d = new Date(at);
  if (d.toDateString() === now.toDateString()) return { label: "TODAY" };
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return { label: "YESTERDAY" };
  const lang = locale.split("-").pop() || "en";
  const tag = lang === "en" ? "en-GB" : lang;
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== now.getFullYear()) options.year = "numeric";
  try {
    return { date: d.toLocaleDateString(tag, options) };
  } catch {
    return { date: d.toLocaleDateString("en-GB", options) };
  }
}

let counter = 0;
/** An id no other message has. */
export const newId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;
