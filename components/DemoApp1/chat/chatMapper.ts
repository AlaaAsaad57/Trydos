import { isValidPhoneNumber } from "libphonenumber-js";
import { getCallDirection, getChatName, showDate } from "components/Chat/chatsFunctions";
import { canonicalPhone, type PhoneRegion } from "components/Chat/contactPhone";
import { sortMessages } from "store/chat/messageOrder";
import { toMediaUrl } from "utils/mediaUrl";
import { GetImageUrl } from "utils/tinyUtils";
import type { Channel, Member, Message } from "utils/types/chat";
import {
  CHAT_LABELS,
  clockNow,
  dayPill,
  initialsOf,
  orderedChats,
  previewOf,
  type CallRow,
  type ChatMessage,
  type ChatState,
  type ChatThread,
  type Contact,
  type DeliveryMark,
  type MessageLabel,
  type MessageTimes,
  type InviteContact,
  type PreviewWords,
  type Side,
  type Status,
} from "./chatModel";

/**
 * Turns the live chat data (`store/chat`, `utils/types/chat`) into the shapes
 * the new chat screens draw (chatModel.ts). Stage 6, step 2.
 *
 * Pure: it reads only what it is given. It follows the old chat's rules, so a
 * chat shows the same on both: the ticks of `getMessageStatus`
 * (store/chat/chatUtils.tsx), the order of `sortMessages`, the call direction
 * of `getCallDirection`, the name of `getChatName` and the row time of
 * `showDate` (components/Chat/chatsFunctions.tsx).
 */

/** The words a row or a quote uses, in the page's language. */
export type MapWords = PreviewWords & {
  /** "Product" */
  product: string;
  /** "this message was deleted" */
  deleted: string;
  /** "Voice Call" */
  voiceCall: string;
  /** "Video Call" */
  videoCall: string;
};

export type MapContext = {
  /** The signed-in user's chat id (`userChat.id`). */
  myId: string | number;
  words: MapWords;
  /** The page's locale ("sy-en"), for the day pills. */
  locale?: string;
  now?: Date;
  /** The row's time. The old chat's rule by default (`showDate`). */
  rowTime?: (createdAt: string) => string;
  /** The chat's name. The old chat's rule by default (`getChatName`). */
  chatName?: (chat: Channel) => string;
  /** The call message that rings or runs now, if any: it is not missed. */
  liveCallId?: string | number | null;
  /** The chat backend's clock, for "Online" and "Last seen". */
  serverTime?: string | number | Date | null;
};

/** The other person is "Online" when they were on the app in the last 5 minutes (the old header's rule). */
const ONLINE_MS = 5 * 60 * 1000;

/**
 * The words a chat writes to Firebase while someone is busy in it. They stay
 * English there: every client, the mobile app too, reads the same value.
 */
export const BUSY_WORDS = { typing: "Typing...", recording: "Recording...", sendingFile: "Sending file..." } as const;

/**
 * Is this the chat of an order with its delivery worker?
 *
 * A chat from the list says so with `order_chat_participant_id`. The stand-in
 * chat an incoming call builds (utils/NotificationHandler.ts) has no such id.
 * It sets `isPrivate` for every caller, a friend too, so that flag alone
 * proves nothing: only a worker's stand-in also carries the stored marker
 * name "Delivery Worker".
 */
export const isOrderChat = (chat: Channel) => {
  if (chat.order_chat_participant_id) return true;
  const standIn = chat as Channel & { isPrivate?: unknown; channel_name?: unknown };
  return !!standIn.isPrivate && standIn.channel_name === "Delivery Worker";
};

/** The call card widths of the design (`– 44`), by tone. */
const CALL_CARD_WIDTH = { missed: 195, incoming: 213, outgoing: 217 } as const;

const sameId = (a: unknown, b: unknown) => String(a) === String(b);

const timeOf = (createdAt: unknown) => new Date(createdAt as string).getTime();

/** The other person in a chat: the member who is not me. */
export const peerOf = (chat: Channel, myId: string | number): Member | undefined =>
  chat.channel_members?.find((m) => !sameId(m.user_id, myId));

