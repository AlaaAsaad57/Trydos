// Every locator, written exactly once.
//
// A spec never names an element and an action never takes a raw selector. When
// the markup changes you fix one line here, not thirty specs. That is the whole
// job of this file.
//
// **Why `data-pw` and not text.** Every visible string in this app goes through
// `translateFunction`, so `getByRole("button", { name: "Add to cart" })` passes
// in English and fails in Arabic. The app already carries about 800 `data-pw`
// attributes from an earlier Cypress setup, and they happen to cover the paths
// we care about — so `getByTestId()` is pointed at `data-pw` in
// `playwright.config.ts` and we reuse them rather than adding a second set.
//
// **Add a hook rather than a clever selector.** If something here needs a chain
// of `:nth-child` or a text match to find its element, the right fix is a
// `data-pw` on the component, not a cleverer line in this file.

import type { Locator, Page } from "@playwright/test";

// There is deliberately no `LOCALE_PATH` constant here.
//
// Every storefront path carries a country-and-language prefix — country first,
// then language, `/gb-en/…` — but the suite must not hard-code one. Reached over
// loopback there is no geo header, so the app cannot detect a country and asks
// the visitor to pick from whatever the backend currently offers. Which country
// a run ends up on is therefore not ours to decide. Navigate to `/` and let the
// app choose; read the prefix off `page.url()` if a later action needs it.

/** The five tabs of the new bottom bar (`components/DemoApp1/AppShell.tsx`). */
export type ShellTab = "home" | "search" | "cart" | "chat" | "settings";

/** The new bottom bar on every page (Stage 3, `Demo1BottomNav.tsx`).
 *
 *  **The bar is not inside `data-pw="app-shell"`.** That wrapper is
 *  `display: contents` and the bar is portaled to `<body>`, so the wrapper
 *  holds nothing a test can see. `bar` is the portaled `<nav>` itself.
 *
 *  **Judge "the bar is on screen" by a tab, never by `bar`.** The `<nav>` is a
 *  fixed anchor with no width (the Safari note in `Demo1BottomNav.tsx`), and
 *  Playwright calls a box with no width hidden. `bar` is for "is this element
 *  inside the bar" questions.
 *
 *  The bar is drawn only after the shell has mounted in the browser, so a tab
 *  on screen already has its handler: there is no hydration race on a tab.
 *
 *  The lit tab carries `aria-current="page"`. The tab ids are the app's own
 *  (`DemoTab`), so the Profile tab is `settings`. */
export const shell = {
  bar: (page: Page): Locator => page.getByTestId("demo-tab-bar"),
  tab: (page: Page, tab: ShellTab): Locator =>
    page.getByTestId(`demo-tab-${tab}`),
  /** The number drawn on the Cart or Chat tab. The tab draws it twice (one
   *  copy for the lit state, one for the idle state), so take `.first()`.
   *  The bar caps it at "99+", so it is exact up to 99. */
  count: (page: Page, tab: "cart" | "chat"): Locator =>
    page.getByTestId(`demo-tab-${tab}-count`),
  /** What opens the bag on this page: the Cart tab, or the bag mark in the
   *  header of the product page, which draws no bottom bar. */
  bag: (page: Page): Locator =>
    page
      .getByTestId("demo-tab-cart")
      .or(page.getByTestId("demo-product-bag"))
      .filter({ visible: true })
      .first(),
  /** The number on it. Not drawn while the bag is empty. */
  bagCount: (page: Page): Locator =>
    page
      .getByTestId("demo-tab-cart-count")
      .or(page.getByTestId("demo-product-bag-count")),
};

/** The country picker, the first screen of the start flow (`AppStartFlow.tsx`).
 *
 *  It appears whenever the app could not work out the country. Over loopback
 *  there is no geo header, so the app redirects to `?no-country=true`. It
 *  covers the whole page until a country is chosen. */
export const region = {
  /** The start flow's own layer. It is up before the country list arrives. */
  backdrop: (page: Page): Locator => page.getByTestId("new-login-widget"),
  popup: (page: Page): Locator => page.getByTestId("demo-country-picker"),
  /** The picker's own words when the country list could not be read. */
  loadFailed: (page: Page): Locator => page.getByTestId("country-load-failed"),
  /** One country row. `iso` is lower case: `iq`, `lb`, `sy`, `tr`. */
  country: (page: Page, iso: string): Locator =>
    page.getByTestId(`demo-picker-country-${iso}`),
  /** Every real row. The grey rows of the loading state share the prefix. */
  anyCountry: (page: Page): Locator =>
    page.locator(
      '[data-pw^="demo-picker-country-"]:not([data-pw$="-skeleton"])',
    ),
};

/** The two settings screens that change the locale
 *  (`components/settings/LanguageSetting.tsx`,
 *  `components/settings/PersonalInfoCountries.tsx`). */
export const localeSettings = {
  /** The entries on Settings (`/settings/preferences`, `SettingsScreen.tsx`)
   *  that open each screen. It is the only settings page a guest may open:
   *  `/settings` sends a guest to the login. */
  countryEntry: (page: Page): Locator =>
    page.getByTestId("app-settings-country"),
  languageEntry: (page: Page): Locator =>
    page.getByTestId("app-settings-language"),
  /** One country row on that screen. The `i` ignores letter case: the backend
   *  writes `LB` beside `sy` in the same list. */
  country: (page: Page, iso: string): Locator =>
    page.locator(`[data-pw="personal-info-countries-${iso}" i]`),
  /** One language row. `code` is `en`, `ar`, `tr` or `ku`. */
  language: (page: Page, code: string): Locator =>
    page.getByTestId(`language-${code}`),
  /** The back bar's Save. Drawn only once a different language is picked. */
  saveLanguage: (page: Page): Locator => page.getByTestId("language-setting"),
  /** The "Confirm" in the country-change window. */
  confirmCountry: (page: Page): Locator =>
    page.getByTestId("country-change-confirm"),
};

/** A link to one product, by its exact slug. `Sports-31` must not match
 *  `Sports-312`, so the slug has to end there or be followed by a query. */
const linkToProduct = (page: Page, slug: string): Locator =>
  page.locator(
    `a[href$="/products/${slug}"], a[href*="/products/${slug}?"]`,
  );

/** The AI mark: search by meaning found this product. */
export const meaningMark = (card: Locator): Locator =>
  card.getByTestId("found-by-meaning");

export const search = {
  /** The field of the search page (`/[lang]/search`, `AppSearch.tsx`). The
   *  Search tab of the bottom bar opens that page. */
  input: (page: Page): Locator => page.getByTestId("demo-search-input"),
  resultLink: (page: Page): Locator => page.getByTestId("product-result-link"),
  /** The result row of one product. The box draws rows for its own page only,
   *  so no hidden copy exists. */
  resultRow: (page: Page, slug: string): Locator =>
    search.resultLink(page).and(linkToProduct(page, slug)),
  /** The product's name in its row, without the "AI" mark that a product found
   *  by meaning has beside it. */
  resultName: (page: Page, slug: string): Locator =>
    search.resultRow(page, slug).locator(".result-product-text"),
  /** Everything under the input: history, results and buttons. It is on screen
   *  only while the search page is. */
  box: (page: Page): Locator => page.getByTestId("searchContainer"),
  /** The X in the input. Drawn only while the field holds a word. */
  clear: (page: Page): Locator => page.getByTestId("demo-search-clear"),
  /** The "Search" button **as a link**. While a search is loading, the same
   *  hook is on a plain box that leads nowhere. */
  submit: (page: Page): Locator =>
    page.locator('a[data-pw="apply-filters-search"]'),
  /** The "Search" button in both forms. */
  submitAny: (page: Page): Locator => page.getByTestId("apply-filters-search"),
  reset: (page: Page): Locator => page.getByTestId("reset-filters-search"),
  /** The message "We could not read the color and size from your search…". It
   *  is matched by its words, because every message uses the same hook. */
  analyserMessage: (page: Page): Locator =>
    page
      .getByTestId("notification-text")
      .filter({ hasText: "We could not read the color and size" }),
  /** The red note "Search by meaning is not available now…". */
  meaningNote: (page: Page): Locator =>
    page.getByTestId("semanticSearchFellBack"),
  /** One category chip. It carries its slug. */
  categoryChip: (page: Page, slug: string): Locator =>
    page.locator(`[data-pw="category-result"][data-id="${slug}"]`),
  /** The chips the shopper picked, shown above the buttons. */
  pickedChips: (page: Page): Locator => page.getByTestId("mainFilter"),
  historyWord: (page: Page): Locator =>
    page.getByTestId("search-history-option"),
  historyWordRemove: (word: Locator): Locator =>
    word.getByTestId("search-history-remove"),
  /** Opens the full history list, where "Clear All" is. */
  historyOpen: (page: Page): Locator => page.getByTestId("SearchHistoryIcon"),
  historyRow: (page: Page): Locator => page.getByTestId("search-history-row"),
  historyClear: (page: Page): Locator => page.getByTestId("clearAll"),
  popularWord: (page: Page): Locator =>
    page.getByTestId("search-trending-option"),
};

export const listing = {
  /** One product card, wherever a listing draws it: home rows, the store page,
   *  the results page (`ProductCard` in `StorePage.tsx`). Only a card whose name
   *  is a real link to a product counts. */
  card: (page: Page): Locator =>
    page
      .locator('article[data-pw^="demo-listing-product-"]')
      .filter({ has: page.locator('a[data-pw="product_link"]') }),
  /** A card's link: the product's name. The `href` is part of the hook on
   *  purpose, so only a link that can open a product is ever clicked. */
  cardLink: (page: Page): Locator =>
    page.locator('a[data-pw="product_link"][href*="/products/"]'),
  /** The visible card of one product. Visible only: after a move inside the app
   *  the previous page stays in the document, hidden. */
  cardOf: (page: Page, slug: string): Locator =>
    page
      .locator('article[data-pw^="demo-listing-product-"]')
      .filter({ has: linkToProduct(page, slug) })
      .filter({ visible: true }),
  /** The Add button on a card. It opens the add-to-bag sheet over the page. */
  addOnCard: (page: Page): Locator =>
    page.getByTestId("demo-listing-add").filter({ visible: true }),
  /** The listing page's own search input. It opens by itself when the address
   *  holds a word. */
  searchInput: (page: Page): Locator =>
    page.getByTestId("demo-listing-search-input").filter({ visible: true }),
  /** Every category in the home page's header (`HomeHeader.tsx`). The slug is
   *  the end of the label.
   *
   *  **Visible entries only.** After a move between the home page and a category
   *  page the app keeps the previous page in the document, hidden, so the same
   *  entry exists twice. */
  categoryLinks: (page: Page): Locator =>
    page.locator('a[data-pw^="demo-category-"]:visible'),
  /** One entry in the category bar, by slug. Visible only — see above. */
  categoryLink: (page: Page, slug: string): Locator =>
    page.locator(`a[data-pw="demo-category-${slug}"]:visible`),
};

