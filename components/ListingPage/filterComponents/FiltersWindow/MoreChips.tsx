"use client";

import { useState } from "react";
import { Skeleton } from "components/Server/Skeleton";
import { GetNextPageFilters } from "serverRequests/listing";
import { LogError, translateFunction } from "utils/functions";

export type MoreTerm = "categories" | "brands" | "colors" | "sizes";

/** How many values the first read brings: a shorter row has no next page. */
const PAGE = 10;

const idOf = (item: any) => String(item?.slug ?? item);

/**
 * The end of a filter row: the chips of the next pages, and a round "More"
 * chip that reads one page more, until a page brings nothing new. The first
 * read gives only the first 10 values, so without it the 11th brand, colour
 * or size could not be picked.
 */
export default function MoreChips({
  term,
  shown,
  filters,
  country,
  language,
  currency,
  render,
}: {
  term: MoreTerm;
  /** The row's first page. */
  shown: any[];
  /** The filters the first page was read with. */
  filters: any;
  country: string;
  language: string;
  currency: any;
  render: (items: any[]) => React.ReactNode;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [ended, setEnded] = useState(false);
  const [loading, setLoading] = useState(false);

  const readMore = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const response: any = await GetNextPageFilters({
        country,
        language,
        filters,
        filter_offset: page + 1,
        params: null,
        currency,
      });
      // No answer is a failed read, not the end: the chip stays for a new tap.
      if (!response) return;
      const known = new Set([...shown, ...items].map(idOf));
      const fresh = (response[term] ?? []).filter((item: any) => !known.has(idOf(item)));
      setPage(page + 1);
      if (fresh.length === 0) setEnded(true);
      else setItems([...items, ...fresh]);
    } catch (error) {
      LogError({ error, scenario: "Get Next Filters in MoreChips", term });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {items.length > 0 && render(items)}
      {loading ? (
        <div className="shrink-0" data-pw={`filter-more-${term}-skeleton`}>
          <Skeleton width={70} height={70} borderRadius={35} />
        </div>
      ) : (
        !ended &&
        shown.length >= PAGE && (
          <button
            type="button"
            data-pw={`filter-more-${term}`}
            onClick={() => void readMore()}
            className="flex items-center justify-center shrink-0 w-[70px] h-[70px] rounded-full bg-[#F8F8F8] text-[12px] font-medium text-[#388CFF] cursor-pointer active:opacity-60"
          >
            {translateFunction("Load more", language)}
          </button>
        )
      )}
    </>
  );
}
