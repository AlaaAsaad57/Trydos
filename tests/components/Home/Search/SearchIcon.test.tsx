import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../render";
import { routerSpies } from "../../../mocks/nextNavigation";

// ---- The two search reads (market backend, through server actions) ----------
const GetSearchData = vi.fn();
const GetSearchSuggestion = vi.fn();
vi.mock("serverRequests/Search", () => ({
  GetSearchData: (...a: any[]) => GetSearchData(...a),
  GetSearchSuggestion: (...a: any[]) => GetSearchSuggestion(...a),
}));
const getTrendingSearch = vi.fn();
const getSearchHistory = vi.fn();
const removeSearchHistory = vi.fn();
const logSearch = vi.fn();
vi.mock("services/search", () => ({
  default: {
    getTrendingSearch: () => getTrendingSearch(),
    getSearchHistory: () => getSearchHistory(),
    removeSearchHistory: (removal: unknown) => removeSearchHistory(removal),
    logSearch: (...a: unknown[]) => logSearch(...a),
  },
}));
vi.mock("services/auth", () => ({ default: { UserID: () => "u-1" } }));

const showSuccessNotification = vi.fn();
const showErrorNotification = vi.fn();
vi.mock("store/notifications/reducer", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  showSuccessNotification: (...a: any[]) => showSuccessNotification(...a),
  showErrorNotification: (...a: any[]) => showErrorNotification(...a),
}));
const LogError = vi.fn();
vi.mock("utils/functions", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  LogError: (...a: any[]) => LogError(...a),
}));
const scroll = vi.hoisted(() => ({ DisableScroll: vi.fn(), EnableScroll: vi.fn() }));
vi.mock("utils/tinyUtils", async (importOriginal) => ({ ...(await importOriginal<any>()), ...scroll }));

// ---- Photo search route (search backend + Gemini, through our API route) ----
const photo = vi.hoisted(() => ({ request: vi.fn(), key: (_f: any) => "" }));
vi.mock("components/Home/Search/requestSimilarProducts", async (importOriginal) => {
  const real = await importOriginal<any>();
  photo.key = real.photoFiltersKey;
  return { ...real, requestSimilarProducts: (...a: any[]) => photo.request(...a) };
});
const photoPicture = new Blob(["jpeg"], { type: "image/jpeg" });
/** The chips of the first photo answer (the photo route gives them). */
const photoChips = {
  brands: [{ slug: "nike" }],
  boutiques: [{ slug: "eve" }],
  categories: [],
  related_categories: [],
};
const noChips = { brands: [], boutiques: [], categories: [], related_categories: [] };

// ---- Children: each is its own unit, so here they only expose their callbacks
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<any>, options: any) => {
    loader();
    return ({ setSearchValue, onPhotoResults, filters }: any) => (
      <span>
        {options.loading()}
        {/* Only the voice search fills the box; the photo search has no words. */}
        {setSearchValue && (
          <>
            <button onClick={() => setSearchValue("heard words")}>media value</button>
            <button onClick={() => setSearchValue("")}>media empty</button>
          </>
        )}
        {onPhotoResults && (
          <button
            onClick={() =>
              onPhotoResults({
                products: [{ product_id: 18, name: "Paisley jacket", slug: "jacket", color: "Blue" }],
                chips: photoChips,
                preview: "data:image/jpeg;base64,AA",
                picture: photoPicture,
                filtersKey: photo.key(filters),
              })
            }
          >
            photo results
          </button>
        )}
      </span>
    );
  },
}));
vi.mock("components/Home/Search/SearchVoice", () => ({ default: () => null }));
vi.mock("components/Home/Search/SearchImage", () => ({ default: () => null }));
vi.mock("components/skeleton/IconSkeleton", () => ({ default: () => <i data-testid="icon-skeleton" /> }));
vi.mock("components/Home/Search/SearchHistory", () => ({
  default: ({ options, setOptions, deleteOption }: any) => (
    <div data-testid="history" data-options={JSON.stringify(options)}>
      <button onClick={() => setOptions(options[0])}>history pick</button>
      <button onClick={() => deleteOption(options[0])}>history delete</button>
    </div>
  ),
}));
vi.mock("components/Home/Search/SearchTrending", () => ({
  default: ({ trending, setValue }: any) => (
    <div data-testid="trending" data-count={trending.length}>
      <button onClick={() => setValue("trend word")}>trend pick</button>
    </div>
  ),
}));
vi.mock("components/Home/Search/Results/ProductItem", () => ({
  default: ({ product, onClick, openOnColor }: any) => (
    <button data-open-on-color={String(Boolean(openOnColor))} onClick={() => onClick(product.name)}>
      product {product.name}
    </button>
  ),
}));
vi.mock("components/Home/Search/Results/BrandItem", () => ({
  default: ({ brand, onClick, isActive }: any) => (
    <button data-active={String(isActive)} onClick={onClick}>
      brand {brand.slug}
    </button>
  ),
}));
vi.mock("components/Home/Search/Results/BoutiqueItem", () => ({
  default: ({ boutique, onClick, isActive }: any) => (
    <button data-active={String(isActive)} onClick={onClick}>
      boutique {boutique.slug}
    </button>
  ),
}));
vi.mock("components/Home/Search/Results/CategoryItem", () => ({
  default: ({ category, onClick, isActive }: any) => (
    <span>
      <button data-active={String(isActive)} onClick={() => onClick(category)}>
        category {category.slug}
      </button>
      {category.childes?.map((c: any) => (
        <button key={c.slug} onClick={() => onClick(c)}>
          child {c.slug}
        </button>
      ))}
    </span>
  ),
}));
vi.mock("components/Home/Search/ActiveSearchFilterBar", () => ({
  default: ({ reset, appliedFilters }: any) => (
    <button data-filters={JSON.stringify(appliedFilters)} onClick={reset} data-testid="filter-bar">
      bar reset
    </button>
  ),
}));
vi.mock("components/global/HortiznalScrollBar", () => ({ default: ({ children }: any) => <div>{children}</div> }));
vi.mock("components/global/NextLink", () => ({
  default: ({ href, onClick, children }: any) => (
    <a
      href={href}
      data-testid="apply-search"
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {children}
    </a>
  ),
}));

