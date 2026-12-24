"use client";

import React, { useEffect, useRef, useState } from "react";
import { Skeleton } from "components/Server/Skeleton";
import ProductRating from "components/Server/product/ProductRating";
import { GetProductDeliveryTimes } from "services/products";
import { LogError, translateFunction } from "utils/functions";
import { showErrorNotification } from "store/notifications/reducer";
import { PRODUCT_EVENTS, trackPosthog } from "utils/posthogEvents";
import XdIcon from "../../DemoApp/XdIcon";
import type { DemoKey } from "../../DemoApp/demoKeys";
import { C, ROW, fill, lineBox, textTop } from "../demo1Layout";
import PageEdge from "../chat/PageEdge";
import type { CardLike, ProductView, QuestionCardData, ReviewCardData, RichLine } from "../productData";
import { Sheet, Stroke, Txt, Under } from "../ui";
import { useProductAlerts } from "components/products/useProductAlerts";
import { useProductMarks } from "components/products/useProductMarks";
import AskSheet from "./AskSheet";
import type { CardActions } from "../useCardActions";
import { Rich, type T } from "./ListingParts";
import { Chip, OrderMenuSheet, type ActionItem } from "./OrderActionSheets";

/**
 * The sheets of a product's page that the XD file has no board for: every
 * review or question, the stars, and the delivery statistics. They use the
 * page's own card (#FCFCFC, round 15, a 0.3 px purple line) and its 11 px
 * lines, in the demo's bottom sheet.
 */

const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;
const LINE_9 = { fontSize: 9, lineHeight: `${lineBox(9)}px` } as const;
/** The room between two lines of a long text: the file's 16 px. */
const TEXT_11 = { fontSize: 11, lineHeight: "16px" } as const;

function Title({ title, text }: { title: string; text?: string }) {
  return (
    <>
      <Txt center size={16} weight="medium" mt={textTop(30, 16) - 8}>
        {title}
      </Txt>
      {text && (
        <p className="font-normal text-center shrink-0" style={{ marginTop: 6, paddingInline: 24, color: C.grey, ...TEXT_11 }}>
          {text}
        </p>
      )}
    </>
  );
}

/** What draws a card's heart (the page's own). */
export type SheetLikes = React.ComponentType<{ like: CardLike; t: T; top: number }>;

type AnyCard = ReviewCardData | QuestionCardData;

/** One person's words, as tall as the text: photo, name, date, variant and every line. */
function Words({
  avatar,
  name,
  date,
  line,
  text,
  textId,
  menu,
}: {
  textId?: string;
  avatar: string;
  name: React.ReactNode;
  date: string;
  line: string;
  text: string;
  menu?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col w-full" style={{ padding: "8px 8px 0", color: C.ink }}>
      <div className="flex items-center" style={{ gap: 6 }}>
        <span className="relative block shrink-0 overflow-hidden rounded-full" style={{ width: 14, height: 14 }}>
          <img src={avatar} alt="" width={14} height={14} className="block w-full h-full object-cover" />
        </span>
        <span className="font-normal min-w-0 overflow-hidden whitespace-nowrap text-ellipsis" style={LINE_11}>
          {name}
        </span>
        <span className="font-normal whitespace-nowrap ms-auto" style={{ color: C.grey, ...LINE_11 }}>
          {date}
        </span>
        {menu}
      </div>
      {line && (
        <span className="font-medium" style={{ marginTop: 6, ...LINE_11 }}>
          {line}
        </span>
      )}
      <p dir="auto" data-pw={textId} className="font-normal whitespace-pre-line break-words" style={{ marginTop: 6, textAlign: "start", ...TEXT_11 }}>
        {text}
      </p>
    </div>
  );
}

function CardBox({ children, testId, id, replied }: { children: React.ReactNode; testId: string; id: string; replied: boolean }) {
  return (
    <li
      data-pw={testId}
      data-comment-id={id}
      data-has-reply={replied}
      className="relative flex flex-col shrink-0"
      style={{ marginTop: 4, marginInlineStart: ROW.x, width: fill(ROW.x), borderRadius: 15, background: "#FCFCFC" }}
    >
      {children}
      <Stroke color={C.purple} width={0.3} radius={15} />
    </li>
  );
}

