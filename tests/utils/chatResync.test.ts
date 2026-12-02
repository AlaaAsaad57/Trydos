// utils/chatResync.ts — catchUpChatList.
//
// Called when the chat backend has just saved a push token that is new for
// this device. Messages sent before that save got no push, and the chat may
// already be open (measured 2026-12-02: the chat was open 4–14 s before the
// save on a new browser). So the list must reload — and when a list load is
// already running, it must wait for it: that load may have started before the
// missed messages.
import { beforeEach, describe, expect, it, vi } from "vitest";

let state: any = {};
const listeners = new Set<(s: any) => void>();
vi.mock("store", () => ({
  useAppStore: {
    getState: () => state,
    subscribe: (listener: (s: any) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  },
}));

const getChats = vi.fn();
vi.mock("services/chat", () => ({
  default: { getChats: (...args: any[]) => getChats(...args) },
}));

import { catchUpChatList } from "utils/chatResync";

/** What the store does on a change: new state, then every listener. */
const setState = (patch: any) => {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener(state);
};

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  state = { userChat: { id: 657 }, chat_loading: false };
});

describe("catchUpChatList", () => {
  it("reloads the chat list at once when no load is running", () => {
    catchUpChatList();
    expect(getChats, "the chat list was not reloaded, so messages sent before the token save stay hidden").toHaveBeenCalledWith(true);
  });

  it("waits for a running load to end, then reloads", () => {
    state.chat_loading = true;
    catchUpChatList();
    expect(getChats, "the list reloaded while a load was still running").not.toHaveBeenCalled();
    setState({ chat_loading: false });
    expect(
      getChats,
      "the running load ended but no reload followed; that load may have started before the missed messages",
    ).toHaveBeenCalledWith(true);
  });

  it("stops listening once it has reloaded", () => {
    state.chat_loading = true;
    catchUpChatList();
    setState({ chat_loading: false });
    getChats.mockClear();
    setState({ chat_loading: true });
    setState({ chat_loading: false });
    expect(getChats, "a later load set off another catch-up reload, so the listener was never removed").not.toHaveBeenCalled();
  });

  it("does nothing without a chat user", () => {
    state.userChat = null;
    catchUpChatList();
    expect(getChats, "the chat list was asked for with no chat user").not.toHaveBeenCalled();
  });
});
