// The chat backend has two addresses.
//
// - NEXT_PUBLIC_CHAT_BACKEND_URL is the public address. The browser calls it
//   directly (the call screens in components/global/WebViewActions.tsx), so it
//   is built into the bundle and must stay a public https address.
// - CHAT_BACKEND_URL is optional and server-only. When the chat service runs on
//   the same machine as the storefront, it holds the internal address (for
//   example http://10.70.10.30:3005). Server code then skips the round trip out
//   to the public domain and back.
//
// Server code reads the chat address only through this file. When
// CHAT_BACKEND_URL is not set, the server uses the public address, as before.

export function getChatServerBaseUrl(): string {
  return (
    process.env.CHAT_BACKEND_URL ||
    process.env.NEXT_PUBLIC_CHAT_BACKEND_URL ||
    ""
  );
}

// The chat service answers every plain-http request with a 301 to https. On an
// internal http address there is no https, so the redirect fails. This header
// tells the service that the original request was already https, which is
// true: the shopper reached the storefront over https. It is sent only for an
// http address, so calls to the public https address do not change.
export function getChatServerHeaders(): Record<string, string> {
  return getChatServerBaseUrl().startsWith("http://")
    ? { "X-Forwarded-Proto": "https" }
    : {};
}