/** The words of a text or shared-product message (`message_content.content`). */
const contentOf = (m: Message): string =>
  !Array.isArray(m.message_content) && m.message_content
    ? (m.message_content.content ?? "")
    : "";

/** The first file of a media message. */
const fileOf = (m: Message): { file_path?: string; file_name?: string } | undefined =>
  m.message_files?.[0] ??
  (Array.isArray(m.message_content) ? m.message_content[0] : undefined);

/** The shared product: its content is a JSON list with one product. */
const productOf = (
  m: Message,
): { product_name?: string; product_image_url?: string; product_slug?: string } | null => {
  try {
    const list = JSON.parse(contentOf(m));
    return Array.isArray(list) && list[0] ? list[0] : null;
  } catch {
    return null;
  }
};

const isDeleted = (m: Message) => m.auth_message_status?.is_deleted === 1;

const isCall = (m: Message) =>
  m.message_type?.name === "VoiceCall" || m.message_type?.name === "VideoCall";

/**
 * The unread count of a row, by the old row's rule (`unreadCount` / `isNew`
 * in components/Chat/chatsFunctions.tsx): messages from the other person that
 * I have not watched, not calls, not deleted for all. A chat I marked unread
 * by hand counts at least 1. The backend's `total_unread_message_count` is not
 * used, as in the old row.
 */
export function unreadOf(chat: Channel, myId: string | number): number {
  const unwatched = (chat.messages ?? []).filter(
    (m) =>
      !isCall(m) &&
      !sameId(m.sender_user_id, myId) &&
      m.message_status?.find((s) => sameId(s.user_id, myId))?.is_watched === false &&
      m.auth_message_status?.delete_for_all === false,
  );
  return Math.max(unwatched.length, chat.marked_unread ? 1 : 0);
}

/** The ticks of a message I sent, from the other member's status. A clock until the chat backend has it. */
export function statusOf(m: Message, myId: string | number): Status {
  if (m.mid) return "sending";
  const theirs = m.message_status?.find((s) => !sameId(s.user_id, myId));
  if (theirs?.is_watched === true && theirs.watched_at) return "read";
  if (theirs?.is_received === 1 && theirs.received_at) return "delivered";
  return "sent";
}

/**
 * The chat backend's "arrived" and "seen" times read 3 hours early, and the
 * store writes its own the same way (`getAdjustedDateString` in
 * store/chat/reducer.ts). The old chat adds the 3 hours back when it shows
 * them (`getMessageTime(…, false)` in store/chat/chatUtils.tsx); so does this.
 */
const STATUS_TIME_SHIFT_MS = 3 * 60 * 60 * 1000;

/** A status time of the chat backend as a moment, with the 3 hours put back. */
const statusMoment = (at: string) => new Date(new Date(at).getTime() + STATUS_TIME_SHIFT_MS);

/**
 * How one time of "Message info" reads (item 5.12). `at` is the moment; the
 * page gives `locale` ("sy-en") and `now`. `dayPill` in chatModel.ts already
 * knows "today", "yesterday" and how a date reads in the page's language.
 */
export function infoClock(at: Date, locale = "en", now = new Date()): string {
  // TODO(human): decide what a time that is not from today shows.
  // Now every time is the clock only ("14:05"), also for a message of last week.
  return clockNow(at);
}

/**
 * When a message I sent went out, arrived and was seen: the same three times,
 * under the same conditions, as the old chat's hover dates
 * (components/Chat/components/messages/MessageHoverDates.tsx on `development`).
 */
export function timesOf(
  m: Message,
  myId: string | number,
  locale?: string,
  now?: Date,
): MessageTimes {
  const theirs = Array.isArray(m.message_status)
    ? m.message_status.find((s) => !sameId(s.user_id, myId))
    : undefined;
  const read = (at: Date) => infoClock(at, locale, now);
  return {
    sent: read(new Date(m.created_at)),
    ...(theirs?.is_received === 1 && theirs.received_at ? { received: read(statusMoment(theirs.received_at)) } : {}),
    ...(theirs?.is_watched && theirs.watched_at ? { seen: read(statusMoment(theirs.watched_at)) } : {}),
  };
}