export const product = {
  name: (page: Page): Locator => page.getByTestId("productName_productPage"),
  addToCart: (page: Page): Locator => page
      .locator('[data-pw="demo-buy-plus"], [data-pw="demo-buy-pill"]')
      .filter({ visible: true })
      .first(),
  /** The arrow in the product's own top bar (`ProductPage.tsx`).
   *
   *  Not the browser's Back. The two are the same thing only when the product
   *  was opened as an overlay; opened as a full page this control pushes the
   *  page it came from instead. A journey about coming back has to use the one
   *  a shopper actually presses. */
  backButton: (page: Page): Locator => page.getByTestId("demo-product-back"),
};

/** The home page's own rows.
 *
 *  Its boutique list is the only long scroll in the app that a guest reaches
 *  without typing anything, which is why the scroll journeys use it. */
export const home = {
  /** One boutique card (`OfferCard` in `HomeRows.tsx`). */
  boutiqueCard: (page: Page): Locator =>
    page.locator('article[data-pw^="boutique-"]'),
  /** The banner, which opens that boutique's own listing as an overlay. */
  boutiqueLink: (page: Page): Locator => page.getByTestId("boutique_link"),
  /** A product tile in a boutique's strip.
   *
   *  Its sibling `boutique_category_link` opens a listing, and both are drawn by
   *  the same loop. Only this one reaches a product page. */
  boutiqueProductLink: (page: Page): Locator =>
    page.getByTestId("boutique_product_link"),
};

/** Shared static "trust" pages (About, Contact, Privacy, Terms). */
export const staticPage = {
  container: (page: Page): Locator => page.getByTestId("static-page"),
  title: (page: Page): Locator => page.getByTestId("static-page-title"),
  backButton: (page: Page): Locator =>
    page.getByTestId("static-page-back-back-button"),
};

/** The two ways the app can ask someone to sign in again.
 *
 *  **A guest must never see either.** The recovery that replaces a dead session
 *  is shared: it prompts a seller and a phone-verified shopper on purpose, and
 *  recovers a guest silently. A guest has no account to sign in to, so a prompt
 *  in front of one is a dead end — and it is exactly the kind of change that
 *  would ship unnoticed, because nothing about it looks broken from the inside.
 *
 *  Two locators rather than one because they are two different components: the
 *  session-expired screen offers a choice, and the phone entry is where signing
 *  in actually starts. A case that checked only the first would pass while the
 *  second was on screen. */
export const prompt = {
  sessionExpired: (page: Page): Locator =>
    page.getByTestId("session-expired-login"),
  sessionExpiredGuestOption: (page: Page): Locator =>
    page.getByTestId("session-expired-guest"),
  phoneEntry: (page: Page): Locator =>
    page.getByTestId("input-phone-number-field"),
};

/** The login: the page /[lang]/login and the verify overlays, both built from
 *  the new login screens (`NewLoginDesign/`, Stage 2 of UI-MIGRATION-PLAN.md). */
export const auth = {
  /** The login page itself (`NewLoginWidget`). Gone again once the login leaves. */
  loginPage: (page: Page): Locator => page.getByTestId("new-login-widget"),
  /** The Quick Preview, the login page's first screen: "Next" on its first
   *  slides, "Get Started" on the last one. */
  quickPreviewNext: (page: Page): Locator => page.getByTestId("quick-preview-next"),
  quickPreviewGetStarted: (page: Page): Locator =>
    page.getByTestId("quick-preview-get-started"),
  /** Any screen of the new login on stage (the page or an overlay). */
  anyAuthStep: (page: Page): Locator => page.locator("[data-auth-step]"),
  /** The Get Started screen's title (". Get Started ."). */
  getStartedTitle: (page: Page): Locator => page.getByTestId("get-started"),
  signUpButton: (page: Page): Locator => page.getByTestId("create-account"),
  loginButtonOnScreen: (page: Page): Locator =>
    page.getByTestId("have-account-button"),
  /** Phone entry screen. */
  phoneInput: (page: Page): Locator =>
    page.getByTestId("input-phone-number-field"),
  submitPhoneButton: (page: Page): Locator =>
    page.getByTestId("send-phone-number"),
  /** Method selection screen: the number the code is about to go to.
   *
   *  Use this, not `screenTitle`, to tell whether the method screen is up. It
   *  is the one element the screen draws in **both** cases — `screenTitle` is
   *  the **Edit** button, which `NewSelectMethodScreen` omits whenever the account
   *  already owns the number, so on that locked screen it finds nothing. */
  methodPhone: (page: Page): Locator => page.getByTestId("method-phone"),
  /** The **Edit** control beside that number, present only when the number can
   *  be swapped. Its absence is what "locked" means — see `methodPhone`. */
  screenTitle: (page: Page): Locator => page.getByTestId("edit-phone-number"),
  smsMethod: (page: Page): Locator => page.getByTestId("sms-receive-otp"),
  whatsappMethod: (page: Page): Locator =>
    page.getByTestId("whatsapp-receive-otp"),
  otpCooldown: (page: Page): Locator => page.getByTestId("otp-cooldown"),
  sendOtpError: (page: Page): Locator => page.getByTestId("send-otp-error"),
  /** PIN entry screen. */
  otpInput: (page: Page): Locator => page.getByTestId("input-otp-field"),
  verifyOtpError: (page: Page): Locator => page.getByTestId("verify-otp-error"),
  /** Post-login screens. */
  welcomeTitle: (page: Page): Locator => page.getByTestId("welcome"),
  nameInput: (page: Page): Locator => page.getByTestId("input-user-name-field"),
  notRegisteredMessage: (page: Page): Locator =>
    page.getByTestId("not registered"),
  Terms: (page: Page): Locator => page.getByTestId("agree-continue"),
  AlreadyRegistered:(page:Page):Locator =>page.getByTestId("registered"),
  /** The row that signs out, the last one on the shopper's profile page
   *  (`ProfileScreen.tsx`). The page is served to a signed-in shopper only, so
   *  a case that presses this row has proved it was signed in first. */
  signOutItem: (page: Page): Locator => page.getByTestId("demo-menu-7"),
};

/** The QR login (`components/Login/Qr*.tsx`, and the login widget's QR screen).
 *
 *  **Never add a locator for the QR picture itself or for "Open in app".** Their
 *  `aria-label` and `href` hold the QR link, and Playwright prints the element it
 *  found when a check on it fails. `code` is the box around the picture. */
export const qrLogin = {
  /** On the login widget's first screen: "show a QR code". */
  showCode: (page: Page): Locator => page.getByTestId("scan-qr-code"),
  /** The "Web" switch on the signed-in shopper's profile page
   *  (`ProfileScreen.tsx`). On a computer it shows a code; on a phone it opens
   *  the camera at once. */
  openSheet: (page: Page): Locator => page.getByTestId("demo-profile-web"),
  /** The box the code is drawn in. It is there while the code still loads. */
  code: (page: Page): Locator => page.getByTestId("qr-code-card"),
  /** The picture in that box. **Only for `count()`** — see the note above. */
  drawnCodes: (page: Page): Locator =>
    page.getByTestId("qr-code-card").locator("svg"),
  /** Phones only: open the camera. */
  scanACode: (page: Page): Locator => page.getByTestId("qr-scan-a-code"),
  /** The camera view's close button: it is there while the camera looks. */
  scannerClose: (page: Page): Locator => page.getByTestId("qr-scanner-close"),
  /** "Log in on this device?" */
  approve: (page: Page): Locator => page.getByTestId("qr-approve"),
  deny: (page: Page): Locator => page.getByTestId("qr-deny"),
  warning: (page: Page): Locator => page.getByTestId("qr-approve-warning"),
  /** What the phone that scanned says. */
  scanWaiting: (page: Page): Locator => page.getByTestId("qr-scan-waiting"),
  scanApproved: (page: Page): Locator => page.getByTestId("qr-scan-approved"),
  scanDenied: (page: Page): Locator => page.getByTestId("qr-scan-denied"),
  /** What the signed-in computer that showed the code says. */
  deviceApproved: (page: Page): Locator =>
    page.getByTestId("qr-device-approved"),
  deviceDenied: (page: Page): Locator => page.getByTestId("qr-device-denied"),
  /** On the code box after a refusal, an error or too many codes. Its text says
   *  which one. */
  showNewCode: (page: Page): Locator => page.getByTestId("qr-show-new-code"),
  /** The same button after a refusal. Matched by its words, because an error
   *  draws the same button. */
  declined: (page: Page): Locator =>
    qrLogin
      .showNewCode(page)
      .filter({ hasText: "Login was declined on your phone" }),
};

/** The shopper's own details: the profile page (`/settings`), and the screens
 *  behind it (`components/DemoApp1/screens/`).
 *
 *  `/settings` is served to a signed-in shopper only: a guest is sent to the
 *  login. So `page` being on screen is the app saying somebody is signed in. */
