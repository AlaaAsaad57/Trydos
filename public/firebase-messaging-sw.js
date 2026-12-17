// Force update - increment this version when you want to force update
const CACHE_VERSION = "v1.0.8";
const MEDIA_SERVER = "https://new-mediav3.ramaaz.dev";
const BASE_MEDIA_URL = `${MEDIA_SERVER}/image/upload`;
// Old media servers that are switched off. Their files are on MEDIA_SERVER under
// the same path (see replaceOldMediaHost in utils/mediaUrl.ts).
const STOPPED_MEDIA_HOST =
  /^https?:\/\/(media_server|media)\.ramaaz\.dev(:\d+)?\/+/i;
// Get image url function
const GetImageUrl = (value) => {
  const url = value?.file_path || value;
  if (!url || typeof url !== "string") return url;
  if (url.includes("http")) {
    return url.replace(STOPPED_MEDIA_HOST, `${MEDIA_SERVER}/`);
  }
  return BASE_MEDIA_URL + url;
};
// Skip waiting and claim clients immediately
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_VERSION) {
              return caches.delete(cacheName);
            }
          }),
        );
      })
      .then(() => {
        return self.clients.claim();
      }),
  );
});

importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js",
);

const firebaseConfig = {
  // apiKey: "AIzaSyAl53TxLa2CoTBeXtg9K3Lr8G908ajb6kY",
  // authDomain: "trydos-ce234.firebaseapp.com",
  // projectId: "trydos-ce234",
  // storageBucket: "trydos-ce234.appspot.com",
  // messagingSenderId: "912302743695",
  // appId: "1:912302743695:web:17d05f7385b792bf4110fa",
  // measurementId: "G-N8LNVEWJSJ",

  apiKey: "AIzaSyC3YInmCP8IqflkPjnpB9X4QCOQTa2bD64",
  authDomain: "trydos-2e2b2.firebaseapp.com",
  projectId: "trydos-2e2b2",
  storageBucket: "trydos-2e2b2.firebasestorage.app",
  messagingSenderId: "817506223106",
  appId: "1:817506223106:web:e9e39c9a34ac2aff82131b",
  // measurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  databaseURL:
    "https://trydos-2e2b2-default-rtdb.europe-west1.firebasedatabase.app/",
};
firebase.initializeApp(firebaseConfig);

// Retrieve firebase messaging
const messaging = firebase.messaging();
// Base origin for this service worker's scope (works per-branch/domain)
const BASE_ORIGIN = self.location.origin;

// Read the active locale ("<country>-<language>", e.g. "gb-en") from the
// non-HttpOnly cookies the client persists (see proxy.ts -> setLocaleCookies).
// Service workers have no `document`, so we use the Cookie Store API, which is
// only available on Chromium. On browsers without it (Firefox/Safari) we return
// "" and let proxy.ts inject the locale via a redirect on navigation — the App
// Router routes are all locale-scoped (`app/(client)/[lang]/...`), so a bare
// path like `/settings/orders/1` is redirected to `/gb-en/settings/orders/1`.
async function getLocalePrefix() {
  try {
    if (typeof self.cookieStore !== "undefined") {
      const [countryCookie, langCookie, languageCookie] = await Promise.all([
        self.cookieStore.get("country"),
        self.cookieStore.get("lang"),
        self.cookieStore.get("language"),
      ]);
      const country = countryCookie && countryCookie.value;
      const language =
        (langCookie && langCookie.value) ||
        (languageCookie && languageCookie.value);
      if (country && language) {
        return `/${country.toLowerCase()}-${language.toLowerCase()}`;
      }
    }
  } catch (e) {
    // Ignore — fall back to an unprefixed path and let proxy.ts redirect.
  }
  return "";
}