/** What a row or a quote says of a message. */
export function wordsOf(m: Message, words: MapWords): string {
  if (isDeleted(m)) return words.deleted;
  switch (m.message_type?.name) {
    case "TextMessage":
      return contentOf(m);
    case "ImageMessage":
      return words.photo;
    case "VideoMessage":
      return words.video;
    case "VoiceMessage":
      return words.voice;
    case "FileMessage":
      return previewOf({ kind: "file", id: "", time: "", side: "in", src: "", name: fileOf(m)?.file_name ?? "" }, words);
    case "ShareProduct":
      return productOf(m)?.product_name || words.product;
    case "VoiceCall":
      return words.voiceCall;
    case "VideoCall":
      return words.videoCall;
    default:
      return "";
  }
}

/**
 * One live message as the screen's message, or null for a type the screens
 * do not know.
 */
export function toMessage(
  m: Message,
  ctx: MapContext,
  answered: ReadonlySet<string> = new Set(),
): ChatMessage | null {
  const id = String(m.id || m.mid);
  const side: Side = sameId(m.sender_user_id, ctx.myId) ? "out" : "in";
  const time = clockNow(new Date(m.created_at));
  if (isDeleted(m)) return { kind: "deleted", id, time, side };

  const own = side === "out";
  const pending = !!m.mid;
  // Every tag somebody still has on the message: a design label, a tag the
  // old chat suggested, or free text. Several at once (the old chat's rule).
  const tags: MessageLabel[] = (m.tags ?? [])
    .filter((tag) => tag.count > 0)
    .map((tag) => ({
      id: tag.tag,
      mine: !!tag.user_ids?.some((u) => sameId(u, ctx.myId)),
      count: tag.count,
    }));
  const parent = m.parent_message;
  const remindAt = m.reminder?.remind_at ? timeOf(m.reminder.remind_at) : NaN;
  const base = {
    id,
    time,
    ...(tags.length > 0 ? { tags } : {}),
    ...(own && !pending && !isCall(m) ? { info: timesOf(m, ctx.myId, ctx.locale, ctx.now) } : {}),
    ...(Number.isNaN(remindAt) ? {} : { reminderAt: remindAt }),
    ...(pending ? { pending: true } : {}),
    ...(m.is_forward === 1 ? { forwarded: true } : {}),
    ...(parent ? { replyTo: { id: String(parent.id), text: wordsOf(parent, ctx.words) } } : {}),
  };
  const status = own ? statusOf(m, ctx.myId) : undefined;
  const file = fileOf(m);
  // The chat backend saves a file as a path with no host; the media base is
  // added only to show it. An old full URL, a blob: preview and the voice
  // marker "false" stay as they are (_specs/media-paths-without-host).
  const src = String(toMediaUrl(file?.file_path ?? ""));

  if (isCall(m)) {
    const tone = getCallDirection(
      m.sender_user_id,
      ctx.myId,
      m.duration_in_seconds,
      ctx.liveCallId != null && sameId(ctx.liveCallId, m.id),
    );
    const seconds = Number(m.duration_in_seconds) || 0;
    return {
      ...base,
      kind: "call",
      side,
      tone,
      width: CALL_CARD_WIDTH[tone],
      sub: tone === "missed" ? "callBack" : seconds > 0 ? "minutes" : "noAnswer",
      ...(seconds > 0 ? { minutes: String(Math.max(1, Math.round(seconds / 60))) } : {}),
      ...(m.message_type.name === "VideoCall" ? { video: true } : {}),
    };
  }

  switch (m.message_type?.name) {
    case "TextMessage": {
      return {
        ...base,
        kind: "text",
        side,
        text: contentOf(m),
        status,
        ...(answered.has(id) ? { repliedTo: true } : {}),
        ...(m.is_edited === 1 ? { edited: true } : {}),
      };
    }
    case "ImageMessage":
      return { ...base, kind: "photo", side, src, status };
    case "VideoMessage":
      return {
        ...base,
        kind: "video",
        side,
        src,
        seconds: Number(m.duration_in_seconds) || 0,
        status,
      };
    case "VoiceMessage":
      return {
        ...base,
        kind: "voice",
        side,
        src,
        seconds: Number(m.duration_in_seconds) || 0,
        status,
      };
    case "FileMessage":
      return {
        ...base,
        kind: "file",
        side,
        src,
        name: file?.file_name ?? "",
        status,
      };
    case "ShareProduct": {
      const product = productOf(m);
      return {
        ...base,
        kind: "product",
        side,
        name: product?.product_name ?? "",
        image: product?.product_image_url ? GetImageUrl(product.product_image_url) : "",
        slug: product?.product_slug ?? "",
        status,
      };
    }
    default:
      return null;
  }
}

