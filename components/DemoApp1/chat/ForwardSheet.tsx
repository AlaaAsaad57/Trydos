"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import { motion } from "framer-motion";
import React, { useEffect, useRef, useState } from "react";
import { orderedChats, type ChatThread, type Contact } from "./chatModel";
import { C, ROW, fill, textTop } from "../demo1Layout";
import { Icon, Sheet, Stroke, Txt, Under } from "../ui";
import PageEdge from "./PageEdge";
import { ContactFace } from "./NewChatSheet";
import { PickRow } from "./PickSheet";
import { matchesPerson, freeContacts } from "./chatModel";

/**
 * "Forward to": the sheet that picks the chat a message goes to. The demo's
 * bottom sheet (`Sheet`) with the chat rows in the list's manner — the
 * photo (radius 15), the name 14 Medium, the preview 12 Regular grey — 60 px
 * tall each, 12 px from both edges, on the `#FCFCFC` card the contact's
 * rows use. A search field over them finds a chat or a contact by name or
 * number, and the contacts with no chat yet follow the chats (the real chat
 * only).
 */
export default function ForwardSheet({
  open,
  chats,
  contacts,
  except,
  onPick,
  onPickContact,
  more,
  onMore,
  onClose,
  t,
}: {
  open: boolean;
  chats: ChatThread[];
  contacts: Contact[];
  /** The chat the message is in: it is not offered. */
  except: string;
  onPick: (chat: string) => void;
  /** A contact with no chat yet was picked; without it only chats are offered. */
  onPickContact?: (contact: string) => void;
  /** The chat backend may hold more chats: the list's end asks for them. */
  more?: boolean;
  onMore?: () => void;
  onClose: () => void;
  t: (key: DemoKey) => string;
}) {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  const who = (chat: ChatThread) =>
    contacts.find((c) => c.id === chat.contact) ?? { id: chat.contact, name: "", phone: "", initials: "" };
  // The delivery worker's chat of an order takes no forwarded message.
  const rows = orderedChats(chats).filter(
    (c) => c.id !== except && !c.orderChat && matchesPerson(who(c), query),
  );
  const people = onPickContact ? freeContacts(contacts, chats).filter((c) => matchesPerson(c, query)) : [];
  return (
    <Sheet open={open} onClose={onClose} y={360} testId="demo-forward-sheet">
      <Txt center size={16} weight="medium" mt={textTop(30, 16) - 8}>
        {t("Forward to")}
      </Txt>
      <div
        className="flex items-start shrink-0"
        style={{ marginTop: 14, marginInlineStart: 12, width: fill(12), height: 38, borderRadius: 12, background: C.field }}
      >
        <Icon name="searchGlass" ml={9.5} mt={9.5} />
        <input
          data-pw="demo-forward-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search")}
          aria-label={t("Search")}
          className="block bg-transparent outline-none font-normal grow min-w-0 placeholder:text-[#8D8D8D]"
          style={{ marginInline: 12, marginTop: 7, height: 24, fontSize: 14, color: C.ink, padding: 0, border: 0 }}
        />
      </div>
      <Under testId="demo-forward-list" scrollRef={list}>
        {rows.length === 0 && people.length === 0 && (
          <Txt center size={14} color={C.grey} mt={24}>
            {t("No results")}
          </Txt>
        )}
        {rows.map((chat, i) => {
          const contact = who(chat);
          const initials = chat.initials || !contact.photo;
          return (
          <motion.button
            key={chat.id}
            type="button"
            data-pw={`demo-forward-row-${chat.id}`}
            whileTap={{ scale: 0.985 }}
            onClick={() => onPick(chat.id)}
            className="flex items-center shrink-0 cursor-pointer text-start"
            style={{
              marginTop: i === 0 ? 16 : 2,
              marginInlineStart: ROW.x,
              width: fill(ROW.x),
              height: 60,
              borderRadius: ROW.radius,
              background: C.card,
            }}
          >
            <span
              className="relative block shrink-0 overflow-hidden flex-col"
              style={{
                marginInlineStart: 8,
                width: 44,
                height: 44,
                borderRadius: 15,
                background: initials ? C.field : undefined,
              }}
            >
              {initials ? (
                <Txt center size={12} weight="medium" mt={textTop(27, 12)}>
                  {contact.initials}
                </Txt>
              ) : (
                <img
                  src={contact.photo}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <Stroke color={C.line} width={0.3} radius={15} />
            </span>
            <span className="flex flex-col min-w-0 grow" style={{ marginInlineStart: 12, marginInlineEnd: 12 }}>
              <Txt size={14} weight="medium" className="overflow-hidden whitespace-nowrap" style={{ textOverflow: "ellipsis" }}>
                {contact.name}
              </Txt>
              <Txt
                size={12}
                color={C.grey}
                className="overflow-hidden"
                style={{ textOverflow: "ellipsis" }}
              >
                {chat.preview ?? ""}
              </Txt>
            </span>
          </motion.button>
          );
        })}
        {people.map((contact, i) => (
          <PickRow
            key={contact.id}
            testId={`demo-forward-contact-${contact.id}`}
            first={rows.length === 0 && i === 0}
            onClick={() => onPickContact?.(contact.id)}
          >
            <ContactFace contact={contact} />
          </PickRow>
        ))}
        {more && !query && onMore && <PageEdge onReach={onMore} count={rows.length} root={list} testId="demo-forward-more" />}
      </Under>
    </Sheet>
  );
}