import SearchIcon from "components/Home/Search/SearchIcon";

// ---- helpers -----------------------------------------------------------------
const input = () => document.querySelector<HTMLInputElement>('[data-pw="inputField"]')!;
const open = async () => {
  await act(async () => fireEvent.click(document.querySelector('[data-pw="searchIcon_mainPage"]')!));
};
/** Let the debounce run and every reply land. */
const settle = async (ms = 1600) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const type = async (text: string) => {
  fireEvent.change(input(), { target: { value: text } });
  await settle();
};
const filtersSent = () => GetSearchData.mock.calls.at(-1)![0].filters;
const filterBar = () => JSON.parse(screen.getByTestId("filter-bar").dataset.filters!);
const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ slug: `${prefix}${i}` }));

const store = () => ({ setIsNavigating: vi.fn(), setEnableSearch: vi.fn(), userProfile: { id: 7 } });

describe("SearchIcon", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    GetSearchData.mockReset().mockResolvedValue({ brands: [], categories: [], boutiques: [], products: [], total_size: 0 });
    GetSearchSuggestion.mockReset().mockResolvedValue({ suggestion: "" });
    getTrendingSearch.mockReset().mockResolvedValue({ popular_search_terms: [{ term: "shoes" }] });
    showSuccessNotification.mockReset();
    showErrorNotification.mockReset();
    LogError.mockReset();
    scroll.DisableScroll.mockReset();
    scroll.EnableScroll.mockReset();
    getSearchHistory.mockReset().mockResolvedValue(["bags"]);
    removeSearchHistory.mockReset().mockResolvedValue(true);
    logSearch.mockReset();
    photo.request.mockReset().mockResolvedValue({ ok: true, status: 200, products: [], chips: noChips });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens the overlay with history and trending words, and reads the initial results without products", async () => {
    const s = store();
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: s });
    expect(input().disabled, "the closed search box took input").toBe(true);
    await open();
    await settle();
    expect(s.setEnableSearch, "the store was not told search is open").toHaveBeenCalledWith(true);
    expect(scroll.DisableScroll, "the page kept scrolling under the overlay").toHaveBeenCalled();
    expect(JSON.parse(screen.getByTestId("history").dataset.options!), "the server's history is not shown").toEqual(["bags"]);
    expect(screen.getByTestId("trending").dataset.count, "the trending words did not load").toBe("1");
    expect(GetSearchData.mock.calls[0][0].noProducts, "the first read asked for products").toBe(true);
    expect(screen.getAllByTestId("icon-skeleton").length > 0, "the image and voice buttons show no skeleton while loading").toBe(true);
    await open();
    expect(scroll.DisableScroll, "a second tap on the open bar locked the scroll again").toHaveBeenCalledTimes(1);
  });

  it("shows photo search results in place of history and trending, and leaves photo mode on a typed word or Clear", async () => {
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    await act(async () => fireEvent.click(screen.getByText("photo results")));
    const block = document.querySelector('[data-pw="photoSearchResults"]');
    expect(block, "the photo results block is missing").not.toBeNull();
    expect(screen.getByText("product Paisley jacket").dataset.openOnColor, "a photo result must open on the matched color").toBe("true");
    expect(block!.querySelector("img")?.getAttribute("src"), "the shopper's photo is not shown").toBe("data:image/jpeg;base64,AA");
    expect(screen.queryByTestId("history"), "history still shows over the photo results").toBeNull();
    expect(screen.queryByTestId("trending"), "trending still shows over the photo results").toBeNull();

    await act(async () => fireEvent.click(screen.getByLabelText("Clear Photo Search")));
    expect(document.querySelector('[data-pw="photoSearchResults"]'), "Clear did not leave photo mode").toBeNull();
    expect(screen.getByTestId("trending"), "trending did not come back after Clear").toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByText("photo results")));
    await type("shoe");
    expect(document.querySelector('[data-pw="photoSearchResults"]'), "a typed word did not leave photo mode").toBeNull();
  });

  describe("photo search with the search box filters", () => {
    const photoMode = async () => {
      // Text search chips; photo mode must not show them.
      GetSearchData.mockResolvedValue({ brands: [{ slug: "adidas" }], boutiques: [{ slug: "text-shop" }], total_size: 3 });
      await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
      await open();
      await settle();
      await act(async () => fireEvent.click(screen.getByText("photo results")));
    };
    const block = () => document.querySelector('[data-pw="photoSearchResults"]');

    it("does not search the photo again while the filters stay the same", async () => {
      await photoMode();
      await settle();
      expect(photo.request, "the photo route was called again with no filter change").not.toHaveBeenCalled();
    });

    it("searches the same photo again with the new filter, and shows the new products", async () => {
      await photoMode();
      photo.request.mockResolvedValue({
        ok: true,
        status: 200,
        products: [{ product_id: 3, name: "Nike jacket", slug: "nike-jacket" }],
        chips: { ...noChips, brands: [{ slug: "nike" }], boutiques: [{ slug: "nike-store" }] },
      });
      await act(async () => fireEvent.click(screen.getByText("brand nike")));
      await settle();
      const sent = photo.request.mock.calls.at(-1)?.[0];
      expect(sent?.picture, "the photo was not sent again").toBe(photoPicture);
      expect(sent?.filters?.brands, "the chosen brand did not reach the photo route").toEqual(["nike"]);
      expect([sent?.language, sent?.country], "the photo route got the wrong language or country").toEqual(["en", "sy"]);
      expect(screen.getByText("product Nike jacket"), "the products found with the filter are not shown").toBeInTheDocument();
      expect(screen.queryByText("product Paisley jacket"), "a product found without the filter still shows").toBeNull();
      expect(screen.getByText("boutique nike-store"), "the chips of the products found with the filter are not shown").toBeInTheDocument();
      expect(screen.queryByText("boutique eve"), "a chip of the products found without the filter still shows").toBeNull();
    });

    it("shows the chips of the photo results, not the text search chips", async () => {
      await photoMode();
      expect(screen.getByText("brand nike"), "the photo results brand chip is missing").toBeInTheDocument();
      expect(screen.getByText("boutique eve"), "the photo results boutique chip is missing").toBeInTheDocument();
      expect(screen.queryByText("brand adidas"), "a text search brand chip shows in photo mode").toBeNull();
      expect(screen.queryByText("boutique text-shop"), "a text search boutique chip shows in photo mode").toBeNull();
    });

    it("does not run the text search while in photo mode, and brings the text chips back on Clear", async () => {
      await photoMode();
      const textSearches = GetSearchData.mock.calls.length;
      await act(async () => fireEvent.click(screen.getByText("brand nike")));
      await settle();
      expect(GetSearchData.mock.calls.length, "a filter change in photo mode ran the text search too").toBe(textSearches);
      await act(async () => fireEvent.click(screen.getByLabelText("Clear Photo Search")));
      await settle();
      expect(GetSearchData.mock.calls.length > textSearches, "leaving photo mode did not run the text search again").toBe(true);
      expect(screen.getByText("brand adidas"), "the text search chips did not come back after Clear").toBeInTheDocument();
    });

    it("shows no Load More in photo mode, because Load More pages the text search", async () => {
      await photoMode();
      photo.request.mockResolvedValue({ ok: true, status: 200, products: [], chips: { ...noChips, brands: many("b", 10) } });
      await act(async () => fireEvent.click(screen.getByText("boutique eve")));
      await settle();
      expect(screen.getByText("brand b9"), "the ten photo brand chips are not shown").toBeInTheDocument();
      expect(screen.queryByText("Load More"), "Load More shows in photo mode").toBeNull();
    });

    it("says no products were found when the filter leaves none, and stays in photo mode", async () => {
      await photoMode();
      await act(async () => fireEvent.click(screen.getByText("boutique eve")));
      await settle();
      expect(block(), "photo mode ended when the filter left no products").not.toBeNull();
      expect(document.querySelector('[data-pw="photoSearchEmpty"]')?.textContent, "the empty message is missing").toMatch(/^no products found$/i);
    });

    it("shows the route's message and drops the old products when the route refuses", async () => {
      await photoMode();
      photo.request.mockResolvedValue({ ok: false, status: 429, products: [], error: "Too many requests. Please try again in a moment." });
      await act(async () => fireEvent.click(screen.getByText("brand nike")));
      await settle();
      expect(String(showErrorNotification.mock.calls.at(-1)?.[0]), "the refusal was not shown").toMatch(/^too many requests. please try again in a moment.$/i);
      expect(screen.queryByText("product Paisley jacket"), "products found without the new filter still show").toBeNull();
    });

    it("shows only the newest answer when two filter changes overlap", async () => {
      await photoMode();
      let finishFirst: (v: any) => void = () => {};
      photo.request
        .mockImplementationOnce(() => new Promise((r) => (finishFirst = r)))
        .mockResolvedValueOnce({ ok: true, status: 200, products: [{ product_id: 5, name: "Newest", slug: "n" }], chips: noChips });
      await act(async () => fireEvent.click(screen.getByText("brand nike")));
      await settle();
      // A chip tap waits for the answer (as in text search), so the second
      // change comes from the filter bar.
      await act(async () => fireEvent.click(screen.getByText("bar reset")));
      await settle();
      await act(async () => finishFirst({ ok: true, status: 200, products: [{ product_id: 4, name: "Older", slug: "o" }], chips: noChips }));
      await settle();
      expect(screen.getByText("product Newest"), "the newest answer is not shown").toBeInTheDocument();
      expect(screen.queryByText("product Older"), "an older answer replaced the newest one").toBeNull();
    });

    it("hides the Search button, which opens the text listing without the photo", async () => {
      await photoMode();
      await act(async () => fireEvent.click(screen.getByText("brand nike")));
      await settle();
      expect(screen.queryByTestId("apply-search"), "the text listing button shows in photo mode").toBeNull();
      await act(async () => fireEvent.click(screen.getByLabelText("Clear Photo Search")));
      await settle();
      expect(screen.getByTestId("apply-search"), "the Search button did not come back after leaving photo mode").toBeInTheDocument();
    });
  });

  it("logs when the trending words cannot be read", async () => {
    getTrendingSearch.mockRejectedValue(new Error("core down"));
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    expect(LogError.mock.calls.map((c) => c[0].scenario), "the failed trending read was not logged").toContain(
      "getInitialStaticData in SearchIcon",
    );
  });

  it("searches the typed word after the pause and shows the products, but never the AI analysis", async () => {
    GetSearchData.mockResolvedValue({ products: [{ product_id: 1, name: "Red shoe" }], total_size: 1, isAnalyzed: { a: 1 } });
    const { store: st } = await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("shoe");
    expect(filtersSent().search_text, "the typed word was not searched").toBe("shoe");
    expect(screen.getByText("product Red shoe"), "the product result is missing").toBeInTheDocument();
    expect(showSuccessNotification, "the raw AI analysis reached the shopper as a success toast").not.toHaveBeenCalled();
    expect(screen.getByTestId("apply-search").getAttribute("href"), "the Search button links to the wrong page").toBe(
      "/gb-en/filters?search=shoe",
    );
    fireEvent.click(screen.getByText("product Red shoe"));
    expect((st.getState() as any).setEnableSearch, "picking a product did not close search").toBeTruthy();
  });

  it("opens a text result on the searched color only when the search found a color", async () => {
    // GetSearchData (catalog read on Elasticsearch) puts the searched color
    // first and sends it back in `applied.colors`.
    GetSearchData.mockResolvedValue({
      products: [{ product_id: 3, name: "Red dress", color: "Red" }],
      total_size: 1,
      applied: { search_text: "dress", colors: ["#ff0000"] },
    });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("red dress");
    expect(screen.getByText("product Red dress").dataset.openOnColor, "a 'red dress' result must open on the red color").toBe("true");

    GetSearchData.mockResolvedValue({
      products: [{ product_id: 4, name: "Dress", color: "Black" }],
      total_size: 1,
      applied: { search_text: "dress" },
    });
    await type("dress");
    expect(screen.getByText("product Dress").dataset.openOnColor, "a search with no color must open on the product's first color").toBe("false");
  });

  it("sends the search-by-meaning switch with each search, remembers it, and says when the keyword search answered", async () => {
    localStorage.removeItem("search:semantic-test");
    const sentSemantic = () => GetSearchData.mock.calls.at(-1)![0].semantic;
    const fellBackNote = () => document.querySelector('[data-pw="semanticSearchFellBack"]');
    GetSearchData.mockResolvedValue({ products: [], total_size: 0, searchMethod: "keyword" });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("dress");
    expect(sentSemantic(), "the switch was on before the shopper ticked it").toBe(false);
    expect(fellBackNote(), "the fallback note showed while the switch was off").toBeNull();

    // GetSearchData (catalog read on Elasticsearch) answers by meaning.
    GetSearchData.mockResolvedValue({
      products: [{ product_id: 3, name: "Red dress", color: "Red" }],
      total_size: 1,
      searchMethod: "semantic",
    });
    const box = document.querySelector<HTMLInputElement>('[data-pw="semanticSearchSwitch"] input');
    expect(box, "the search-by-meaning switch is missing").not.toBeNull();
    await act(async () => fireEvent.click(box!));
    await settle();
    expect(sentSemantic(), "ticking the switch did not search by meaning").toBe(true);
    expect(localStorage.getItem("search:semantic-test"), "the switch was not remembered in this browser").toBe("1");
    expect(screen.getByText("product Red dress").dataset.openOnColor, "a result by meaning must open on its photo's color").toBe("true");
    expect(fellBackNote(), "the fallback note showed while the search by meaning answered").toBeNull();

    // GetSearchData fell back to the keyword search (model or catalogue failed).
    GetSearchData.mockResolvedValue({ products: [], total_size: 0, searchMethod: "keyword" });
    await type("red dress");
    expect(fellBackNote(), "no note said the keyword search answered while the switch was on").not.toBeNull();
  });

  it("shows a toast when the color and size analysis fails, and the search still shows products", async () => {
    // GetSearchData (core/gateway catalog read) sends the analyser error back as a string.
    GetSearchData.mockResolvedValue({
      products: [{ product_id: 2, name: "Black shirt" }],
      total_size: 1,
      isAnalyzed: "search analysis gave up after 6000ms",
    });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("black shirt");
    expect(showErrorNotification, "no toast told the shopper that the color and size analysis failed").toHaveBeenCalledWith(
      // translateFunction shows English keys in Title Case.
      "We Could Not Read The Color And Size From Your Search. Showing Results For Your Words.",
    );
    expect(screen.getByText("product Black shirt"), "the products did not show after the analysis failed").toBeInTheDocument();
  });

  it("shows no analysis toast when the analysis works or does not run", async () => {
    GetSearchData.mockResolvedValue({ products: [], total_size: 0, isAnalyzed: { name: "shirt", color: ["#000000"] } });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("black shirt");
    expect(showErrorNotification, "a working analysis showed a failure toast").not.toHaveBeenCalled();
    GetSearchData.mockResolvedValue({ products: [], total_size: 0, isAnalyzed: false });
    await type("shirt");
    expect(showErrorNotification, "a one-word search (no analysis) showed a failure toast").not.toHaveBeenCalled();
  });

  it("keeps only the newest search result when an older one lands later, and logs only the newest failure", async () => {
    let releaseOld: (v: any) => void = () => {};
    GetSearchData.mockImplementationOnce(() => Promise.resolve({ total_size: 0 })) // initial
      .mockImplementationOnce(() => new Promise((r) => (releaseOld = r)))
      .mockImplementationOnce(() => Promise.reject(new Error("new failed")));
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    fireEvent.change(input(), { target: { value: "a" } });
    await settle();
    fireEvent.change(input(), { target: { value: "ab" } });
    await settle();
    await act(async () => releaseOld({ products: [{ product_id: 9, name: "Old" }], total_size: 1 }));
    expect(screen.queryByText("product Old"), "an older reply replaced the newer one").toBeNull();
    expect(LogError.mock.calls.map((c) => c[0].scenario), "the newest failure was not logged").toContain("performSearch in SearchIcon");
  });

  it("does not log a failure of a search that was already replaced", async () => {
    let failOld: (e: any) => void = () => {};
    GetSearchData.mockImplementationOnce(() => Promise.resolve({ total_size: 0 }))
      .mockImplementationOnce(() => new Promise((_r, rej) => (failOld = rej)))
      .mockImplementation(() => Promise.resolve({ total_size: 0 }));
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    await type("a");
    await type("ab");
    await act(async () => failOld(new Error("old failed")));
    expect(LogError, "a replaced search's failure was logged").not.toHaveBeenCalled();
  });

  it("offers the rest of the word as grey text, accepted with Tab or with the right arrow at the end", async () => {
    GetSearchSuggestion.mockResolvedValue({ suggestion: "Shoes red" });
    await renderWithProviders(<SearchIcon language="ar" country="sy" />, { store: store() });
    await open();
    await type("sho");
    expect(screen.getByText("es red"), "the grey completion is missing").toBeInTheDocument();
    fireEvent.keyDown(input(), { key: "Tab", target: { selectionStart: 3, selectionEnd: 3 } });
    expect(input().value, "Tab did not accept the completion").toBe("shoes red");
    await type("sho");
    input().setSelectionRange(3, 3);
    fireEvent.keyDown(input(), { key: "ArrowRight" });
    expect(input().value, "the right arrow at the end did not accept the completion").toBe("shoes red");
    await type("sho");
    input().setSelectionRange(1, 1);
    fireEvent.keyDown(input(), { key: "ArrowRight" });
    expect(input().value, "the right arrow in the middle accepted the completion").toBe("sho");
  });

  it("clears the completion on a failed or empty suggestion, and ignores a replaced one", async () => {
    let releaseOld: (v: any) => void = () => {};
    let failOld: (e: any) => void = () => {};
    GetSearchSuggestion.mockImplementationOnce(() => new Promise((r) => (releaseOld = r)))
      .mockImplementationOnce(() => new Promise((_r, rej) => (failOld = rej)))
      .mockImplementationOnce(() => Promise.reject(new Error("suggest down")))
      .mockResolvedValue(null);
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("a");
    await type("ab");
    await act(async () => releaseOld({ suggestion: "abandon" }));
    await act(async () => failOld(new Error("old")));
    expect(screen.queryByText("andon"), "a replaced suggestion was shown").toBeNull();
    expect(LogError.mock.calls.map((c) => c[0].scenario), "the newest suggestion failure was not logged").toEqual([
      "fetchSuggestion in SearchIcon",
    ]);
    await type("abc");
    expect(document.querySelector('[aria-hidden="true"].absolute'), "an empty suggestion drew grey text").toBeNull();
  });

  it("opens the filter page with the chosen filters on Enter", async () => {
    GetSearchData.mockResolvedValue({
      brands: [{ slug: "nike" }],
      categories: [{ slug: "shoes" }],
      boutiques: [{ slug: "mona" }],
      total_size: 3,
    });
    const s = store();
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: s });
    await open();
    await type("run");
    fireEvent.click(screen.getByText("brand nike"));
    fireEvent.click(screen.getByText("category shoes"));
    fireEvent.click(screen.getByText("boutique mona"));
    fireEvent.keyDown(input(), { key: "Enter" });
    const pushed: string = routerSpies.push.mock.calls[0][0];
    expect(pushed.startsWith("/gb-en/filters/"), "Enter did not open the filter page").toBe(true);
    for (const part of ["boutiques/mona", "categories/shoes", "brands/nike", "?search=run"]) {
      expect(pushed, `the filter page address is missing ${part}`).toContain(part);
    }
    fireEvent.click(screen.getByText("category shoes"));
    fireEvent.click(screen.getByText("boutique mona"));
    expect(s.setIsNavigating, "the page change was not announced").toHaveBeenCalledWith({ is_boutique: true });
    fireEvent.change(input(), { target: { value: "  " } });
    fireEvent.click(screen.getByText("brand nike"));
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(routerSpies.push, "Enter with no word and no filter did not open the plain filter page").toHaveBeenLastCalledWith("/gb-en/filters");
    fireEvent.keyDown(input(), { key: "a" });
    expect(routerSpies.push, "a letter key opened a page").toHaveBeenCalledTimes(2);
  });

  it("adds and removes brand, boutique and category filters, and a parent replaces its children", async () => {
    GetSearchData.mockResolvedValue({
      brands: [{ slug: "nike" }],
      boutiques: [{ slug: "mona" }],
      categories: [{ slug: "shoes", childes: [{ slug: "boots" }] }, { slug: "hats" }],
      total_size: 4,
    });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    fireEvent.click(screen.getByText("brand nike"));
    fireEvent.click(screen.getByText("boutique mona"));
    expect(filterBar().brands.map((b: any) => b.slug), "the brand filter was not added").toEqual(["nike"]);
    expect(screen.getByText("boutique mona").dataset.active, "the chosen boutique is not marked").toBe("true");
    fireEvent.click(screen.getByText("child boots"));
    expect(filterBar().categories.map((c: any) => c.slug), "the child category was not added").toEqual(["boots"]);
    fireEvent.click(screen.getByText("category shoes"));
    expect(filterBar().categories.map((c: any) => c.slug), "the parent did not replace its child").toEqual(["shoes"]);
    fireEvent.click(screen.getByText("child boots"));
    expect(filterBar().categories.map((c: any) => c.slug), "the child did not replace its parent").toEqual(["boots"]);
    fireEvent.click(screen.getByText("category hats"));
    fireEvent.click(screen.getByText("category hats"));
    fireEvent.click(screen.getByText("brand nike"));
    expect(filterBar().brands, "a second tap did not remove the brand").toEqual([]);
    await settle();
    expect(filtersSent().categories, "the search did not send the category slugs").toEqual(["boots"]);
    expect(filtersSent().boutiques, "the search did not send the boutique slugs").toEqual(["mona"]);
  });

  it("ignores a filter tap while a search is still loading", async () => {
    GetSearchData.mockResolvedValue({ brands: [{ slug: "nike" }], total_size: 1 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    GetSearchData.mockImplementation(() => new Promise(() => {}));
    fireEvent.change(input(), { target: { value: "x" } });
    await settle();
    fireEvent.click(screen.getByText("brand nike"));
    expect(filterBar().brands, "a tap during loading changed the filters").toEqual([]);
  });

  it("shows related categories for an active category, and lets one be added", async () => {
    GetSearchData.mockResolvedValue({
      categories: [{ slug: "shoes" }],
      related_categories: [
        { slug: "boots", name: "Boots", realted: ["shoes"], flat_photo_path: { file_path: "b.png" } },
        { slug: "", icon: "i.png", realted: ["shoes"] },
        { slug: "hats", realted: ["other"] },
      ],
      total_size: 2,
    });
    await renderWithProviders(<SearchIcon language="ku" country="iq" />, { store: store() });
    await open();
    await type("x");
    expect(document.querySelector('[data-pw="ContainerOfRelatedCategories"]'), "related shown with no active category").toBeNull();
    fireEvent.click(screen.getByText("category shoes"));
    await settle();
    const related = document.querySelector('[data-pw="ContainerOfRelatedCategories"]')!;
    expect(related.textContent, "the related category is missing").toContain("Boots");
    expect(related.textContent, "an unrelated category was shown").not.toContain("hats");
    fireEvent.click(screen.getByText("Boots"));
    expect(filterBar().categories.map((c: any) => c.slug), "tapping a related category did not add it").toEqual(["shoes", "boots"]);
  });

  it("hides related categories when none relate to the active category", async () => {
    GetSearchData.mockResolvedValue({ categories: [{ slug: "shoes" }], related_categories: [{ slug: "hats", realted: [] }], total_size: 1 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    fireEvent.click(screen.getByText("category shoes"));
    await settle();
    expect(document.querySelector('[data-pw="ContainerOfRelatedCategories"]'), "an empty related section was drawn").toBeNull();
  });

  it.each(["brands", "categories", "boutiques"] as const)("loads more %s and hides Load More when a short page comes back", async (kind) => {
    GetSearchData.mockResolvedValue({ [kind]: many("a", 10), total_size: 10 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    let finish: (v: any) => void = () => {};
    GetSearchData.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    fireEvent.click(screen.getByText("Load More"));
    expect(screen.queryByText("Load More"), "Load More stayed while loading").toBeNull();
    await act(async () => finish({ [kind]: many("b", 3) }));
    expect(GetSearchData.mock.calls.at(-1)![0].filters_offset, "the next page was not asked for").toBe(2);
    expect(screen.queryByText("Load More"), "Load More stayed after the last page").toBeNull();
  });

  it("keeps Load More after a full page, and logs a failed page", async () => {
    GetSearchData.mockResolvedValue({ brands: many("a", 10), total_size: 10 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    GetSearchData.mockResolvedValueOnce({ brands: many("b", 10) });
    await act(async () => fireEvent.click(screen.getByText("Load More")));
    expect(screen.getByText("Load More"), "Load More went away after a full page").toBeInTheDocument();
    GetSearchData.mockResolvedValueOnce({});
    await act(async () => fireEvent.click(screen.getByText("Load More")));
    GetSearchData.mockResolvedValue({ brands: many("a", 10), total_size: 10 });
    await type("y");
    GetSearchData.mockRejectedValueOnce(new Error("page failed"));
    await act(async () => fireEvent.click(screen.getByText("Load More")));
    expect(LogError.mock.calls.map((c) => c[0].scenario), "a failed page was not logged").toContain("handleLoadMore in SearchIcon");
  });

  it("offers the Search button with the count, closes on it, and resets everything", async () => {
    GetSearchData.mockResolvedValue({ products: [], total_size: 7 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    expect(screen.getByText(/Total Products:/).textContent, "the product count is missing").toContain("7");
    fireEvent.click(screen.getByTestId("apply-search"));
    expect(document.querySelector('[data-pw="searchContainer"]'), "the Search button did not close the overlay").toBeNull();
  });

  it("shows a loading Search button while searching", async () => {
    GetSearchData.mockResolvedValue({ total_size: 3 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    GetSearchData.mockImplementation(() => new Promise(() => {}));
    fireEvent.change(input(), { target: { value: "xy" } });
    await settle();
    expect(document.querySelector('div[data-pw="apply-filters-search"]'), "no loading Search button while searching").not.toBeNull();
    expect(document.querySelector('[data-pw="ContainerOfBrands"]'), "no brand spinner while searching").not.toBeNull();
  });

  it("resets the word and the filters from both reset controls", async () => {
    GetSearchData.mockResolvedValue({ brands: [{ slug: "nike" }], total_size: 0 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    fireEvent.click(screen.getByText("brand nike"));
    fireEvent.click(document.querySelector('[data-pw="reset-filters-search"]')!);
    expect(input().value, "Reset left the word").toBe("");
    expect(filterBar().brands, "Reset left the filters").toEqual([]);
    fireEvent.change(input(), { target: { value: "x" } });
    fireEvent.click(screen.getByText("bar reset"));
    expect(input().value, "the filter bar reset left the word").toBe("");
  });

  it("uses history, trending and voice answers as the search word, and deletes a history word", async () => {
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    fireEvent.click(screen.getByText("history delete"));
    expect(removeSearchHistory, "the server was not told to remove the word").toHaveBeenCalledWith({ term: "bags" });
    fireEvent.click(screen.getByText("media empty"));
    expect(input().value, "an empty voice answer changed the box").toBe("");
    fireEvent.click(screen.getByText("media value"));
    expect(input().value, "the voice answer did not fill the box").toBe("heard words");
    fireEvent.click(document.querySelector('[data-pw="SearchInputCloseIcon"]')!);
    fireEvent.click(screen.getByText("trend pick"));
    expect(input().value, "a trending word did not fill the box").toBe("trend word");
  });

  it("logs the word the shopper settled on, and not the half words before it", async () => {
    GetSearchData.mockResolvedValue({ brands: [], categories: [], boutiques: [], products: [], total_size: 3 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    await type("sho");
    fireEvent.change(input(), { target: { value: "shoes" } });
    await settle(3000);
    expect(logSearch, "the settled word was not logged with its count").toHaveBeenCalledWith("shoes", 3);
    expect(logSearch, "a half word reached the log").not.toHaveBeenCalledWith("sho", expect.anything());
  });

  it("leaves logging to the listing page when the shopper presses Enter", async () => {
    GetSearchData.mockResolvedValue({ brands: [], categories: [], boutiques: [], products: [], total_size: 3 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    fireEvent.change(input(), { target: { value: "shoes" } });
    await settle(600);
    fireEvent.keyDown(input(), { key: "Enter" });
    await settle(3000);
    expect(logSearch, "a submitted word was logged here and on the listing page").not.toHaveBeenCalled();
  });

  it("picks a history word", async () => {
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    fireEvent.click(screen.getByText("history pick"));
    expect(input().value, "a history word did not fill the box").toBe("bags");
  });

  it("clears the word from the X first, then closes the overlay", async () => {
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    fireEvent.focus(input());
    expect(document.querySelector('[data-pw="closeIcon_searchPage"]'), "the side close icon showed while typing").toBeNull();
    fireEvent.change(input(), { target: { value: "x" } });
    fireEvent.blur(input());
    fireEvent.click(document.querySelector('[data-pw="SearchInputCloseIcon"]')!);
    expect(input().value, "the X did not clear the word").toBe("");
    fireEvent.click(document.querySelector('[data-pw="SearchInputCloseIcon"]')!);
    expect(document.querySelector('[data-pw="searchContainer"]'), "the X on an empty box did not close").toBeNull();
    expect(scroll.EnableScroll, "closing did not give the page its scroll back").toHaveBeenCalled();
  });

  it("closes from the side close icon when the box is empty and not focused", async () => {
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    fireEvent.focus(input());
    fireEvent.blur(input());
    fireEvent.click(document.querySelector('[data-pw="closeIcon_searchPage"]')!);
    expect(document.querySelector('[data-pw="searchContainer"]'), "the side close icon did not close").toBeNull();
  });

  it("opens with no history on the server", async () => {
    getSearchHistory.mockResolvedValue([]);
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await settle();
    expect(screen.queryByTestId("history"), "an empty history was drawn").toBeNull();
  });

  // BUG-home-7: SearchIcon.tsx:323-331 — handleLoadMore sends
  // `filters: { ...appliedFilters, search_text }`, the raw filter OBJECTS. The
  // first page (performSearch, line 176) sends `normalizeFilters(...)`, the
  // slugs. So "Load More" with any active filter asks the market backend with a
  // different, wrong filter shape.
  it("BUG-home-7: Load More sends filter slugs, like the first page", async () => {
    GetSearchData.mockResolvedValue({ brands: [{ slug: "nike" }, ...many("a", 9)], total_size: 10 });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    fireEvent.click(screen.getByText("brand nike"));
    await settle();
    GetSearchData.mockResolvedValueOnce({ brands: [] });
    await act(async () => fireEvent.click(screen.getByText("Load More")));
    expect(filtersSent().brands, "Load More must send the brand slugs, like the first page").toEqual(["nike"]);
  });

  // BUG-home-8: SearchIcon.tsx:822-823 — the related-categories row filters with
  // `!applied_filter.categories.includes(s.slug)`, but applied categories are
  // objects, not slugs. `includes` is always false, so a related category the
  // shopper already added is still offered, and a second tap removes it.
  it("BUG-home-8: a related category already in the filter is not offered again", async () => {
    GetSearchData.mockResolvedValue({
      categories: [{ slug: "shoes" }],
      related_categories: [{ slug: "boots", name: "Boots", realted: ["shoes"] }],
      total_size: 2,
    });
    await renderWithProviders(<SearchIcon language="en" country="sy" />, { store: store() });
    await open();
    await type("x");
    fireEvent.click(screen.getByText("category shoes"));
    await settle();
    fireEvent.click(screen.getByText("Boots"));
    await settle();
    expect(screen.queryByText("Boots"), "a related category that is already applied must not be offered again").toBeNull();
  });
});
