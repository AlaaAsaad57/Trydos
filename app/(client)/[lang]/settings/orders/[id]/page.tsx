import { signedInScreenPage } from "serverRequests/settings/screenPage";

// The screen mount (components/DemoApp1/AppScreens) draws one order's details
// on this path: an id row of appScreenPaths.ts (Stage 7e part 3 of
// UI-MIGRATION-PLAN.md). The page renders nothing; it only sends a guest to
// the login first (S4-4), with the order, its start pack (`order_id`) and its
// chat (`chat_id`) as the way back (A-20). A push, a toast and the bell open
// this address with those two keys.

// TODO: Cache Components adoption. The page reads the profile cookie.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order_id?: string | string[]; chat_id?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const keep = new URLSearchParams();
  for (const key of ["order_id", "chat_id"] as const) {
    const value = query[key];
    const one = Array.isArray(value) ? value[0] : value;
    if (one) keep.set(key, one);
  }
  const back = keep.toString();
  return signedInScreenPage(
    `settings/orders/${encodeURIComponent(id)}${back ? `?${back}` : ""}`,
  );
}
