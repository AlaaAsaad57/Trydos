import { openChatFromList } from "components/Chat/openChatFromList";
import { useAppStore } from "store";
import {
  ArchiveChannel,
  CancelMessageReminder,
  EditMessageApi,
  MarkChannelUnread,
  MuteChat,
  PinnChat,
  SetMessageReminder,
  SetUserBlocked,
  ToggleMessageTag,
  deleteChat as DeleteChatApi,
} from "store/chat/actions";
import { DeleteMessage } from "store/chat/chatUtils";
import { isPinLimitReached } from "store/chat/reducer";
import { showErrorNotification } from "store/notifications/reducer";
import { translateFunction } from "utils/functions";
import type { Channel, Message } from "utils/types/chat";
import { normalizeTag, type ChatAction } from "./chatModel";
import { peerOf, unreadOf } from "./chatMapper";

/**
 * What a screen action does to the real chat. Stage 6, step 3b.
 *
 * Each action calls the same live actions, in the same order, as the old
 * chat UI does (components/Chat/components/ChatOptions.tsx, ChatInfo.tsx and
 * the message menus). An action on a chat or a message that is not loaded
 * does nothing. Actions with no chat backend yet (reactions CH-1, disable
 * calls CH-4) say "Soon available" (A-8).
 */

const sameId = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);

/** The chat with this id: the open one first (it holds the most messages), then the lists. */
export function findChannel(id: string): Channel | undefined {
  const { activeChat, data, archivedChats } = useAppStore.getState();
  return [activeChat, ...(data ?? []), ...(archivedChats ?? [])].find((c) => sameId(c?.id, id)) ?? undefined;
}

const findMessage = (chat: Channel | undefined, id: string): Message | undefined =>
  chat?.messages?.find((m) => sameId(m.id, id));

const myId = () => useAppStore.getState().userChat?.id;

/** The tags I put on a message: design labels, the old chat's tags and my own words alike. */
const myTagsOf = (m: Message | undefined): string[] =>
  (m?.tags ?? [])
    .filter((tag) => tag.count > 0 && tag.user_ids?.some((u) => sameId(u, myId())))
    .map((tag) => tag.tag);

export type ActionHelpers = {
  /** Shows a short word to the shopper (the screens' toast). */
  say: (text: string) => void;
};

export async function runChatAction(action: ChatAction, { say }: ActionHelpers): Promise<void> {
  const state = useAppStore.getState();
  switch (action.type) {
    case "open": {
      const chat = findChannel(action.chat);
      if (chat) openChatFromList(chat);
      return;
    }
    case "leave":
      state.openChat(null);
      return;
    case "pin": {
      const chat = findChannel(action.chat);
      const mine = chat?.channel_members?.find((m) => sameId(m.user_id, myId()));
      if (!chat || !mine) return;
      const pinned = Number(mine.pin) === 1;
      // Only 3 chats may be pinned. Unpin always works.
      if (!pinned && isPinLimitReached(state.data)) {
        showErrorNotification(translateFunction("only 3 pinned chats allowed"));
        return;
      }
      PinnChat({ id: chat.id, value: !pinned, member_id: mine.id });
      state.pinChat({ id: chat.id, value: !pinned, member_id: mine.id });
      return;
    }
    case "mute": {
      const chat = findChannel(action.chat);
      const mine = chat?.channel_members?.find((m) => sameId(m.user_id, myId()));
      if (!chat || !mine) return;
      const muted = Number(mine.mute) === 1;
      MuteChat({ id: chat.id, value: !muted, member_id: mine.id });
      state.muteChat({ id: chat.id, value: !muted, member_id: mine.id });
      return;
    }
    case "unread": {
      const chat = findChannel(action.chat);
      if (!chat) return;
      // "Read" is the same call as opening the chat: `/watched` clears the counter.
      if (unreadOf(chat, myId()) > 0) state.watchChannel(chat.id);
      else await MarkChannelUnread(chat.id);
      return;
    }
    case "block": {
      const chat = findChannel(action.chat);
      const peer = chat ? peerOf(chat, myId()) : undefined;
      if (!chat || !peer) return;
      await SetUserBlocked(chat.id, peer.user_id, peer.is_blocked !== 1);
      return;
    }
    case "archive":
    case "unarchive": {
      if (!findChannel(action.chat)) return;
      await ArchiveChannel(action.chat, action.type === "archive");
      return;
    }
    case "deleteChat": {
      const chat = findChannel(action.chat);
      if (!chat) return;
      DeleteChatApi(chat.id);
      state.deleteChat({ id: chat.id });
      return;
    }
    case "deleteMessage": {
      const chat = findChannel(action.chat);
      // A call of the Calls tab: its chat, or its message, may not be loaded.
      if (state.calls?.some((c: { id: unknown }) => sameId(c.id, action.id)) && !findMessage(chat, action.id)) {
        DeleteMessage(action.chat, action.id, false);
        state.deleteCall(action.id);
        return;
      }
      if (!findMessage(chat, action.id)) return;
      // For everyone only on a message I sent, as the old menu (OptionsMenu.tsx).
      const mine = sameId(findMessage(chat, action.id)?.sender_user_id, myId());
      DeleteMessage(chat.id, action.id, !!action.forAll && mine);
      // A call's row in the Calls tab turns into a deleted row (a message is in no call log).
      state.deleteCall(action.id);
      return;
    }
    case "editMessage": {
      const chat = findChannel(action.chat);
      const message = findMessage(chat, action.id);
      const text = action.text.trim();
      if (!message || !text || !sameId(message.sender_user_id, myId())) return;
      await EditMessageApi(chat.id, message.id, text);
      return;
    }
    case "category": {
      // As the old chat's tag picker (MessageTagPicker.tsx on `development`): a
      // tag is free text, a message carries several, and one call toggles one
      // tag. The chat backend answers with the message's tags, and the store
      // takes them.
      const chat = findChannel(action.chat);
      const message = findMessage(chat, action.id);
      if (!message) return;
      const mine = myTagsOf(message);
      if (action.category === null) {
        // "None": every tag I put on goes, one call each. A failed call stops the rest.
        for (const tag of mine) {
          if (!(await ToggleMessageTag(chat.id, message.id, tag))) return;
        }
        return;
      }
      const tag = normalizeTag(action.category);
      if (!tag) return;
      // A toggle would take my own tag off, so a typed tag I already have is left alone.
      if (action.add && mine.includes(tag)) return;
      await ToggleMessageTag(chat.id, message.id, tag);
      return;
    }
    case "remind": {
      const chat = findChannel(action.chat);
      const message = findMessage(chat, action.id);
      if (!message) return;
      if (action.at !== null) await SetMessageReminder(chat.id, message.id, new Date(action.at));
      else if (message.reminder?.id) await CancelMessageReminder(chat.id, message.id, message.reminder.id);
      return;
    }
    case "react":
    case "calls":
      // No chat backend yet: reactions (CH-1), disable calls (CH-4).
      say(translateFunction("Soon available"));
      return;
    default:
      // send, receive, typing, status, forward, newChat and addContact come
      // from the chat itself or have their own helpers (step 3c).
      return;
  }
}