export const profile = {
  /** The profile page itself. */
  page: (page: Page): Locator => page.getByTestId("demo-profile"),
  /** The shopper's card on it. */
  card: (page: Page): Locator => page.getByTestId("demo-profile-card"),
  /** The "Unverified account" card. Drawn for an account with no usable phone,
   *  and also when the chat or the stories sign-in is missing. */
  unverifiedMark: (page: Page): Locator =>
    page.getByTestId("demo-profile-promo-verifiedDark"),
  /** The photo on the card. It opens the picture screen. */
  photoOnCard: (page: Page): Locator => page.getByTestId("demo-profile-photo"),

  /** The client-information screen: the account's phone, and whether it is
   *  verified. The personal-info form has no phone field any more. */
  clientInfoScreen: (page: Page): Locator =>
    page.getByTestId("demo-client-info"),
  /** The word "Verified". Empty for an account with no usable phone. */
  verifiedMark: (page: Page): Locator =>
    page.getByTestId("demo-client-info-verified"),
  accountPhone: (page: Page): Locator =>
    page.getByTestId("demo-client-info-phone"),
  changePhoneButton: (page: Page): Locator =>
    page.getByTestId("demo-client-info-change-phone"),

  /** "Edit" in the head of a form screen, and "Cancel" while it is edited. */
  editButton: (screen: Locator): Locator =>
    screen.getByTestId("demo-header-action"),
  /** What a screen's own small message says (the size and picture screens). */
  toast: (page: Page): Locator => page.getByTestId("demo-toast"),

  /** The personal-info form. Its fields are read-only until Edit is pressed. */
  infoScreen: (page: Page): Locator => page.getByTestId("demo-personal-info"),
  nameField: (page: Page): Locator => page.getByTestId("demo-personal-name"),
  emailField: (page: Page): Locator => page.getByTestId("demo-personal-email"),
  /** Drawn only while something is changed and not yet sent. */
  saveButton: (page: Page): Locator => page.getByTestId("demo-personal-save"),
  /** The red line under each field the form refused. */
  fieldErrors: (page: Page): Locator =>
    page.locator(
      '[data-pw="demo-personal-name-error"], [data-pw="demo-personal-email-error"], [data-pw="demo-personal-gender-error"]',
    ),
  /** The boxes of the sheet that asks for the code sent to a new e-mail. */
  emailCodeBoxes: (page: Page): Locator =>
    page.getByTestId("demo-email-code-boxes"),
  /** The gender the account already has. Absent when none is set, and the form
   *  refuses to save at all until one is. */
  chosenGender: (page: Page): Locator =>
    page.locator('[data-pw^="demo-gender-"][aria-pressed="true"]'),
  /** All three gender choices, in the order they are drawn: Man, Women, Other. */
  genderChoices: (page: Page): Locator =>
    page.locator('[data-pw^="demo-gender-"]'),

  /** The size screen (`BodyScreen.tsx`). */
  sizeScreen: (page: Page): Locator => page.getByTestId("demo-body"),
  heightField: (page: Page): Locator => page.getByTestId("demo-body-height"),
  weightField: (page: Page): Locator => page.getByTestId("demo-body-weight"),
  sizeSaveButton: (page: Page): Locator => page.getByTestId("demo-body-save"),

  /** The picture screen (`PhotoScreen.tsx`).
   *
   *  It has two hidden file inputs: "Choose", and "Take Photo", which carries
   *  `capture`. A hidden input is set with `setInputFiles`. */
  pictureFilePicker: (page: Page): Locator =>
    page.locator('[data-pw="demo-photo"] input[type="file"]:not([capture])'),
  /** "Choose". Always on the screen, so "the screen rendered" is read from it. */
  changePhotoMenu: (page: Page): Locator =>
    page.getByTestId("demo-photo-choose"),
  /** Drawn while a chosen picture waits to be saved. `aria-disabled` until the
   *  picture is ready to be cut. */
  pictureSaveButton: (page: Page): Locator =>
    page.getByTestId("demo-photo-save"),
  /** Remove the picture. Drawn only while the account has one, so it is also
   *  the answer to "does this account have a picture". It saves at once. */
  removePictureButton: (page: Page): Locator =>
    page.getByTestId("demo-photo-remove"),

  /** The address list (`AddressListScreen.tsx`). The cards are numbered. */
  addressCards: (page: Page): Locator => page.getByTestId(/^demo-address-\d+$/),
  /** Drawn once the account's list has answered and holds nothing. */
  noAddresses: (page: Page): Locator => page.getByTestId("demo-address-empty"),
  addAddressButton: (page: Page): Locator =>
    page.getByTestId("demo-address-add"),
  deleteAddressIcon: (card: Locator): Locator =>
    card.getByTestId(/^demo-address-delete-\d+$/),
  /** The confirmation the delete icon opens. Deleting is two steps, and missing
   *  the second leaves the address on a shared account. */
  confirmDeleteAddress: (page: Page): Locator =>
    page.getByTestId("demo-address-delete-confirm"),

  /** The address form. The settings and the checkout draw the same fields
   *  (`useAddressForm`), each in its own frame with its own Save. */
  addressForm: (page: Page): Locator => page.getByTestId("demo-address-form"),
  saveAddressButton: (page: Page): Locator =>
    page.getByTestId("demo-address-save"),
  checkoutAddressForm: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-form"),
  checkoutSaveAddressButton: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-save"),
  /** The checkout's way to its address sheet: the empty box, or "Change" on
   *  the address card. */
  checkoutOpenAddresses: (page: Page): Locator =>
    page
      .getByTestId("demo-checkout-choose-address")
      .or(
        page
          .getByTestId("demo-checkout-address")
          .getByTestId("demo-checkout-change"),
      ),
  checkoutAddressSheet: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-sheet"),
  checkoutAddAddress: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-add"),
  addressTitleField: (page: Page): Locator =>
    page.getByTestId("demo-address-title"),
  addressDetailField: (page: Page): Locator =>
    page.getByTestId("demo-address-detail"),
  addressRecipientField: (page: Page): Locator =>
    page.getByTestId("demo-address-recipient"),
  addressPhoneField: (page: Page): Locator =>
    page.getByTestId("demo-address-phone"),
  /** Opens the region picker. The form will not save without a region. */
  selectRegionButton: (page: Page): Locator =>
    page.getByTestId("demo-address-place"),
  /** The picker itself. While it is open it covers the form's Save. */
  regionPicker: (page: Page): Locator => page.getByTestId("demo-place-sheet"),
  /** A province row: pressing it searches for the places in it and leaves the
   *  picker open. It never finishes the choice. */
  provinceChoices: (page: Page): Locator =>
    page.locator('[data-pw^="demo-place-"][data-kind="province"]'),
  /** A place row: pressing it sets the region and closes the picker. */
  regionChoices: (page: Page): Locator =>
    page.locator('[data-pw^="demo-place-"][data-kind="place"]'),
};

/** The add-to-bag sheet on the product page (`ProductBuy.tsx`).
 *
 *  The size list is in the sheet. The buttons are on the buy bar, which stays
 *  over the sheet's lower end. */
export const addToCartSheet = {
  /** The size list. Drawn on every state of the sheet, sold out or not, so it
   *  is how "the sheet is open" is read. */
  card: (page: Page): Locator => page.getByTestId("demo-buy-sizes"),
  /** The dimmed page behind the sheet; a tap on it closes the sheet. */
  backdrop: (page: Page): Locator =>
    page.getByTestId("demo-buy-sheet").getByTestId("demo-sheet-backdrop"),
  /** "Price Changed": it opens after an add when the bag line has another price
   *  than the page showed. This is its "Continue". */
  keepNewPrice: (page: Page): Locator =>
    page.getByTestId("price-changed-modal-continue"),
  /** The button that puts one piece in the bag, and only while it takes a
   *  press. "Add to bag" is off until a size is picked. "Add More" takes its
   *  place when the picked size is in the bag already. A sold-out size draws
   *  "Notify me" instead, which this never matches. */
  addToBag: (page: Page): Locator =>
    page.locator('[data-pw="demo-buy-add"]:enabled, [data-pw="demo-buy-more"]:enabled'),
  size: (page: Page): Locator =>
    addToCartSheet.card(page).locator('[data-pw^="demo-buy-size-"]:is(button)'),
  /** The one colour control; the arrow keys move it by one colour. */
  colours: (page: Page): Locator =>
    page.getByTestId("demo-buy-card").getByTestId("demo-listing-colors"),
  colourDots: (page: Page): Locator =>
    page.getByTestId("demo-buy-card").getByTestId("demo-listing-swatch"),
};

/** The bag on the cart page (`BagPage.tsx`). */
export const cart = {
  /** The bag, full or empty. The loading skeleton does not carry this label,
   *  so seeing it means the page's own read has finished or the bag was already
   *  known. */
  drawer: (page: Page): Locator => page.getByTestId("demo-cart"),
  page: (page: Page): Locator => page.getByTestId("demo-cart"),
  orderBar: (page: Page): Locator => page.getByTestId("demo-cart"),
  lines: (page: Page): Locator => page.locator('li[data-pw^="demo-bag-item-"]'),
  /** One line, found by the name the bag shows for it (`lineName`). */
  lineNamed: (page: Page, name: string): Locator =>
    cart.lines(page).filter({ hasText: name }),
  /** The name as the **bag** draws it: the cart row's name and its category.
   *  Not the same words as the product page's heading. */
  lineName: (line: Locator): Locator => line.locator("h2"),
  plus: (line: Locator): Locator => line.getByTestId("demo-bag-add"),
  /** One fewer. At quantity 1 it takes the line out of the bag. */
  minus: (line: Locator): Locator => line.getByTestId("demo-bag-take"),
  /** The confirmed quantity. The bag draws a new one only after it was read
   *  again from the backend. */
  quantity: (line: Locator): Locator => line.getByTestId("demo-bag-count"),
  lineOptions: (line: Locator): Locator => line.getByTestId("demo-bag-more"),
  removeOption: (page: Page): Locator => page.getByTestId("bag-item-remove"),
  /** What the shop will charge. The old price beside it is struck through and
   *  is not bold. */
  payableTotal: (page: Page): Locator =>
    page
      .getByTestId("demo-bag-panel")
      .getByTestId("demo-bag-sum")
      .locator("span.font-bold"),
  /** Opens and closes the price details. A toggle; read `aria-expanded`. */
  totalsToggle: (page: Page): Locator =>
    page.getByTestId("demo-bag-panel").getByTestId("demo-bag-details"),
  /** The shipping line of the price details. A cost of 0 reads "Free Shipping". */
  shipping: (page: Page): Locator =>
    page
      .getByTestId("demo-bag-panel")
      .locator('[data-pw^="demo-bag-detail-"]')
      .filter({ hasText: "Shipping" }),
  /** Leaves the bag for the checkout; it does **not** place anything. For a
   *  visitor with no verified phone it opens the verify panel instead. */
  confirmOrder: (page: Page): Locator => page.getByTestId("demo-bag-confirm"),
  /** The verify that opens full screen over the cart for a visitor with no
   *  verified phone (`CheckoutVerify.tsx`). Any screen of the login stage,
   *  because which one is up depends on the visitor. Finding it tells "the
   *  phone gate held" from "the button did nothing". Showing it costs no
   *  one-time code. */
  verifyPanel: (page: Page): Locator => page.locator("[data-auth-step]").first(),
};

/** The checkout page (`CheckoutPage.tsx`): address, delivery method, payment
 *  method, coupon, terms, and placing the order. Each part is drawn only after
 *  the one before it is chosen. */
