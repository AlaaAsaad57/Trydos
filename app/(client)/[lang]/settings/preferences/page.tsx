import { lang as langParam } from "next/root-params";
import { translateFunction } from "utils/server";
import { buildAlternates } from "serverRequests/meta/buildAlternates";

// The screen mount (components/DemoApp1/AppScreens) draws the Settings screen (S4-2) on this
// path (Stage 4 of UI-MIGRATION-PLAN.md), so the page itself renders nothing.
//
// The Settings screen is open to a guest too (item 3.4 of
// UI-MIGRATION-MISSING-FEATURES.md, the owner, 2026-12-24): a guest must be
// able to change the country and the language. So there is no login gate
// here, unlike the profile screens (S4-4).
//
// Instant validation is off, as on the other screen pages: the shared [lang]
// layout above this folder cannot be validated yet.
export const instant = false;

export async function generateMetadata() {
  const lang = await langParam();
  const [, language] = lang?.split("-");
  return {
    title: translateFunction("Settings - TryDos", language),
    description: translateFunction(
      "Manage your account settings and preferences.",
      language,
    ),
    alternates: buildAlternates(lang, "/settings/preferences"),
  };
}

export default function Page() {
  return null;
}
