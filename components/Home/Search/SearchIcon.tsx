"use client";
import { useEffect, useState, useRef, useCallback } from "react";

import "styles/search.css";
import {
  getConfiguredImage,
  LogError,
  translateFunction,
} from "utils/functions";
import search from "services/search";
import { showErrorNotification } from "store/notifications/reducer";
import {
  buildParamsFromFilters,
  DisableScroll,
  EnableScroll,
  GetImageUrl,
} from "utils/tinyUtils";
import { GetSearchData, GetSearchSuggestion } from "serverRequests/Search";
import SearchHistory from "./SearchHistory";
import { useSearchHistory } from "./useSearchHistory";
import { useSearchLog } from "./useSearchLog";
import SearchTrending from "./SearchTrending";
import ProductItem from "./Results/ProductItem";
import Spinner from "components/global/Spinner";
import BrandItem from "./Results/BrandItem";
import CategoryItem from "./Results/CategoryItem";
import BoutiqueItem from "./Results/BoutiqueItem";
import dynamic from "next/dynamic";
import IconSkeleton from "components/skeleton/IconSkeleton";
// Type only, so the lazy SearchImage chunk stays lazy.
import type { PhotoResults } from "./SearchImage";
import {
  NO_PHOTO_CHIPS,
  photoFiltersKey,
  requestSimilarProducts,
} from "./requestSimilarProducts";

/** The wait after the last key before a search or a completion is asked for. */
const SEARCH_WAIT_MS = 400;

const NO_MORE_CHIPS = { brands: false, categories: false, boutiques: false };

/** Where the "search by meaning" test switch is kept in this browser. */
const SEMANTIC_SWITCH_KEY = "search:semantic-test";

// Lazy: SearchImage drags react-webcam + react-image-crop and SearchVoice the
// recorder stack; both only render once the search overlay is open, so a
// static import would ship them in every page that mounts the search bar.
const SearchVoice = dynamic(() => import("./SearchVoice"), {
  ssr: false,
  loading: () => <IconSkeleton />,
});
const SearchImage = dynamic(() => import("./SearchImage"), {
  ssr: false,
  loading: () => <IconSkeleton />,
});
import HortiznalScrollBar from "components/global/HortiznalScrollBar";
import ActiveSearchFilterBar from "./ActiveSearchFilterBar";
import NextLink from "components/global/NextLink";
import { useParams, useRouter } from "next/navigation";
import { useAppStore } from "store";
import Image from "next/image";