export const checkout = {
  screen: (page: Page): Locator => page.getByTestId("demo-checkout"),
  chooseDelivery: (page: Page): Locator =>
    page.getByTestId("demo-checkout-choose-method"),
  deliverySheet: (page: Page): Locator => page.getByTestId("demo-delivery-sheet"),
  deliveryToAddress: (page: Page): Locator =>
    page.getByTestId("demo-delivery-address"),
  deliveryDone: (page: Page): Locator => page.getByTestId("demo-delivery-done"),
  choosePayment: (page: Page): Locator =>
    page.getByTestId("demo-checkout-choose-payment"),
  paymentSheet: (page: Page): Locator => page.getByTestId("demo-payment-sheet"),
  /** The cash-on-delivery choice. Drawn only when the cart answer's
   *  `available_payment_method` holds it, so absent is a real answer. */
  cashOnDelivery: (page: Page): Locator => page.getByTestId("demo-payment-cod"),
  paymentDone: (page: Page): Locator => page.getByTestId("demo-payment-done"),
  /** Cash on delivery as the checkout shows it once it is the chosen one. */
  chosenCashOnDelivery: (page: Page): Locator =>
    page.getByTestId("demo-checkout-cod"),
  /** The price the checkout is about to charge. */
  confirmTotal: (page: Page): Locator =>
    page.getByTestId("demo-checkout-panel").getByTestId("demo-bag-sum"),
  couponBox: (page: Page): Locator => page.getByTestId("demo-checkout-coupon"),
  couponInput: (page: Page): Locator =>
    page.getByTestId("demo-checkout-coupon-code"),
  couponApply: (page: Page): Locator =>
    page.getByTestId("demo-checkout-coupon-apply"),
  /** The line that takes the field's place once a coupon is accepted. */
  couponApplied: (page: Page): Locator =>
    page.getByTestId("demo-checkout-coupon-applied"),
  couponDiscount: (page: Page): Locator =>
    page.getByTestId("demo-checkout-coupon-amount"),
  /** The refusal, drawn under the field. Absent while nothing was refused. */
  couponError: (page: Page): Locator =>
    page.getByTestId("demo-checkout-coupon-error"),
  /** The address on the order. Absent when the account has no default. */
  chosenAddress: (page: Page): Locator => page.getByTestId("demo-checkout-address"),
  addressTitle: (page: Page): Locator =>
    page.getByTestId("demo-checkout-address-title"),
  /** Opens the saved-address sheet, with or without an address on the order. */
  addressesViewer: (page: Page): Locator =>
    checkout
      .chosenAddress(page)
      .getByTestId("demo-checkout-change")
      .or(page.getByTestId("demo-checkout-choose-address")),
  addressSheet: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-sheet"),
  addressSheetRows: (page: Page): Locator =>
    checkout
      .addressSheet(page)
      .locator('div:has(> [data-pw^="demo-cart-address-edit-"])'),
  addressSheetRow: (page: Page, title: string): Locator =>
    checkout.addressSheetRows(page).filter({ hasText: title }),
  addressSheetTitles: (page: Page): Locator =>
    checkout.addressSheetRows(page).getByTestId("demo-address-row-title"),
  editAddressOnRow: (row: Locator): Locator =>
    row.locator('[data-pw^="demo-cart-address-edit-"]'),
  addressSheetForm: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-form"),
  addressSheetSave: (page: Page): Locator =>
    page.getByTestId("demo-cart-address-save"),
  /** The terms row. It opens the policies sheet; `aria-pressed` is the answer. */
  agreeToTerms: (page: Page): Locator => page.getByTestId("demo-checkout-agree"),
  agreeInSheet: (page: Page): Locator =>
    page.getByTestId("demo-checkout-policies-agree"),
  placeOrder: (page: Page): Locator => page.getByTestId("demo-checkout-complete"),
  /** The page shown after an order was placed, and the number on it.
   *
   *  `orderNumber` carries the **group** id — the one the orders list and the
   *  order's own address use. It is not the `order_id` the cancel call takes. */
  successPanel: (page: Page): Locator => page.getByTestId("demo-order-done"),
  orderNumber: (page: Page): Locator =>
    page.getByTestId("demo-order-number-value"),
  /** Leaves the success page for the home page. */
  done: (page: Page): Locator => page.getByTestId("demo-order-done-button"),
};

/** The shopper's own orders: the list, one order, and cancelling it
 *  (`AppOrders.tsx`, `AppOrderDetail.tsx` and the sheets they open).
 *
 *  **`status` is read from `data-status`, never from what it says.** The words
 *  beside it are translated, so matching them would tie a case to one language.
 *  The attribute carries the machine value (`pending`, `canceled`, …). */
export const orders = {
  /** The Orders card on the profile page. */
  settingsCard: (page: Page): Locator => page.getByTestId("demo-profile-orders"),
  list: (page: Page): Locator => page.getByTestId("app-orders"),
  /** Every card in the list, and the card of one order group. Both carry the
   *  group's state in `data-status`. */
  listCards: (page: Page): Locator =>
    page.locator('[data-pw^="demo-order-card-"]'),
  listCard: (page: Page, groupId: string): Locator =>
    page.getByTestId(`demo-order-card-${groupId}`),
  /** The end of the list. Coming into view, it loads the next page. */
  nextPage: (page: Page): Locator => page.getByTestId("app-orders-next-page"),
  /** One order's own page, and its state (on the products card). */
  detail: (page: Page): Locator => page.getByTestId("app-order-detail"),
  status: (page: Page): Locator => page.getByTestId("demo-order-items-card"),
  /** The empty state a group id nobody owns lands on. */
  notFound: (page: Page): Locator => page.getByTestId("order-not-found"),
  /** The three dots in the head of the list or of one order. Which one is
   *  decided by the screen it is asked in. */
  optionsButton: (screen: Locator): Locator =>
    screen.getByTestId("demo-orders-more"),
  /** One order's menu. An order of several packs asks which pack first. */
  packMenu: (page: Page): Locator => page.getByTestId("app-order-pack-menu"),
  packChoices: (page: Page): Locator =>
    page.getByTestId(/^app-order-pack-\d+$/),

  /** "Cancel This Pack" in that menu.
   *
   *  Drawn only when the order answers `can_cancele_order`, so its absence is
   *  the backend saying this order may not be cancelled. */
  cancelOption: (page: Page): Locator => page.getByTestId("cancel-order-option"),
  /** One "why" chip. At least one has to be picked or the submit refuses. */
  cancelReason: (page: Page): Locator => page.getByTestId("cancel-order-reason"),
  cancelSubmit: (page: Page): Locator => page.getByTestId("cancel-order-submit"),
  /** The confirmation's own button, for a pack and for one line. Off until the
   *  terms are ticked. */
  cancelConfirm: (page: Page): Locator =>
    page.getByTestId("cancel-order-confirm"),
  /** The terms row on every confirmation, and the tick box inside it. The row
   *  also holds the terms link, so a press on its middle can open that link and
   *  tick nothing. */
  termsAgree: (page: Page): Locator => page.getByTestId("order-terms-agree"),
  agreeTick: (row: Locator): Locator =>
    row.locator('> span[aria-hidden="true"]'),

  /** "Change Delivery Address & Note" in the order's menu. Drawn only when the
   *  order answers `can_update_address`. */
  changeAddressOption: (page: Page): Locator =>
    page.getByTestId("change-address-option"),
  /** The address on that form. Pressing it opens the account's address list. */
  changeAddressPick: (page: Page): Locator =>
    page.getByTestId("app-order-address-pick"),
  /** One saved address in that list. Every address of the account is here, so
   *  a case picks its own by content and never quotes a row. */
  changeAddressRow: (page: Page): Locator =>
    page.getByTestId(/^demo-cart-address-\d+$/),
  /** "Change Request". Off until another address is picked. */
  changeAddressSubmit: (page: Page): Locator =>
    page.getByTestId("change-address-submit"),
  changeAddressConfirm: (page: Page): Locator =>
    page.getByTestId("change-address-confirm"),
  /** The recipient on the order page's delivery card. */
  addressRecipient: (page: Page): Locator =>
    page.getByTestId("demo-order-recipient"),

  /** "Hide This Pack" in the order's menu. Always drawn. */
  hideOption: (page: Page): Locator => page.getByTestId("hide-order-option"),
  hideConfirm: (page: Page): Locator => page.getByTestId("confirm-hide-order"),

  /** "Hidden Orders" in the order list's own menu, and the sheet it opens. */
  openHidden: (page: Page): Locator => page.getByTestId("open-hidden-orders"),
  hiddenSheet: (page: Page): Locator => page.getByTestId("app-hidden-orders"),
  /** The hidden card of one order group, by the number written on it. */
  hiddenCard: (page: Page, groupId: string): Locator =>
    page
      .getByTestId("hidden-order-card")
      .filter({ has: page.getByText(`# ${groupId}`, { exact: true }) }),
  /** The eye that restores a whole hidden order, drawn over its card. */
  restoreOrder: (card: Locator): Locator =>
    card.getByTestId("restore-hidden-order"),
  restoreConfirm: (page: Page): Locator => page.getByTestId("confirm-restore"),

  /** The product lines of the order page. Pressing one opens its menu. */
  lines: (page: Page): Locator => page.locator("[data-order-item]"),
  /** "Open product" in a line's menu. */
  openProductOption: (page: Page): Locator =>
    page.getByTestId("open-product-option"),
  /** "Cancel This Product" in a line's menu. Drawn only when the order answers
   *  `can_cancele_order` and the line still has a quantity. */
  cancelLineOption: (page: Page): Locator =>
    page.getByTestId("cancel-line-option"),
  /** One "why" chip. With none picked the button closes instead of posting. */
  cancelLineReason: (page: Page): Locator =>
    page.getByTestId("cancel-line-reason"),
  cancelLineSubmit: (page: Page): Locator =>
    page.getByTestId("cancel-line-submit"),

  /** Rating one delivered line: its row (drawn only for a delivered line that
   *  was not returned), the filled stars on it, and its "Add Comment…". */
  rateRow: (page: Page): Locator =>
    page.locator('[data-pw^="demo-order-rate-row-"]'),
  filledStars: (row: Locator): Locator => row.locator("[data-filled]"),
  addComment: (row: Locator): Locator =>
    row.locator('[data-pw^="demo-order-comment-"]'),
  /** The review form that opens from it. */
  reviewStar: (page: Page, which: number): Locator =>
    page.getByTestId(`app-order-comment-star-${which}`),
  reviewText: (page: Page): Locator => page.getByTestId("app-order-comment-text"),
  reviewSubmit: (page: Page): Locator =>
    page.getByTestId("app-order-comment-submit"),
};

/** The shopper's saved products — the "checklist" screen under settings.
 *
 *  **The app calls it a checklist, the code calls it a wishlist.** The screen,
 *  its hooks and its copy all say checklist (`components/setting/checklist/`);
 *  the service behind it is `services/wishlist.ts`. Both names are kept here
 *  rather than picking one, because a reader arriving from either side has to
 *  find this group.
 *
 *  `empty` and `list` are two different screens, not one screen with nothing in
 *  it — `ChecklistView` renders one or the other. So "the list is not there"
 *  and "the empty state is there" are separate facts, and a case that means the
 *  second must ask for the second. */
