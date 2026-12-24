import { describe, expect, it } from "vitest";
import {
  CHAT_LABELS,
  OWN_LABEL_COLOR,
  labelChoices,
  labelOf,
  labelsOf,
  normalizeTag,
  tagsIn,
  type ChatMessage,
} from "components/DemoApp1/chat/chatModel";

// The tags of a chat message (item 5.8 of UI-MIGRATION-MISSING-FEATURES.md):
// a message carries several, and a tag is one of the design's 5 labels, a tag
// the old chat suggested, or the shopper's own words. These check the pure
// rules, with no screen, no store and no chat backend.

const text = (id: string, over: Partial<ChatMessage> = {}): ChatMessage =>
  ({ kind: "text", id, time: "10:00", side: "in", text: "Hi", ...over }) as ChatMessage;

describe("chat tags — a typed tag", () => {
  it("is trimmed, and cut to 30 characters", () => {
    expect(normalizeTag("  ask Sara  "), "the spaces round a typed tag were kept").toBe("ask Sara");
    expect(normalizeTag("a".repeat(40)), "a typed tag longer than 30 characters was not cut to 30").toBe("a".repeat(30));
  });

  it("counts an emoji as one character, and never cuts one in half", () => {
    const tag = normalizeTag("😀".repeat(31));
    expect(tag, "31 emoji were not cut to 30 whole emoji").toBe("😀".repeat(30));
  });

  it("is empty when only spaces were typed", () => {
    expect(normalizeTag("    "), "a tag of spaces only is not empty").toBe("");
  });
});

describe("chat tags — what a tag shows", () => {
  it("a design label keeps its name and its colour, and its name is translated", () => {
    expect(labelOf("orders"), "the design label 'orders' lost its name, its colour or its 'known' mark").toEqual({
      id: "orders",
      name: "Orders",
      color: "#4A31E7",
      known: true,
    });
  });

  it("a tag the old chat suggested shows its English name (translated), in the grey of an own tag", () => {
    expect(labelOf("todo"), "the old chat's 'todo' tag does not show as a translated 'To do' in grey").toEqual({
      id: "todo",
      name: "To do",
      color: OWN_LABEL_COLOR,
      known: true,
    });
    expect(labelOf("urgent").name, "the old chat's 'urgent' tag lost its name").toBe("Urgent");
    expect(labelOf("done").name, "the old chat's 'done' tag lost its name").toBe("Done");
  });

  it("the shopper's own words show as written, and are not a translation key", () => {
    expect(labelOf("ask Sara"), "an own tag does not show as written, in grey, as not translated").toEqual({
      id: "ask Sara",
      name: "ask Sara",
      color: OWN_LABEL_COLOR,
      known: false,
    });
  });

  it("a word of every object, like 'constructor', is an own tag and not a suggested one", () => {
    expect(labelOf("constructor"), "the own tag 'constructor' was read as a known tag").toEqual({
      id: "constructor",
      name: "constructor",
      color: OWN_LABEL_COLOR,
      known: false,
    });
  });
});

describe("chat tags — the tags of a message and of a chat", () => {
  it("the real chat's message shows its tags list; a /demo message shows its one category as mine", () => {
    const tags = [{ id: "ask Sara", mine: false, count: 1 }];
    expect(labelsOf({ tags, category: "orders" }), "the real chat's tags list did not win over the /demo category").toBe(tags);
    expect(labelsOf({ category: "orders" }), "a /demo category is not shown as my one tag").toEqual([
      { id: "orders", mine: true, count: 1 },
    ]);
    expect(labelsOf({}), "a message with no tag shows tags").toEqual([]);
  });

  it("the chat's tags are every tag its messages carry, each once, first met first", () => {
    const messages: ChatMessage[] = [
      { kind: "day", id: "d1", time: "", label: "TODAY" },
      text("1", { tags: [{ id: "ask Sara", mine: true, count: 1 }] }),
      text("2", { tags: [{ id: "urgent", mine: false, count: 1 }, { id: "ask Sara", mine: false, count: 1 }] }),
      text("3"),
    ];
    expect(tagsIn(messages), "the chat's tags are not 'ask Sara' then 'urgent', each once").toEqual(["ask Sara", "urgent"]);
  });

  it("the sheet offers the design's 5 labels first, then the chat's other tags; a design label is not listed twice", () => {
    const messages: ChatMessage[] = [
      text("1", { tags: [{ id: "ask Sara", mine: true, count: 1 }, { id: "payment", mine: true, count: 1 }] }),
      text("2", { tags: [{ id: "todo", mine: false, count: 1 }] }),
    ];
    expect(
      labelChoices(CHAT_LABELS, messages).map((label) => label.id),
      "the rows are not the design's 5 labels and then 'ask Sara' and 'todo'",
    ).toEqual(["orders", "payment", "shipping", "question", "important", "ask Sara", "todo"]);
  });

  it("with no tag in the chat, the sheet offers the design's labels alone", () => {
    expect(
      labelChoices(CHAT_LABELS, [text("1")]).map((label) => label.id),
      "a chat with no tags offers more or fewer rows than the design's labels",
    ).toEqual(["orders", "payment", "shipping", "question", "important"]);
  });
});