// Helper to build absolute URLs on this origin. `localePrefix` is the
// "/<country>-<language>" segment (may be "" when unknown — proxy.ts then adds
// it on navigation). For app routes pass the prefix so the click lands on the
// correct locale-scoped page without an extra redirect hop.
const buildUrl = (path, localePrefix = "") => {
  const prefix = localePrefix || "";
  if (!path || typeof path !== "string") return BASE_ORIGIN + prefix;
  if (/^https?:\/\//i.test(path)) return path; // already absolute
  if (path.startsWith("?")) return BASE_ORIGIN + prefix + path;
  if (path.startsWith("/")) return BASE_ORIGIN + prefix + path;
  return BASE_ORIGIN + prefix + "/" + path;
};

// Function to check if any client tabs are open
async function checkIfClientIsOpen() {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  return clients.length > 0;
}

// Function to send notification to foreground clients
async function sendToForeground(payload) {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  if (clients.length > 0) {
    // Send to all open tabs
    clients.forEach((client) => {
      client.postMessage({
        type: "FCM_NOTIFICATION",
        payload: payload,
        timestamp: Date.now(),
      });
    });
    return true; // Notification sent to foreground
  }

  return false; // No open tabs, show background notification
}

// --- Notification grouping -------------------------------------------------
// Every notification we show carries a `tag`. Two notifications with the same
// tag replace each other instead of stacking, so a burst of pushes never fills
// the user's notification centre with a dozen cards. The chat branch below
// already grouped per conversation; the table here does the same for the
// `market` types.
//
// `scope` names the payload field that keeps two cards apart. A type with no
// scope collapses to one card on purpose: a second "New Boutique" replaces the
// first. A type scoped by `product_slug` keeps one card per product, so an
// alert the user asked for on product A is never wiped out by one about
// product B.
const MARKET_TAG_RULES = [
  { key: "boutique-created", match: (t) => t === "boutique created" },
  { key: "category-created", match: (t) => t === "category created" },
  { key: "cart-expiration", match: (t) => t === "product cart expiration" },
  { key: "cart-hurry-up", match: (t) => t.includes("product hurry up") },
  {
    key: "availability",
    scope: "product_slug",
    match: (t) => t === "product availability",
  },
  {
    key: "discount",
    scope: "product_slug",
    match: (t) => t === "product discount",
  },
  {
    key: "comment",
    scope: "product_slug",
    match: (t) => t === "product comment",
  },
  {
    key: "before-stock-out",
    scope: "product_slug",
    match: (t) => t === "product before stock out",
  },
  {
    key: "price-change",
    scope: "product_slug",
    match: (t) => t === "product when change in price",
  },
  // The cart notices. One card per type and product. Two lines of the same
  // product (two sizes) share a card: the text names only the product, so the
  // two cards would read the same anyway.
  {
    key: "cart-renewed",
    scope: "product_slug",
    match: (t) => t === "cart reservation renewed",
  },
  {
    key: "cart-removal-warning",
    scope: "product_slug",
    match: (t) => t === "cart reservation removal warning",
  },
  {
    key: "cart-price-warning",
    scope: "product_slug",
    match: (t) => t === "cart price change warning",
  },
  {
    key: "cart-low-stock",
    scope: "product_slug",
    match: (t) => t === "cart buy now low stock",
  },
  {
    key: "cart-reminder",
    scope: "product_slug",
    match: (t) => t === "cart buy now reminder",
  },
  {
    key: "no-longer-available",
    scope: "product_slug",
    match: (t) => t === "product no longer available",
  },
  {
    key: "order-placed",
    scope: "order_group_id",
    match: (t) => t === "order placed",
  },
  {
    key: "order-status",
    scope: "order_group_id",
    match: (t) => t.startsWith("order status changed"),
  },
  // The wallet's pushes (trydos-wallet-app-integration.md, section 9). Each is
  // about its own statement line, device, link or cash-out.
  {
    key: "wallet-entry",
    scope: "entry_id",
    match: (t) => t === "wallet credited" || t === "wallet debited",
  },
  {
    key: "wallet-device",
    scope: "trusted_device_id",
    match: (t) => t === "wallet device added",
  },
  {
    key: "wallet-link",
    scope: "account_link_id",
    match: (t) => t.startsWith("wallet rdb link"),
  },
  {
    key: "wallet-cash-out",
    scope: "reference",
    match: (t) => t === "wallet cash out failed",
  },
];

// The `market` types whose card opens the cart, and the ones that never show.
// Keep in step with utils/notificationEvents.ts (the worker cannot import).
const CART_NOTICE_TYPES = [
  "cart reservation renewed",
  "cart reservation removal warning",
  "cart price change warning",
  "cart buy now low stock",
  "cart buy now reminder",
  "product no longer available",
];
// A type we do not know yet opens the cart only when it starts with "cart ".
const isCartNoticeType = (type) =>
  typeof type === "string" &&
  (CART_NOTICE_TYPES.includes(type) || type.startsWith("cart "));
// `greeting` only checks the push token; `seller order …` updates a list.
const isSilentMarketType = (type) =>
  type === "greeting" || type.startsWith("seller order");

// Returns the grouping tag for a parsed `market` payload, or null for a type we
// do not know. An unknown type must stay untagged: sharing one tag would make
// two unrelated notifications delete each other.
function buildMarketTag(body) {
  const type = body?.type;
  if (typeof type !== "string") return null;
  const rule = MARKET_TAG_RULES.find((r) => r.match(type));
  if (!rule) return null;
  const scopeValue = rule.scope ? body[rule.scope] : null;
  return scopeValue ? `market-${rule.key}-${scopeValue}` : `market-${rule.key}`;
}

// Mute is stored per member: each row in `channel.channel_members` has its own
// `mute`, and only the row of the person this push is for counts. The worker
// cannot read the signed-in user (the profile cookie is HttpOnly), so it uses
// the receiver the push names, `message.receiver_user_id`. A push with no
// member list (a compact push) or no receiver counts as not muted.
function isChatMutedForReceiver(message) {
  const receiverId = message?.receiver_user_id;
  const members = message?.channel?.channel_members;
  if (receiverId == null || !Array.isArray(members)) return false;
  const receiver = members.find((m) => String(m.user_id) === String(receiverId));
  return Number(receiver?.mute) === 1;
}

// The service worker cannot load the app's translation files, so the reminder
// card carries its own words. Keep them in step with the "Reminder" and
// "Message" keys in public/translations/translations.<lang>.js.
const REMINDER_WORDS = {
  en: { title: "Reminder", message: "Message" },
  ar: { title: "تذكير", message: "رسالة" },
  tr: { title: "Hatırlatma", message: "Mesaj" },
  ku: { title: "بیریارهێنەوە", message: "پەیام" },
};

// A reminder I set on a chat message came due (`MessageReminderEvent`). The
// push is data-only, so nothing shows unless we show it. A visible tab shows
// its own in-app toast (utils/NotificationHandler.ts), so the system card is
// shown only when no tab of the app is visible.
async function showReminderNotification(payload, localePrefix) {
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  if (windows.some((client) => client.visibilityState === "visible")) return;

  const event = JSON.parse(payload.data.data || "{}");
  const reminder = event.payload || {};
  const language = (localePrefix.split("-")[1] || "en").toLowerCase();
  const words = REMINDER_WORDS[language] || REMINDER_WORDS.en;
  const title = reminder.sender_name
    ? `${words.title}: ${reminder.sender_name}`
    : words.title;
  await self.registration.showNotification(title, {
    body: reminder.message_content || words.message,
    tag: `reminder-${reminder.reminder_id || event.message_id}`,
    renotify: true,
    requireInteraction: true,
    data: { url: BASE_ORIGIN + (localePrefix || "") },
  });
}

messaging.onBackgroundMessage(async function (payload) {
  try {
    // Resolve the active locale once so every notification URL points at the
    // correct locale-scoped App Router route (e.g. /gb-en/settings/orders/1).
    const localePrefix = await getLocalePrefix();

    // Check if any tabs are open
    const sentToForeground = await sendToForeground(payload);

    if (payload.data?.type === "MessageReminderEvent") {
      await showReminderNotification(payload, localePrefix);
      return;
    }

    // If no tabs are open, proceed with background notifications

    if (payload.data.title === "market") {
      // Only one of the type branches below runs, so one tag covers them all.
      const marketTag = buildMarketTag(JSON.parse(payload.data.body));
      // Same tag => the new card replaces the old one instead of stacking.
      // `renotify` keeps the replacement visible, which order updates need.
      const showMarketNotification = (title, options) =>
        self.registration.showNotification(
          title,
          marketTag ? { ...options, tag: marketTag, renotify: true } : options,
        );
      if (JSON.parse(payload.data.body).type === "boutique created") {
        notificationOptions = {
          body: JSON.parse(payload?.data.body)?.description,
          icon: JSON.parse(payload?.data.body)?.boutique_icon?.file_path,
          image: JSON.parse(payload?.data.body)?.banner[0]?.file_path,
          data: {
            url: buildUrl(
              `filters/boutiques/${
                JSON.parse(payload?.data.body)?.boutique_slug
              }`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ?? "New Boutique",
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "category created") {
        notificationOptions = {
          body: JSON.parse(payload?.data.body)?.description,
          icon: JSON.parse(payload?.data.body)?.image,
          // image: JSON.parse(payload?.data.body)?.banner[0].file_path,
          data: {
            url: buildUrl(
              `filters/categories/${
                JSON.parse(payload?.data.body).category_slug
              }`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ?? "New Category",
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "product cart expiration") {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          data: {
            url: buildUrl(`?cart=true`, localePrefix),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            "product cart expiration",
          notificationOptions,
        );
      }
      // The cart notices (backend tickets z8n6b61kwh and z8n6b63441). A click
      // opens the cart, where the customer buys or removes the line. The old
      // cart ("saved items") is inside the cart panel, so a product that left
      // the cart ("product no longer available") opens the cart too.
      if (isCartNoticeType(JSON.parse(payload.data.body).type)) {
        const cartNotice = JSON.parse(payload.data.body);
        showMarketNotification(cartNotice.showed_type ?? cartNotice.description, {
          body: cartNotice.description,
          image: cartNotice.image,
          data: { url: buildUrl(`?cart=true`, localePrefix) },
        });
      }
      if (JSON.parse(payload.data.body).type === "product availability") {
        notificationOptions = {
          body: JSON.parse(payload.data.body).description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(
              `products/${JSON.parse(payload.data.body).product_slug}`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type,
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type?.includes("product hurry up")) {
        notificationOptions = {
          body: JSON.parse(payload.data.body).description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(`?cart=true`, localePrefix),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type,
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "product discount") {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(
              `products/${JSON.parse(payload.data.body).product_slug}`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "product comment") {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(
              `products/${JSON.parse(payload.data.body).product_slug}`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "product before stock out") {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(
              `products/${JSON.parse(payload.data.body).product_slug}`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      if (
        JSON.parse(payload.data.body).type === "product when change in price"
      ) {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          image: JSON.parse(payload.data.body).image,
          data: {
            url: buildUrl(
              `products/${JSON.parse(payload.data.body).product_slug}`,
              localePrefix,
            ),
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      if (JSON.parse(payload.data.body).type === "order placed") {
        // Open the order this card is about, like every other order card
        // (the in-page toast and the bell list do the same). Reuse a tab
        // already on that order. Without an order id, open the orders list
        // instead of a "settings/orders/undefined" page.
        const placedGroupId = JSON.parse(payload.data.body).order_group_id;
        const hasPlacedGroupId =
          placedGroupId !== undefined && placedGroupId !== null && placedGroupId !== "";
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          // image: JSON.parse(payload.data.body)?.image,
          data: hasPlacedGroupId
            ? {
                url: buildUrl(`settings/orders/${placedGroupId}`, localePrefix),
                refreshOrderTab: true,
                order_group_id: placedGroupId,
              }
            : { url: buildUrl(`settings/orders`, localePrefix) },
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      if (
        JSON.parse(payload.data.body).type?.startsWith("order status changed")
      ) {
        notificationOptions = {
          body: JSON.parse(payload.data.body)?.description,
          // image: JSON.parse(payload.data.body)?.image,
          data: {
            url: buildUrl(
              `settings/orders/${
                JSON.parse(payload.data.body).order_group_id
              }`,
              localePrefix,
            ),
            // Markers consumed by the notificationclick handler to reuse a tab
            // already open on this order's page and ask it to load the order
            // again, instead of opening a second tab.
            refreshOrderTab: true,
            order_group_id: JSON.parse(payload.data.body).order_group_id,
          }, // The URL which we are going to use later
        };
        showMarketNotification(
          JSON.parse(payload?.data.body)?.showed_type ??
            JSON.parse(payload.data.body).description,
          notificationOptions,
        );
      }
      // A wallet push: a credit, a debit, a new device, the RDB link, a failed
      // cash-out. A tap opens the wallet.
      const walletBody = JSON.parse(payload.data.body);
      if (
        typeof walletBody?.type === "string" &&
        walletBody.type.startsWith("wallet ")
      ) {
        showMarketNotification(
          walletBody.showed_type ?? walletBody.description ?? "Trydos",
          {
            body: walletBody.description,
            data: { url: buildUrl("settings/wallet", localePrefix) },
          },
        );
      }
      // A type we do not know yet: show its text, so a notice the backend
      // adds later is seen before the app is updated. Every type handled
      // above has a tag rule, so "no tag rule" means "unknown". A "cart …"
      // type is handled above; any other one opens the home page. A
      // "wallet …" type is handled above too, even one with no tag rule.
      const unknownNotice = JSON.parse(payload.data.body);
      if (
        typeof unknownNotice?.type === "string" &&
        unknownNotice.description &&
        !isCartNoticeType(unknownNotice.type) &&
        !isSilentMarketType(unknownNotice.type) &&
        !unknownNotice.type.startsWith("wallet ") &&
        buildMarketTag(unknownNotice) === null
      ) {
        self.registration.showNotification(
          unknownNotice.showed_type ?? unknownNotice.description,
          {
            body: unknownNotice.description,
            image: unknownNotice.image,
            data: { url: buildUrl("", localePrefix) },
          },
        );
      }
    } else if (
      payload.data.type === "VoiceCallEvent" ||
      payload.data.type === "VideoCallEvent"
    ) {
      // Parse the nested JSON
      const parsed = JSON.parse(payload.data.data);
      const callInfo = parsed.payload.payload;
      const user = parsed.user;
      const photo = user.photo_path;
      const notificationTitle = `${user.name} is calling you… ${
        callInfo.type === "video" ? "🎥" : "📞"
      }`;
      const notificationOptions = {
        body: `Incoming ${
          callInfo.type === "audio" ? "voice" : "video"
        } call from ${user.name}`,
        image: GetImageUrl(photo) || "/profile.png",
        requireInteraction: true,
        vibrate: [200, 100, 200],
        actions: [
          { action: "reply", title: "Reply" },
          { action: "reject", title: "Reject" },
        ],
        // The tag is the same for every call between the same two people, and
        // the card of the last call stays in the panel. `renotify` makes the
        // new card pop up and ring; without it the browser replaces the old
        // card in silence. `renotify` needs a tag, so it stays in this branch.
        ...(callInfo.channelId
          ? { tag: `call-${callInfo.channelId}`, renotify: true }
          : {}),
        data: {
          call_id: callInfo.channelId,
          receiverId: callInfo.user_id,
          callType: callInfo.type === "audio" ? "voice" : "video",
          url: BASE_ORIGIN,
        },
      };
      self.registration.showNotification(
        notificationTitle,
        notificationOptions,
      );
    } else if (
      payload.data.type === "message" &&
      JSON.parse(payload.data.data)?.compact
    ) {
      // A long message arrives "compact": ids only, no text, no sender object
      // and no message type (the push has a size limit). Show who sent it and
      // group it with its chat; the text is loaded when the chat opens.
      const compact = JSON.parse(payload.data.data);
      const chatId = compact.channel_id || compact.message?.channel_id;
      self.registration.showNotification(compact.contact_name || "New message", {
        body: "New message",
        ...(chatId ? { tag: `chat-${chatId}`, renotify: true } : {}),
        data: {
          url: BASE_ORIGIN,
        },
      });
    } else if (payload.data.type === "message") {
      if (isChatMutedForReceiver(JSON.parse(payload.data.data)?.message)) {
        return;
      }
      let notificationTitle = JSON.parse(payload.data.data).message.sender_user
        .name;
      let notificationOptions = {};
      // Derive a stable tag per chat/conversation so that notifications
      // for the same chat are updated instead of stacking as separate cards.
      let messageTag = null;
      try {
        const parsed = JSON.parse(payload.data.data);
        const message = parsed?.message || {};
        const senderUser = message.sender_user || {};
        const chatId =
          parsed.chat_id ||
          message.chat_id ||
          message.chat?.id ||
          message.channelId ||
          message.channel_id ||
          message.channel.id;
        const senderId = senderUser.id || message.sender_user_id;
        if (chatId) {
          messageTag = `chat-${chatId}`;
        } else if (senderId) {
          messageTag = `chat-from-${senderId}`;
        }
      } catch (e) {
        // If parsing fails, we simply skip tagging and fall back to
        // the original behavior (no grouping).
      }
      if (JSON.parse(payload.data.data)?.is_private) {
        const privateData = JSON.parse(payload.data.data);
        const orderGroupId = privateData?.order_group_id;
        const orderId = privateData?.parent_order_id ?? privateData?.order_id;
        const chatId = privateData?.order_id;
        notificationTitle = "Delivery Worker";
        notificationOptions = {
          body: "there is new message from Delivery Worker",
          data: {
            url: buildUrl(
              `settings/orders/${orderGroupId}?order_id=${orderId}&chat_id=${chatId}`,
              localePrefix,
            ),
            // Markers consumed by the notificationclick handler to reuse an
            // already-open tab on this order's page instead of opening a new one.
            reuseTab: true,
            order_group_id: orderGroupId,
            order_id: orderId,
            chat_id: chatId,
          },
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "VoiceMessage"
      ) {
        notificationOptions = {
          body: "Audio",
          icon: JSON.parse(payload.data.data).message?.icon,
          image: JSON.parse(payload.data.data).message?.image,
          data: {
            url: BASE_ORIGIN,
          },
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "VideoMessage"
      ) {
        notificationOptions = {
          body: "Video",
          icon: JSON.parse(payload.data.data).message.icon,
          image: JSON.parse(payload.data.data).message.image,
          data: {
            url: BASE_ORIGIN,
          },
        };
      } else if (payload.data.type === "vcard") {
        notificationOptions = {
          body: "vcard",
          icon: payload.data.icon,
          image: payload.data.image,
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "ImageMessage"
      ) {
        notificationOptions = {
          body: "Image",
          icon: JSON.parse(payload.data.data).message.icon,
          image: JSON.parse(payload.data.data).message.image,
          data: {
            url: BASE_ORIGIN,
          },
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "FileMessage"
      ) {
        notificationOptions = {
          body: "File",
          icon: JSON.parse(payload.data.data).message.icon,
          image: JSON.parse(payload.data.data).message.image,
          data: {
            url: BASE_ORIGIN,
          },
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "TextMessage"
      ) {
        notificationOptions = {
          body: JSON.parse(payload.data.data).message.message_content.content,
          icon: JSON.parse(payload.data.data).message.icon,
          image: JSON.parse(payload.data.data).message.image,
        };
      } else if (
        JSON.parse(payload.data.data).message.message_type.name ===
        "ShareProduct"
      ) {
        notificationOptions = {
          body: "Shared Product",
          icon: JSON.parse(payload.data.data).message?.icon,
          image: JSON.parse(payload.data.data).message.message_content.content
            .product_image_url,
          data: {
            url: BASE_ORIGIN,
          },
        };
      } else {
        notificationOptions = {
          body: "Missed Call",
          icon: JSON.parse(payload?.data.message)?.icon,
          image: JSON.parse(payload?.data.message)?.image,
          data: {
            url: BASE_ORIGIN,
          },
        };
      }
      if (notificationOptions.body) {
        if (messageTag) {
          const existingNotifications =
            await self.registration.getNotifications({ tag: messageTag });
          if (existingNotifications.length > 0) {
            const existingBody = existingNotifications[0].body || "";
            const countMatch = existingBody.match(/^(\d+) new messages?$/);
            const currentCount = countMatch ? parseInt(countMatch[1], 10) : 1;
            const newCount = currentCount + 1;
            self.registration.showNotification(notificationTitle, {
              ...notificationOptions,
              body: `${newCount} new messages`,
              tag: messageTag,
              renotify: true,
            });
          } else {
            self.registration.showNotification(notificationTitle, {
              ...notificationOptions,
              tag: messageTag,
              renotify: true,
            });
          }
        } else {
          self.registration.showNotification(
            notificationTitle,
            notificationOptions,
          );
        }
      }
    }
  } catch (error) {
    console.error(error);
  }
});

// Reuse an already-open tab that is on this order's detail page, focus it and
// post it `message` — OPEN_DELIVERY_CHAT for a delivery-worker chat (open the
// chat in place, no reload), REFRESH_ORDER_DETAILS for an order-status card
// (load the order again). Falls back to opening a new tab when no matching tab
// exists, or when the tab cannot be focused or messaged.
async function focusOrOpenOrderTab(notificationData, targetUrl, message) {
  const baseUrl = self.location.origin;
  const groupId = notificationData.order_group_id;
  try {
    const windowClients = await clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    // matchAll returns window clients most-recently-focused first, so the first
    // match is the tab the user used most recently.
    const match = windowClients.find((client) => {
      if (!client.url.startsWith(baseUrl) || groupId == null) return false;
      try {
        const path = new URL(client.url).pathname;
        return path.endsWith(`/settings/orders/${groupId}`);
      } catch (e) {
        return false;
      }
    });
    if (match) {
      if ("focus" in match) {
        await match.focus();
      }
      match.postMessage(message);
      return;
    }
  } catch (e) {
    // Fall through to opening a new tab.
  }
  if (clients.openWindow) {
    await clients.openWindow(targetUrl);
  }
}

// Notification click handler - works for background notifications only
self.addEventListener("notificationclick", function (event) {
  const baseUrl = self.location.origin;
  const notificationData = event.notification.data || {};
  const targetUrl = notificationData.url || baseUrl;
  event.notification.close();
  // Only open the link by default if this is NOT a call notification
  if (!notificationData.callType) {
    if (notificationData.reuseTab) {
      // Delivery-worker chat: reuse an open order tab, else open a new one.
      event.waitUntil(
        focusOrOpenOrderTab(notificationData, targetUrl, {
          type: "OPEN_DELIVERY_CHAT",
          order_group_id: notificationData.order_group_id,
          order_id: notificationData.order_id,
          chat_id: notificationData.chat_id,
        }),
      );
    } else if (notificationData.refreshOrderTab) {
      // Order status changed: reuse the open order tab and load it again,
      // else open a new one.
      event.waitUntil(
        focusOrOpenOrderTab(notificationData, targetUrl, {
          type: "REFRESH_ORDER_DETAILS",
          order_group_id: notificationData.order_group_id,
        }),
      );
    } else {
      // Keep the worker alive until the new tab has been requested.
      event.waitUntil(clients.openWindow(targetUrl)); // Android needs explicit close.
    }
  }
  switch (event.action) {
    case "open_url":
      clients.openWindow(targetUrl); // Which we got from above
      break;
    case "any_other_action":
      event.waitUntil(
        clients.matchAll({ type: "window" }).then((windowClients) => {
          // Check if there is already a window/tab open with the target URL
          for (var i = 0; i < windowClients.length; i++) {
            var client = windowClients[i];
            // If so, just focus it.
            if (client.url.indexOf(baseUrl) !== -1 && "focus" in client) {
              return client.focus();
            }
          }
          // If not, then open the target URL in a new window/tab.
          if (clients.openWindow) {
            return clients.openWindow(baseUrl);
          }
        }),
      ); // Default URL (if any)
      break;
    case "reply":
      // Try to focus an existing tab with the URL, or open a new one if not found
      event.waitUntil(
        clients
          .matchAll({ type: "window", includeUncontrolled: true })
          .then((windowClients) => {
            for (let i = 0; i < windowClients.length; i++) {
              const client = windowClients[i];
              // Use startsWith to match the base URL and query params
              if (client.url === targetUrl && "focus" in client) {
                return client.focus();
              }
            }
            // If not found, open a new window
            if (clients.openWindow) {
              return clients.openWindow(targetUrl);
            }
          }),
      );
      event.notification.close();
      break;
    case "reject":
      // Only close the notification, do not open any window
      event.notification.close();
      break;
  }
});