export const checklist = {
  /** The back arrow in the screen's own top bar, which is how a case knows it
   *  arrived.
   *
   *  **The hook is `checklist-screen-back-button`, not `checklist-screen`.**
   *  `BackBar` takes a `DataCy` name and spends it twice: `${DataCy}-back-button`
   *  on the arrow, and the bare name on the options control beside it. That
   *  second element is rendered even on a screen with no options, where it is
   *  empty — and an element with no text has no size, so it is "hidden". A case
   *  pointed at the bare name therefore waits out its whole timeout on a screen
   *  that loaded perfectly, and reports that the page did not load. */
  screen: (page: Page): Locator =>
    page.getByTestId("checklist-screen-back-button"),
  /** The skeleton rows, shown while the first page is being fetched. */
  loading: (page: Page): Locator => page.getByTestId("checklist-loading"),
  /** The list, rendered only when the shopper has at least one saved product. */
  list: (page: Page): Locator => page.getByTestId("checklist-list"),
  /** The "your checklist is empty" panel, rendered instead of the list. */
  empty: (page: Page): Locator => page.getByTestId("checklist-empty"),
  /** One saved product. */
  items: (page: Page): Locator => page.getByTestId("checklist-item"),
  /** The name on a row. Scoped to a row, so it is passed the row. */
  itemName: (row: Locator): Locator => row.getByTestId("checklist-item-name"),
  /** A row carrying one particular product, matched on the **slug** in the
   *  link it wraps.
   *
   *  Not on the name, and the difference is not cosmetic. The name a product
   *  page shows is `getProductText`, which joins the product's name with its
   *  category names — so "Polished Checked Dress | Dresses" on the product page
   *  is "Polished Checked Dress" here, and a case comparing the two fails on a
   *  screen that is completely right. The slug is one value, it is unique, and
   *  it is the same string on both screens. */
  itemForSlug: (page: Page, slug: string): Locator =>
    page
      .getByTestId("checklist-item")
      .filter({ has: page.locator(`a[href$="/products/${slug}"]`) }),
  /** The X on a row. Stops propagation, so pressing it never navigates. */
  itemDelete: (row: Locator): Locator =>
    row.getByTestId("checklist-item-delete"),
  /** "Load more", rendered only when the app believes a next page exists.
   *
   *  It is never rendered today — `ChecklistView.tsx:41` reads `has_next`, and
   *  neither backend sends that key. See
   *  `tests/components/setting/checklist/ChecklistView.loadMore.test.tsx`. */
  loadMore: (page: Page): Locator => page.getByTestId("checklist-load-more"),
};

/** The three-dot "More Options" sheet on a product page (`MoreSheet`).
 *
 *  One panel, two features: it is where a product is saved to the checklist and
 *  where it is added to compare. So it is one group rather than two — a case
 *  about either has to open the same panel first.
 *
 *  Both rows say "on" with `aria-current`. **What decides it differs.** The
 *  checklist row asks the backend (`isInWishlist`). The compare row
 *  reads the `f_p` / `s_p` cookies and never asks anybody. A case must judge
 *  each by what actually decides it. */
export const moreOptions = {
  /** The three dots in the product page's header, which open the sheet. The
   *  sheet carries the same label, so the button is asked for. */
  trigger: (page: Page): Locator =>
    page.locator('button[data-pw="demo-product-more"]'),
  /** "Add To My Checklist" — a toggle, not an add. Pressing it on a saved
   *  product removes it. */
  checklistToggle: (page: Page): Locator => page.getByTestId("add-checkList"),
  /** "Add To Compare" / "Added To Compare" — also a toggle. */
  compareToggle: (page: Page): Locator => page.getByTestId("add-compare"),
};

/** The compare page (`components/global/compare.tsx`).
 *
 *  **Two slots, never a list.** The page compares exactly two products, held in
 *  the `f_p` and `s_p` cookies and mirrored into the query string. A third
 *  product replaces the first. So the locators are numbered rather than
 *  indexed: slot 1 and slot 2 are different places, not positions in a row.
 *
 *  **An empty slot renders `"-"`, not nothing.** Every row is always drawn for
 *  both slots. A case asking "is the slot empty" has to read the cell's text,
 *  which is what `actions/compare.ts` does — never `toBeHidden`, which would
 *  pass on a cell that is on screen and says `-`. */
export const compare = {
  page: (page: Page): Locator => page.getByTestId("compare-page"),
  table: (page: Page): Locator => page.getByTestId("compare-table"),
  /** One row of the table, by the field it shows (`name`, `price`, `image`, …).
   *
   *  Named by field rather than by position, so adding a row to the table
   *  cannot silently move what a case is reading. */
  row: (page: Page, field: string): Locator =>
    page.getByTestId(`compare-row-${field}`),
  /** A slot's cell inside a row. `slot` is 1 or 2. */
  cell: (row: Locator, slot: 1 | 2): Locator =>
    row.getByTestId(`compare-cell-${slot}`),
  /** The product link in a slot's cell on the name row.
   *
   *  Which product a slot is showing is read from this link's address, not from
   *  the words in the cell. The product page's own title is `getProductText`,
   *  which joins the name with the category names, so the two are different
   *  strings for the same product and comparing them fails on a correct page.
   *  The slug in the address is the same on both. */
  nameLink: (page: Page, slot: 1 | 2): Locator =>
    page
      .getByTestId("compare-row-name")
      .getByTestId(`compare-cell-${slot}`)
      .locator('a[href*="/products/"]')
      .first(),
  /** The skeleton a cell shows while its product is being fetched. */
  cellLoading: (page: Page): Locator =>
    page.getByTestId("compare-cell-loading"),
  /** A slot's search box. `slot` is 1 or 2. */
  searchInput: (page: Page, slot: 1 | 2): Locator =>
    page.getByTestId(`compare-search-${slot}-input`),
  /** The dropdown under a slot's search box. */
  searchOptions: (page: Page, slot: 1 | 2): Locator =>
    page.getByTestId(`compare-search-${slot}-options`),
  /** One result in that dropdown. */
  searchOption: (page: Page, slot: 1 | 2): Locator =>
    page.getByTestId(`compare-search-${slot}-option`),
  /** The "no options found" line, which is also what a still-loading dropdown
   *  shows. The component draws one element for both, so a case must not read
   *  it as "the catalogue has nothing". */
  searchNoOptions: (page: Page, slot: 1 | 2): Locator =>
    page.getByTestId(`compare-search-${slot}-no-options`),
  /** The X that empties a slot's search box. Rendered only when the box has
   *  text in it. */
  searchClear: (page: Page, slot: 1 | 2): Locator =>
    page.getByTestId(`compare-search-${slot}-clear`),
};

/** The stories journey — the bar, the upload sheet, the viewer, the report sheet.
 *
 *  Every hook here is `data-pw`, so none of it depends on the display language.
 *  The report sheet's reasons are keyed by the backend's own stable value
 *  (`inappropriate_content`, `spam`, …), never by the translated label. */
export const stories = {
  /** The tile that opens the upload sheet. **Drawn only when the account's
   *  profile allows uploading** — its absence is a fault, not a slow render. */
  addButton: (page: Page): Locator => page.getByTestId("Add-Story-Button"),
  /** "Upload Photo/Video" inside the sheet. Opens the hidden file input. */
  galleryOption: (page: Page): Locator =>
    page.getByTestId("Gallery-Photo-Option"),
  /** The hidden file input the sheet drives. Addressed by id because it has no
   *  `data-pw` and is `className="hidden"` — `setInputFiles` does not need it
   *  visible. */
  fileInput: (page: Page): Locator => page.locator("#stories-input-holder"),
  /** The link box. This is where the QA mark goes: the host decides whether the
   *  story is test data. */
  linkInput: (page: Page): Locator => page.getByTestId("link-story-input"),
  /** Save, inside the image crop editor that opens after a photo is chosen. A
   *  photo upload does not reach the share button without it. */
  cropSave: (page: Page): Locator =>
    page.getByTestId("image-crop-save-button"),
  /** "Share Story". **Only exists once media is chosen** — there is no
   *  link-only story. */
  shareButton: (page: Page): Locator => page.getByTestId("share-story-button"),

  /** The row of story cards on the home page. It scrolls sideways. */
  bar: (page: Page): Locator => page.getByTestId("demo-home-stories"),
  /** One author's card, on the home page or in a product's "Product Story"
   *  row. `data-id` is the author's stories id. */
  tile: (page: Page, groupId: string | number): Locator =>
    page.locator(`button[data-pw^="demo-story-"][data-id="${groupId}"]`),
  /** Every card currently rendered, for counting as the row loads more. */
  anyTile: (page: Page): Locator =>
    page.locator('button[data-pw^="demo-story-"][data-id]'),
  /** A product page's "Product Story" row. Drawn only when a story holds the
   *  product. */
  productSection: (page: Page): Locator =>
    page.getByTestId("demo-product-stories"),

  /** The **active** holder, and the id of the item the app would act on.
   *
   *  Only the active pane carries the attribute: the cube carousel mounts
   *  several holders at once, and the others are the neighbouring authors. */
  activeHolder: (page: Page): Locator => page.locator("[data-story-id]"),
  deleteIcon: (page: Page): Locator => page.getByTestId("delete-story-icon"),
  deleteConfirm: (page: Page): Locator =>
    page.getByTestId("delete-story-confirm-modal-button"),
  reportIcon: (page: Page): Locator => page.getByTestId("report-story-icon"),
  closeViewer: (page: Page): Locator => page.getByTestId("close_stories_icon"),

  /** The report sheet. */
  reportReason: (page: Page, value: string): Locator =>
    page.getByTestId(`report-reason-${value}`),
  reportDetails: (page: Page): Locator =>
    page.getByTestId("report-details-input"),
  reportSubmit: (page: Page): Locator =>
    page.getByTestId("report-submit-button"),
};

// ---------------------------------------------------------------------------
// The seller dashboard
//
// Three blocks, and the split is deliberate. `sellerDashboard` is the **shell**
// — the door in, the section tiles, the side menu, the panel. It knows nothing
// about any one section, so a products or comments spec written later reuses it
// unchanged. `shopLocations` and `shopInfo` are the two sections covered today;
// the next section adds a block beside them and touches neither of these.
// ---------------------------------------------------------------------------

/** Every section of the dashboard, exactly as the app writes it into `?tab=`.
 *
 *  Taken from `VALID_TABS` in the dashboard page. The home screen is not in
 *  this list: the app deletes the query parameter for it rather than writing a
 *  word, and `data-tab` then reads `"none"`. */
export type DashboardTab =
  | "products"
  | "boutiques"
  | "locations"
  | "permissions"
  | "users"
  | "orders"
  | "gallery"
  | "stories"
  | "comments"
  | "excel"
  | "shopInfo";

/** The dashboard shell: how a seller gets in, and how they move between
 *  sections.
 *
 *  **The active section lives in the URL, not in component state.** The page
 *  writes `?tab=locations` and reads it back on every render, so a test can ask
 *  the address which section is open and never has to guess from the content.
 *  `panel` carries the same value in `data-tab`, which is what lets a
 *  navigation case prove the right section mounted **without** judging whether
 *  that section's own backend answered. Those are two separate claims and this
 *  suite keeps them separate. */
