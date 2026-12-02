import { lang as langParam } from "next/root-params";
import WalletPage from "components/DemoApp1/WalletPage";
import { HIDE_SITE_CHROME } from "components/DemoApp1/demo1Layout";
import {
  DEMO_KEYS,
  KEEP_CASE,
  type DemoDictionary,
} from "components/DemoApp/demoKeys";
import { translateFunction } from "utils/server";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * The wallet: the new-design wallet screen with the shopper's wallet from the
 * core backend (components/DemoApp1/WalletPage.tsx). The words are looked up
 * here, on the server, as the /demo layout does it.
 */
export default async function Wallet() {
  const language = (await langParam()).split("-")[1] || "en";
  const dictionary: DemoDictionary = Object.fromEntries(
    DEMO_KEYS.map((key) => [
      key,
      // English keeps the file's own case for these lines (see KEEP_CASE).
      language === "en" && KEEP_CASE.has(key)
        ? key
        : translateFunction(key, language),
    ]),
  );

  return (
    <>
      <style>{HIDE_SITE_CHROME}</style>
      <WalletPage dictionary={dictionary} />
    </>
  );
}
