# E2E scenarios

Every case the browser suite runs — **194** of them today. Add a row whenever a
case is added, and keep the count above in step.

| Section | Cases | Signs in? | Writes to staging? |
|---------|-------|-----------|--------------------|
| Guest journeys | GUEST-01 to GUEST-51, LIST-01 to LIST-06, AUTH-04 | no | only the guest registrations in GUEST-32 to GUEST-34, and a few test searches from LIST-05 in the shared search log, marked as test searches |
| Search from home, as a guest | SRCH-01 to SRCH-16 (SRCH-17 is a check inside them) | no | only search words in the shared search log, marked as test searches, and one new guest per case that opens a page |
| Signed-in journeys | AUTH-01 to AUTH-03 | yes, once, shared | no |
| Signed-in profile journeys | PROF-01 to PROF-08 | yes, twice, shared | yes — the shared test account |
| Signed-in session recovery | RECOV-01, RECOV-02 | yes, each its own — two real codes per run | no |
| QR login | QR-01 to QR-04 | QR-01 does, for Shopper A — one real code; the others open its session | no data is changed — QR-01 and QR-03 each leave one extra signed-in session on Shopper A, and each case registers one guest or two |
| **The money path** | BUY-01 to BUY-05, BUY-07 (reuses BUY-03's session), ORD-01 | BUY-01, BUY-03 and ORD-01 each sign in once, BUY-04 reuses BUY-03's session, BUY-05 signs in twice for itself — five real codes per run | **yes — two real orders, each placed and then cancelled (ORD-01's also moved, hidden and restored first), two addresses (one by BUY-03, one by ORD-01) created and removed again, and one bag line BUY-05 adds as a guest and removes again** |
| Scripted auth branches | SCRIPT-01 to SCRIPT-05 | no | no — only the real one-time-code send |
| Scripted profile branches | SCRIPT-07 to SCRIPT-12 | **yes — each case signs in for itself** | **no** — every leg is faked, but each sign-in and one change-number send are real |
| Scripted checkout branches | SCRIPT-14 to SCRIPT-18, SCRIPT-20 to SCRIPT-22 | **no — the shopper is faked** | no — nothing but a guest registration |
| Saved products, as a guest | WISH-01 to WISH-05 | no | yes — one product on one throwaway guest, removed again |
| Saved products, signed in | WISH-06 | **yes — its own, a real code per run** | **yes — the shared test account, put back in the same case** |
| Comparing two products | CMP-01 to CMP-07 | no | no — the whole feature is two cookies in the browser |
| **Questions, answers and reactions** | CMT-01 to CMT-08, CMT-10, CMT-11 | CMT-01 does, for itself; the seller half opens the seed's jar and signs in to nothing | **yes — two questions, two shop answers and several reactions on the QA product, all removed again** |
| **The QA safety lock** | QA-01 to QA-11 (16 cases) | yes — Shopper B, through the seed | **yes — the seed builds this environment's QA seller, shop, location and product, once. Nothing is ever deleted** |
| Seller dashboard, a faked small role | SCRIPT-26 | no — it opens the QA seed's seller jar | no — only the permissions answer is faked, and nothing is saved |
| Seller dashboard and seller stories, added cases | SD-13, SD-16, SST-09 | no — the QA seed's seller jar | no — reads, a template download, and a story form closed with Cancel |
| **The chat** | CHAT-01 to CHAT-16 | CHAT-01 does, for Shopper A — one real code; Shopper B opens the seed's jar | **yes — real messages between the two test accounts, a tag, a reminder, a block and a deleted chat. Everything but the messages in B's copy of the chat is put back** |
| Scripted chat branches | SCRIPT-27 to SCRIPT-43 | **no — the chat shopper is faked** | no — nothing but a guest registration per case |

Design: `docs/testing/E2E_TEST_DESIGN.md`. How to run: `tests/e2e/README.md`.

## Guest journeys

Real staging. Nobody in this section signs in — the signed-in cases are in
**Signed-in journeys** below. Everything here is read-only except GUEST-32 to
GUEST-34, which register guests on staging because that is the behaviour they
test — about five per run, and they are not cleaned up (see rule 6 in
`tests/e2e/README.md`).

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| GUEST-01 | The root path redirects to a country-and-language path | `guest.live.spec.ts:16` | Locale routing in `proxy.ts` sends `/` to a `/xx-xx` path |
| GUEST-02 | The home page renders and stays up | `guest.live.spec.ts:37` | The app renders and hydrates with no uncaught exception |
| GUEST-03 | Search finds products | `guest.live.spec.ts:50` | The search opens, accepts typing, and returns results from staging |
| GUEST-04 | A listing leads to a product page | `guest.live.spec.ts:60` | A product card navigates to a real product page that has a title |
| GUEST-05 | The cart drawer opens for a guest | `guest.live.spec.ts:75` | The cart opens for someone who never logged in |
| GUEST-06 | A guest from a country we serve goes straight there | `locale.live.spec.ts:51` | A known country is used as-is, with no popup |
| GUEST-07 | A guest from a country we do not serve is asked to pick one | `locale.live.spec.ts:66` | An unknown country falls back to the default and shows the picker |
| GUEST-08 | A browser asking for a language we have gets it | `locale.live.spec.ts:80` | `Accept-Language` picks the language, and does not move the country |
| GUEST-09 | A browser asking for a language we do not have gets English | `locale.live.spec.ts:95` | An unknown language falls back to English, and does not move the country |
| GUEST-10 | A saved country beats the country the visitor is in | `locale.live.spec.ts:110` | The saved choice wins over detection, so travel or a VPN cannot undo it |
| GUEST-11 | An address for a different country than the saved one asks which to keep | `locale.live.spec.ts:130` | A shared link neither switches the country silently nor is ignored |
| GUEST-12 | An address with no country falls back to the saved one, keeping the path | `locale.live.spec.ts:152` | A bookmark with no locale is fixed up without losing the page asked for |
| GUEST-13 | An address matching the saved country and language is served untouched | `locale.live.spec.ts:200` | The ordinary page view is not redirected, and the cookies are not rewritten |
| GUEST-14 | A valid address with nothing saved is served, and the choice is saved | `locale.live.spec.ts:221` | A first-time shared link is honoured and remembered |
| GUEST-15 | An address carrying the pick-a-country marker is served, not bounced again | `locale.live.spec.ts:237` | The picker's own address does not loop |
| GUEST-16 | An address carrying the country-change marker is served, not bounced again | `locale.live.spec.ts:254` | The answer to GUEST-11 does not re-trigger GUEST-11 |
| GUEST-17 | A saved country with no saved language is ignored | `locale.live.spec.ts:275` | Half a saved pair does not half-apply; detection decides |
| GUEST-18 | A gb address with a different saved country goes to the saved country | `locale.live.spec.ts:325` | Nobody who has chosen is left on the default country |
| GUEST-19 | A crawler on a valid address is served it, and given no cookies | `locale.live.spec.ts:345` | Indexed pages carry no `Set-Cookie` |
| GUEST-20 | A crawler with no country gets a permanent redirect to one | `locale.live.spec.ts:363` | 308, not 307, so a crawler remembers the answer |
| GUEST-21 | A crawler is never asked to pick a country | `locale.live.spec.ts:373` | The picker is never indexed in place of a page |
| GUEST-22 | Answering the picker is remembered, and the next visit is not asked | `locale.live.spec.ts:394` | The choice sticks, even from another country |
| GUEST-23 | An answer arriving with other query values still remembers the choice | `locale.live.spec.ts:422` | The fixed bug at `proxy.ts:428` — the choice was lost and the picker re-asked |
| GUEST-24 | An answer with no country in the address still lands on a proper address | `locale.live.spec.ts:444` | The bypass does not strand a visitor on an address with no country |
| GUEST-25 | Too many bounces stops on a default address and asks | `locale.live.spec.ts:463` | The loop guard fires |
| GUEST-26 | A bounce within the limit still behaves normally | `locale.live.spec.ts:480` | The loop guard is a limit, not always-on |
| GUEST-27 | The timestamp marker is dropped on the way to a redirect | `locale.live.spec.ts:495` | `_t` does not survive onto the visitor's address |
| GUEST-28 | `robots.txt` is served as text, never locale-redirected | `locale.live.spec.ts:516` | Crawl rules are reachable |
| GUEST-29 | The site sitemap is served as XML | `locale.live.spec.ts:527` | The matcher excludes it |
| GUEST-30 | A sitemap under a country prefix is served as XML even when the saved country disagrees | `locale.live.spec.ts:535` | The bypass at `proxy.ts:278` — otherwise a crawler gets a redirect instead of XML |
| GUEST-31 | An address written in capitals is permanently redirected to lower case | `locale.live.spec.ts:559` | One page, one address, so it is not indexed twice |
| GUEST-32 | A first visit registers the guest and leaves them able to act | `session.live.spec.ts:141` | The app issues a working credential and the means to renew it, and can name who the guest is |
| GUEST-33 | A refused credential is exchanged, and the guest stays the same guest | `session.live.spec.ts:168` | The pair rotates and the identity survives, so a lapsed credential never interrupts browsing |
| GUEST-34 | A refused pair issues a new guest, and never asks anyone to sign in | `session.live.spec.ts:213` | When renewal cannot work the app issues a new guest silently — a guest has no account to sign in to |
| GUEST-35 | A global address with a saved country but no saved language still goes to that country | `locale.live.spec.ts:293` | `gb` is the global bucket, not a market — losing one cookie must not strand a visitor there with the picker up |
| GUEST-36 | A hyphenated address with no country keeps its path | `locale.live.spec.ts:174` | The fixed bug at `proxy.ts:114` — `/privacy-policy` was read as country `privacy` and language `policy`, and the page was dropped for the home page |
| GUEST-37 | The about page renders its title and back bar | `staticPages.live.spec.ts:14` | A server-rendered page with translations and a back bar loads and shows its own copy |
| GUEST-38 | The contact page renders without errors | `staticPages.live.spec.ts:24` | The shared static layout is the same on every page it carries |
| GUEST-39 | The privacy policy page renders without errors | `staticPages.live.spec.ts:35` | The address on app stores and in payment paperwork reaches the page, not the home page |
| GUEST-40 | The terms of service page renders without errors | `staticPages.live.spec.ts:50` | The shared static layout survives a path with more than one hyphen |
| GUEST-41 | The back button on a static page keeps the visitor in the app | `staticPages.live.spec.ts:61` | The back bar goes to settings rather than dead-ending or leaving the site |
| GUEST-42 | The home page comes back where it was after a product opens and closes | `guest.live.spec.ts:93` | An intercepted overlay shares one window scroll with the page under it, so the page's position is saved and put back by hand — the fixed bug in `components/ModalRoute/overlayScroll.ts`, where it was saved after the page body was already hidden and read back as 2px |
| GUEST-43 | The home page comes back where it was after a product opens and closes | `guest.live.spec.ts:94` | The intercepted product overlay restores the home page's scroll position, guarding `components/ModalRoute/overlayScroll.ts` against the browser overwriting it |
| GUEST-44 | A brand filter shows only that brand | `listings.live.spec.ts:144` | The brand is picked from the index at run time. At least one of the first 10 products is of another brand, so a filter that does nothing shows it. After a tap on the brand's chip, every card's own brand is checked, and the address is `/filters/brands/{slug}` |
| GUEST-45 | Sort by price, low to high | `listings.live.spec.ts:205` | After "Low to High" and Confirm, the cards of page 1 and page 2 follow the index's sorted list. Then the **base** price of each product only goes up. The card can show another price: the country price. The base price is the number the app sorts by |
| GUEST-46 | A scroll loads more products, and none repeats or is lost | `listings.live.spec.ts:256` | Page 2 loads by itself. Page 3 stays away for 10 seconds, then comes after a scroll. No product shows twice, and none of the index's first 30 is missing: the app hides a repeated product, so a repeat shows up as a missing one |
| GUEST-47 | A category in the bar opens its own page, marked open, and leads back home | `listings.live.spec.ts:66` | The tap moves the address to `/categories/{slug}`, the entry carries the "open" mark and moves to the front of the bar, and the open entry links back to the home page. Only the **visible** bar is read: the app keeps the previous page in the document, hidden, and the hidden copy was matched first. The second tap is read, not pressed — see the note below the table |
| GUEST-48 | The featured page shows products the index holds for it | `listings.live.spec.ts:107` | The index is asked first, through `/api/products/featured` — the route that runs the page's own query. A good `200` with no products skips the case; any other answer fails it. Every card on the page must be one of the products that query returned |
| GUEST-49 | The flash-deal page shows products the index holds for it | `listings.live.spec.ts:107` | The same, through `/api/products/searchInCatalog?flash-deal=true`. On 2026-09-25 the index held one flash deal in `iq`, so it ran rather than skipped |
| GUEST-50 | A language picked in settings becomes the address, the saved choice and the page's language, and back | `locale.live.spec.ts:601` | Three layers checked apart: the address (`/iq-ar/settings`), the saved `language` cookie, and the server-rendered `<html lang>` plus a title in Arabic script. Then back to English, the same three ways |
| GUEST-51 | A country picked in settings becomes the address, the saved choice and the flag, and back | `locale.live.spec.ts:654` | The confirm step is pressed, then the address, the saved `country` cookie and the flag on the settings page are checked apart. The country rows are matched without regard to case: the backend's `iso` arrives as `LB` beside `sy` in one list |
| LIST-01 | Sort by price, high to low | `listings.live.spec.ts:205` | The same as GUEST-45, the other way round |
| LIST-02 | A price band shows only products inside it | `listings.live.spec.ts:322` | Two parts. A band that starts at 0, opened by its address: 0 is easy to lose in code, and then the filter does nothing. Then a tapped price card. The price of each product in the index must be inside the band |
| LIST-03 | "Clear filters" brings a hidden product back | `listings.live.spec.ts:368` | A product of another brand is on the full listing, the brand filter hides it, and "Clear filters" brings the same product back. The address is plain `/filters` again |
| LIST-04 | Filter, sort and page 2 work together | `listings.live.spec.ts:413` | A brand or a colour with more than 10 products, then "Low to High", then a scroll. Page 2 still fits the filter and follows the sorted list. The product is checked by its own brand or colour |
| LIST-05 | Page 2 keeps the searched word | `listings.live.spec.ts:474` | The word comes from product names, and the search cases never use it. Every product on pages 1 and 2 must be in the index's answer for that word. A busy AI step skips the case; a broken one fails it |
| LIST-06 | An empty listing says so and leads back to products | `listings.live.spec.ts:522` | A brand that does not exist. The page says "No products found", with no card and no grey loading box. Its own "Clear filters" button leads to products |
| AUTH-04 | The proxy refuses to send a one-time code, however the address is written | `session.live.spec.ts:295` | `/api/proxy` answers its own `403` for `send_otp` as a POST, as a POST with `send%5Fotp`, and in the GET form. The phone in the body cannot receive a code, so a broken block could never text a stranger. No account, no code spent |

**The filter, sort and paging cases** (GUEST-44 to GUEST-46, LIST-01 to LIST-06)
pick a brand, colour, price card or word that can show the fault. When staging has
no such data that night, the case skips and prints the numbers it saw.

**The category bar's first entry sits under the search box.** When a category is
open it moves to the front of the bar, and the nav bar's search input covers the
middle of it: a browser test's tap there lands on the search box (measured on
2026-09-25). GUEST-47 reads that entry's link instead of pressing it. **Not
confirmed as a bug yet** — nobody has checked whether a real finger hits the
same spot. It needs its own look before anything is changed.

## Search from home

Real staging, a new guest in `sy` per case. The words come from the index at run
time (`tests/e2e/actions/search.ts`), and each text goes to the search route once
per run.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SRCH-01 | Enter opens the results page | `search.live.spec.ts:127` | The address holds the word, the page's own search box holds it too, and the product the index named is on the page |
| SRCH-02 | The "Search" button closes the box and opens the same results | `search.live.spec.ts:153` | The box is gone, and the address is the one Enter leads to |
| SRCH-03 | A tap on a result opens that product | `search.live.spec.ts:183` | The product page shows the row's own name, and the box is closed. The text is proved first: the route's answer must leave the product a place in the box's 20 rows |
| SRCH-04 | A search is saved in the guest's history, once | `search.live.spec.ts:229` | The box saves the word and the results page logs it again. The history route still holds it one time, in small letters, and it is the first word of the row |
| SRCH-05 | A tap on a history word searches it again | `search.live.spec.ts:271` | The word is in the box and results show |
| SRCH-06 | A removed history word stays removed | `search.live.spec.ts:295` | It leaves the row at once, the history route drops it, and it is gone after a reload. A second word proves that only one was removed |
| SRCH-07 | "Clear All" empties the history | `search.live.spec.ts:339` | The same three checks, for the whole list |
| SRCH-08 | The popular words come from the route | `search.live.spec.ts:396` | The row is compared with the answer this page got, because the list can change between two calls. A tap fills the box |
| SRCH-09 | A word that finds nothing | `search.live.spec.ts:433` | "Reset" shows and "Search" does not. The word is random, and the index is asked first |
| SRCH-10 | Reset and the X clear the box | `search.live.spec.ts:458` | Reset empties the word and the picked chip. The first X empties the word, the second closes the box |
| SRCH-11 | A category chip narrows the search | `search.live.spec.ts:499` | The product stays after its own category is picked, and Enter puts the word and the chip in the address |
| SRCH-12 | Two words of a name find the product | `search.live.spec.ts:529` | It holds when the text analyser works and when it is busy. Colour and size words are left out, because the analyser takes them out of the text. The box is checked only when the answer proves that it has room |
| SRCH-13 | The search answer says what the meaning step did | `search.live.spec.ts:581` | `x-search-meaning` on both product search routes: `skipped-no-text` with no text, `used` or `used-none-close` with one |
| SRCH-14 | A full product name finds that product by meaning | `search.live.spec.ts:602` | `found_by_meaning` on the product itself, within 5 names. No page is opened |
| SRCH-15 | The AI mark on the results page | `search.live.spec.ts:610` | The card of the marked product has the mark. A product the route did not mark has none |
| SRCH-16 | The AI mark in the search box | `search.live.spec.ts:659` | The product's row has the mark, and marked rows stand before unmarked rows |
| SRCH-17 | A busy AI never breaks the search | `actions/search.ts` (`expectGoodAnswer`) | No case of its own. Every call to a product search route must answer 200 with a known header value. A busy AI is normal; any other stop is red |

**A skip here names its reason.** `skipped-quota`, `skipped-recent-quota`,
`skipped-deadline` and `skipped-limit` mean that the AI was busy. The same value
every night means that the AI hangs. `failed-…`, `skipped-recent-failure`,
`skipped-limiter-down` and a missing header are red.

## Signed-in journeys

Real staging, with a real sign-in. Their own `AUTH-` range because these are not
guest journeys: a guest has no account, and none of the guest cases above ever
signs in.

The three share **one** browser context and **one** real sign-in. Each sign-in is
a real one-time code and a real sign-in that fans out to five backends, so three
independent sign-ins would be three codes per run against limits that are not
ours. They run in declaration order and **AUTH-03 must stay last**, because it
ends the shared session.

Per run they cost: one one-time code (a cooldown retry can cost more), one
sign-in, and two guest registrations on staging — one at boot and one after
signing out. Nothing is cleaned up, and nothing needs to be.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| AUTH-01 | A real sign-in lands on every backend it writes for | `auth.live.spec.ts:137` | One sign-in writes a session across five backends, and a part that did not land is named — the storefront, chat, stories, comments or wallet — instead of passing quietly |
| AUTH-02 | A signed-in session still works after a full page reload | `auth.live.spec.ts:209` | A backend still answers an ordinary authenticated request after the reload, so the credential is still accepted and not merely still stored |
| AUTH-03 | Signing out takes the whole session away | `auth.live.spec.ts:249` | Every backend's part of the session is gone, and the three the app also gives a guest come back belonging to somebody else |

## Signed-in profile journeys

Real staging, with a real sign-in, and the only cases in the suite that **write
to the shared test account**. Their own `PROF-` range because they prove the
opposite direction to `AUTH-`: not what signing in reads, but what pressing Save
writes.

One "Save" fans out to stories, then chat, then the core backend, in sequence,
and can finish with two of the three written and the third refused. The shopper
is told once, in one sentence, whatever failed — so each leg is judged
separately here and named when it is missing. **The wallet is not a fourth leg:**
its call is commented out in `services/auth.ts`, so three legs is correct. If it
is ever re-enabled, these cases gain a fourth judgement in the same change.

A write landing is judged on the status the backend answered the settled request
with — never on the `success` field, which is stamped on client-side and would
put the account's name, phone and e-mail within reach of a public job log. A
reload proves something different and is asserted as such: `/api/auth/me` reads
cookies only, so a reload shows the app's **own stored copy** was updated, not
that a backend agrees.

The four share **one** browser context and **one** real sign-in, handed on
through a saved session under `tests/e2e/.auth/` (gitignored, never uploaded,
removed after the last case). PROF-01 signs in and saves it; PROF-02 to PROF-04
open it, so **PROF-01 must stay first**. Every value changed is put back in a
`finally`; a name left as `PROBE_NAME` means a case died mid-run.

Per run they cost: one one-time code, one sign-in, and eight saves against
staging. Nothing prints the account's name, phone or e-mail — comparisons happen
inside `actions/profile.ts` and come back as booleans.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| PROF-01 | The settings screens show the signed-in shopper, not a guest | `profile.live.spec.ts:321` | A real sign-in leaves a session the settings pages render from, and the profile card carries this account rather than a guest placeholder or the previous one |
| PROF-02 | A name change reaches every backend that keeps a copy | `profile.live.spec.ts:420` | One Save lands on stories, chat and the core backend — each named on its own — and the app's stored copy is updated too, checked separately by a reload |
| PROF-03 | Gender, e-mail and alternative phone save together | `profile.live.spec.ts:510` | The fix for a real defect: all three backends accepted the change, but only five fields were mirrored into the app's stored copy, so a changed gender was back to the old one after a reload. Seen red before the fix, green after |
| PROF-05 | A chosen picture is the account's, and removing it removes it | `profile.live.spec.ts:826` | The upload reaches the media store, the app's stored copy keeps it across a reload, and removing it takes it off both. Skips when the media store is not configured |
| PROF-06 | The profile card leads to the picture screen | `profile.live.spec.ts:915` | The card's link is found by address, not by accessible name — the links carry none, which is a real defect in 22 places and this ticket's out of scope |
| PROF-07 | An address the shopper adds is listed, and can be removed | `profile.live.spec.ts:953` | Read back by its details, not by its presence: an address listed without what was entered is a partial success, and a partial success is a failure. Adding an address takes the account's default away (the core backend gives it to the new one), so the case gives the default back to the address that had it, checks the backend holds it, and only then deletes its address |
| PROF-04 | The size screen saves a height and a weight | `profile.live.spec.ts:619` | The same fan-out from the size screen — and the control for PROF-03, because `tall` and `weight` were always mirrored, which is what ruled out the test rather than the app |
| PROF-08 | The backends' own copy carries the change after signing out and in | `profile.live.spec.ts:1122` | **Red on purpose — it found a live defect.** Every other profile case judges a save by the status it was answered with, which says the write was accepted, not that it was kept. This one changes the name and the picture, signs out, signs back in, and reads what the backends answer a fresh sign-in with. The core backend is fine. Stories and chat store the change in one row and answer the sign-in from another, so a shopper who renames themselves finds chat still holding their old name and no picture. The failure names both row numbers |

## Signed-in session recovery

Real staging, with a real sign-in, and the only case in the suite that
deliberately **breaks** a credential to see what the app does next.

`session.live.spec.ts` covers this for a **guest**, and a guest is the easy half:
one whose credentials are both refused is quietly re-registered as somebody new
and carries on shopping. That is correct for a guest and would be a disaster for
an account. This is the signed-in half — the shopper has to come back as the
**same** shopper.

**Only the access credential is spoiled.** Refusing both cannot produce a
recovery for a verified shopper: the server returns the refusal untouched and the
app asks them to sign in again. A case written that way would spend a real
one-time code on a guaranteed red every night while looking like a product
failure. The means to renew is left intact — that is what makes this a recovery
rather than a logout.

**The order of the checks is load-bearing.** The rotation poll sits *between* the
action and the identity read: move it after and "the same shopper" can pass
before the exchange has finished, which is the silent pass the whole case is
designed against. It compares against the **spoiled** snapshot, never the
original — the case spoiled that credential itself, so comparing against the
original is trivially true.

It signs in for itself and saves **no** session file: it leaves the account's
credentials rotated, and handing that on is how a profile case once dropped
silently to a guest and reported the account's own details as missing. That costs
a third real one-time code per run, which cannot be avoided — AUTH-03 signs the
shared session out and forgets the saved state.

Per run it costs: one one-time code, one sign-in, and no writes to the account.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| RECOV-01 | A signed-in shopper survives a credential refused mid-action | `session-recovery.live.spec.ts:118` | The action completes, the credentials really were exchanged, the app names the **same** shopper afterwards rather than a new guest, no sign-in prompt is ever shown, and the replacement credential is still kept from page scripts |
| RECOV-02 | A signed-in shopper whose renewal is also refused is told, and keeps nothing of the old session | `session-recovery.live.spec.ts:301` | Both credentials are spoiled on purpose. The app must show the verified shopper the "please sign in again" prompt, name a new guest instead of the account, and delete every sub-service cookie of the old session (chat, stories, wallet, comments). Costs one more real one-time code |

## QR login

One device signs another one in with a QR code. Two browsers play the two devices:
a computer, and a phone (a phone's user agent, on a wide window). The code on one
screen is photographed and shown to the other one's camera. Only the camera is fake
(`harness/fakeCamera.ts`); the app's own scanner reads the real picture.

**QR-01 and QR-03 are red until the comments service has QR sign-in.** The one red
line is "the comments sign-in did not land". A red line about anything else is a new
fault. When a code expires, the message starts with "THE CODE EXPIRED": a code lives
60 seconds, so read that as a slow run first.

QR-01 signs in and saves the session before it checks anything about QR, so a red
QR-01 does not take the other three with it.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| QR-01 | A signed-in phone approves a computer | `qrLogin.live.spec.ts:168` | The computer is a guest until the tap, then signed in to the **same** account, on the shop, chat, stories and comments. The phone stays signed in after its pass is renewed |
| QR-02 | A phone denies a computer | `qrLogin.live.spec.ts:212` | Both devices say so, and the computer is still the same guest |
| QR-03 | A signed-in computer approves a phone | `qrLogin.live.spec.ts:241` | The same as QR-01, in the other direction |
| QR-04 | A computer denies a phone | `qrLogin.live.spec.ts:276` | Both devices say so, and the phone is still the same guest |

## The money path

Real staging, a real sign-in, and **the only cases in the suite that create an
order**. Their own `BUY-` range because they prove something no other section
touches: that a shopper can pay for something.

BUY-01 is **one test with many steps**, not one test per step, and that is a
safety rule rather than a style choice. The order exists from the middle of the
journey to the end of it. Split into four tests, the order would be live at the
end of the second one, and the net that clears an abandoned order — which runs
when a test ends — would cancel it before the test meant to cancel it ever
started. `test.step()` is what keeps the failure naming the part that broke.

**The bag is emptied before anything is added.** The account is shared, so a run
inherits whatever the last one left in it. A journey that adds one product to a
bag already holding two cannot say which product it ordered, cannot read the bag
count as proof its own add worked, and would order two strangers' products every
night.

**They shop in Syria, and that is a rule about the shop.** Cash on delivery is
the only payment these tests may use — every other one takes real money or a
real card — and the shop offers cash on delivery in **Syria only**. In any other
country the cart answer carries no `cash_on_delivery`, no cash row is drawn, and
BUY-01 stops at the payment step with nothing wrong in the app. So BUY-01 seeds
`sy` before its first navigation (`CASH_ON_DELIVERY_COUNTRY` in
`tests/e2e/actions/nav.ts`), while the rest of the live suite keeps `iq`. Any new
case that pays has to do the same.

**The order is registered the moment its number is on screen**, before anything
about it is asserted. If the journey dies after that — a refused cancel, a
timeout, a crash — the `orders` fixture cancels it directly through the app's own
proxy when the test ends (`tests/e2e/harness/orderCleanup.ts`). Playwright
retries are off, so there is never a second order. A healthy run cancels its own
order through the screens and the net catches nothing, and **the fixture asserts
exactly that**: a net that catches something every run is a journey that is
quietly not finishing.

**Where that check lives, and why (FIND-3, fixed).** It is judged in the
`orders` fixture's teardown, after the sweep — `strandedOrderFailure` in
`tests/e2e/harness/orderCleanup.ts` fails a **passed** case whose order the net
still had to act on, and names the order. It used to be BUY-01's last line,
`expect(orders.swept()).toEqual([])`, and there it could never fail: a fixture's
teardown runs after the test body and every `afterEach`, so the body always read
an empty list. The tracker no longer offers `swept()` at all, so a spec body
cannot make that mistake again. The rule is pinned by
`tests/harness/orderCleanup.test.ts`. A case that already failed keeps its own
error; the sweep is reported next to it as an annotation.

**Two ids, and only one is ever on screen.** Every screen shows the *group* id;
the cancel call takes a *pack* id, and one group can hold several packs — one per
seller. So the cases are driven by the group id and only the net asks the backend
for the pack ids.

Per run they cost: five one-time codes and five sign-ins (see below), one
sign-out, two orders placed and cancelled, and at least two guest registrations
(BUY-02 boots as a guest and adds to its bag; BUY-05's sign-out makes another).
BUY-01 adds a delivery address only when the account has none.

A run spends **five** one-time codes: BUY-01, BUY-03, two by BUY-05, and ORD-01.
ORD-01's is the fifth send in a row on the same number, so it is the one most
likely to wait out a cooldown. BUY-03
signs in for itself and hands its session on to BUY-04, which spends no code.
BUY-03 creates one address through the API, makes it the account's default,
edits its title, and then puts the old default back and deletes its own address
in a teardown. Both cases fill a bag and empty it again, and neither of them ever
posts a checkout.

BUY-05 signs in **twice**, in a context of its own. The first sign-in only
empties the shared account's bag, so a line an earlier run left behind cannot
make "the guest's line is still there" pass when the merge lost it. It then
signs out, adds the QA product as a guest, signs in again, and removes the line
at the end. Its teardown empties the account's bag if the case dies after the
second sign-in.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| BUY-01 | A shopper buys something with cash on delivery and then cancels it | `shopper.live.spec.ts:335` | The whole money path against real staging: sign in, empty the bag, add a product, reach checkout, have an address, choose cash on delivery, place the order, find it in the shopper's own list, open it, cancel it through the screens, and see the list agree it is cancelled. The design's AC-5 and AC-6 |
| BUY-02 | A visitor with no verified phone is stopped before any order exists | `shopper.live.spec.ts:624` | The gate in the cart: a visitor who never verified a phone can fill a bag and is offered the verify panel instead of the checkout screen. Real, live, and it costs no code — the panel is where a code would be asked for |
| BUY-03 | The bag shows the money the shop sent, and another address re-prices it | `shopper.live.spec.ts:835` | The two money figures in the bag — shipping and payable total — are the numbers the core backend sent for this bag in this run, never a literal. Then it creates an address through the API, taps it on the checkout, and checks the backend really stored it as the default, that the shop re-priced the bag, and that an edit to the address shows on the checkout and is stored |
| BUY-04 | Plus raises a line to two, and removing it takes it out of the bag | `shopper.live.spec.ts:1338` | Pressing plus on a line makes it hold two — read only after the bag has been read again, so an optimistic number cannot pass for the shop's answer — and removing the line by name takes that product out of the bag |
| BUY-05 | A guest's bag survives sign-in, and the line can then be removed | `shopper.live.spec.ts:1748` | The shopper's bag is emptied and the shopper signs out; the app then reports a guest. The guest adds the QA product and the **gateway** answers the add. The guest signs in from the navigation as the same shopper, and the **core** backend answers the bag read — proven a good read (`200`, `isSuccessful: true`) before anything in the bag is judged. The guest's line is still there by the bag's own name with the same quantity, and nothing else is in the bag. Removing it takes it out, and it is still gone after a reload. The docs' AC-12 (guest → verified upgrade) |
| BUY-07 | An unknown coupon code is refused, the shopper is told, and the total does not change | `shopper.live.spec.ts:1475` | A code no shop issued is typed on the real checkout. The **core** backend's answer is judged on its own (a yes is `data.status === 1`, the test `utils/fetchData.ts` applies), then the box: a reason is shown, nothing is marked applied, the field stays, and the total in Confirm Shipping & Payment is unchanged. Runs on BUY-03's session, so it spends no code; the bag is emptied in its own teardown |
| ORD-01 | A shopper moves an order to another address, hides it, restores it, and cancels its only line | `shopper.live.spec.ts:2239` | A cash-on-delivery order for one line of the QA product is placed to the account's own default address. The order's menu must offer the address change (red, naming `can_update_address`, if the core backend says no); after it, the **core** backend holds the run's probe address on every pack and the order page shows the probe's recipient. Hiding takes the order off the list — judged only after another row proves the list loaded — and the core backend lists it hidden; the hidden screen shows it hidden as a whole, restoring puts it back on the list, and the core backend no longer lists it hidden. Cancelling its only line leaves the line with quantity 0 on the core backend and the page cancelled, and a last read shows no pack of the order still live. Every address check is a yes/no, so no address text reaches the output. **Must stay the last case in the file**: its own sign-in would leave BUY-04 and BUY-07's saved session dead. **After a killed run** (the teardown covers a failed assertion, not a killed process) the order can be left live and hidden where nothing finds it: restore it with `PATCH /customer/order/{packId}/visibility {"is_hidden":false}`, cancel it with `POST /customer/order/cancel {"order_id":packId}`, and delete the address titled `Trydos E2E Address Probe <tag> order`; the run's annotations name the order number and the probe title |

## Scripted auth branches

Real staging pages, with the **verify** answer faked. The one-time-code *send* is
still a real server action against staging using the allow-listed test numbers,
spread across two of them so a per-number throttle does not starve the run; only
`/api/auth/login` is scripted, from `tests/e2e/scenarios/index.ts`.

They exist because staging cannot produce these branches on demand: the
allow-listed number is already registered, so signup can never be reached live,
and a wrong code, a throttled verify and a backend error are not ours to cause.
No real session is created, so these are the specs allowed to upload traces.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SCRIPT-01 | A new phone is taken through signup to the name screen | `auth.scripted.spec.ts:42` | The signup branch runs to the point where a name is asked for — the branch a live run can never reach |
| SCRIPT-02 | An existing account logs in and reaches the success screen | `auth.scripted.spec.ts:58` | The ordinary login branch ends on the welcome screen, or on a widget that closed itself |
| SCRIPT-03 | Logging in with an unregistered number shows the not-registered screen | `auth.scripted.spec.ts:74` | Someone with no account is told so, instead of being left on the code screen |
| SCRIPT-04 | Signing up with a registered number shows the registered screen | `auth.scripted.spec.ts:89` | Someone who already has an account is sent to sign in, instead of being walked through signup again |
| SCRIPT-05 | Verify errors are surfaced on the PIN screen | `auth.scripted.spec.ts:103` | Three refusals in a row — a wrong code, a throttled verify and a backend error — each reach the shopper as a visible message rather than a silent no-op |
| SCRIPT-13 | The code boxes stop taking a fourth code | `auth.scripted.spec.ts:153` | The three-attempt cap holds in a real browser, not only in the hook — the boxes lock rather than sending a fourth code to the OTP backend |


## Scripted profile branches

**Faked, and signed in.** This is the only faking spec that holds a real session,
and it is the reason `SCRIPT-` no longer means "no sign-in, no writes" — read the
summary row above rather than assuming the older one still applies.

These are the branches staging will not perform on request: it accepts everything
it is asked, so a refused leg, a credential refused half way through a save, or a
refused upload have never run anywhere. Two defects were already found in that
code by reading it; these make it observable by running it.

**They run closed.** Unlike `auth.scripted.spec.ts`, a call this spec did not name
is refused and recorded rather than passed through to staging, and each case
asserts at the end that nothing was refused. The account is shared and signed in,
so a call nobody thought about would otherwise be a real write nobody finds out
about — which is what four review rounds of this ticket kept discovering one route
at a time.

**No session is ever shared.** Each case signs in for itself and throws its own
copy away — several damage their own session on purpose, and none may pass that
on. A shared session was tried and measured: nothing renews it, because these
cases also fake `/api/auth/refresh`, so it aged out mid-run. The identities
alternate to spread the per-number one-time-code cooldown.

**They keep no trace**, because a trace is the request headers and this spec has a
real credential in them. Video is kept instead, and the pipeline encrypts the
whole artifact directory before uploading it.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SCRIPT-07 | One backend refuses a save, and the shopper is told once | `profile.scripted.spec.ts:173` | With the core leg refusing, every leg was asked and the save is not reported as done. A 500, not a 401 — a 401 starts credential recovery, which is a different branch |
| SCRIPT-08 | An absent chat record is skipped, and is not reported as a failure | `profile.scripted.spec.ts:211` | The account's own profile answer is handed back with only the chat identity removed, so nothing synthetic reaches the account. Chat is never written; the save still completes |
| SCRIPT-09 | A refused picture upload is reported, and saves nothing | `profile.scripted.spec.ts:271` | The ticket succeeds and only the upload refuses, so the case reaches the thing it names. The shopper is told, and no leg is written |
| SCRIPT-10 | A credential refused mid-save is renewed, and the save completes | `profile.scripted.spec.ts:324` | The core leg answers 401 then 200. The second write is shown to be the retry by the value it carried — counting cannot tell a retry from a rollback |
| SCRIPT-11 | When renewal also fails, the shopper is asked to sign in again | `profile.scripted.spec.ts:377` | The renewal answers "eligible but not refreshed" and the sign-out route answers "expired" — an answer carrying `renewed` would short-circuit before the shopper is ever asked |
| SCRIPT-12 | Changing the number asks for a confirmation before it saves | `profile.scripted.spec.ts:410` | No leg is written until the new number is confirmed. The number typed is the second configured identity, never an invented one, because the code that follows is a real send |

## Scripted checkout branches

**Faked, and nobody signs in.** `userProfile` — which both phone gates read — is
filled from `/customer/info` and from nowhere else (`services/home.ts`), so a
faked answer is how the app itself learns who it is talking to. A real sign-in
would spend a one-time code per case against limits that are not ours and would
prove nothing these cases are about.

The whole checkout screen is faked, not one call: it is built from four answers —
who the shopper is, the bag, the saved addresses, and the checkout itself — and
letting any one of them reach staging would put a real read, or a real order,
behind a case that is pretending. **No case here places a real order**, and
SCRIPT-14 proves it: the number it reads back is a constant no shop ever issued.

**They run closed**, like the scripted profile cases: a call this spec did not
name is refused and recorded rather than passed through, and every case asserts
at the end that nothing was refused. Two calls had to be named because of it, and
both are worth knowing about — `/api/auth/register-device`, whose name says
"device" but which mints a **guest on the gateway**, and `/old-cart/get_old_cart`,
which staging answers `401` for these shoppers and which would otherwise drag the
app through its whole session-expired path.

The guest registration the page render causes is not visible to that guard and
cannot be: it happens in the Node process, not in the browser. One throwaway
guest per case.

**Each refusal is judged on the screen and on what the shopper was told.** Every
branch ends with the order not placed, so "no success panel" is true for all of
them and separates none of them. No wording is ever asserted — every message goes
through `translateFunction` — but a branch that says *nothing* is reported,
because from the shopper's side a silent refusal and a dead button look the same.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SCRIPT-14 | The whole faked journey still places an order | `checkout.scripted.spec.ts:145` | The control the six below vary from. It also proves the fakes are the ones being read: the order number that comes back is a constant no shop ever issued |
| SCRIPT-15 | A refused order is not reported as placed, and the shopper is told | `checkout.scripted.spec.ts:189` | The shop answers `500`. The app shows no purchase-complete panel and says so — a `500`, not a `401`, because a `401` starts credential recovery, which is SCRIPT-20 |
| SCRIPT-16 | A bag holding something unavailable never reaches the checkout | `checkout.scripted.spec.ts:239` | **The gate is in the cart, not in the checkout screen.** `GoToOrders` re-reads the bag before it moves anywhere and refuses when a line answers `check_availability: false`. Found by writing this case: an earlier version asserted one screen after the app had already stopped |
| SCRIPT-17 | A bag holding something this country cannot receive never reaches the checkout | `checkout.scripted.spec.ts:290` | The same guard, a different field (`is_country_restricted`). Both are covered rather than one standing in for the other — a change dropping one of the three conditions would leave the other case green |
| SCRIPT-18 | A bag that empties between the two checkout steps sends the shopper back | `checkout.scripted.spec.ts:325` | The bag is emptied **after** the payment method is chosen, so the re-read that Confirm Shipping & Payment does is the first to see it. Emptying it any earlier zeroes the total, which disables the cash-on-delivery choice and fails the case on a control it is not about |
| SCRIPT-20 | A credential refused mid-checkout is renewed and the order completes | `checkout.scripted.spec.ts:437` | The checkout answers `401` once and then accepts. Both answers being consumed is what "it was retried" means — one consumed answer would mean the app took the refusal and stopped |
| SCRIPT-21 | A coupon the shop accepts is applied, and the bag is read again | `checkout.scripted.spec.ts:525` | Scripted because staging has no coupon this suite owns. The request carries the typed code, the box turns Apply into the discount and closes the field, and the app asks for the bag again — the new total comes from that re-read, so a faked bag cannot prove a total. The fake answers `status: 1`: an earlier version sent `true`, and `fetchData` refused it, which is the real contract |
| SCRIPT-22 | A coupon from a shared link is applied at checkout by itself | `checkout.scripted.spec.ts:594` | `/?coupon=CODE` is kept by the app, the checkout applies that code without being asked, and the kept code is cleared once the shop accepted it, so it is not applied again on the next checkout |

## Saved products — the checklist

The shopper's saved products. The screen calls it the **checklist**; the code
behind it is `services/wishlist.ts`. Both names mean the same feature.

**It is covered twice because two different servers answer it.**
`utils/server/tokenManager.ts:178-190` sends `/checklist` to the **gateway** for
a guest and to the **core** backend for a signed-in verified shopper — a
verified account skips the gateway allow-list entirely. So the same steps prove
different things depending on who is signed in, and a failure in one file says
nothing about the other.

No message in either file writes the backend's name by hand. Each one quotes the
`x-market-backend` label the app's own proxy puts on the answer
(`app/api/proxy/route.ts:380-386`), so a routing change appears in the failure
text instead of quietly making every message wrong.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| WISH-01 | A new guest has nothing saved | `wishlist.live.spec.ts:100` | The gateway answers a guest's checklist at all, and the screen shows its empty panel rather than neither panel — which is what a broken screen looks like |
| WISH-02 | Saving a product from its page reaches the shop | `wishlist.live.spec.ts:135` | The toggle turning green and the product being written are asked separately, so a green button over a failed write is reported as what it is |
| WISH-03 | The saved product is on the checklist screen | `wishlist.live.spec.ts:192` | A different screen, loaded fresh, lists what the shop holds — so the save survived the page that made it |
| WISH-04 | The product's own page shows it as saved when it is opened again | `wishlist.live.spec.ts:208` | The single-product question the product page itself asks (`/checklist/product/{id}/exist`), and the toggle that renders its answer, checked as two facts |
| WISH-05 | Removing it from the checklist screen removes it at the shop | `wishlist.live.spec.ts:241` | `ChecklistView` splices its own array, so the row going is not evidence. The shop is asked, and then the screen is loaded again from nothing |
| WISH-06 | A signed-in shopper saves and removes a product | `wishlist-signed-in.live.spec.ts:81` | The same journey against **core**, including a check that core is what actually answered — if the sign-in did not move the routing, every other message in the file would name the wrong server |

**WISH-06 never assumes an empty account.** The shared account is real and other
runs touch it, so the case walks along the home page until it finds a product
that account has not already saved, and puts back exactly what it added. An
account with the first five products already saved stops the case with a message
saying so, rather than deleting somebody's saved product to make room.

## Comparing two products

Compare has no account and no server state. The two products live in two
cookies, `f_p` and `s_p` (`utils/functions.tsx`), which
`components/global/compare.tsx` reads on mount and mirrors into the query
string. A guest and a signed-in shopper behave identically, so these are guest
cases and that is not a gap.

**Every case reads three things, not one.** The cookie is what the feature
stores, the address is what a shopper sends by copying the URL, and the cell is
what the table drew. A slot can look empty because it is empty or because the
product lookup failed, so one assertion covering all three could only ever say
"compare did not work".

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| CMP-01 | The compare page opens with both slots empty | `compare.live.spec.ts:116` | An empty slot renders `-`, not nothing, so emptiness is read from the text — never from "the cell is hidden", which would pass on a cell that is on screen |
| CMP-02 | A product added from its page fills the first slot | `compare.live.spec.ts:141` | The cookie, the address and the table are checked apart, so a slot filled in the browser but missing from the address is reported as the sharing bug it is |
| CMP-03 | A second product fills the second slot, and both are shown | `compare.live.spec.ts:181` | Each slot is asked on its own, and the second is checked for a price as well as a name — a name alone could come from the search option without the product ever being fetched |
| CMP-04 | A third product replaces the first, and the shopper is told | `compare.live.spec.ts:220` | Slot one is replaced and slot two is left alone, and a notification is counted (never read — it is translated), because a product disappearing with no explanation is the failure |
| CMP-05 | Removing one frees its slot and moves the other into first place | `compare.live.spec.ts:249` | `removeFromCompare` does not just empty slot one, it moves slot two into it. A page that left a hole would show the surviving product in the second column with an empty first one |
| CMP-06 | The compare page's own search box fills a slot | `compare.live.spec.ts:295` | The search term is taken from a product this run already opened, never written down — so an ordinary catalogue change cannot turn it red. A nothing-found answer names the search backend |
| CMP-07 | The clear button empties a slot, in the cookie and in the address | `compare.live.spec.ts:335` | Clearing one slot leaves the other alone, and the address is checked separately — a product gone from the cookie but still in the query comes back on the next reload |

## Questions, shop answers and reactions

One journey, two real accounts, on the **QA product**. The shopper asks from
both places the product page offers, edits and reacts; the seller answers from
the dashboard; the shopper comes back, undoes everything, and every undo is
checked after a reload.

**Every read in this flow is served by Elasticsearch, and every write goes to
the comments backend first.** So each "it survived the reload" check is a
bounded wait — six reloads, ten seconds apart, no new reload past 60 seconds —
and its failure says the value was *not readable within the bound*. A slow index
and a lost write have to read differently, and that is the whole reason the
checkpoint exists.

**The seller's write is bound by a mark in the data.** Every question this run
writes carries a run token in its text, and the dashboard refuses to answer a
card unless the id is one this run created, the text carries that token, and the
card shows no answer yet. The reply write is create-or-edit, so answering a card
that already holds a real answer would overwrite it with no copy kept.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| CMT-01 | The shopper likes the product and asks a question from both places | `comments.live.spec.ts:208` | The two ask boxes are different components — `FaqAskInput` in the page, `CommentBar` in the extended area — and each is checked on what the comments backend answered, not on what appeared |
| CMT-02 | Both questions are edited and liked, and the edits survive a reload | `comments.live.spec.ts:285` | The edit judges the update call itself: the app clears its "a dialog is open" flag only on success, so a refused edit hides every menu on the page and later steps would report "no menu" instead of the refusal |
| CMT-03 | The seller finds the product card and sees the shopper's like | `comments.live.spec.ts:408` | The card is found by walking the grid page by page, never assumed to be first, and "the counts have not answered" is reported apart from "the like is missing" — the card draws both as a dash |
| CMT-04 | The seller answers both questions | `comments.live.spec.ts:450` | Each answer is bound to a card proved to be this run's own, and a card already holding an answer is refused rather than overwritten |
| CMT-05 | Both answers reach the shopper, who likes them | `comments.live.spec.ts:492` | Also that an answered question no longer offers Edit — the app removes it once `has_reply` is true, which is what fixes the order of this whole journey |
| CMT-06 | A reload keeps every question, edit, answer and like | `comments.live.spec.ts:572` | One reload, then one named assertion per value. Ten values checked apart, so a failure names which one was lost rather than that "the reload failed" |
| CMT-07 | Every like is removed, and a reload keeps them off | `comments.live.spec.ts:660` | The undo is proved the same way the do was. The comment like ignores its own backend answer (see the finding below), so only the reload can see a refused unlike |
| CMT-08 | Both questions are deleted and the product unliked, and it sticks | `comments.live.spec.ts:741` | The deletes and the product unlike are separate checks, because they are separate calls to separate endpoints |
| CMT-10 | The seller edits one answer and deletes the other | `comments.live.spec.ts:847` | Runs **before** CMT-08, which deletes the questions. Both writes are refused unless the question **and** the answer carry this run's mark — editing or deleting a real shop's answer cannot be undone. The dashboard changes the card only on the comments backend's yes, so the card is the proof |
| CMT-11 | The shopper sees the edited answer, and no answer where one was deleted | `comments.live.spec.ts:886` | Read with the same bounded reloads as CMT-06, because the product page reads Elasticsearch. The deleted answer is gone and its question stayed — deleting an answer must not take the question with it |

**What it leaves behind.** Nothing, on a green run: `CMT-08` removes the
questions and the like, and `afterAll` removes the shop's answers. A run that
dies between the answer and the teardown can leave an answer on the QA product —
no shopper sees that product, and this is the same trade the suite already
accepts for a location it cannot delete.

## Reviews on a delivered order

The other half of the comments domain. A **review** is not a question: it
carries stars, it is written from an order, and the app refuses to write one
until the shop says the parcel arrived. `OrderItemsList.tsx` draws the rating
stars behind `isDelevired`, which is `order_status.value === "delivered"` and
the line not returned.

**That one line is why this case drives four products.** The storefront buys;
the **admin dashboard** moves the order to `ready_to_shipping`, which is what
hands it to the fleet; the **fleet dashboard** is the only thing that can set
`delivered`; and the **comments backend** takes the review. Nothing in this
repository can deliver an order, so without the two dashboards there is no way
to reach the rating screen at all.

**It is one case, not eight, because the `orders` safety net is test-scoped.**
An order registered in one case is cancelled the moment that case ends — split
up, the order would be cancelled before the admin ever saw it. So the flow is
one case with named steps, and a failure names the step and the product that
refused it.

**Neither dashboard is ever asked to change a row this run cannot prove is its
own.** The admin order is found through the list's own `searchByOrderGroupID`
filter, then its details page is opened and the `Order Group ID` printed there
is compared with the group the checkout returned. The fleet row is taken by what
its `Original order id` cell says, never by being first. A row that cannot be
identified is refused, not changed — the orders beside it are real shoppers'
deliveries.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| CMT-09 | A delivered order earns a review, which is written, changed and removed | `orderRating.live.spec.ts:148` | The only path to a review the app will accept, end to end across four products. Every write is judged on what the comments backend answered, because `ProductBuyersCommentList` changes the screen only after the server confirms and swallows a refusal into `LogError` — a review that failed to save looks exactly like one that saved and did not re-render |

**What it leaves behind.** A delivered order on the QA shop, on purpose. The
safety net cancels an order this run abandoned, which is what covers a case that
dies before delivery — but an order that reached `delivered` can no longer be
cancelled by anyone, so once the fleet confirms it the order is released from
the net rather than left for it to fail on. Everything else is removed: the
review is deleted in the last step, by the shopper, through the screens a
shopper uses. The order is always placed against the **QA shop's own product**,
so no real seller is ever asked to ship anything.

## The seller dashboard — added cases

SD-01 to SD-12 and SST-01 to SST-08 are described in the headers of
`sellerDashboard.live.spec.ts` and `sellerStories.live.spec.ts`. The cases below
were added later. All of them open the QA seed's seller jar and sign in to
nothing.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SD-13 | The products list shows the QA product with the status, price and stock the backend holds | `sellerDashboard.live.spec.ts:976` | The card's status, its price to two decimals and its stock are compared with the core backend's own list, one check each. The card's link is checked for where it points and is not followed — the product edit page is being removed |
| SD-16 | The Excel section downloads a real `.xlsx` template for a category | `sellerDashboard.live.spec.ts:1044` | Download is disabled before a category is chosen; after one, a file arrives whose first bytes are `PK`, the mark of every `.xlsx` — a JSON error saved under a spreadsheet name would not pass. The upload is not driven: it would create real products |
| SST-09 | The story form refuses an SVG, a file over 10 MB, and a link that is not one | `sellerStories.live.spec.ts:550` | Nothing is uploaded. Each refused file opens no crop step, draws no preview and says something to the seller; a bad link shows its error and keeps Share disabled, and a real address clears it. Last in a serial file, so it runs only after the journey above it passed |
| SCRIPT-26 | A seller with a small role is offered only its sections, refused the rest, and cannot change the shop's record | `sellerDashboard.scripted.spec.ts:67` | Only the permissions answer is faked (`READ_PRODUCTS`, `READ_SHOP_INFO`). Each section is checked by name, offered or withheld; a direct link to Locations shows Access Denied; Shop Info is shown with every field disabled and no Save. **It proves the screen's gating only** — the session behind the fake still holds every permission, so the backend's own refusal is not covered. Trace is off: the session is real |

## A defect these files found, and fixed

**BUG-1 — "Load more" never appeared on the checklist screen.**
`ChecklistView.tsx:41` reads `result?.has_next ?? false`, and
`services/wishlist.ts` declared `has_next`, `page_size` and `total_pages`.
**No backend sends any of the three.** Both answer with a standard Laravel
paginator (`current_page`, `last_page`, `next_page_url`, `per_page`, `total`, …),
checked on 2026-09-19 against staging with twelve products saved so a second
page genuinely existed — gateway and core gave the identical key set, neither
with `has_next`. A shopper with more than ten saved products could reach ten of
them, and nothing threw.

**The fix is ours, not the backend's.** `getWishlist` now works `has_next` out
from `current_page` and `last_page`, and the declared type lists the keys that
really arrive. `ChecklistView` is unchanged, so one calculation fixes both
places that ask — the first load and "Load more" itself.

**Proved in the unit suite**, not here:
`tests/components/setting/checklist/ChecklistView.loadMore.test.tsx`. That suite
gates every pull request and this one never does, so a fix proved only here
would be unguarded from the day it landed. The test was seen red before the fix
and green after it, with its control case — "the screen drew all ten rows" —
green throughout, which is what rules out the test and leaves the app.

It fakes the answer at `fetchData`, not at `wishlistService`. Faking the service
would have stepped over the code the fix is in, leaving the test red after a
correct fix for a reason that had nothing to do with the app.

The e2e cases above do not depend on pagination — WISH-01 to WISH-05 use one
product — so they neither proved this nor were affected by it.


## The QA safety lock

**This section is not about the app working. It is about the test data being
invisible.**

Every other case in this suite reads or writes real data on a shared
environment. This section proves the one thing that makes that safe: a shop
whose slug starts `trydos-qa-` is hidden from every way a customer could find
it, and visible only to a request that proved it is in QA mode.

### Before any of it runs: the seed

`tests/e2e/harness/qaSeed.ts` is a Playwright **setup project**, which the
`live` project declares as a dependency. So it runs first, always, and a failure
in it names itself rather than reporting every case in the lane as never-run.

It takes one of two paths:

* **every CI run** — the QA shop already exists, so it signs in, finds it,
  checks the product is usable, and stops. About 100 seconds.
* **a brand-new environment, once** — sign in as Shopper B, become a seller,
  have the admin approve the seller, create the boutique, the location and the
  product, have the admin approve the boutique, activate the product, activate
  the boutique, then wait for the search index to catch up. About 18 minutes, of
  which 5 to 10 is the index. That run is a person running
  `pnpm test:e2e:live` by hand, not a lane job.

It runs **only in the account lane** (`E2E_LANE=account`, set by `cli.ts`).
Both lane jobs load the same Playwright config and a setup project cannot be
excluded by a file filter or by `--project`, so the lane name is the gate. An
unset value means "do not seed", so running `playwright test` by hand never
writes to a real environment by accident.

**It never deletes anything.** A run that dies half-way leaves a half-built QA
shop, which is recoverable. A location can never be deleted at all, and Shopper
B stays a permanent seller once approved.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| QA-01 | QA mode finds the QA product in search | `qaLock.live.spec.ts:78` | The header really went out **and** the search returned a row from the QA shop — two separate faults, two messages |
| QA-02 | Without QA mode the same search finds nothing | `qaLock.live.spec.ts:113` | The way every customer searches returns no QA row, and no request in the case carried the header |
| QA-02b | The QA boutique is visible in QA mode and absent without it | `qaLock.live.spec.ts:152` | The boutique reader's own QA-mode switch, both ways round, plus a third check that the two answers are not byte-identical — both halves would pass against a route returning nothing useful |
| QA-03 | The seed's seller is approved | `qaLock.live.spec.ts:150` | Read from what the app told the seed, not from the admin page the seed clicked |
| QA-04 | The boutique carries the mark and is active | `qaLock.live.spec.ts:163` | The slug starts `trydos-qa-`; every filter in the feature keys off that prefix |
| QA-05 | The product belongs to the QA boutique | `qaLock.live.spec.ts:178` | The product slug carries the mark too, so a filter on the shop covers it |
| QA-06 | The QA product is active and can be bought | `qaLock.live.spec.ts:193` | Asked of the browser by opening the page a shopper would open, not of the seed's own record |
| QA-07 | The seed builds nothing twice | `qaLock.live.spec.ts:213` | The outcome is `found`, not `built`, on every environment that already has the shop |
| QA-08 | The seed touched only data it owns | `qaLock.live.spec.ts:238` | No DELETE, no write outside the seller dashboard, and — when this run used the admin screens — a recorded row-identity check |
| QA-09a | The home page never shows the QA shop | `qaLock.live.spec.ts:338` | The page answered with content **before** the absence is judged |
| QA-09b | The featured listing never shows it | `qaLock.live.spec.ts:338` | As above |
| QA-09c | The product sitemap never shows it | `qaLock.live.spec.ts:338` | A sitemap is read by search engines, the one place "hidden in the app" is not enough |
| QA-09d | The sitemap index never shows it | `qaLock.live.spec.ts:338` | As above |
| QA-09e | The catalogue search route never shows it | `qaLock.live.spec.ts:338` | The route the mobile app reads, so the lock covers mobile without a mobile release |
| QA-10 | The search index really holds the QA product | `qaLock.live.spec.ts:370` | **This is what stops QA-09 passing for the wrong reason.** All five paths would report "no QA shop" if the index simply did not have it |
| QA-11 | A QA story never reaches the feed | `qaLock.live.spec.ts:418` | The feed had content first, then no link to the QA story host is on the page |

### What the lock does not cover

* **Mobile stories.** The story filter here is web-only. The mobile app applies
  the same host rule separately.
* **Two of the six catalogue base queries** are deliberately left unfiltered.
  Both read category names only; the visible effect is a category tab.
* **A real seller who names a shop so its slug starts `trydos-qa-`** vanishes
  from the catalogue, silently. Blocking the prefix at create time is a separate
  piece of work.

## The chat

Real staging: the real chat backend and two real test accounts. `CHAT-01`
signs in as Shopper A, which costs one real code. Shopper B, who A talks to, is
the QA seller and opens the seed's jar. So the cases that need B skip, with the
seed's own reason, when the seed did not run. Every message carries the run's
token.

These cases depend on three things, each measured on 2026-09-27:

* **Full Chromium, not the headless shell.** The chat opens only when
  `Notification.permission` is "granted", and the headless shell answers
  "denied" to every grant. The spec sets `channel: "chromium"`.
* **A browser without push.** Chromium has no push keys, so Firebase's
  `getToken` always fails in it, and the app then closes the open chat (see
  CHAT-APP-3 below). The cases remove `PushManager` before the app loads. That
  is a real kind of browser, and the app already supports it.
* **The other person is read after a reload**, because push delivery does not
  run here. Every "the backend kept it" check works the same way.

`CHAT-01` to `CHAT-16` run as one serial journey, so the first red case in it
skips the rest of it.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| CHAT-01 | Shopper A signs in, and the chat opens and lists her chats | `chat.live.spec.ts:239` | The chat part of the sign-in landed, the nav icon opens the chat past the notification gate, and the chat backend answers the list |
| CHAT-02 | A finds Shopper B by phone and opens their conversation | `chat.live.spec.ts:282` | The phone search draws exactly one row. The chat it opens is the one the chat backend lists with B as a member, or a new `ch-<id>` chat when A has none |
| CHAT-03 | A sends a message, and the chat backend keeps it | `chat.live.spec.ts:321` | The backend saves it with an id, the row swaps its local id for that id, it no longer shows "sending", and it is still there after a reload |
| CHAT-04 | B reads it, and A sees that it was read | `chat.live.spec.ts:371` | B's row shows an unread count, opening the chat tells the backend it was read, B sees A's text, and after a reload A's message shows as read |
| CHAT-05 | B replies to it, and A sees the reply with its quote | `chat.live.spec.ts:427` | The reply carries A's message as its parent, and A sees it with the quote |
| CHAT-06 | A edits her message, and both see the new text | `chat.live.spec.ts:468` | The backend accepts the edit, the text changes and survives a reload, the Edited mark shows, and B sees the new text |
| CHAT-07 | A tags the message, then removes the tag | `chat.live.spec.ts:521` | The backend says "added", and the mark shows and survives a reload. The second press says "removed", and the mark goes |
| CHAT-08 | A sets a reminder, then cancels it | `chat.live.spec.ts:567` | The backend saves it with an id, the mark shows, and the Reminders folder lists the message. Cancelling removes both |
| CHAT-09 | A forwards a message into the chat | `chat.live.spec.ts:623` | The copy is sent with `is_forward`, and after a reload it shows the Forwarded mark |
| CHAT-10 | A deletes one message for everyone and one only for herself | `chat.live.spec.ts:653` | "For All" sends `delete_for_all: 1` and "For Me" sends `0`. A sees both deleted after a reload; B sees the first deleted and the second as it was |
| CHAT-11 | A pins the chat, then unpins it | `chat.live.spec.ts:715` | Each press is saved. After a reload the pinned chat is listed as pinned, shows a pin and is first |
| CHAT-12 | A mutes the chat, then puts it back | `chat.live.spec.ts:762` | Reads the start state from the backend, flips it, proves the flip survives a reload, and puts it back |
| CHAT-13 | A marks the chat unread, then read | `chat.live.spec.ts:804` | Each mark survives a reload |
| CHAT-14 | A archives the chat, then unarchives it | `chat.live.spec.ts:829` | The chat leaves the main list, the backend's archived list holds it, and the Archived folder shows it. Unarchiving brings it back |
| CHAT-15 | A blocks B, and both see the chat closed; A unblocks | `chat.live.spec.ts:884` | After the block both see the "cannot send" line and B has no input. After the unblock B can type again |
| CHAT-16 | A deletes the conversation, and B still has it | `chat.live.spec.ts:936` | The chat is gone from A's list after a reload, and B still has it: deleting is for one person |

What a run leaves behind: the messages stay in Shopper B's copy of the chat,
because `CHAT-16` deletes the conversation only for A. The `afterAll` puts back
a block, an archive, a pin and a mute that a failed case left changed.

## Scripted chat branches

Nobody signs in. `/api/auth/me` and `/customer/info` are faked, so the app
takes a fake chat user, and every chat call is faked too
(`tests/e2e/scenarios/chat.ts`). The closed-mode guard refuses and records any
call a case did not name, and every case ends by asserting it refused nothing.
The page is also cut off from the chat's Firebase realtime database. That
database is one shared project with no staging copy.

| ID | Case | Spec | What it proves |
|----|------|------|----------------|
| SCRIPT-27 | The browser refuses notifications | `chat.scripted.spec.ts:179` | The shopper is told, and the chat does not open |
| SCRIPT-28 | The browser has not been asked yet | `chat.scripted.spec.ts:202` | The "allow notifications" window opens, not the chat |
| SCRIPT-29 | A verified shopper with no chat account | `chat.scripted.spec.ts:228` | The chat icon opens the phone check, not the chat |
| SCRIPT-30 | The nav icon counts chats with unread messages | `chat.scripted.spec.ts:266` | Two chats with three unread messages show 2. Each row shows its own count, and a read chat shows none |
| SCRIPT-31 | The list order | `chat.scripted.spec.ts:316` | A pinned chat is first although it is the oldest, the rest are newest first, and an archived chat is not in the main list |
| SCRIPT-32 | The chat backend refuses a message | `chat.scripted.spec.ts:383` | The message is taken off the screen, and the shopper is told |
| SCRIPT-33 | The chat backend refuses a message inside a 200 | `chat.scripted.spec.ts:408` | Fixed in the app on 2026-10-20 (CHAT-APP-1). The `test.fail` marker is removed; the case has not run on staging since |
| SCRIPT-34 | The chat token has expired | `chat.scripted.spec.ts:445` | A 401 on the list renews the **chat** token, and the list then loads |
| SCRIPT-35 | The chat token cannot be renewed | `chat.scripted.spec.ts:500` | Only the chat's own two tokens are cleared, and the shopper is asked to verify the phone |
| SCRIPT-36 | A blocked chat | `chat.scripted.spec.ts:548` | The "cannot send" line shows, and there is no input |
| SCRIPT-37 | A fourth pin | `chat.scripted.spec.ts:571` | The shopper is told only 3 chats can be pinned, and the pin is not sent. Fixed in the app on 2026-10-29 (CHAT-APP-2). The `test.fail` marker is removed; the case has not run since |
| SCRIPT-38 | Only the writer may edit, or delete for everyone | `chat.scripted.spec.ts:630` | Own message: Edit and "For All". Someone else's: no Edit, and Cancel in place of "For All" |
| SCRIPT-39 | The search walks the matches from the newest | `chat.scripted.spec.ts:676` | The first match is the newest, and "older" and "newer" move one step each way |
| SCRIPT-40 | A file over 25 MB | `chat.scripted.spec.ts:726` | The shopper is told, nothing is uploaded or sent, and no "sending" message is left |
| SCRIPT-41 | Reaching the top of a chat | `chat.scripted.spec.ts:770` | The page before the oldest loaded message is asked for, and it appears |
| SCRIPT-42 | The Reminders folder | `chat.scripted.spec.ts:823` | It lists the reminded message, and pressing it opens the chat with that message on screen |
| SCRIPT-43 | The chat backend refuses an edit | `chat.scripted.spec.ts:872` | The old text stays, and the shopper is told |

## Findings from the chat cases

Found on 2026-09-27 while building the chat cases, and re-checked on 2026-09-28. **None is fixed here**, and
each needs its own ticket. The tests that show them stay in the suite. The
backend ones stay red. The app ones run under a strict `test.fail`, which must
be removed when the app is fixed.

| ID | Where | What is wrong | Shown by |
|----|-------|---------------|----------|
| CHAT-BE-2 | chat backend | A new message does not reach the in-chat search for a long time. On 2026-09-28 one was still not found after 20 minutes (340092), and the other person reading it changed nothing. An edited message is found at once (340089, 340091), and messages from the day before are found now. So creating a message does not update the search index, and editing one does. **Accepted on 2026-09-29: the case that showed it (`CHAT-17`) was removed** | not covered: accepted |
| CHAT-APP-1 | `SendMessage`, `store/chat/actions.tsx` | When the chat backend refuses a send inside a `200` (`isSuccessful: false`), the message stays on screen as "sending" for ever, and the shopper is told nothing. `fetchData` calls any 2xx a success, and `SendMessage` checks nothing else. **Fixed 2026-10-20:** `SendMessage` treats `isSuccessful: false` or a missing message id as a refusal, removes the pending copy and shows the toast (`tests/store/chatSendMessage.test.ts`) | `SCRIPT-33` |
| CHAT-APP-2 | `pinChat`, `store/chat/reducer.ts`; `ChatOptions.tsx` | The "only 3 pinned chats" limit never applies: it reads `state.pinnedChats`, which nothing fills. Also, `ChatOptions` sends the pin to the backend before the check runs. **Fixed 2026-10-29:** `isPinLimitReached` counts the pins on my own `channel_members` rows; with 3 pinned, `ChatOptions` disables Pin on the other chats and a tap only shows the toast. Unpin always works (`tests/components/Chat/DeleteChatConfirm.test.tsx`, `tests/store/chat/reducer.test.ts`) | `SCRIPT-37` |
| CHAT-APP-3 | `requestFirebaseNotificationPermission`, `utils/firebaseInitv1.tsx:163` | When Firebase cannot get a push token, the app sets its notification flag to false. An open chat then turns into "Please Enable Notification to use Chat", although the browser granted notifications. Seen in a probe run. It is a race, so no case pins it down yet | not covered: no reliable trigger |
| ~~CHAT-BE-1~~ | chat backend | **Not a bug.** `is_edited` is 1 only when `updated_at` and `created_at` differ, to the second. The tests edited within the same second as the send, which a person cannot do. An edit 10 s after the send is 1. `CHAT-06` now checks the mark on an edit made a minute after the send | `CHAT-06` |
| CHAT-APP-4 | `setChats`, `store/chat/reducer.ts`; `ConversationContainer.tsx:494` | Text typed in the chat search before the list finishes loading is wiped. The nav icon opens the chat with `openChat(true)`, storing the list then resets the active chat to `null`, and an effect on the active chat clears the search box. The gap is longest when a chat has unread messages, because the list waits for `/received` first. Seen in a `CHAT-02` run; the cases now wait for the list to finish loading | not covered: the live cases wait it out |