export const sellerDashboard = {
  /** In the settings screen: the black "Sales" card.
   *
   *  Only drawn for an account that already owns at least one shop
   *  (`GoToSellerDashBoard.tsx`). An account with none is shown
   *  `become-seller-btn` instead, so the absence of this card is a real finding
   *  about the account, not a slow render. */
  /** The profile menu's first row, "Settings" (`ProfileScreen.tsx` MENU). The
   *  Sales card is on the page it opens. */
  settingsRow: (page: Page): Locator => page.getByTestId("demo-menu-0"),
  salesCard: (page: Page): Locator => page.getByTestId("seller-sales"),
  /** The same component's failure box, drawn when the permissions call did not
   *  answer. Present means the shop list never loaded — a different fault from
   *  "this account owns no shop". */
  permissionsError: (page: Page): Locator =>
    page.getByTestId("seller-permissions-error"),

  /** One shop's card on `/sellerProfile`. */
  shopCard: (page: Page, sellerId: string | number): Locator =>
    page.locator('[data-pw="seller-shop-card"][data-seller-id="' + sellerId + '"]'),
  anyShopCard: (page: Page): Locator =>
    page.locator('[data-pw="seller-shop-card"]'),
  shopCardName: (card: Locator): Locator =>
    card.locator('[data-pw="seller-shop-card-name"]'),
  /** "Enter Dashboard", inside one shop's card. Scoped to the card on purpose:
   *  an account with several shops draws one control per shop. */
  enterDashboard: (card: Locator): Locator =>
    card.locator('[data-pw="enter-dashboard-btn"]'),

  /** The seller id the dashboard says it is showing. */
  sellerId: (page: Page): Locator =>
    page.getByTestId("seller-dashboard-seller-id"),
  /** One section tile on the dashboard home. */
  tile: (page: Page, tab: DashboardTab): Locator =>
    page.getByTestId("seller-dashboard-tab-" + tab),
  /** Every tile the app decided this seller may see. The list is permission
   *  filtered, so what is in it is a fact about the account. */
  anyTile: (page: Page): Locator =>
    page.locator('[data-pw^="seller-dashboard-tab-"]'),
  /** The hamburger, and one entry inside the slide-out menu. The menu is the
   *  **second** door to every section; the tiles are the first. */
  menuButton: (page: Page): Locator =>
    page.getByTestId("seller-dashboard-menu-btn"),
  menuItem: (page: Page, tab: DashboardTab): Locator =>
    page.getByTestId("seller-dashboard-menu-" + tab),

  /** The content area. `data-tab` is the section it is drawing right now, and
   *  it reads `"none"` on the home screen. */
  panel: (page: Page): Locator => page.getByTestId("seller-dashboard-panel"),
  /** The back arrow in the dashboard's own bar. It does two different things:
   *  with a section open it returns to the home screen, and on the home screen
   *  it leaves for `/sellerProfile`. */
  back: (page: Page): Locator =>
    page.getByTestId("seller-dashboard-screen-back-button"),

  /** A section refusing to draw because this account lacks the permission.
   *
   *  Every section uses the same `AccessDenied` block, so one hook covers all
   *  of them. Watched for beside a section's own content: without it, a missing
   *  permission looks exactly like a screen that never loaded, and the failure
   *  sends the reader to the wrong place. */
  accessDenied: (page: Page): Locator =>
    page.getByTestId("dashboard-access-denied"),

  /** The app's own "your session has expired" screen.
   *
   *  **The single most useful hook in this block.** A saved cookie jar is a
   *  snapshot: the moment one case does authenticated work the app can exchange
   *  the credential, and a later case opening the old pair is recovered as a
   *  guest. The app then draws this. Watched for everywhere a dashboard screen
   *  is awaited, so that situation is reported as what it is rather than as
   *  "the section never loaded". */
  sessionExpired: (page: Page): Locator =>
    page.getByTestId("session-expired-login"),
};

/** The Locations section — the list, the status filter, and the create/edit
 *  modal.
 *
 *  **There is no delete.** The API exposes none, so a location can only ever be
 *  deactivated. Anything this suite creates stays on the environment. */
export const shopLocations = {
  addButton: (page: Page): Locator => page.getByTestId("locations-add-btn"),
  statusFilter: (page: Page): Locator =>
    page.getByTestId("locations-status-filter"),
  list: (page: Page): Locator => page.getByTestId("locations-list"),
  empty: (page: Page): Locator => page.getByTestId("locations-empty"),
  /** The list itself failed to load. Different from `actionError`, which is one
   *  row's status change being refused while the list is fine. */
  loadError: (page: Page): Locator => page.getByTestId("locations-error"),
  actionError: (page: Page): Locator =>
    page.getByTestId("locations-action-error"),

  /** One row, by the id the backend gave it. */
  card: (page: Page, locationId: string | number): Locator =>
    page.locator('[data-pw="location-card"][data-location-id="' + locationId + '"]'),
  anyCard: (page: Page): Locator => page.locator('[data-pw="location-card"]'),
  cardName: (card: Locator): Locator =>
    card.locator('[data-pw="location-name"]'),
  cardAddress: (card: Locator): Locator =>
    card.locator('[data-pw="location-address"]'),
  /** The status pill. Read `data-active` (`"1"` or `"0"`), never the word
   *  inside it — the word is translated and this suite must not depend on the
   *  display language. */
  cardStatus: (card: Locator): Locator =>
    card.locator('[data-pw="location-status"]'),
  editButton: (card: Locator): Locator =>
    card.locator('[data-pw="location-edit-btn"]'),
  /** Deactivate or Activate, whichever the row's current status makes it. One
   *  control with two meanings — read `cardStatus` first when the test cares
   *  which one it is about to press. */
  toggleButton: (card: Locator): Locator =>
    card.locator('[data-pw="location-toggle-btn"]'),

  /** The create/edit modal. `data-mode` says which of the two it is. */
  form: (page: Page): Locator => page.getByTestId("location-form"),
  nameInput: (page: Page): Locator => page.getByTestId("location-name-input"),
  countrySelect: (page: Page): Locator =>
    page.getByTestId("location-country-select"),
  addressInput: (page: Page): Locator =>
    page.getByTestId("location-address-input"),
  latitudeInput: (page: Page): Locator =>
    page.getByTestId("location-latitude-input"),
  longitudeInput: (page: Page): Locator =>
    page.getByTestId("location-longitude-input"),
  saveButton: (page: Page): Locator => page.getByTestId("location-save-btn"),
  cancelButton: (page: Page): Locator =>
    page.getByTestId("location-cancel-btn"),
  closeButton: (page: Page): Locator => page.getByTestId("location-close-btn"),
  /** The validation line under one field. `field` is `name`, `country`,
   *  `address`, `latitude` or `longitude`. */
  fieldError: (page: Page, field: string): Locator =>
    page.getByTestId("location-" + field + "-field-error"),
  /** The banner at the top of the form — the backend's own refusal, quoted. */
  formError: (page: Page): Locator => page.getByTestId("location-form-error"),

};

/** The Shop Info section — the shop's own name, contact and address.
 *
 *  The logo and banner controls are deliberately absent. Changing either one
 *  uploads to the media store, and that cannot be undone by putting a string
 *  back, so this suite does not touch them. */
export const shopInfo = {
  form: (page: Page): Locator => page.getByTestId("shop-info-form"),
  nameInput: (page: Page): Locator => page.getByTestId("shop-info-name-input"),
  contactInput: (page: Page): Locator =>
    page.getByTestId("shop-info-contact-input"),
  addressInput: (page: Page): Locator =>
    page.getByTestId("shop-info-address-input"),
  saveButton: (page: Page): Locator => page.getByTestId("shop-info-save-btn"),
  /** The validation line under one field. `field` is `name`, `contact` or
   *  `address`. */
  fieldError: (page: Page, field: string): Locator =>
    page.getByTestId("shop-info-" + field + "-field-error"),
};

// ---------------------------------------------------------------------------
// Product questions, shop answers, and the hearts on both
//
// **Every lookup here is scoped to a container, and that is not tidiness.** The
// same question is drawn twice: in the row on the product page, and in the "all
// questions" sheet over it. **Both are in the DOM** while the sheet is open. A
// page-wide comment-id lookup therefore matches twice and Playwright stops with
// a strict-mode violation. So every function below takes the container it is
// reading, and the caller's message names which widget it looked in.
// ---------------------------------------------------------------------------

/** The buyers' reviews on the product page. Their menu, edit sheet and delete
 *  question are the ones the questions use (`productComments` below). */
export const productReviews = {
  /** One review in the row on the page, by its words or by its id. */
  withText: (page: Page, text: string): Locator =>
    page.getByTestId("demo-product-review-card").filter({ hasText: text }),
  card: (page: Page, commentId: string): Locator =>
    page.locator(
      `[data-pw="demo-product-review-card"][data-comment-id="${commentId}"]`,
    ),
  text: (card: Locator): Locator => card.getByTestId("demo-product-review-text"),
  /** One star in the edit sheet, counted from 1. */
  editStar: (page: Page, which: number): Locator =>
    page.getByTestId(`demo-product-card-star-${which}`),
};

/** The storefront side: asking, editing, reacting, deleting. */
export const productComments = {
  /** The row of questions on the product page (`ProductPage.tsx`). */
  faqSection: (page: Page): Locator =>
    page.getByTestId("demo-product-questions"),
  /** "See all", which opens the sheet with every question. */
  openExtendedArea: (page: Page): Locator =>
    page.getByTestId("demo-product-questions-all"),
  /** The sheet with every question, and the scrolling list inside it. */
  extendedArea: (page: Page): Locator =>
    page.getByTestId("demo-product-all-questions"),
  extendedList: (page: Page): Locator =>
    page.getByTestId("demo-product-all-questions-list"),
  /** The dimmed page behind the sheet; a tap on it closes the sheet. */
  closeExtendedArea: (page: Page): Locator =>
    productComments.extendedArea(page).getByTestId("demo-sheet-backdrop"),

  /** The product's own heart, beside its name. `aria-pressed` says if it is on.
   *  The buy bar has the same heart, but not while the product is in the bag. */
  productHeart: (page: Page): Locator => page.getByTestId("demo-product-like"),

  /** The blue button that turns into the ask field, the field, and the send
   *  button. It is the only place on the page to ask from. */
  askOpen: (page: Page): Locator => page.getByTestId("demo-product-ask-open"),
  askInput: (page: Page): Locator => page.getByTestId("demo-product-ask-input"),
  askSend: (page: Page): Locator => page.getByTestId("demo-product-ask-send"),

  /** One question, inside the row or the sheet. `data-has-reply` says whether
   *  the shop has answered it, which also decides if Edit is offered. */
  item: (container: Locator, commentId: string | number): Locator =>
    container.locator(`li[data-comment-id="${commentId}"]`),
  anyItem: (container: Locator): Locator =>
    container.locator("li[data-comment-id]"),
  itemText: (item: Locator): Locator =>
    item.getByTestId("demo-product-question-text"),
  /** The shop's answer, on the question's own card. */
  replyText: (item: Locator): Locator =>
    item.getByTestId("demo-product-answer-text"),

  /** The three dots on a question. They open one menu sheet over the page. */
  menuButton: (item: Locator): Locator =>
    item.getByTestId("demo-product-card-menu"),
  translateItem: (page: Page): Locator =>
    page.getByTestId("demo-product-card-translate"),
  editItem: (page: Page): Locator =>
    page.getByTestId("demo-product-card-edit"),
  deleteItem: (page: Page): Locator =>
    page.getByTestId("demo-product-card-delete"),

  editInput: (page: Page): Locator => page.getByTestId("demo-product-card-text"),
  editSubmit: (page: Page): Locator =>
    page.getByTestId("demo-product-card-save"),
  deleteConfirm: (page: Page): Locator =>
    page.getByTestId("demo-product-card-delete-confirm"),

  /** The heart on a question (`comment`) or on the shop's answer
   *  (`seller_reply`). Both carry the question's own id, so they are told apart
   *  by `data-target-type`. `aria-pressed` is the state and `data-likes` the
   *  number: the count on screen is written for the language. */
  heart: (
    container: Locator,
    commentId: string | number,
    targetType: "comment" | "seller_reply",
  ): Locator =>
    container.locator(
      `button[data-comment-id="${commentId}"][data-target-type="${targetType}"]`,
    ),
};

