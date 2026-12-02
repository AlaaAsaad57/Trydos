import { lang as langParam } from "next/root-params";
import NextLink from "components/global/NextLink";
import BackBar from "components/setting/BackBar";
import SettingsAccount from "components/setting/SettingsAccount";
import SettingsAccountSkeleton from "components/skeleton/loaders/SettingsAccountSkeleton";
import { Suspense } from "react";
import { translateFunction } from "utils/server";
import { getLocalizedCountryName } from "utils/countryData";
import { buildAlternates } from "serverRequests/meta/buildAlternates";
import RouterRefresh from "components/global/RouterRefresh";


// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;


export async function generateMetadata() {
  const lang = await langParam();
  const [country, language] = lang?.split("-");
  const metadata = {
    title: translateFunction("Settings - TryDos", language),
    description: translateFunction(
      "Manage your account settings and preferences.",
      language,
    ),
    alternates: buildAlternates(lang, "/settings"),
  };
  return metadata;
}

async function page() {
  // Server component to render JSON-LD structured data
  const lang = await langParam();
  let [country, language] = lang?.split("-");
  const isRtl = language === "ar" || language === "ku";
  // Nothing here reads the request. The one part that does — the profile card,
  // the seller row and the orders / wallet pair, which read the User-Data
  // cookie — is <SettingsAccount>, behind its own <Suspense>. So the rest of
  // this page is static: it is prefetched (with its code) while the side menu
  // is open, and a tap on "Settings" commits at once instead of waiting for
  // the server.
  const options = [
    {
      name: "Settings",
      Icon: `/icons/SettingsIcon.svg`,
      href: `/${lang}/settings/prefferences`,
    },
    {
      name: "My Checklist",
      Icon: `/icons/Heart.svg`,
      href: `/${lang}/settings/checklist`,
    },
    {
      name: "Terms & Conditions",
      Icon: `/icons/TermsIcon.svg`,
      href: `/${lang}/privacy-policy#terms-of-service`,
      target: "_blank",
    },
    {
      // A3-4 / A3-8: the privacy page exists; Product replaces its text later.
      name: "Legal Information",
      Icon: `/icons/LegalInfoIcon.svg`,
      href: `/${lang}/privacy-policy#privacy-policy`,
      target: "_blank",
    },
    {
      name: "Contact Us",
      Icon: `/icons/ContactInfoIcon.svg`,
      href: `/${lang}/contact`,
      target: "_blank",
    },
    {
      // A3-8: the about page exists; Product replaces its text later.
      name: "About Us",
      Icon: `/icons/AboutIcon.svg`,
      href: `/${lang}/about`,
    },
    // {
    //   name: "Compare",
    //   Icon: `/icons/FilterInfoIcon.svg`,
    //   href: `/${lang}/compare`,
    // },
    {
      name: "Share App",
      Icon: `/icons/ShareAppIcon.svg`,
      href: `#`,
    },
  ];

  let countryData = {
    name: getLocalizedCountryName(country, language),
    iso: country,
  };

  const getLanguage = () => {
    // @ts-ignore
    let iso = language;
    if (iso === "en") return "English";
    if (iso === "ar") return "العربية";
    if (iso === "tr") return "Turkish";
    if (iso === "ku") return "کوردی";
  };
  return (
    <div
      className="flex-col w-full pt-[20px] px-[12px] flex setting-screen"
      key="main-setting-page"
    >
      <BackBar
        isRtl={isRtl}
        local={lang}
        preivous_page={`/${lang}`}
      />
      <RouterRefresh />
      <Suspense fallback={<SettingsAccountSkeleton isRtl={isRtl} />}>
        <SettingsAccount
          lang={lang}
          country={country}
          language={language}
          isRtl={isRtl}
        />
      </Suspense>
      <div className="flex-col mt-[8px] flex w-full">
        {options.map((option) => (
          <SettingOption
            isRtl={isRtl}
            key={option.name}
            language={language}
            {...option}
          />
        ))}
      </div>
      <div
        className={`${
          isRtl ? "flex-row-reverse" : "flex-row"
        } mt-[12px] gap-[12px] flex w-full`}
      >
        <NextLink
          isFromSetting={true}
          href={`/${lang}/settings/countries`}
          data-pw="country-button"
          className={`${
            isRtl ? "flex-row-reverse" : "flex-row"
          } w-1/2 h-[53px] bg-[#F8F8F8] gap-[12px] rounded-[15px] px-[12px] items-center cursor-pointer`}
        >
          <span className="w-[30px] h-[20px]">
            <img
              src={`/icons/flag/${country}.svg`}
              alt={"country"}
              width={25}
              height={16}
            />
          </span>

          <span className="text-[#1D1D1D] text-[14px] regular ml-[12px]">
            {countryData.name}
          </span>
        </NextLink>
        <NextLink
          isFromSetting={true}
          href={`/${lang}/settings/languages`}
          className={`${
            isRtl ? "flex-row-reverse" : "flex-row"
          } w-1/2 h-[53px] bg-[#F8F8F8] rounded-[15px] px-[12px] items-center cursor-pointer gap-[12px]`}
          data-pw="language-button"
        >
          <img
            src={`/icons/LanguageIcon.svg`}
            alt={"country"}
            width={25}
            height={16}
          />
          <span className="text-[#1D1D1D] text-[14px] regular">
            {getLanguage()}
          </span>
        </NextLink>
      </div>
    </div>
  );
}

export default page;

const SettingOption = ({ name, Icon, href, isRtl, language, target }: any) => {
  return (
    <NextLink
      isFromSetting={true}
      href={href}
      target={target}
      className={`w-full flex-row cursor-pointer mt-[4px] h-[53px] rounded-[15px] bg-[#f8f8f8] px-[12px] items-center ${
        isRtl ? "flex-row-reverse" : " "
      }`}
    >
      <img src={Icon} className="w-[25px] h-[25px]" />
      <span
        className={`text-[14px] regular text-[#1d1d1d] ml-[12px] ${
          isRtl ? "pr-2" : " "
        }`}
      >
        {translateFunction(name, language)}
      </span>
    </NextLink>
  );
};
