"use client";

import { useState } from "react";
import { showErrorNotification, showSuccessNotification } from "store/notifications/reducer";
import { DELETE_COMMENT_URL, TRANSLATE_COMMENT_URL, UPDATE_COMMENT_URL } from "utils/endpointConfig";
import { fetchData } from "utils/fetchData";
import { LogError, translateFunction } from "utils/functions";
import { REQUESTS_DATA } from "utils/Requests";
import type { QuestionCardData, ReviewCardData } from "./productData";

/** What this shopper changed on a card since the page was read. */
type Change = {
  text?: string;
  rating?: number;
  /** Deleted: the card is not drawn. */
  gone?: boolean;
  /** The translated words, while they are on show. */
  shown?: string;
  shownAnswer?: string;
};

/**
 * Translate, edit and delete for the review and question cards of a product's
 * page. The requests are the old lists' (comments backend). The changes are
 * kept here by card id, not in the lists: the row on the page and the sheet
 * with every card read the same ones, and search shows a change only seconds
 * later.
 */
export function useCardActions(language: string) {
  const [changes, setChanges] = useState<Record<string, Change>>({});
  const [busy, setBusy] = useState(false);
  const change = (id: string, patch: Change) =>
    setChanges((now) => ({ ...now, [id]: { ...now[id], ...patch } }));

  /** One request at a time; a failure is said and answers false. */
  const run = async (scenario: string, job: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await job();
      return true;
    } catch (error) {
      LogError({ error, scenario });
      showErrorNotification((error as Error)?.message || translateFunction("Something went wrong"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const ask = async (request: Record<string, unknown>) => {
    const answer = await fetchData({ server: "comments", noMessage: true, ...request } as any);
    if (!answer?.success) throw new Error(answer?.message || translateFunction("Something went wrong"));
    return answer;
  };

  /** Shows the words in the page's language, or the first words again. */
  const translate = (id: string, part: "comment" | "seller_reply") => {
    const field = part === "comment" ? "shown" : "shownAnswer";
    if (changes[id]?.[field] !== undefined) {
      change(id, { [field]: undefined });
      return Promise.resolve(true);
    }
    return run("Error In translate in useCardActions", async () => {
      const answer = await ask({
        url: TRANSLATE_COMMENT_URL(id),
        method: "POST",
        body: JSON.stringify({ target_language: language, translate_type: part }),
        reqTitle: REQUESTS_DATA.UPDATE_COMMENT,
      });
      if (answer.translated_text) change(id, { [field]: answer.translated_text });
    });
  };

  const edit = (card: ReviewCardData | QuestionCardData, text: string, rating?: number) =>
    run("Error In edit in useCardActions", async () => {
      await ask({
        url: UPDATE_COMMENT_URL(card.id),
        method: "PUT",
        body: JSON.stringify({
          text,
          rating,
          owner_id: String(card.owner?.id),
          owner_type: String(card.owner?.type),
          comments_images_customer: card.owner?.images ?? [],
        }),
        reqTitle: REQUESTS_DATA.UPDATE_COMMENT,
      });
      change(card.id, { text, rating, shown: undefined });
    });

  const remove = (id: string) =>
    run("Error In remove in useCardActions", async () => {
      await ask({
        url: DELETE_COMMENT_URL(id),
        method: "DELETE",
        reqTitle: REQUESTS_DATA.DELETE_COMMENT,
      });
      change(id, { gone: true });
      showSuccessNotification(translateFunction("Deleted"));
    });

  /** The cards with the shopper's changes on them. */
  const reviews = (cards: readonly ReviewCardData[]): ReviewCardData[] =>
    cards
      .filter((card) => !changes[card.id]?.gone)
      .map((card) => {
        const now = changes[card.id];
        if (!now) return card;
        // `text` may be the translation on show; `ownText` keeps the writer's own words for the edit field.
        const ownText = now.text ?? card.text;
        return { ...card, ownText, text: now.shown ?? ownText, rating: now.rating ?? card.rating };
      });
  const questions = (cards: readonly QuestionCardData[]): QuestionCardData[] =>
    cards
      .filter((card) => !changes[card.id]?.gone)
      .map((card) => {
        const now = changes[card.id];
        if (!now) return card;
        const ownText = now.text ?? card.text;
        return {
          ...card,
          ownText,
          text: now.shown ?? ownText,
          answer: card.answer && { ...card.answer, text: now.shownAnswer ?? card.answer.text },
        };
      });

  return {
    busy,
    reviews,
    questions,
    translate,
    edit,
    remove,
    translated: (id: string) => changes[id]?.shown !== undefined,
    answerTranslated: (id: string) => changes[id]?.shownAnswer !== undefined,
    /** The shopper's own words, never the translation: what the edit field starts with. */
    ownText: (card: { id: string; ownText?: string; text: string }) => changes[card.id]?.text ?? card.ownText ?? card.text,
  };
}

export type CardActions = ReturnType<typeof useCardActions>;
