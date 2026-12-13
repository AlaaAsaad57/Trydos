// The store page's next pages. The server action is the seam.
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GetProducts = vi.fn();
vi.mock("serverRequests/listing", () => ({
  GetProducts: (...args: any[]) => GetProducts(...args),
}));
vi.mock("utils/gtag", () => ({ GAevent: () => {} }));

import { useListingPages } from "components/DemoApp1/useListingPages";

// jsdom has no IntersectionObserver: here the end of the list is always near.
class AtTheEnd {
  constructor(private onChange: (entries: any[]) => void) {}
  observe() {
    this.onChange([{ isIntersecting: true }]);
  }
  disconnect() {}
}

/** The hook with its end marker in the page, as the store page draws it. */
function Listing(props: Parameters<typeof useListingPages>[0]) {
  const { end } = useListingPages(props);
  return <div ref={end} />;
}

const page = (id: number) => ({
  products: [{ id }],
  productIds: [id],
  GA_PRODUCTS_LIST: [{ item_id: id }],
  offset: [id],
  total_size: 20,
  pit_id: null,
  isAnalyzed: { name: "dress" },
});

describe("useListingPages (the store page's next pages)", () => {
  beforeEach(() => {
    GetProducts.mockReset();
    vi.stubGlobal("IntersectionObserver", AtTheEnd);
  });

  // Every page builds its search-by-meaning list from the text it gets. With the
  // analysed name on page 2, the two pages came from two different lists.
  it("sends the shopper's own words on every page of a search, not the analysed name", async () => {
    GetProducts.mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(2));
    render(
      <Listing
        session="|a red dress"
        lang="sy-en"
        currency={null}
        filters={{ search_text: "a red dress" }}
        search="a red dress"
        seed={{ products: [], offset: [], pitId: null, recommendedOffset: null, analytics: [] }}
        fetchFirst
        listName="Filters-Page"
        sizes={null}
      />,
    );

    await waitFor(() =>
      expect(GetProducts.mock.calls.length, "page 2 was never asked for").toBeGreaterThan(1),
    );
    expect(
      GetProducts.mock.calls[1][0].parsedFilters.search_text,
      "page 2 did not send the shopper's own words, so its search-by-meaning list differs from page 1's",
    ).toBe("a red dress");
  });
});