/** The likes hold their own place from the card's top; here they sit in a line under the words. */
function LikeLine({ like, Likes, t, children }: { like: CardLike; Likes: SheetLikes; t: T; children?: React.ReactNode }) {
  return (
    <div className="relative flex items-center w-full" style={{ height: 27, paddingInlineEnd: 11 }}>
      <Likes top={8} like={like} t={t} />
      <span className="flex items-center ms-auto" style={{ gap: 6, color: C.ink, ...LINE_9 }}>
        {children}
      </span>
    </div>
  );
}

/** A card's three dots: translate, and edit or delete the shopper's own. */
export function CardMenuMark({ onClick, t, style }: { onClick: () => void; t: T; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      aria-label={t("More options")}
      data-pw="demo-product-card-menu"
      onClick={onClick}
      className="shrink-0 cursor-pointer active:opacity-60 [-webkit-tap-highlight-color:transparent]"
      style={{ width: 38, height: 38, padding: 12, margin: -12, ...style }}
    >
      <XdIcon name="productMore" size={14} />
    </button>
  );
}

/** Every review or every question of the product, with the filters the search found in them. */
export function CardsSheet({
  open,
  onClose,
  kind,
  filters,
  read,
  toCard,
  shown,
  first,
  Likes,
  onMenu,
  t,
}: {
  open: boolean;
  onClose: () => void;
  kind: "reviews" | "questions";
  /**
   * The cards this shopper wrote on this page now. Search shows them only
   * seconds later, so they come first here, as on the page's own row.
   */
  first?: readonly AnyCard[];
  filters: readonly string[];
  read: (filter: string | null, offset: unknown) => Promise<{ comments: any[]; offset: unknown }>;
  toCard: (comment: any) => AnyCard;
  /** Puts the shopper's own changes on the cards. */
  shown: (cards: AnyCard[]) => AnyCard[];
  Likes: SheetLikes;
  onMenu: (card: AnyCard) => void;
  t: T;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const [cards, setCards] = useState<AnyCard[]>([]);
  const [offset, setOffset] = useState<unknown>(null);
  const [state, setState] = useState<"loading" | "failed" | "ready">("loading");
  const list = useRef<HTMLDivElement>(null);
  /** The newest read: an older one that comes late is dropped. */
  const latest = useRef(0);

  const load = async (from: unknown) => {
    const mine = ++latest.current;
    setState("loading");
    try {
      const page = await read(filter, from);
      if (mine !== latest.current) return;
      const fresh = page.comments.map(toCard);
      setCards((now) => (from ? [...now, ...fresh.filter((card) => !now.some((old) => old.id === card.id))] : fresh));
      setOffset(page.comments.length > 0 ? page.offset : null);
      setState("ready");
    } catch (error) {
      if (mine !== latest.current) return;
      LogError({ error, scenario: `Error In reading every card of the ${kind} in CardsSheet` });
      setState("failed");
    }
  };
  useEffect(() => {
    if (!open) return;
    setCards([]);
    setOffset(null);
    void load(null);
    return () => {
      latest.current += 1;
    };
  }, [open, filter]);

  // A filter is the search's own list: the new cards show with no filter only.
  const mine = filter === null ? (first ?? []) : [];
  const rows = shown([...mine, ...cards.filter((card) => !mine.some((own) => own.id === card.id))]);
  return (
    <Sheet open={open} onClose={onClose} y={120} testId={`demo-product-all-${kind}`}>
      <Title title={t(kind === "reviews" ? "Buyers Comment" : "FAQ Buyer & Seller")} />
      {filters.length > 0 && (
        <div
          data-pw="demo-product-card-filters"
          className="flex shrink-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ marginTop: 14, gap: 6, paddingInline: ROW.x }}
        >
          {filters.map((name) => (
            <Chip key={name} label={name} active={filter === name} onPress={() => setFilter(filter === name ? null : name)} />
          ))}
        </div>
      )}
      <Under testId={`demo-product-all-${kind}-list`} scrollRef={list}>
        <ul className="flex flex-col p-0 list-none" style={{ paddingTop: 10 }}>
          {rows.map((card) => {
            const answer = "answer" in card ? card.answer : undefined;
            return (
              <CardBox key={card.id} id={card.id} replied={!!answer} testId={kind === "reviews" ? "demo-product-full-review" : "demo-product-full-question"}>
                <Words
                  avatar={card.avatar}
                  name={
                    kind === "questions" ? (
                      <Rich text={t("<b>Q</b> {name}")} values={{ name: card.name }} />
                    ) : (
                      <span className="font-medium">{card.name}</span>
                    )
                  }
                  date={card.date}
                  line={card.variant}
                  text={card.text}
                  textId={kind === "questions" ? "demo-product-question-text" : "demo-product-review-text"}
                  menu={<CardMenuMark onClick={() => onMenu(card)} t={t} />}
                />
                <LikeLine like={card.like} Likes={Likes} t={t}>
                  {"rating" in card && (
                    <>
                      <span role="img" aria-label={`${card.rating}/5`}>
                        <ProductRating rating={card.rating} size={10.3} />
                      </span>
                      {card.facts}
                      {card.recommends && t("recommend it")}
                    </>
                  )}
                </LikeLine>
                {kind === "questions" && (
                  <>
                    <span aria-hidden="true" className="block shrink-0" style={{ height: 0.5, marginInline: 8, background: C.line }} />
                    {answer ? (
                      <>
                        <Words
                          avatar={answer.avatar}
                          name={<Rich text={t("<b>a</b> {name}")} values={{ name: answer.name }} />}
                          date={answer.date}
                          line={answer.greeting}
                          text={answer.text}
                          textId="demo-product-answer-text"
                        />
                        <LikeLine like={answer.like} Likes={Likes} t={t} />
                      </>
                    ) : (
                      <p className="font-normal" style={{ padding: "8px 8px 10px", color: C.grey, ...LINE_11 }}>
                        {t("Waiting Seller Reply...")}
                      </p>
                    )}
                  </>
                )}
              </CardBox>
            );
          })}
        </ul>
        {state === "loading" &&
          Array.from({ length: 3 }, (_, i) => (
            <div key={i} data-pw="demo-product-cards-skeleton" aria-busy="true" className="shrink-0" style={{ marginTop: 4, marginInline: ROW.x }}>
              <Skeleton width="100%" height={111} borderRadius={15} />
            </div>
          ))}
        {state === "failed" && (
          <button
            type="button"
            data-pw="demo-product-cards-retry"
            onClick={() => void load(offset)}
            className="shrink-0 self-center cursor-pointer font-medium active:opacity-60"
            style={{ padding: 16, color: C.blue, ...LINE_11 }}
          >
            {t("Load More")}
          </button>
        )}
        {state === "ready" && rows.length === 0 && !offset && (
          <Txt center size={13} color={C.grey} mt={24}>
            {t("There is No Comments Yet..")}
          </Txt>
        )}
        {state === "ready" && Boolean(offset) && (
          <PageEdge onReach={() => void load(offset)} count={cards.length} root={list} testId="demo-product-cards-more" />
        )}
      </Under>
    </Sheet>
  );
}

const STAR_WORDS: readonly DemoKey[] = ["Very Bad", "Bad", "Normal", "Good", "Very Good"];

/** How many buyers gave each number of stars. */
export function RatingSheet({ open, onClose, view, t }: { open: boolean; onClose: () => void; view: ProductView; t: T }) {
  return (
    <Sheet open={open} onClose={onClose} y={500} fit testId="demo-product-rating-sheet">
      <Title title={t("Buyers Product Rate")} />
      <div className="flex items-center justify-center shrink-0" style={{ marginTop: 14, gap: 10, color: C.ink, ...LINE_11 }}>
        <ProductRating rating={view.stats.stars} size={20} />
        {view.stats.raters && <Rich text={t("<b>{count} </b>buyer Rate")} values={{ count: view.stats.raters }} />}
      </div>
      <ul className="flex flex-col p-0 list-none shrink-0" style={{ marginTop: 18, paddingInline: 20, paddingBottom: 40, gap: 12 }}>
        {(view.ratings ?? []).map((row) => (
          <li key={row.stars} data-pw={`demo-product-rating-${row.stars}`} className="flex items-center font-normal" style={{ gap: 10, color: C.ink, ...LINE_11 }}>
            <span role="img" aria-label={`${row.stars}/5`} className="shrink-0">
              <ProductRating rating={row.stars} size={14} />
            </span>
            <ShareBar share={row.share} />
            <span className="shrink-0" style={{ minWidth: 90 }}>
              <span className="font-bold">{row.count}</span> {t(STAR_WORDS[row.stars - 1])}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** A thin bar, `share` (0 – 1) of it full: the page's size bars. */
function ShareBar({ share }: { share: number }) {
  return (
    <span className="relative block grow" style={{ height: 5, borderRadius: 5, background: "#FCFCFC" }}>
      <Stroke color={C.line} width={0.5} radius={2.5} />
      <span className="absolute top-0 h-full" style={{ insetInlineStart: 0, width: `${share * 100}%`, borderRadius: 5, background: C.ink }} />
    </span>
  );
}

/** The statistics show days 1 to 10; anything longer is in the last row. */
const DAY_ROWS = 10;

/** In how many days this product's orders arrived. */
export function DeliverySheet({
  open,
  onClose,
  productId,
  days,
  line,
  t,
  body,
}: {
  open: boolean;
  onClose: () => void;
  productId: string;
  /** The expected days, as the page says them. */
  days: number;
  line: RichLine;
  t: T;
  body: T;
}) {
  /** The orders of each day row; null until the backend answered. */
  const [orders, setOrders] = useState<number[] | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!open || asked.current) return;
    asked.current = true;
    trackPosthog(PRODUCT_EVENTS.DELIVERY_STATS_VIEWED, { product_id: productId, expected_days: days });
    void GetProductDeliveryTimes({ productId }).then(
      (rows) => {
        const counts = Array.from({ length: DAY_ROWS }, () => 0);
        for (const row of rows ?? []) {
          const day = Math.min(DAY_ROWS, Math.max(1, Number(row?.days_count) || 0));
          counts[day - 1] += Number(row?.orders_count) || 0;
        }
        setOrders(counts);
      },
      (error) => {
        LogError({ error, scenario: "Error In reading the delivery times in DeliverySheet" });
        setOrders([]);
      },
    );
  }, [open]);
  const total = (orders ?? []).reduce((sum, n) => sum + n, 0);
  return (
    <Sheet open={open} onClose={onClose} y={360} fit testId="demo-product-delivery-sheet">
      <Title title={t("Expected Shipping & delivery Date")} />
      <p className="font-normal text-center shrink-0" style={{ marginTop: 10, paddingInline: 20, color: C.purple, ...TEXT_11 }}>
        <Rich text={line.text} values={line.values} />
      </p>
      <p className="flex justify-center font-normal shrink-0" style={{ marginTop: 10, gap: 4, color: C.ink, ...LINE_11 }}>
        {t("Shipping Company")}
        <span className="font-bold">Trydos</span>
      </p>
      <div className="flex flex-col shrink-0" style={{ marginTop: 18, paddingInline: 20, paddingBottom: 40, gap: 10 }}>
        {orders !== null && total === 0 ? (
          <p data-pw="demo-product-delivery-none" className="font-normal text-center" style={{ color: C.grey, ...TEXT_11 }}>
            {body("No orders of this product have arrived yet")}
          </p>
        ) : (
          <>
            <p className="font-normal" style={{ color: C.ink, ...TEXT_11 }}>
              {body("In how many days the last orders arrived")}
            </p>
            {Array.from({ length: DAY_ROWS }, (_, i) => {
              const share = total > 0 ? (orders?.[i] ?? 0) / total : 0;
              return orders === null ? (
                <Skeleton key={i} width="100%" height={14} borderRadius={5} />
              ) : (
                <div key={i} data-pw={`demo-product-delivery-day-${i + 1}`} className="flex items-center font-normal" style={{ gap: 10, color: C.ink, ...LINE_11 }}>
                  <span className="shrink-0" style={{ width: 24 }}>
                    <bdi dir="ltr">{i + 1 === DAY_ROWS ? `+${DAY_ROWS}` : i + 1}</bdi>
                  </span>
                  <ShareBar share={share} />
                  <span className="font-bold shrink-0 text-end" style={{ width: 32 }}>
                    {Math.round(share * 100)}%
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>
    </Sheet>
  );
}

/**
 * The page's more mark: share, the alerts, the checklist and compare, with the
 * old "More" sheet's requests. The bells open it on its alerts.
 */
export function MoreSheet({
  open,
  onClose,
  product,
  lang,
  onShare,
  t,
}: {
  open: "more" | "alerts" | null;
  onClose: () => void;
  product: Record<string, any>;
  lang: string;
  onShare: () => void;
  t: T;
}) {
  const marks = useProductMarks(product, lang);
  const alerts = useProductAlerts(product);
  const [step, setStep] = useState(open);
  useEffect(() => {
    if (open) setStep(open);
  }, [open]);
  useEffect(() => {
    if (!open || step !== "alerts") return;
    // Nothing to list: the sheet would be a title over nothing, so it says so and closes.
    void alerts.load().then((listed) => {
      if (listed) return;
      showErrorNotification(translateFunction("Something went wrong"));
      onClose();
    });
  }, [open, step]);
  const bells: ActionItem[] = alerts.types.map((type) => ({
    key: type.topic,
    label: type.showed_name,
    current: alerts.isOn(type),
    busy: alerts.loading,
    onPress: () => void alerts.toggle(type),
    testId: "notify-type",
  }));
  return (
    <>
      <OrderMenuSheet
        open={open !== null && step === "more"}
        onClose={onClose}
        title={t("More Options")}
        testId="demo-product-more"
        items={[
          { key: "share", label: t("Share"), onPress: onShare, testId: "demo-product-more-share" },
          { key: "alerts", label: t("Notify Me About The Product When"), onPress: () => setStep("alerts"), testId: "demo-product-more-alerts" },
          {
            key: "checklist",
            label: t("Add To My Checklist"),
            current: marks.inWishlist,
            busy: marks.wishlistLoading,
            onPress: () => void marks.toggleWishlist(),
            testId: "add-checkList",
          },
          {
            key: "compare",
            label: t(marks.inCompare ? "Added To Compare" : "Add To Compare"),
            current: marks.inCompare,
            onPress: marks.toggleCompare,
            testId: "add-compare",
          },
        ]}
      />
      <OrderMenuSheet
        open={open !== null && step === "alerts"}
        onClose={onClose}
        title={t("Notify Me About The Product When")}
        testId="demo-product-alerts"
        items={bells}
        top={
          bells.length === 0 && alerts.loading ? (
            <div aria-busy="true" className="flex flex-col w-full" style={{ order: 1, gap: 2, padding: "14px 12px 0" }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} width="100%" height={60} borderRadius={15} />
              ))}
            </div>
          ) : undefined
        }
      />
    </>
  );
}

/** The menu of one card, and the two questions behind it: new words, or delete. */
export function CardMenu({
  card,
  onClose,
  actions,
  t,
}: {
  card: AnyCard | null;
  onClose: () => void;
  actions: CardActions;
  t: T;
}) {
  // The card stays while its sheet slides out.
  const [last, setLast] = useState<AnyCard | null>(card);
  if (card && card !== last) setLast(card);
  const [step, setStep] = useState<"menu" | "edit" | "delete">("menu");
  const [text, setText] = useState("");
  const [stars, setStars] = useState(0);
  const isReview = !!last && "rating" in last;
  const answer = last && "answer" in last ? last.answer : null;
  const close = () => {
    setStep("menu");
    onClose();
  };
  const items: ActionItem[] = !last
    ? []
    : [
        {
          key: "translate",
          label: t(actions.translated(last.id) ? "Show Original" : "Translate"),
          busy: actions.busy,
          onPress: () => void actions.translate(last.id, "comment").then((done) => done && close()),
          testId: "demo-product-card-translate",
        },
        ...(answer
          ? [
              {
                key: "translate-answer",
                label: t(actions.answerTranslated(last.id) ? "Show the original answer" : "Translate the answer"),
                busy: actions.busy,
                onPress: () => void actions.translate(last.id, "seller_reply").then((done) => done && close()),
                testId: "demo-product-answer-translate",
              },
            ]
          : []),
        // A review or a question the seller replied to keeps its words: the reply was given to them.
        ...(last.own && !answer && !last.replied
          ? [
              {
                key: "edit",
                label: t("Edit"),
                onPress: () => {
                  setText(actions.ownText(last));
                  setStars("rating" in last ? last.rating : 0);
                  setStep("edit");
                },
                testId: "demo-product-card-edit",
              },
            ]
          : []),
        ...(last.own
          ? [{ key: "delete", label: t("Delete"), danger: true, onPress: () => setStep("delete"), testId: "demo-product-card-delete" }]
          : []),
      ];
  const words = text.trim();
  const same = !!last && words === actions.ownText(last).trim() && (!("rating" in last) || stars === last.rating);
  return (
    <>
      <OrderMenuSheet
        open={!!card && step === "menu"}
        onClose={close}
        title={t("More Options")}
        items={items}
        testId="demo-product-card-menu-sheet"
      />
      <AskSheet
        open={!!card && step === "edit"}
        title={t(isReview ? "Rate Your Experience" : "Edit Your Question")}
        main={{
          label: t(isReview ? "Update Rating" : "Update Question"),
          busy: actions.busy,
          disabled: !words || same || (isReview && stars < 1),
          onPress: () => {
            if (last) void actions.edit(last, words, isReview ? stars : undefined).then((done) => done && close());
          },
          testId: "demo-product-card-save",
        }}
        other={{ label: t("Cancel"), onPress: close, testId: "demo-product-card-edit-cancel" }}
        onClose={close}
        testId="demo-product-card-edit-sheet"
      >
        <div className="flex flex-col w-full shrink-0">
          {isReview && (
            <div className="flex justify-center" style={{ marginTop: 14, gap: 10 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star}/5`}
                  data-pw={`demo-product-card-star-${star}`}
                  onClick={() => setStars(star)}
                  className="flex items-center justify-center cursor-pointer"
                  style={{ width: 34, height: 34 }}
                >
                  <XdIcon name={star <= stars ? "orderStarFilled" : "orderStarOutline"} size={28} />
                </button>
              ))}
            </div>
          )}
          <textarea
            dir="auto"
            data-pw="demo-product-card-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Add your comment")}
            aria-label={t("Add your comment")}
            rows={4}
            className="block bg-transparent outline-none font-normal resize-none"
            style={{ marginTop: 14, marginInline: 12, padding: 12, borderRadius: 15, background: C.field, border: 0, fontSize: 16, color: C.ink }}
          />
        </div>
      </AskSheet>
      <AskSheet
        open={!!card && step === "delete"}
        title={t("Delete Comment")}
        text={t("Are you sure you want to delete this comment?")}
        main={{
          label: t("Delete"),
          busy: actions.busy,
          danger: true,
          onPress: () => {
            if (last) void actions.remove(last.id).then((done) => done && close());
          },
          testId: "demo-product-card-delete-confirm",
        }}
        other={{ label: t("Cancel"), onPress: close, testId: "demo-product-card-delete-cancel" }}
        onClose={close}
        testId="demo-product-card-delete-sheet"
      />
    </>
  );
}