/**
 * A chat's messages as the screen draws them: oldest first, with a day pill
 * before the first message of each day.
 */
export function toMessages(messages: Message[] | null | undefined, ctx: MapContext): ChatMessage[] {
  const sorted = sortMessages(messages);
  const answered = new Set(
    sorted.map((m) => m.parent_message_id).filter(Boolean).map(String),
  );
  const out: ChatMessage[] = [];
  let lastDay = "";
  for (const m of sorted) {
    const mapped = toMessage(m, ctx, answered);
    if (!mapped) continue;
    const at = timeOf(m.created_at);
    const day = new Date(at).toDateString();
    if (day !== lastDay) {
      lastDay = day;
      out.push({ kind: "day", id: `day-${mapped.id}`, time: mapped.time, ...dayPill(at, ctx.locale, ctx.now) });
    }
    out.push(mapped);
  }
  return out;
}

/** The person a chat is with, as the screens' contact. */
export function toContact(chat: Channel, ctx: MapContext): Contact {
  const peer = peerOf(chat, ctx.myId);
  const name = (ctx.chatName ?? getChatName)(chat) ?? "";
  // The other member's photo only, as the old row (`getChatPhoto`).
  const photo = peer?.user?.photo_path;
  // A delivery worker's number is never shown, and the worker is a contact of
  // their own: the same person may also be in a normal chat, with a number.
  const worker = isOrderChat(chat);
  return {
    id: worker ? `order-${chat.id}` : String(peer?.user_id ?? `chat-${chat.id}`),
    name,
    phone: worker ? "" : (peer?.user?.mobile_phone ?? chat.mobile_phone ?? ""),
    ...(photo ? { photo: GetImageUrl(photo) } : {}),
    initials: initialsOf(name),
  };
}

/** One live chat as the screens' chat row and conversation. */
export function toThread(chat: Channel, ctx: MapContext): ChatThread {
  const sorted = sortMessages(chat.messages);
  const last = sorted[sorted.length - 1];
  const peer = peerOf(chat, ctx.myId);
  // Pin and mute live on my own member row, not on the chat (store/chat/reducer.ts).
  const mine = chat.channel_members?.find((m) => sameId(m.user_id, ctx.myId));
  // The busy words the chat writes to Firebase; "null" is none. An older
  // client keeps a date in the same place, which is no busy word.
  const busy = (chat as Channel & { status?: unknown }).status;
  const seenAt = chat.activeDate ? timeOf(chat.activeDate) : NaN;
  const serverNow = ctx.serverTime ? timeOf(ctx.serverTime) : Date.now();
  const blocked = !!chat.channel_members?.some((m) => m.is_blocked === 1);
  const mark: DeliveryMark | undefined =
    last && !isDeleted(last) && !isCall(last) && sameId(last.sender_user_id, ctx.myId)
      ? statusOf(last, ctx.myId)
      : undefined;
  return {
    id: String(chat.id),
    contact: toContact(chat, ctx).id,
    unread: unreadOf(chat, ctx.myId),
    ...(busy === BUSY_WORDS.typing ? { typingNow: true } : {}),
    ...(busy === BUSY_WORDS.recording ? { doing: "recording" as const } : {}),
    ...(busy === BUSY_WORDS.sendingFile ? { doing: "sendingFile" as const } : {}),
    ...(Number.isNaN(seenAt) || blocked
      ? {}
      : {
          presence:
            serverNow - seenAt <= ONLINE_MS ? ("online" as const) : { seen: (ctx.rowTime ?? showDate)(chat.activeDate) },
        }),
    ...(isOrderChat(chat) ? { orderChat: true } : {}),
    ...(mark ? { mark } : {}),
    ...(Number(mine?.pin) === 1 ? { pinned: true } : {}),
    ...(Number(mine?.mute) === 1 ? { muted: true } : {}),
    ...(chat.is_archived === 1 ? { archived: true } : {}),
    ...(peer?.is_blocked === 1 ? { blocked: true } : {}),
    ...(blocked ? { blockedEitherWay: true } : {}),
    preview: last ? wordsOf(last, ctx.words) : "",
    time: last ? (ctx.rowTime ?? showDate)(last.created_at) : "",
    lastAt: last ? timeOf(last.created_at) : timeOf(chat.updated_at) || 0,
    messages: toMessages(sorted, ctx),
  };
}

