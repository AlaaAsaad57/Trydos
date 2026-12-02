import OrdersLinkCard from "components/setting/orders";
import Profile from "components/setting/profile";
import WalletLinkCard from "components/setting/WalletLinkCard";
import GoToSellerDashBoard from "components/settings/GoToSellerDashBoard";
import { COOKIE_NAMES, UserData } from "utils/cookies/cookie-manager";
import { getCookieServer } from "utils/cookies/server-cookie-manager";

/**
 * The part of the settings page that depends on who is signed in: the profile
 * card, the seller row and the orders / wallet pair.
 *
 * It is the only part that reads the `User-Data` cookie, and it sits behind a
 * <Suspense> in the page. That keeps the rest of the page static: the menu,
 * the country and language links and their code can be prefetched while the
 * side menu is open, and a tap on "Settings" commits at once instead of waiting
 * for the server. Until 2026-12-02 the page read the cookie at its top, which
 * made the whole route dynamic and left nothing to prefetch.
 */
export default async function SettingsAccount({
  lang,
  country,
  language,
  isRtl,
}: {
  lang: string;
  country: string;
  language: string;
  isRtl: boolean;
}) {
  // The orders count is fetched client-side by <OrdersLinkCard>, so this block
  // only needs the cached profile cookie.
  const SafeUserProfileRaw = await getCookieServer<UserData>(
    COOKIE_NAMES.USER_DATA,
  );
  const SafeUserProfile = SafeUserProfileRaw || {
    name: "",
    phone: "",
    is_phone_verified: 0,
  };

  return (
    <>
      {/* @ts-ignore */}
      <Profile
        local={lang}
        isRtl={isRtl}
        language={language}
        SafeUserProfile={SafeUserProfile}
      />
      <GoToSellerDashBoard
        language={language}
        isAuthed={(SafeUserProfile?.phone?.length ?? 0) > 3}
      />

      <div
        className={`flex w-full ${
          isRtl ? "flex-row-reverse" : "flex-row"
        }  mt-[18px] gap-[12px]`}
      >
        {/* @ts-ignore */}
        <OrdersLinkCard
          isRtl={isRtl}
          language={language}
          local={lang}
          user={SafeUserProfile}
        />

        {/* @ts-ignore */}
        <WalletLinkCard country={country} isRtl={isRtl} language={language} />
      </div>
    </>
  );
}
