# Tester task — search by meaning on the listing pages

**Where:** the staging website (get the link from the test lead).
**Since:** 2026-12-14 (PR #154, deployed to staging).
**For:** the people who test the website by hand.

Every expected result below was checked against the website code and the
decisions in `docs/search-by-meaning-decisions.md`. If the website and this
file disagree, tell the team. Do not guess which one is right.

---

## 1. What changed

Before, the listing page found products **by words only**. A product showed
only when its text had the shopper's words.

Now the listing page shows two groups of products:

1. **Words matches** — the same products as before, in the same order.
2. **Meaning matches** — products that are close in meaning to the search,
   even when their text does not have the same words. For example, a search
   for "مدفأة" (heater) can now find a heater whose name uses another word.

There is **no switch** on the listing page. Every user gets the new search, on
every page that has a search text.

### Pages that use it

| Page | How to open it with a search |
|---|---|
| Main listing page | Open the search, type a text, press **Enter** or tap **Search**. The URL becomes `/sy-en/filters?search=<text>`. |
| Featured page | `/sy-en/featured?search=<text>` |
| Flash deals page | `/sy-en/flashDeals?search=<text>` |
| Mobile app search | No change in the app is needed. Test it only if the test lead asks. |

A page **without** a search text works exactly as before.

### What did not change

- Filters (category, brand, boutique, colour, size, price).
- Sorts (price, newest, oldest, best-selling, name).
- Paging ("load more" / scrolling).
- Which products a country can see. Hidden products stay hidden.
- The search box itself (history, trending, voice, photo search).

## 1a. The AI mark

**Since:** 2026-12-14. The translated label came on 2026-12-16.

The AI mark shows which products the meaning search found.

| Where | What you see |
|---|---|
| Listing card (main listing, featured, flash deals) | A sparkle icon in a small white circle, on the top corner of the photo. The corner is **top-left** in `en` and `tr`, and **top-right** in `ar` and `ku`. |
| Search box list (switch **Search by meaning (test)** on) | The same sparkle icon, smaller, right after the product name. |

The mark has a label. You see the label when you hold the mouse over the
icon (desktop only). A screen reader also reads it. A phone shows no label.

| Language | Label |
|---|---|
| `en` | `Found by meaning` |
| `ar` | `وُجد بالبحث بالمعنى` |
| `tr` | `Anlama göre bulundu` |
| `ku` | `بە گەڕان بەپێی واتا دۆزرایەوە` |

Rules for the mark:

- **Every product the meaning search found gets the mark.** This includes a
  product that the words search **also** found. So a product whose name has
  your words can still have the mark. This is the owner's choice (2026-12-14),
  not a bug.
- **A product that only the words search found has no mark.**
- **A page with no search text has no mark** on any card.

---

## 2. Before you start

- **Always open the website as `/sy-en/...` or `/sy-ar/...`.** Do not use
  `/gb-en/...`. `gb` is not in the region list, so a "Select Your Region"
  window opens over the page.
- **You can see which products are "meaning matches".** Each one has a small
  **AI mark**: a blue-to-purple sparkle icon (see section 1a and SBM-18).
- **Meaning matches come at the end.** With the default order, all words
  matches come first. The meaning matches come after them. So scroll to the
  end of the list to see them.
- **Write down the exact search text.** Copy it from the URL. Arabic text in
  the URL is encoded (`%D9%81...`). That is normal.
- **The first search of a new text is slower.** The website asks an AI
  service (Gemini) for the meaning of the text once, then keeps it for 24
  hours. So the first search of a text takes about 0.8 s more. The next
  searches of the same text take about 0.4 s more than before. The owner
  accepted these numbers for now.

---

## 3. Test cases

Each case has an ID. Use the ID in your report.

### SBM-01 — More products for a search

1. Open `/sy-ar/filters?search=فستان احمر` (red dress).
2. Scroll to the end of the list.

**Expected:**
- The page shows the words matches first.
- After them, the page shows more dresses (meaning matches).
- Each meaning match has the AI mark on its photo.
- On 2026-12-13 the words search alone gave **1** product. The new search
  gave about **8**. The numbers can change when the catalogue changes.

### SBM-02 — A search that words alone could not find

1. Open `/sy-ar/filters?search=مدفأة` (heater).

**Expected:**
- Before, this page was **empty**.
- Now it shows heaters, or products close to a heater.
- If it is still empty, write it down. The catalogue may have no heater
  with a text vector (see "Known limits").

### SBM-03 — Arabic spelling

Search the same word in different spellings, one by one. For example:

| Try | Then try |
|---|---|
| `أحذية` | `احذية` |
| `ساعة` | `ساعه` |
| `الفستان` | `فستان` |

**Expected:** each pair shows nearly the same products. The meaning search
does not care about أ/ا, ة/ه or "ال". Small changes in the words matches are
normal.

### SBM-04 — The photo matches the search

1. Search `red dress` on `/sy-en/filters`.
2. Look at the photo of each dress.
3. Search `black dress`. Look again.

**Expected:**
- When a product has photos in many colours, the card shows the photo that is
  closest to the search. "red dress" shows the red photo. "black dress" shows
  the black photo of the same dress.
- A product with no photo in that colour keeps its normal first photo.

### SBM-05 — A colour chip wins over the search photo

1. Search `فستان احمر`.
2. Open the filters and pick the colour chip **Black**.

**Expected:**
- Only black products show (the chip is a hard filter on all products).
- The card photo is the black photo (the chip decides the photo, as before).

### SBM-06 — The search words do not turn into chips

1. Search `فستان احمر`.
2. Open the filter panel.

**Expected:**
- **No** colour chip is picked. The website does not pick "Red" for you.
- The search text in the URL is still your own text (`?search=فستان احمر`),
  not a changed text.

### SBM-07 — Paging: no product twice, no product missing

1. Search a common word, for example `shirt` or `قميص`.
2. Scroll down until the list ends. Load every page.
3. Write down the product names.

**Expected:**
- No product shows twice.
- The number of products on the screen is the same as the total number at the
  top of the page.

### SBM-08 — Sorts

1. Search `shoes` (or `حذاء`).
2. Try each sort: price low to high, price high to low, newest, best-selling.

**Expected:**
- Each sort orders **all** shown products, words matches and meaning matches
  together.
- Price low to high: every price is the same or higher than the one before.
- After a sort change, the URL still has your own search text.

### SBM-09 — Filters and their numbers

1. Search `قميص`.
2. Open the filter panel. Read the number beside a brand or a category.
3. Pick that brand or category.

**Expected:**
- The number of products on the page equals the number you read in the
  panel.
- Each filter keeps only the products that match it. Meaning matches that do
  not match the filter disappear.
- Price filter: every product shown is inside the price range.

### SBM-10 — Featured page and flash deals page

1. Open `/sy-en/featured?search=<a word>`.
2. Open `/sy-en/flashDeals?search=<a word>`.

**Expected:**
- Featured page: only featured products show, words and meaning matches.
- Flash deals page: only flash-deal products show.
- Note: on 2026-12-14 staging had **0** flash deals in `sy`. An empty flash
  deals page is not a failure if the page is also empty with no search. Ask
  the test lead for a country with flash deals.

### SBM-11 — A text the shop does not sell

1. Search a text that has no product, for example `airplane engine` or
   `محرك طائرة`.

**Expected:**
- The page is empty, or shows only a few products.
- The page must **not** show a long list of random products.

### SBM-12 — Very short text

1. Search one letter, for example `a`.

**Expected:** the page works as before (words search only). No error. No
card has the AI mark.

### SBM-13 — Exact words still work

1. Search a brand name or a product code you know is in the catalogue.

**Expected:** the product with that exact name is in the **first** results,
as before. The meaning search adds products after it. It never removes a
words match.

### SBM-14 — All languages

Repeat SBM-01 and SBM-04 in each language: `sy-en`, `sy-ar`, `sy-tr`,
`sy-ku`. Search in the language of the page.

**Expected:** each language finds meaning matches. Write down any language
that finds nothing more than the words search.

### SBM-15 — No search text

1. Open `/sy-en/filters` with no `?search=`.
2. Open a category page with no search.

**Expected:** the page looks and works exactly as before. No card has the
AI mark.

### SBM-16 — The search box test switch

The search box still has its own switch: **Search by meaning (test)**.

1. Open the search box. Turn on **Search by meaning (test)**.
2. Type `فستان احمر`.
3. Turn the switch off. Look at the results again.

**Expected:**
- Switch on: the list in the search box uses the meaning search. Every row
  has the AI mark after the product name.
- Switch off: the list in the search box uses words only. No row has the AI
  mark.
- If the meaning search is not available, a red line shows:
  `Search by meaning is not available now. Showing word search results.`
- The switch changes **only** the list inside the search box. The listing page
  always uses the new search, with the switch on or off.

### SBM-17 — Speed

Use a stopwatch, or the browser's Network tab.

1. Search a **new** text (one nobody searched today). Time page 1.
2. Search the same text again. Time page 1.
3. Load page 2. Time it.

**Expected:**
- Step 1 is the slowest (the website asks Gemini for the meaning).
- Steps 2 and 3 are faster than step 1.
- The page always loads. It never shows an error because of the search.

Write down the times. A slow page is not a failure by itself. A page that
does not load, or takes more than 5 seconds every time, is a failure.

### SBM-18 — The AI mark

1. Open `/sy-en/filters?search=red dress`. Scroll to the end of the list.
2. Look at the top corner of each card photo.
3. On a desktop, hold the mouse over one AI mark.
4. Open the same search as `/sy-ar/filters?search=فستان احمر`. Repeat steps
   2 and 3.
5. Repeat step 3 on `sy-tr` and `sy-ku`.
6. Open `/sy-en/featured?search=dress`. Look at the cards.

**Expected:**
- The meaning matches at the end of the list all have the AI mark.
- Some words matches at the top can also have the mark (see section 1a).
  This is correct.
- A card whose name has **none** of your words **always** has the mark. A
  card like that without the mark is a failure.
- The mark is on the **top-left** of the photo in `en` and `tr`, and on the
  **top-right** in `ar` and `ku`.
- The mark does not cover the price, the name or any other badge on the
  photo.
- The label is in the page language (see the table in section 1a). An
  English label on an `ar`, `tr` or `ku` page is a failure.
- The featured page shows the mark the same way.
- Load more pages (scroll). New meaning matches also have the mark.

---

---

## 4. Known limits — not bugs

Do not report these as bugs. Report them only if the test lead asks.

- **Products with no text vector.** The backend makes a "text vector" (the
  meaning of the product text) for each product. A product without one can be
  found by words only. Not every product has one yet.
- **Meaning matches come after words matches.** With the default order, there
  is no "best meaning first" order. This is a decision of the owner.
- **Some meaning matches are wrong.** A few far products can pass. They also
  count in the filter numbers (brands, categories, prices). They also have
  the AI mark.
- **A words match with the AI mark.** When both searches found a product, the
  product has the mark. This is the owner's choice.
- **No label on a phone.** The label shows only when you hold the mouse over
  the mark, or with a screen reader.
- **Brand names, product codes and sizes.** The meaning search is weak for
  these. The words search still finds them (see SBM-13).
- **Arabic dialect words and Arabic in Latin letters** (for example
  "fustan") are not tested yet. Test them and write down what you see, but
  they are not failures.
- **The total in the search box can differ from the listing page.** With the
  test switch off, the **Search** button in the search box counts words
  matches only. The listing page also counts meaning matches. So the page can
  show more products than the button said.
- **Rare: the meaning list can change between pages.** If the meaning search
  fails on one page (a timeout), that page shows words matches only. The next
  page can have meaning matches again. You see this only when Gemini or the
  search server is slow. That page has no AI mark on any card.

---

## 5. How to report a problem

Send one report per problem. Include:

| Field | Example |
|---|---|
| Case ID | SBM-07 |
| Full URL | `/sy-ar/filters?search=%D9%82%D9%85%D9%8A%D8%B5` |
| Search text (as you typed it) | `قميص` |
| Language and country | `sy-ar` |
| Sort and filters you picked | Price low to high, brand "X" |
| What you expected | No product twice |
| What you saw | "Blue shirt" shows on page 1 and on page 3 |
| Time (with time zone) | 2026-12-15 10:40 UTC+3 |
| Screenshot or screen video | attached |

For a speed problem, also add the times you measured (SBM-17).