/** A contact from `GET /api/v1/users/my_contacts`, as the store keeps it. */
export type BookContact = {
  id?: number | string;
  name?: string | null;
  mobile_phone?: string | null;
  contact_user?: {
    id: number | string;
    name?: string | null;
    mobile_phone?: string | null;
    photo_path?: string | null;
  } | null;
};

/**
 * A phone-book contact as the screens' contact, or null when the person is
 * not a Trydos user (no `contact_user`): there is no one to chat with.
 */
export function toBookContact(c: BookContact): Contact | null {
  const user = c.contact_user;
  if (!user?.id) return null;
  const name = user.name || c.name || c.mobile_phone || "";
  return {
    id: String(user.id),
    name,
    phone: user.mobile_phone || c.mobile_phone || "",
    ...(user.photo_path ? { photo: GetImageUrl(user.photo_path) } : {}),
    initials: initialsOf(name),
  };
}

/**
 * A phone-book contact to invite, or null for one who is on Trydos, who has no
 * number, or who is the shopper. A phone book keeps local numbers, so they are
 * read in `region`, the region of the shopper's own phone.
 */
export function toInviteContact(c: BookContact, region: PhoneRegion, ownPhone: string): InviteContact | null {
  if (c.contact_user?.id) return null;
  const phone = c.mobile_phone ?? "";
  const full = canonicalPhone(phone, region);
  if (!full || full === ownPhone) return null;
  const name = c.name || phone;
  return {
    id: `book-${c.id ?? full}`,
    name,
    phone,
    initials: initialsOf(name),
    fullPhone: isValidPhoneNumber(`+${full}`) ? full : "",
  };
}

/** What the chat store holds that the screens need. */
export type ChatSource = {
  /** The main list (`data`). */
  chats: Channel[];
  /** The archived list (`archivedChats`). */
  archived: Channel[];
  /** The open chat, with the message pages loaded so far (`activeChat`). */
  open: Channel | null;
  /** The phone-book contacts (`contacts`). */
  book: BookContact[];
  /** The call log (`calls`, from `/api/v1/channels/my_calls`). */
  calls?: CallRecord[];
  /** The shopper (`userChat`). */
  me?: { name?: string | null; photo_path?: string | null } | null;
};

/** A call in the call log: a call message, with its chat when the backend sends it. */
export type CallRecord = Message & { channel?: Channel | null };

/**
 * One call of the log as a Calls tab row. The direction is the old row's
 * (`getCallDirection`): a call I made shows "No Answer" when it never ran. The
 * chat is the call's own when it comes with its members, else the list's copy
 * (the old CallList rule).
 *
 * The chat backend keeps a call the shopper deleted in the log
 * (`auth_message_status.is_deleted`). It keeps its row, with no chat, no
 * contact and no time: the shopper deleted it to hide who and when.
 */