function SearchIcon({ language, country }) {
  const { setIsNavigating, setEnableSearch } = useAppStore();
  const isRtl = language === "ar" || language === "ku";

  // UI States
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focus, setFocus] = useState(false);
  const [value, setValue] = useState("");

  // Photo search results. Shown while the search box is empty; typing a word
  // (or picking one from history / trending) leaves photo mode.
  const [photoResults, setPhotoResults] = useState<PhotoResults | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const latestPhotoRequestRef = useRef(0);
  useEffect(() => {
    if (value.length > 0) setPhotoResults(null);
  }, [value]);

  // The "search by meaning" test switch (services/elastic/semanticTextSearch.ts).
  // Off by default. Read after mount: the server has no localStorage.
  const [semantic, setSemantic] = useState(false);
  // Which search answered the last results. "keyword" while the switch is on
  // means the semantic search failed or found nothing.
  const [searchMethod, setSearchMethod] = useState("keyword");
  useEffect(() => {
    try {
      setSemantic(localStorage.getItem(SEMANTIC_SWITCH_KEY) === "1");
    } catch {}
  }, []);
  const changeSemantic = (on: boolean) => {
    setSemantic(on);
    try {
      localStorage.setItem(SEMANTIC_SWITCH_KEY, on ? "1" : "0");
    } catch {}
  };

  // Inline completion (ghost text) suggestion — full suggested product name
  const [suggestion, setSuggestion] = useState("");

  // Data States
  const [trending, setTrending] = useState([]);
  const { searchHistory, addHistoryWord, removeHistoryWord, clearHistory } =
    useSearchHistory(searchEnabled);
  const { scheduleLog, cancelLog } = useSearchLog(
    value,
    searchEnabled,
    addHistoryWord,
  );

  // Results State (Consolidated for cleaner updates)
  const [results, setResults] = useState({
    categories: [],
    brands: [],
    boutiques: [],
    products: [],
    total_size: 0,
    related_categories: [],
    // The search read a color from the words ("red dress"). GetSearchData then
    // puts that color first in each product, so a result opens on it.
    colorSearched: false,
  });

  // Pagination & Filter States
  const [appliedFilters, setAppliedFilters] = useState({
    categories: [],
    brands: [],
    boutiques: [],
  });

  const [offsets, setOffsets] = useState({
    brands: 1,
    categories: 1,
    boutiques: 1,
  });

  // Visibility of Load More buttons (if < 10 items, set to false)
  const [hasMore, setHasMore] = useState({
    brands: true,
    categories: true,
    boutiques: true,
  });

  // Refs for handling Race Conditions and Debouncing
  const latestRequestRef = useRef(0);
  const debounceTimeoutRef = useRef(null);

  // Separate race-condition + debounce refs for the suggestion query so it
  // can't clobber a stale ghost over newer input.
  const latestSuggestionRef = useRef(0);
  const suggestionTimeoutRef = useRef(null);

  // Mirror the local open/close state into the store's `enable_search` flag so
  // the rest of the header (category scroll arrows in Navbar, top user-nav) can
  // enter/leave "search mode". Covers every close path (clear, close icon,
  // result navigation) via the single local source of truth.
  useEffect(() => {
    setEnableSearch(searchEnabled);
  }, [searchEnabled]);

  // --- Initial Data Load (Trending) ---
  useEffect(() => {
    if (searchEnabled) {
      getInitialStaticData();
    }
  }, [searchEnabled]);

  const getInitialStaticData = async () => {
    try {
      // Only fetch trending here. Search results depend on user input.
      const [trendingRes, intial_res] = await Promise.all([
        search.getTrendingSearch(),
        performSearch({ isInitial: true }),
      ]);
      setTrending(trendingRes.popular_search_terms);
    } catch (error) {
      LogError({
        error: error,
        scenario: "getInitialStaticData in SearchIcon",
      });
    }
  };
  const normalizeFilters = (applied_filters) => {
    let obj = {};
    if (applied_filters?.categories) {
      obj = {
        ...obj,
        categories: applied_filters?.categories?.map((s) => s.slug),
      };
    }
    if (applied_filters?.brands) {
      obj = { ...obj, brands: applied_filters?.brands?.map((s) => s.slug) };
    }
    if (applied_filters?.boutiques) {
      obj = {
        ...obj,
        boutiques: applied_filters?.boutiques?.map((s) => s.slug),
      };
    }

    return obj;
  };
  // --- Photo search: run again when a filter changes ---
  // The route keeps the photo's vector for a few minutes, so this is a search
  // with new filters, not a new Gemini call. Only the newest answer is shown.
  const photoFilters = normalizeFilters(appliedFilters);
  const currentPhotoFiltersKey = photoFiltersKey(photoFilters);
  useEffect(() => {
    if (!photoResults || photoResults.filtersKey === currentPhotoFiltersKey) return;
    const requestId = ++latestPhotoRequestRef.current;
    setPhotoLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await requestSimilarProducts({
          picture: photoResults.picture,
          language,
          country,
          filters: photoFilters,
        });
        if (requestId !== latestPhotoRequestRef.current) return;
        if (!result.ok) {
          showErrorNotification(
            translateFunction(result.error || "failed to search with image"),
          );
        }
        // On a refusal the old products and chips are not kept: they were
        // found without the new filters.
        setPhotoResults((prev) =>
          prev && {
            ...prev,
            products: result.ok ? result.products : [],
            chips: result.ok ? result.chips : NO_PHOTO_CHIPS,
            filtersKey: currentPhotoFiltersKey,
          },
        );
      } catch (error) {
        if (requestId !== latestPhotoRequestRef.current) return;
        LogError({ error, scenario: "photo search filter change in SearchIcon" });
        setPhotoResults((prev) =>
          prev && {
            ...prev,
            products: [],
            chips: NO_PHOTO_CHIPS,
            filtersKey: currentPhotoFiltersKey,
          },
        );
      } finally {
        if (requestId === latestPhotoRequestRef.current) setPhotoLoading(false);
      }
    }, SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [photoResults, currentPhotoFiltersKey]);
  // Leaving photo mode drops any answer still on its way.
  useEffect(() => {
    if (!photoResults) {
      latestPhotoRequestRef.current++;
      setPhotoLoading(false);
    }
  }, [photoResults]);

  // --- Main Search Logic (Debounced + Race Condition Handled) ---
  const performSearch = useCallback(
    async ({ searchTerm = "", isInitial = false }) => {
      // Increment Request ID to track the latest request
      const requestId = ++latestRequestRef.current;

      setLoading(true);

      try {
        // Reset Offsets and HasMore on new search
        setOffsets({ brands: 1, categories: 1, boutiques: 1 });
        setHasMore({ brands: true, categories: true, boutiques: true });

        const res = await GetSearchData({
          language,
          country,
          filters: { ...normalizeFilters(appliedFilters), search_text: value },
          noProducts: isInitial, // We usually want products on search
          filters_offset: 1,
          semantic,
        });
        // RACE CONDITION CHECK: Only update if this is the latest request
        if (requestId === latestRequestRef.current) {
          // The color/size analysis runs only on a search with 2+ words. When it
          // fails, GetSearchData sends its error back as a string and searches
          // the raw words. Tell the shopper, but never show the raw error text.
          if (typeof res?.isAnalyzed === "string") {
            showErrorNotification(
              translateFunction(
                "We could not read the color and size from your search. Showing results for your words.",
              ),
            );
          }
          setResults({
            boutiques: res.boutiques || [],
            brands: res.brands || [],
            categories: res.categories || [],
            products: isInitial ? [] : res.products || [],
            total_size: res.total_size,
            related_categories: res.related_categories || [],
            // Semantic search picks each card's photo by the words, so the
            // product page opens on that photo's color.
            colorSearched:
              res.searchMethod === "semantic" ||
              (res.applied?.colors?.length ?? 0) > 0,
          });
          setSearchMethod(res.searchMethod || "keyword");

          // Update HasMore flags based on initial limit (10)
          setHasMore({
            brands: (res.brands?.length || 0) >= 10,
            categories: (res.categories?.length || 0) >= 10,
            boutiques: (res.boutiques?.length || 0) >= 10,
          });

          setLoading(false);
          if (!isInitial) scheduleLog(value, res.total_size ?? 0);
        }
      } catch (error) {
        if (requestId === latestRequestRef.current) {
          LogError({
            error: error,
            scenario: "performSearch in SearchIcon",
          });
          setLoading(false);
        }
      }
    },
    [language, country, appliedFilters, value, semantic],
  );

  // --- Watch Input Change for Debounce ---

  // Ensure useEffect triggers search when appliedFilters changes
  const inPhotoMode = photoResults !== null;
  useEffect(() => {
    if (!searchEnabled) return;

    if (debounceTimeoutRef.current) clearTimeout(debounceTimeoutRef.current);
    // In photo mode the photo search gives the chips (effect above). Leaving
    // photo mode runs this effect again and brings the text chips back.
    if (inPhotoMode) return;

    debounceTimeoutRef.current = setTimeout(() => {
      const hasFilters = Object.values(appliedFilters).some(
        (arr) => arr.length > 0,
      );

      if (value.length > 0 || hasFilters) {
        // Requirement #1: Trigger search on value OR filter change
        performSearch({ searchTerm: value });
      } else {
        // Requirement #2: When both are empty, reset results and fetch initial data
        setResults({
          categories: [],
          brands: [],
          boutiques: [],
          products: [],
          total_size: 0,
          related_categories: [],
          colorSearched: false,
        });
        // This ensures we show the "initial" state (Trending/History)
        performSearch({ isInitial: true });
      }
    }, SEARCH_WAIT_MS);

    return () => clearTimeout(debounceTimeoutRef.current);
  }, [value, appliedFilters, searchEnabled, performSearch, inPhotoMode]);

  // --- Inline completion (ghost text) — same conditions as the main query ---
  const fetchSuggestion = useCallback(async () => {
    const requestId = ++latestSuggestionRef.current;
    try {
      const res = await GetSearchSuggestion({
        language,
        country,
        search_text: value,
        // Scope the completion to the active filters, same as the main search.
        filters: normalizeFilters(appliedFilters),
      });
      // Race condition: only apply the latest request's result
      if (requestId === latestSuggestionRef.current) {
        setSuggestion(res?.suggestion || "");
      }
    } catch (error) {
      if (requestId === latestSuggestionRef.current) {
        setSuggestion("");
        LogError({ error, scenario: "fetchSuggestion in SearchIcon" });
      }
    }
  }, [language, country, value, appliedFilters]);

  useEffect(() => {
    if (!searchEnabled) return;

    if (suggestionTimeoutRef.current)
      clearTimeout(suggestionTimeoutRef.current);

    // Mirror the main query's gate: only fire when the user has typed text.
    if (value.length === 0) {
      setSuggestion("");
      return;
    }

    // Same debounce as the main search query.
    suggestionTimeoutRef.current = setTimeout(() => {
      fetchSuggestion();
    }, SEARCH_WAIT_MS);

    return () => clearTimeout(suggestionTimeoutRef.current);
  }, [value, searchEnabled, fetchSuggestion]);

  // Visible ghost remainder: only when the suggestion truly extends the typed
  // text (case-insensitive starts-with), otherwise nothing is shown.
  const ghostSuffix =
    value.length > 0 &&
    suggestion.toLowerCase().startsWith(value.toLowerCase()) &&
    suggestion.length > value.length
      ? suggestion.slice(value.length)
      : "";

  const acceptSuggestion = () => {
    if (!ghostSuffix) return false;
    setValue(value + ghostSuffix);
    setSuggestion("");
    return true;
  };

  // --- Pagination Logic (Load More) ---
  const handleLoadMore = async (type) => {
    // type: 'brands' | 'categories' | 'boutiques'
    if (loading) return;

    const nextOffset = offsets[type] + 1;
    const currentRequestId = latestRequestRef.current; // Keep same request ID context if needed, or don't track for pagination purely

    // We create a local loading state for load more usually, but using global loading for now as requested
    setLoading(true);

    try {
      const res = await GetSearchData({
        language,
        country,
        filters: { ...normalizeFilters(appliedFilters), search_text: value },
        noProducts: true,
        filters_offset: nextOffset,
        semantic,
        // type: type, // Optimization: Tell server we only want this specific type if supported
      });

      const newItems = res[type] || [];

      // Update State
      setResults((prev) => ({
        ...prev,
        [type]: [...prev[type], ...newItems],
      }));

      setOffsets((prev) => ({
        ...prev,
        [type]: nextOffset,
      }));

      // If fewer than 10 items returned, no more pages
      if (newItems.length < 10) {
        setHasMore((prev) => ({ ...prev, [type]: false }));
      }

      setLoading(false);
    } catch (error) {
      LogError({
        error: error,
        scenario: "handleLoadMore in SearchIcon",
      });
      setLoading(false);
    }
  };

  // --- UI Handlers ---
  const handleClose = () => {
    setSearchEnabled(false);
    EnableScroll();
    setValue("");
    setPhotoResults(null);
    setSuggestion("");
    setFocus(false);
    setResults({
      categories: [],
      brands: [],
      boutiques: [],
      products: [],
      total_size: 0,
      related_categories: [],
      colorSearched: false,
    });
  };
  const { lang } = useParams();
  const router = useRouter();
  const handleKeyDown = (e) => {
    // Accept inline completion with Tab, or ArrowRight when caret is at the end
    if (ghostSuffix) {
      const atEnd =
        e.target.selectionStart === value.length &&
        e.target.selectionEnd === value.length;
      if (e.key === "Tab" || (e.key === "ArrowRight" && atEnd)) {
        e.preventDefault();
        acceptSuggestion();
        return;
      }
    }
    if (e.key === "Enter") {
      cancelLog();
      const pathParams = buildParamsFromFilters({
        categories: appliedFilters?.categories?.map((s) => s.slug),
        brands: appliedFilters?.brands?.map((s) => s.slug),
        boutiques: appliedFilters?.boutiques?.map((s) => s.slug),
        // search is a query param now — not a path segment
      });
      const base = `/${lang}/filters${
        pathParams.length ? `/${pathParams.join("/")}` : ""
      }`;
      const url = value?.trim()
        ? `${base}?search=${encodeURIComponent(value.trim())}`
        : base;
      setIsNavigating({ is_boutique: true });
      router.push(url);
    }
  };
  return (
    <>
      <div
        className={`search-icon flex items-center h-full cursor-pointer duration-[0.4s] min-w-[50px] ${
          searchEnabled && "active-serach min-w-full"
        }`}
        data-pw="searchIcon_mainPage"
        onClick={() => {
          if (!searchEnabled) {
            DisableScroll();
            setSearchEnabled(true);
          }
        }}
      >
        <img
          src="/icons/Search.svg"
          id="search-icon"
          className={`absolute duration-[0.4s] mx-[10px] z-50 ${
            focus && "black-fill"
          }`}
        />
        <div className="search-component-container flex-row">
          <div className={`search-input-parent ${focus && "focuse"}`}>
            {/* Inline completion (ghost text) overlay — sits behind the
                transparent input; typed portion is invisible (occupies width),
                the remainder renders as gray ghost text. */}
            {ghostSuffix && (
              <div
                className="absolute inset-0 z-[4] flex items-center overflow-hidden whitespace-pre pl-[43px] pr-[70px] text-[18px] [font-family:var(--Quicksand-Light)] pointer-events-none"
                aria-hidden="true"
                dir={isRtl ? "rtl" : "ltr"}
              >
                <span className="whitespace-pre text-transparent">{value}</span>
                <span className="whitespace-pre text-[#c4c2c2]">
                  {ghostSuffix}
                </span>
              </div>
            )}
            <input
              maxLength={90}
              data-pw="inputField"
              onKeyDown={handleKeyDown}
              id="search-element"
              disabled={!searchEnabled}
              className={`${searchEnabled&& 'bg-[#f8f8f8]'} search-input`}
              placeholder={translateFunction("Search", language?.split("-")[1])}
              onFocus={() => setFocus(true)}
              onBlur={() => {
                if (value.length === 0) setFocus(false);
              }}
              value={value} // No regex replace here for smoother typing, handle in logic if needed
              onChange={(e) => setValue(e.target.value)}
            />
          </div>

          {searchEnabled && (
            <>
              {focus || value.length > 0 ? (
                <div className={`input-icons right-[38px] flex-row close-search-icon`}>
                  <img
                    src="/icons/SearchCloseIcon.svg"
                    data-pw="SearchInputCloseIcon"
                    onClick={() => {
                      if (value.length > 0) {
                        setValue("");
                      } else {
                        handleClose();
                      }
                    }}
                  />
                </div>
              ) : (
                <div className={`input-icons right-[38px] flex-row h-full`}>
                  <SearchImage
                    filters={photoFilters}
                    onPhotoResults={(found) => {
                      setValue("");
                      setPhotoResults(found);
                    }}
                  />
                  <SearchVoice
                    setSearchValue={(e) => {
                      if (e) setValue(e);
                    }}
                  />
                </div>
              )}
              {!focus && value.length === 0 && (
                <div className="search-colse-icon flex-row">
                  <img
                    src="/icons/CloseIcon.svg"
                    data-pw="closeIcon_searchPage"
                    onClick={handleClose}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {searchEnabled && (
        <SearchContainer
          setSearchEnable={setSearchEnabled}
          total_size={results.total_size}
          setAppliedFilters={setAppliedFilters}
          isRtl={isRtl}
          setOffsets={setOffsets}
          language={language}
          value={value}
          setValue={setValue}
          // In photo mode the chips are the photo results' chips, like the
          // text results' chips in text search.
          loading={inPhotoMode ? photoLoading : loading}
          photoResults={photoResults}
          photoLoading={photoLoading}
          clearPhotoResults={() => setPhotoResults(null)}
          semantic={semantic}
          onSemanticChange={changeSemantic}
          searchMethod={searchMethod}
          // Data
          products={results.products}
          colorSearched={results.colorSearched}
          brands={photoResults ? photoResults.chips.brands : results.brands}
          categories={
            photoResults ? photoResults.chips.categories : results.categories
          }
          boutiques={
            photoResults ? photoResults.chips.boutiques : results.boutiques
          }
          related_categories={
            photoResults
              ? photoResults.chips.related_categories
              : results.related_categories
          }
          trending={trending}
          searchHistoryItems={searchHistory}
          removeHistoryWord={removeHistoryWord}
          clearHistory={clearHistory}
          applied_filter={appliedFilters}
          // Logic
          EnableSearch={setSearchEnabled}
          // Load More Handlers. "Load More" pages the text search, so photo
          // mode has none.
          hasMore={inPhotoMode ? NO_MORE_CHIPS : hasMore}
          loadMoreBrands={() => handleLoadMore("brands")}
          loadMoreCategories={() => handleLoadMore("categories")}
          loadMoreBoutiques={() => handleLoadMore("boutiques")}
        />
      )}
    </>
  );
}

export default SearchIcon;

// ------------------------------------------------------------------
// Sub-Component: SearchContainer
// ------------------------------------------------------------------

const SearchContainer = ({
  value,
  setValue,
  loading,
  photoResults = null,
  photoLoading = false,
  clearPhotoResults = () => {},
  semantic = false,
  onSemanticChange = (_on: boolean) => {},
  searchMethod = "keyword",
  products,
  colorSearched = false,
  brands,
  categories,
  boutiques,
  related_categories,
  trending,
  searchHistoryItems,
  removeHistoryWord,
  clearHistory,
  isRtl,
  language,
  EnableSearch,
  hasMore,
  loadMoreBrands,
  loadMoreCategories,
  loadMoreBoutiques,
  setAppliedFilters,
  applied_filter,
  setOffsets,
  total_size,
  setSearchEnable,
}) => {
  // Helper to handle filter clicks (Mock implementation based on context)
  const toggleFilter = (type, item) => {
    if (loading) return;

    setAppliedFilters((prev) => {
      let updatedSection = [...prev[type]];

      // For categories: Handle parent/child mutual exclusivity FIRST
      if (type === "categories") {
        // A. If clicking a CHILD: Remove any parents that contain this child
        if (!item.childes || item.childes.length === 0) {
          // is child
          updatedSection = updatedSection.filter(
            (filteredItem) =>
              !filteredItem.childes?.some((c) => c.slug === item.slug),
          );
        }

        // B. If clicking a PARENT: Remove any of its own children
        if (item.childes?.length > 0) {
          // is parent
          const childSlugs = item.childes.map((c) => c.slug);
          updatedSection = updatedSection.filter(
            (filteredItem) => !childSlugs.includes(filteredItem.slug),
          );
        }
      }

      // Now check if the clicked item should be toggled (AFTER parent/child cleanup)
      const isAlreadySelected = updatedSection.some(
        (s) => s.slug === item.slug,
      );

      if (isAlreadySelected) {
        // Remove it
        updatedSection = updatedSection.filter((s) => s.slug !== item.slug);
      } else {
        // Add it
        updatedSection.push(item);
      }
      return {
        ...prev,
        [type]: updatedSection,
      };
    });

    setOffsets({ brands: 1, categories: 1, boutiques: 1 });
  };
  const showButton = () => {
    if (
      (applied_filter?.categories.length > 0 ||
        applied_filter?.brands.length > 0 ||
        applied_filter?.boutiques.length > 0 ||
        value.length > 0) &&
      total_size > 0
    )
      return true;
    else return false;
  };
  const { lang } = useParams();
  const pageUrl = () => {
    const pathParams = buildParamsFromFilters({
      categories: applied_filter?.categories?.map((s) => s.slug),
      brands: applied_filter?.brands?.map((s) => s.slug),
      boutiques: applied_filter?.boutiques?.map((s) => s.slug),
    });
    const base = `/${lang}/filters${
      pathParams.length ? `/${pathParams.join("/")}` : ""
    }`;
    return value?.trim()
      ? `${base}?search=${encodeURIComponent(value.trim())}`
      : base;
  };
  return (
    <div
      className="search-container pt-[12px] max-h-full mx-auto left-0 right-0"
      data-pw="searchContainer"
    >
      {/* 1. Empty State: History & Trending */}
      {value.length === 0 && !photoResults && (
        <>
          {searchHistoryItems.length > 0 && (
            <SearchHistory
              options={searchHistoryItems}
              setOptions={setValue}
              deleteOption={removeHistoryWord}
              clearOptions={clearHistory}
            />
          )}
          <SearchTrending
            setValue={setValue}
            trending={trending}
          />
        </>
      )}

      {/* 2. Results State */}
      <div
        className="search-results-container flex-col  overflow-y-scroll pb-[115px]"
        data-pw="searchResults_body"
      >
        {/* Test switch: compare keyword search with search by meaning. */}
        {!photoResults && (
          <label
            className={`flex-row items-center gap-2 px-2 pb-2 text-[13px] text-[#5d5d5d] cursor-pointer ${
              isRtl ? "flex-row-reverse" : ""
            }`}
            data-pw="semanticSearchSwitch"
          >
            <input
              type="checkbox"
              checked={semantic}
              onChange={(e) => onSemanticChange(e.target.checked)}
            />
            {translateFunction("Search by meaning (test)", language)}
            {semantic &&
              value.trim().length >= 2 &&
              !loading &&
              searchMethod !== "semantic" && (
                <span className="text-[#f85555]" data-pw="semanticSearchFellBack">
                  {translateFunction(
                    "Search by meaning is not available now. Showing word search results.",
                    language,
                  )}
                </span>
              )}
          </label>
        )}
        {/* Photo search: products whose photos look like the shopper's */}
        {value.length === 0 && photoResults && (
          <div
            className="products-results shrink-0 flex-col max-h-[60%] overflow-auto"
            data-pw="photoSearchResults"
          >
            <div
              className={`result-label flex-row items-center gap-2 ${
                isRtl ? "flex-row-reverse pr-2" : ""
              }`}
            >
              {photoResults.preview && (
                <img
                  src={photoResults.preview}
                  alt={translateFunction("Your photo", language)}
                  className="w-[34px] h-[34px] object-cover rounded-[8px]"
                />
              )}
              <span>{translateFunction("Similar to your photo", language)}</span>
              {photoLoading && <Spinner className="mx-[12px]" no />}
              <button
                type="button"
                className="ms-auto text-[#ff5549] text-[13px]"
                aria-label={translateFunction("Clear photo search", language)}
                data-pw="clearPhotoSearch"
                onClick={(e) => {
                  e.stopPropagation();
                  clearPhotoResults();
                }}
              >
                {translateFunction("Clear", language)}
              </button>
            </div>
            {!photoLoading && photoResults.products.length === 0 && (
              <div className="px-2 py-3 text-[13px]" data-pw="photoSearchEmpty">
                {translateFunction("No products found", language)}
              </div>
            )}
            {photoResults.products.map((product, index) => (
              <ProductItem
                product={product}
                index={index + 1}
                searchValue=""
                resultsProducts={photoResults.products}
                openOnColor
                key={product?.product_id || index}
                onClick={() => EnableSearch(false)}
              />
            ))}
          </div>
        )}

        {/* Products */}
        {value.length > 0 && (loading || products?.length > 0) && (
          <div className="products-results shrink-0 flex-col max-h-[60%] overflow-auto">
            <div
              className={`result-label flex-row ${
                isRtl ? "flex-row-reverse pr-2" : ""
              }`}
            >
              {translateFunction("Find Products", language)}
            </div>
            {products.map((product, index) => (
              <ProductItem
                product={product}
                index={index + 1}
                searchValue={value}
                resultsProducts={products}
                openOnColor={colorSearched}
                key={product?.product_id || index}
                onClick={() => EnableSearch(false)}
              />
            ))}
          </div>
        )}

        {/* Brands */}
        {(brands?.length > 0 || loading) && (
          <div
            className="products-results shrink-0 brand-results"
            data-pw="ContainerOfBrands"
          >
            <div
              className={`result-label flex-row ${
                isRtl ? "flex-row-reverse pr-2" : ""
              }`}
            >
              {translateFunction("Find Brands", language)}
              {loading && <Spinner className="mx-[12px]" no />}
            </div>
            <HortiznalScrollBar
              id="search-brands-wrapper"
              className={`brands-results-row m-0 pt-[10px] flex-row overflow-auto ${
                isRtl ? "flex-row-reverse" : ""
              }`}
            >
              {brands.map((brand) => (
                <BrandItem
                  brand={brand}
                  key={brand?.slug}
                  onClick={() => toggleFilter("brands", brand)}
                  isActive={applied_filter?.brands.some(
                    (s) => s.slug === brand.slug,
                  )}
                />
              ))}
              {hasMore.brands && brands.length >= 10 && (
                <LoadMoreComponent loading={loading} onClick={loadMoreBrands} />
              )}
            </HortiznalScrollBar>
          </div>
        )}

        {/* Categories */}
        {(categories?.length > 0 || loading) && (
          <div
            className="products-results shrink-0 brand-results"
            data-pw="ContainerOfCategories"
          >
            <div
              className={`result-label flex-row ${
                isRtl ? "flex-row-reverse pr-2" : ""
              }`}
            >
              {translateFunction("Find Categories", language)}
              {loading && <Spinner className="mx-[12px]" no />}
            </div>
            <HortiznalScrollBar
              id="search-categories-wrapper"
              className={`brands-results-row m-0 pt-[10px] flex-row overflow-auto ${
                isRtl ? "flex-row-reverse" : ""
              }`}
            >
              {categories.map((category) => (
                <CategoryItem
                  applied_filter={applied_filter}
                  category={category}
                  key={category?.slug}
                  onClick={(e) => toggleFilter("categories", e)}
                  isActive={applied_filter?.categories.some(
                    (s) => s.slug === category.slug,
                  )}
                  relatedCategories={[]}
                />
              ))}
              {hasMore.categories && categories.length >= 10 && (
                <LoadMoreComponent
                  loading={loading}
                  onClick={loadMoreCategories}
                />
              )}
            </HortiznalScrollBar>
          </div>
        )}

        {/* Related Categories - shown when a category is actively filtered */}
        {(() => {
          if (!applied_filter?.categories.length || !related_categories?.length)
            return null;

          const relevantRelated = related_categories.filter((relatedCategory) =>
            applied_filter.categories.some((appliedCat) =>
              relatedCategory?.realted?.includes?.(appliedCat.slug),
            ),
          );

          if (relevantRelated.length === 0) return null;

          return (
            <div
              className="products-results shrink-0 brand-results"
              data-pw="ContainerOfRelatedCategories"
            >
              <div
                className={`result-label flex-row ${
                  isRtl ? "flex-row-reverse pr-2" : ""
                }`}
              >
                {translateFunction("Related Categories", language)}
                {loading && <Spinner className="mx-[12px]" no />}
              </div>
              <HortiznalScrollBar
                id="search-related-categories-wrapper"
                className={`brands-results-row m-0 pt-[10px] flex-row overflow-auto ${
                  isRtl ? "flex-row-reverse" : ""
                }`}
              >
                {relevantRelated
                  .filter(
                    (s) =>
                      !applied_filter.categories.some(
                        (c) => (c?.slug ?? c) === s.slug,
                      ),
                  )
                  .map((related, index) => (
                    <div
                      key={related.slug || index}
                      className="category-item brand-item whitespace-nowrap relative pr-4 w-auto"
                      onClick={() => toggleFilter("categories", related)}
                    >
                      <img
                        src="/icons/TopStar.svg"
                        style={{ top: "-8px", right: "-4px", scale: "0.8" }}
                        className="absolute w-[15px] h-[15px]"
                      />
                      <Image
                        alt={related.name || "Image"}
                        width={30}
                        height={30}
                        src={getConfiguredImage({
                          src: GetImageUrl(
                            related?.flat_photo_path?.file_path || related.icon,
                          ),
                          height: 40,
                        })}
                      />
                      {related.name}
                    </div>
                  ))}
              </HortiznalScrollBar>
            </div>
          );
        })()}

        {/* Boutiques */}
        {(boutiques?.length > 0 || loading) && (
          <div
            className="products-results shrink-0 brand-results"
            data-pw="ContainerOfBoutiques"
          >
            <div
              className={`result-label flex-row ${
                isRtl ? "flex-row-reverse pr-2" : ""
              }`}
            >
              {translateFunction("Find Boutiques", language)}
              {loading && <Spinner className="mx-[12px]" no />}
            </div>
            <HortiznalScrollBar
              id="search-boutique-wrapper"
              className={`brands-results-row m-0 pt-[10px] flex-row overflow-auto ${
                isRtl ? "flex-row-reverse" : ""
              }`}
            >
              {boutiques.map((boutique) => (
                <BoutiqueItem
                  boutique={boutique}
                  key={boutique?.slug}
                  onClick={() => toggleFilter("boutiques", boutique)}
                  isActive={applied_filter?.boutiques.some(
                    (s) => s.slug === boutique.slug,
                  )}
                />
              ))}
              {hasMore.boutiques && boutiques.length >= 10 && (
                <LoadMoreComponent
                  loading={loading}
                  onClick={loadMoreBoutiques}
                />
              )}
            </HortiznalScrollBar>
          </div>
        )}
      </div>
      <div className="w-full max-w-[1200px] z-50 px-[25px] fixed bottom-[40px] left-0 right-0 mx-auto flex flex-col">
        <ActiveSearchFilterBar
          appliedFilters={applied_filter}
          reset={() => {
            setValue("");
            setAppliedFilters({
              categories: [],
              brands: [],
              boutiques: [],
            });
          }}
          value={value}
        />
        <div
          className="flex-row w-full mt-3 justify-center"
          data-pw="searchResult"
        >
          {showButton() &&
            !photoResults &&
            (loading ? (
              <div
                aria-disabled={loading}
                className="w-full h-10 p-2 cursor-pointer flex bg-[#ff5549] text-white justify-center items-center rounded-xl"
                data-pw="apply-filters-search"
              >
                {translateFunction("Search")}{" "}
                {loading ? (
                  <span className="ml-2">
                    <Spinner className="" />
                  </span>
                ) : (
                  <>
                    {total_size > 0 && (
                      <span
                        className="text-[#fafafa] regular ml-2"
                        data-pw="countAfterFilter"
                      >
                        ({translateFunction("Total Products:")} {total_size})
                      </span>
                    )}
                  </>
                )}
              </div>
            ) : (
              <NextLink
                href={pageUrl()}
                data={{
                  is_boutique: true,
                }}
                onClick={() => {
                  setSearchEnable(false);
                }}
                aria-disabled={loading}
                className="w-full h-10 p-2 cursor-pointer flex bg-[#ff5549] text-white justify-center items-center rounded-xl"
                data-pw="apply-filters-search"
              >
                {translateFunction("Search")}{" "}
                {loading ? (
                  <span className="ml-2">
                    <Spinner className="" />
                  </span>
                ) : (
                  <>
                    {total_size > 0 && (
                      <span
                        className="text-[#fafafa] regular ml-2"
                        data-pw="countAfterFilter"
                      >
                        ({translateFunction("Total Products:")} {total_size})
                      </span>
                    )}
                  </>
                )}
              </NextLink>
            ))}
          {(showButton() || total_size === 0) && (
            <div
              className="w-16 h-10 ml-4 cursor-pointer p-2 flex bg-[#f8f8f8] text-[#ff5549] justify-center items-center rounded-xl"
              data-pw="reset-filters-search"
              onClick={() => {
                setValue("");
                clearPhotoResults();
                setAppliedFilters({
                  categories: [],
                  brands: [],
                  boutiques: [],
                });
              }}
            >
              {translateFunction("Reset")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// Sub-Component: LoadMoreComponent
// ------------------------------------------------------------------

const LoadMoreComponent = ({ loading, onClick }) => {
  // If globally loading, we show spinners.
  // Ideally, we'd have a specific "loadingMore" state to avoid replacing the button with spinners
  // every time a search happens, but based on requirements, this works for "load more" actions.

  if (loading) {
    return (
      <>
        {Array.from({ length: 4 }).map((_, i) => (
          <div className="brand-item min-w-[81px] p-0 relative ml-2" key={i}>
            <Spinner />
          </div>
        ))}
      </>
    );
  }

  return (
    <div
      className="category-item brand-item whitespace-nowrap relative pr-4 z-10 text-[#1d1d1d] cursor-pointer"
      onClick={onClick}
    >
      {translateFunction("Load More")}
    </div>
  );
};
