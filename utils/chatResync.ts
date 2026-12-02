import { useAppStore } from "store";
import chat from "services/chat";

// Live chat events (new message, read receipt, edit, call) reach an open page
// only as FCM pushes; there is no socket. A push can be lost when the device
// is offline, or when a phone has frozen the tab in the background. Nothing
// sends it again, so the chat list stays out of date until the chat is opened
// again. This reloads the list when the page comes back.

// A short look at another tab does not need a reload: a hidden tab that is
// still online gets its pushes through the service worker. A longer time away
// is when a phone may have frozen the tab.
const MIN_AWAY_MS = 30_000;

const reloadChatList = () => {
  const { userChat, chat_loading } = useAppStore.getState();
  // No chat user: there is no chat. `chat_loading` is true until the first
  // load has finished, and while a load is running. Opening the chat loads the
  // list anyway, so a list that was never loaded needs nothing here.
  if (!userChat?.id || chat_loading) return;
  chat.getChats(true);
};

/**
 * Reloads the chat list after the chat backend has saved a push token that is
 * new for this device (the first "Allow", or a sign-in after a sign-out).
 *
 * Until that save, the chat backend cannot push to this device, but the chat
 * may already be open. Measured on 2026-12-02 with two test accounts on new
 * browsers: the chat was open 4–14 s before the save, and messages sent in
 * that time were missing from the open conversation.
 *
 * Unlike `reloadChatList`, this one does not skip a running load. That load
 * may have started before the missed messages, so it waits for the load to
 * end and then reloads.
 */
export const catchUpChatList = (): void => {
  const { userChat, chat_loading } = useAppStore.getState();
  if (!userChat?.id) return;
  if (!chat_loading) {
    chat.getChats(true);
    return;
  }
  const stop = useAppStore.subscribe((state) => {
    if (state.chat_loading) return;
    stop();
    chat.getChats(true);
  });
};

/** Starts the catch-up listeners. Returns a function that removes them. */
export const installChatResync = (): (() => void) => {
  let hiddenAt: number | null = null;

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      return;
    }
    if (hiddenAt !== null && Date.now() - hiddenAt >= MIN_AWAY_MS) {
      reloadChatList();
    }
    hiddenAt = null;
  };

  window.addEventListener("online", reloadChatList);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    window.removeEventListener("online", reloadChatList);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
};