export function toCallRow(
  call: CallRecord,
  chats: Channel[],
  ctx: MapContext,
): { row: CallRow; chat: Channel | null } {
  if (isDeleted(call)) {
    return { chat: null, row: { id: String(call.id), kind: "noAnswer", deleted: true, contact: "", time: "" } };
  }
  const listed = chats.find((c) => sameId(c.id, call.channel_id));
  const chat: Channel =
    (call.channel?.channel_members ? call.channel : listed) ?? call.channel ?? ({ id: call.channel_id } as Channel);
  const seconds = Number(call.duration_in_seconds) || 0;
  const direction = getCallDirection(call.sender_user_id, ctx.myId, seconds);
  const kind = direction === "outgoing" ? (seconds > 0 ? "outgoing" : "noAnswer") : direction;
  return {
    chat,
    row: {
      id: String(call.id),
      kind,
      ...(call.message_type?.name === "VideoCall" ? { video: true } : {}),
      ...(seconds > 0 ? { minutes: String(Math.max(1, Math.round(seconds / 60))) } : {}),
      contact: toContact(chat, ctx).id,
      time: (ctx.rowTime ?? showDate)(call.created_at),
      chat: String(chat.id),
    },
  };
}

/** A missed call I have not seen yet: it counts on the Calls tab. */
const isNewMissed = (call: CallRecord, myId: string | number) =>
  !isDeleted(call) &&
  getCallDirection(call.sender_user_id, myId, call.duration_in_seconds) === "missed" &&
  call.message_status?.find((s) => sameId(s.user_id, myId))?.is_watched === false;

/** A count for a tab: empty for none. */
const countOf = (n: number) => (n > 0 ? String(n) : "");

/**
 * The screens' whole chat state from the store. The open chat wins over its
 * copy in the lists, because it holds the older message pages, and a new
 * chat that is in no list yet is there too. Contacts are
 * the people of the chats first (a chat's name wins), then the phone-book
 * contacts who are Trydos users, never me.
 */
export function toChatState(
  source: ChatSource,
  ctx: MapContext,
  local: { active: string | null; viewing: string | null },
): ChatState {
  const byId = new Map<string, Channel>();
  for (const chat of [...source.chats, ...source.archived]) {
    if (chat?.id != null && !byId.has(String(chat.id))) byId.set(String(chat.id), chat);
  }
  // The open chat is always in: a new chat (`ch-<user id>`) lives only there
  // until its first message is sent.
  if (source.open?.id != null) byId.set(String(source.open.id), source.open);
  const channels = [...byId.values()];
  const chats = channels.map((chat) => toThread(chat, ctx));

  const contacts = new Map<string, Contact>();
  for (const chat of channels) {
    const contact = toContact(chat, ctx);
    if (!contacts.has(contact.id)) contacts.set(contact.id, contact);
  }
  const calls = [...(source.calls ?? [])]
    .sort((a, b) => timeOf(b.created_at) - timeOf(a.created_at))
    .map((call) => toCallRow(call, channels, ctx));
  for (const { chat } of calls) {
    if (!chat) continue;
    const contact = toContact(chat, ctx);
    if (!contacts.has(contact.id)) contacts.set(contact.id, contact);
  }
  for (const entry of source.book) {
    const contact = toBookContact(entry);
    if (contact && contact.id !== String(ctx.myId) && !contacts.has(contact.id)) {
      contacts.set(contact.id, contact);
    }
  }

  const myName = source.me?.name ?? "";
  return {
    chats,
    calls: calls.map((c) => c.row),
    counts: {
      chats: countOf(chats.filter((c) => !c.archived && c.unread > 0).length),
      calls: countOf((source.calls ?? []).filter((c) => isNewMissed(c, ctx.myId)).length),
      unread: "",
    },
    me: {
      ...(source.me?.photo_path ? { photo: GetImageUrl(source.me.photo_path) } : {}),
      initials: initialsOf(myName),
    },
    contacts: [...contacts.values()],
    categories: CHAT_LABELS.map((c) => ({ ...c })),
    active: local.active ?? orderedChats(chats)[0]?.id ?? "",
    viewing: local.viewing,
    tick: 0,
  };
}