/** The dashboard's product grid — the card, its four counts, and the paging.
 *
 *  The counts are permission gated (`READ_COMMENTS`). Until they arrive the
 *  card draws a dash and `data-value` is empty, which is a different thing from
 *  a count of zero. */
export const sellerProducts = {
  card: (page: Page, productId: string | number): Locator =>
    page.locator(
      '[data-pw="seller-product-card"][data-product-id="' + productId + '"]',
    ),
  anyCard: (page: Page): Locator =>
    page.locator('[data-pw="seller-product-card"]'),
  /** One count on a card. `stat` is `heart`, `comments`, `star` or `share`. */
  stat: (card: Locator, stat: string): Locator =>
    card.locator('[data-pw="seller-product-stat"][data-stat="' + stat + '"]'),
  /** The Active / Inactive badge. `data-status` is the product's own status. */
  status: (card: Locator): Locator =>
    card.locator('[data-pw="seller-product-status"]'),
  /** The price as drawn, two decimals and the shop's currency. */
  price: (card: Locator): Locator =>
    card.locator('[data-pw="seller-product-price"]'),
  /** The stock badge. `data-stock` is the number the card was drawn from. */
  stock: (card: Locator): Locator =>
    card.locator('[data-pw="seller-product-stock"]'),

  /** The paging control. **Absent when the grid has one page** — the app draws
   *  it only past the first. Read that as one page, never as a missing
   *  element. */
  paginationStatus: (page: Page): Locator =>
    page.getByTestId("pagination-status"),
  paginationNext: (page: Page): Locator => page.getByTestId("pagination-next"),
};

/** The dashboard's comments section — the shop's own questions and answers. */
/** The dashboard's Excel section — bulk upload by template
 *  (`components/SellerDashboard/ExcelUploadTab.tsx`). */
export const sellerExcel = {
  /** The category picker: a closed field that opens a list with a search box
   *  on top. Its `data-value` is the picked category id ("" when none). */
  category: (page: Page): Locator => page.getByTestId("seller-excel-category"),
  /** The categories in the opened picker. Each carries its id in `data-value`. */
  categoryOptions: (page: Page): Locator => page.getByTestId("seller-excel-category-option"),
  /** The download button ("Download empty template" / "Download N products").
   *  Disabled until a category is chosen. */
  download: (page: Page): Locator => page.getByTestId("seller-excel-download"),
  /** The "Add new products" choice: the empty template (`mode=template`). */
  modeTemplate: (page: Page): Locator => page.getByTestId("seller-excel-mode-template"),
  /** The section's message line. `data-type` is `success`, `error` or `info`. */
  status: (page: Page): Locator => page.getByTestId("seller-excel-status"),
};

export const sellerComments = {
  card: (page: Page, commentId: string | number): Locator =>
    page.locator(
      '[data-pw="dashboard-comment-card"][data-comment-id="' + commentId + '"]',
    ),
  anyCard: (page: Page): Locator =>
    page.locator('[data-pw="dashboard-comment-card"]'),
  /** The shopper's question, as the dashboard shows it. Read to prove a card is
   *  this run's own; **never quoted into a failure message** — it belongs to a
   *  real customer on every card but ours. */
  cardText: (card: Locator): Locator =>
    card.locator('[data-pw="dashboard-comment-text"]'),
  replyButton: (card: Locator): Locator =>
    card.locator('[data-pw="dashboard-comment-reply-btn"]'),
  replyText: (card: Locator): Locator =>
    card.locator('[data-pw="dashboard-comment-reply-text"]'),
  /** Opens the reply form again, filled with the answer already given. Drawn
   *  only with `EDIT_REPLY`, and only on a card that has an answer. */
  editReplyButton: (card: Locator): Locator =>
    card.locator('[data-pw="dashboard-comment-edit-reply-btn"]'),
  /** Removing the shop's answer. **Behind a browser confirm dialog** — a test
   *  that does not accept the dialog silently does nothing. */
  deleteReplyButton: (card: Locator): Locator =>
    card.locator('[data-pw="dashboard-comment-delete-reply-btn"]'),

  replyModal: (page: Page): Locator => page.getByTestId("dashboard-reply-modal"),
  replyInput: (page: Page): Locator => page.getByTestId("dashboard-reply-input"),
  replySubmit: (page: Page): Locator =>
    page.getByTestId("dashboard-reply-submit"),
  loadMore: (page: Page): Locator =>
    page.getByTestId("dashboard-comments-load-more"),
};

// ---------------------------------------------------------------------------
// The seller dashboard's Stories section.
//
// One group per dashboard section, the same shape `shopLocations` and
// `sellerProducts` use above, so a spec never sees a raw selector.
//
// **The crop dialog is not here.** A photo chosen in this section goes through
// the same `ImageCropWidget` the shopper's upload sheet uses, so the locator is
// `stories.cropSave` and this group does not repeat it. One hook, one name.
// ---------------------------------------------------------------------------

export const sellerStories = {
  /** The section's own root. **Carries the two permissions as attributes**
   *  (`data-can-create`, `data-can-delete`), read straight from the props the
   *  dashboard passes it.
   *
   *  Why they are on the root and not inferred from buttons: the delete control
   *  lives inside a story card, so on an empty grid — the normal state before
   *  this journey uploads anything — its absence means both "this account may
   *  not delete" and "there is nothing to delete". A case must know it can
   *  remove a story **before** it writes one, or a run leaves a row on a shared
   *  environment that nothing in the suite can take back. */
  section: (page: Page): Locator => page.getByTestId("seller-stories"),

  /** The three answers the section can give once its own call returns. A case
   *  waits for whichever arrives: the grid, "no stories yet", or the error.
   *  Treating a refused list as an empty shop is the failure these three names
   *  exist to prevent. */
  grid: (page: Page): Locator => page.getByTestId("seller-stories-grid"),
  empty: (page: Page): Locator => page.getByTestId("seller-stories-empty"),
  loadError: (page: Page): Locator =>
    page.getByTestId("seller-stories-error"),

  /** Opens the upload dialog. Drawn only with `CREATE_STORY`. */
  addButton: (page: Page): Locator => page.getByTestId("seller-stories-add"),

  /** One row, by the id the stories backend gave it — never by position. */
  card: (page: Page, storyId: string | number): Locator =>
    page.locator('[data-pw="seller-story-card"][data-id="' + storyId + '"]'),
  anyCard: (page: Page): Locator =>
    page.locator('[data-pw="seller-story-card"]'),
  /** Drawn only with `DELETE_STORY`, and only inside a card. */
  cardDelete: (card: Locator): Locator =>
    card.locator('[data-pw="seller-story-delete"]'),
  deleteConfirm: (page: Page): Locator =>
    page.getByTestId("seller-story-delete-confirm"),

  /** The upload dialog. */
  uploadDialog: (page: Page): Locator =>
    page.getByTestId("seller-story-upload"),
  /** The hidden file input. `setInputFiles` does not need it visible. */
  fileInput: (page: Page): Locator => page.getByTestId("seller-story-file"),
  /** Where the QA mark goes: the link's **host** is what marks a story as test
   *  data (`utils/qaStoryFilter.ts`), so this field decides whether a real
   *  customer can ever see the story. */
  linkInput: (page: Page): Locator => page.getByTestId("seller-story-link"),
  /** Opens the product picker. The same hook is on "Change", so a product that
   *  is already chosen can be swapped with one locator. */
  productPick: (page: Page): Locator =>
    page.getByTestId("seller-story-product-pick"),
  /** One product in the picker, by its own id. */
  productRow: (page: Page, productId: string | number): Locator =>
    page.locator(
      '[data-pw="seller-story-product-row"][data-id="' + productId + '"]',
    ),
  /** The chosen-product block. Its presence is what proves the picker's choice
   *  reached the form, before anything is sent. */
  productChosen: (page: Page): Locator =>
    page.getByTestId("seller-story-product-chosen"),
  shareButton: (page: Page): Locator => page.getByTestId("seller-story-share"),
  /** The chosen photo or video. Drawn only once a file has been accepted. */
  preview: (page: Page): Locator => page.getByTestId("seller-story-preview"),
  /** The refusal under the link field. Absent while the link is acceptable. */
  linkError: (page: Page): Locator =>
    page.getByTestId("seller-story-link-error"),
  cancelButton: (page: Page): Locator =>
    page.getByTestId("seller-story-cancel"),
};

// ---------------------------------------------------------------------------
// The shopper's story viewer — the two hooks the seller journey needs.
//
// Kept beside `stories` above rather than inside it because they are read by
// the seller journey, which is a different file and a different lane concern.
// ---------------------------------------------------------------------------

export const storyActions = {
  /** The bar at the foot of the open viewer. Drawn whenever the story has a
   *  link **or** a product, and **`data-has-product` says which** — that flag
   *  is the whole point of this locator.
   *
   *  The product button itself is gated on the viewer not being paused, and the
   *  viewer pauses on the very press used to move between stories. So the
   *  button's absence cannot tell "this story has no product" from "the viewer
   *  is paused", and a case that judged by the button alone would report the
   *  first when it meant the second. */
  bar: (page: Page): Locator => page.getByTestId("story-actions"),
  /** "View Product". Its label is translated, so it is never matched by text. */
  productLink: (page: Page): Locator =>
    page.getByTestId("story-product-link"),
};

// ---------------------------------------------------------------------------
// Chat — the overlay opened from the nav bar (`components/Chat/**`).
//
// There is no chat page. The window is an overlay mounted by
// `components/Home/AuthSections.tsx`, and it draws its content only when the
// browser has granted notifications (`ChatWindowModal.tsx`). Otherwise it
// draws `notificationGate` instead.
//
// Two rules the actions depend on:
//
// * **A message row is found by its id, never by position.** Every row
//   carries `id="main-container-<id>"`. A message still sending carries its
//   local `m…` id there; once the chat backend answers, the same row carries
//   the backend's id. That swap is how an action proves the send landed.
// * **A chat row is found by its channel id** (`data-chat-id`), and a person
//   in a search result by their chat user id (`data-user-id`). Shopper A also
//   has a chat with a real person on staging, and nothing may touch it.
// ---------------------------------------------------------------------------

