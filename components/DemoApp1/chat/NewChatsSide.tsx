"use client";

import { AnimatePresence, motion } from "framer-motion";
import React from "react";
import type { ChatThread, Contact } from "./chatModel";
import { CHAT } from "./chatTheme";
import { C, COLUMN_W, EDGE_ANCHOR } from "../demo1Layout";
import { Stroke, Txt } from "../ui";

/**
 * The other chats with new messages, beside the page column on a computer
 * (no XD board): the chat rows' photo at 44 px with the unread count on its
 * corner. A tap opens that chat in place. On a phone there is no room, and
 * the count in the head says it.
 */
export default function NewChatsSide({
  chats,
  contacts,
  onOpen,
}: {
  chats: readonly ChatThread[];
  contacts: readonly Contact[];
  onOpen: (chat: string) => void;
}) {
  return (
    <div className="md:hidden" style={{ ...EDGE_ANCHOR, zIndex: 5 }}>
      <div
        data-pw="demo-chat-side"
        className="absolute flex flex-col"
        style={{ top: 64, insetInlineEnd: `calc(${COLUMN_W} / 2 + 12px)`, gap: 10 }}
      >
        <AnimatePresence initial={false}>
          {chats.slice(0, 8).map((chat) => {
            const who = contacts.find((c) => c.id === chat.contact);
            return (
              <motion.button
                key={chat.id}
                type="button"
                layout
                data-pw={`demo-chat-side-${chat.id}`}
                aria-label={who?.name}
                title={who?.name}
                onClick={() => onOpen(chat.id)}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                whileTap={{ scale: 0.94 }}
                className="relative block shrink-0 cursor-pointer"
                style={{ width: 44, height: 44 }}
              >
                <span
                  className="absolute inset-0 flex items-center justify-center overflow-hidden"
                  style={{ borderRadius: 15, background: C.field }}
                >
                  {who?.photo ? (
                    <img src={who.photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
                  ) : (
                    <Txt size={12} weight="medium">
                      {who?.initials ?? ""}
                    </Txt>
                  )}
                </span>
                <Stroke color={C.line} width={0.3} radius={15} />
                <span
                  className="absolute flex items-center justify-center"
                  style={{ top: -6, insetInlineEnd: -6, minWidth: 18, height: 18, paddingInline: 5, borderRadius: 9, background: CHAT.unreadCount }}
                >
                  <Txt size={10} weight="medium" color={C.white}>
                    {String(chat.unread)}
                  </Txt>
                </span>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