/** The chat, on its own pages: `/chat` is the list, `/chat/conversation?id=`
 *  one conversation, and `/chat/contact?id=` the other person's details.
 *
 *  **Only what is on screen counts.** The app keeps the page a shopper came
 *  from alive and hidden, so Back is instant. A hidden conversation still has
 *  its rows and its input in the DOM. `shown` leaves those out. */
const shown = (locator: Locator): Locator => locator.filter({ visible: true });

export const chat = {
  /** The popup that asks the shopper to allow notifications. */
  notificationPermissionWidget: (page: Page): Locator =>
    page.getByTestId("notification-permission-widget"),
  /** The page with the chat list. */
  window: (page: Page): Locator => shown(page.getByTestId("demo-chat")),
  /** "Please Enable Notification to use Chat", drawn in place of a chat page. */
  notificationGate: (page: Page): Locator =>
    page.getByTestId("demo-chat-gate-notifications"),
  listSearch: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-search")),
  /** The grey rows drawn while the first chats load. */
  listLoading: (page: Page): Locator =>
    page.getByTestId("demo-chat-rows-skeleton"),
  /** Every chat row of the main list, or of its search. `data-chat-id` names
   *  the chat. */
  rows: (page: Page): Locator =>
    shown(page.locator('[data-pw^="demo-chat-row-face-"]')),
  row: (page: Page, chatId: string | number): Locator =>
    shown(page.getByTestId(`demo-chat-row-face-${chatId}`)),
  /** The row and the options behind it. The options are its siblings, so
   *  they are found from here, not from the row. `data-open` is the side the
   *  row was slid to ("left" or "right"), and is absent while it is closed. */
  rowContainer: (page: Page, chatId: string | number): Locator =>
    shown(page.getByTestId(`demo-chat-row-${chatId}`)),
  rowUnread: (row: Locator): Locator =>
    row.getByTestId("demo-chat-row-unread-count"),
  rowPinned: (row: Locator): Locator => row.getByTestId("demo-chat-row-pinned"),
  optionUnread: (container: Locator): Locator =>
    container.getByTestId("demo-chat-action-unread"),
  optionPin: (container: Locator): Locator =>
    container.getByTestId("demo-chat-action-pin"),
  optionMute: (container: Locator): Locator =>
    container.getByTestId("demo-chat-action-mute"),
  optionDelete: (container: Locator): Locator =>
    container.getByTestId("demo-chat-action-delete"),
  optionArchive: (container: Locator): Locator =>
    container.getByTestId("demo-chat-action-archive"),
  /** The red button of the "delete chat" question. */
  confirmDeleteChat: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-delete-confirm")),
  /** The people the search found who have no chat with the shopper yet. */
  contacts: (page: Page): Locator =>
    shown(page.locator('[data-pw^="demo-chat-found-contact-"]')),
  /** The two folder rows over the list. Each is drawn only while its folder
   *  holds something. */
  remindersFolder: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-reminders-row")),
  archivedFolder: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-archived-row")),
  remindersList: (page: Page): Locator =>
    page.getByTestId("demo-reminders-sheet"),
  /** A reminder's row, found by the message the reminder is on. The row is
   *  the button that opens the chat at that message. */
  reminderRow: (page: Page, messageId: string | number): Locator =>
    page.locator('[data-pw^="demo-reminder-row-"]').filter({
      has: page.locator(`[data-message-id="${messageId}"]`),
    }),
  archivedList: (page: Page): Locator =>
    page.getByTestId("demo-archived-sheet"),
  archivedRow: (page: Page, chatId: string | number): Locator =>
    page.getByTestId(`demo-archived-row-${chatId}`),
  /** The button at the end of an archived chat's row. */
  unarchive: (page: Page, chatId: string | number): Locator =>
    page.getByTestId(`demo-archived-unarchive-${chatId}`),

  /** The conversation. `data-chat-id` names the channel (`ch-<user id>`
   *  before the first message of a new chat). */
  conversation: (page: Page): Locator =>
    shown(page.getByTestId("demo-conversation-body")),
  headerUser: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-open-contact")),
  input: (page: Page): Locator => shown(page.getByTestId("demo-chat-input")),
  /** Drawn only while the box holds words; the microphone has its place
   *  otherwise. */
  sendButton: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-send")),
  fileInput: (page: Page): Locator => page.getByTestId("demo-chat-file-input"),
  blockedBanner: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-blocked")),
  replyPreview: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-context-reply")),
  /** Every message row; `data-from` is "me" or "them". */
  messages: (page: Page): Locator =>
    shown(page.locator('[data-pw^="demo-chat-message-"]')),
  message: (page: Page, id: string | number): Locator =>
    shown(page.getByTestId(`demo-chat-message-${id}`)),
  /** The line at the top of a conversation. When it comes near the screen the
   *  app asks for older messages. It is there while there may be some. */
  olderMessagesLoader: (page: Page): Locator =>
    page.getByTestId("demo-chat-older"),
  /** Messages still on their local "sending" id (`mâ€¦`), not a saved one. */
  pendingMessages: (page: Page): Locator =>
    shown(page.locator('[data-pw^="demo-chat-message-m"]')),
  /** A message row by the exact text it shows. */
  messageWithText: (page: Page, text: string): Locator =>
    chat.messages(page).filter({
      has: page.getByTestId("demo-chat-text").getByText(text, { exact: true }),
    }),
  messageText: (row: Locator): Locator => row.getByTestId("demo-chat-text"),
  /** "this message was deleted", drawn in place of the content. */
  messageDeleted: (row: Locator): Locator =>
    row.locator('[data-pw^="demo-chat-deleted-"]'),
  /** `data-status`: sending | sent | delivered | read. */
  messageStatus: (row: Locator): Locator => row.getByTestId("demo-chat-mark"),
  markEdited: (row: Locator): Locator => row.getByTestId("demo-chat-edited"),
  markForwarded: (row: Locator): Locator =>
    row.getByTestId("demo-chat-forwarded"),
  markReminder: (row: Locator): Locator =>
    row.getByTestId("demo-chat-flag-reminder"),
  markTags: (row: Locator): Locator =>
    row.getByTestId("demo-chat-flag-category"),
  /** The quote of an earlier message, drawn above a reply. It is a row of its
   *  own, right before the reply's row. */
  quote: (row: Locator): Locator =>
    row
      .locator("xpath=preceding-sibling::*[1]")
      .getByTestId("demo-chat-quote"),

  // The menu that holding a message opens (`MessageMenu.tsx`), inside its row.
  menu: (row: Locator): Locator => row.getByTestId("demo-chat-menu"),
  menuReply: (row: Locator): Locator => row.getByTestId("demo-chat-menu-reply"),
  menuForward: (row: Locator): Locator =>
    row.getByTestId("demo-chat-menu-forward"),
  menuTag: (row: Locator): Locator =>
    row.getByTestId("demo-chat-menu-category"),
  menuEdit: (row: Locator): Locator => row.getByTestId("demo-chat-menu-edit"),
  menuReminder: (row: Locator): Locator =>
    row.getByTestId("demo-chat-menu-remind me"),
  /** Deletes the message for the shopper only. */
  menuDelete: (row: Locator): Locator =>
    row.getByTestId("demo-chat-menu-delete"),
  /** Offered only on a message the shopper wrote. */
  menuDeleteForAll: (row: Locator): Locator =>
    row.getByTestId("demo-chat-menu-delete for everyone"),
  /** The dimmed page behind an open menu. A press on it closes the menu. */
  menuBackdrop: (page: Page): Locator =>
    page.getByTestId("demo-chat-menu-backdrop"),

  // The sheets the menu opens.
  /** The question before a message, or a chat, is deleted. */
  deleteDialog: (page: Page): Locator =>
    page.getByTestId("demo-chat-delete-ask"),
  deleteConfirm: (page: Page): Locator =>
    page.getByTestId("demo-chat-delete-confirm"),
  deleteCancel: (page: Page): Locator =>
    page.getByTestId("demo-chat-delete-cancel"),
  /** The strip over the input while a message is being edited. The words are
   *  edited in `input`, and saved with `sendButton`. */
  editPreview: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-context-edit")),
  tagPicker: (page: Page): Locator => page.getByTestId("demo-category-sheet"),
  tag: (page: Page, tag: "urgent" | "important" | "todo" | "done"): Locator =>
    chat.tagPicker(page).getByTestId(`demo-category-${tag}`),
  /** The text box and Add button that put any tag on the message. */
  tagInput: (page: Page): Locator =>
    page.getByTestId("demo-category-own-field"),
  tagAdd: (page: Page): Locator => page.getByTestId("demo-category-own-add"),
  reminderPicker: (page: Page): Locator =>
    page.getByTestId("demo-reminder-sheet"),
  reminderPreset: (
    page: Page,
    preset: "20m" | "1h" | "3h" | "tomorrow",
  ): Locator =>
    page.getByTestId(
      {
        "20m": "demo-reminder-in-20-minutes",
        "1h": "demo-reminder-in-1-hour",
        "3h": "demo-reminder-in-3-hours",
        tomorrow: "demo-reminder-tomorrow",
      }[preset],
    ),
  /** Drawn only for a message that has a reminder. */
  reminderCancel: (page: Page): Locator =>
    page.getByTestId("demo-reminder-remove"),
  forwardList: (page: Page): Locator => page.getByTestId("demo-forward-sheet"),
  forwardRow: (page: Page, chatId: string | number): Locator =>
    page.getByTestId(`demo-forward-row-${chatId}`),
  /** The dimmed page behind an open sheet. A press on it closes the sheet. */
  sheetBackdrop: (sheet: Locator): Locator =>
    sheet.getByTestId("demo-sheet-backdrop"),

  // The contact page the header opens (`ContactScreen.tsx`).
  infoSearch: (page: Page): Locator =>
    shown(page.getByTestId("demo-contact-search")),
  /** The page offers one of the two: the way the next press goes. */
  infoBlock: (page: Page): Locator =>
    shown(page.getByTestId("demo-contact-block")),
  infoUnblock: (page: Page): Locator =>
    shown(page.getByTestId("demo-contact-unblock")),

  // The search inside a conversation.
  searchInput: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-search-input")),
  /** Up the conversation is older, down is newer. */
  searchOlder: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-search-up")),
  searchNewer: (page: Page): Locator =>
    shown(page.getByTestId("demo-chat-search-down")),
  /** The row the search is on now: it carries a blue bar on its edge. */
  searchHit: (page: Page): Locator =>
    chat
      .messages(page)
      .filter({ has: page.getByTestId("demo-chat-search-mark") }),
};
