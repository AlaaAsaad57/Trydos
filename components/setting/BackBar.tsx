"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAppStore } from "store";
import { translateFunction } from "utils/functions";
import { openPage } from "components/ModalRoute/pageSlide";
import { settingsHomePath } from "utils/changeLocale";

const BackBar = ({
  local,
  name = null,
  options = null,
  isRtl,
  DataCy = "Back-Button-Icon",
  Icon = null,
  validateFunction = null,
  Save = null,
  preivous_page = null,
  onBackIntercept = null,
}: any) => {
  const language = local?.includes("-") ? local.split("-")[1] : (local || "");
  const { lastPathname } = useAppStore();
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setLoading(false);
    document.querySelectorAll(".setting-screen").forEach((el) => {
      el.classList.remove("loading-page-class");
    });
    return () => {
      document.querySelectorAll(".setting-screen").forEach((el) => {
        el.classList.remove("loading-page-class");
      });
    };
  }, [pathname]);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setLoading(false);
      document.querySelectorAll(".setting-screen").forEach((el) => {
        el.classList.remove("loading-page-class");
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [loading]);

  const handleBack = () => {
    if (loading) return;
    // Let the parent handle the back action first (e.g. collapse an
    // expanded area). If it returns true, skip the default navigation.
    if (onBackIntercept && onBackIntercept()) return;
    let element = document.querySelector(".setting-screen");
    if (element) {
      element.classList.add("loading-page-class");
    }
    if (lastPathname) router.back();
    setLoading(true);
    if (preivous_page) {
      // The profile tab needs an account. A guest who goes "back" to it would
      // land on the login, so a guest goes to the Settings screen (item 3.4).
      const target =
        preivous_page === `/${local}/settings` ? settingsHomePath(local) : preivous_page;
      openPage(target, () => router.push(target));
      return;
    }
    if (pathname === `/${local}/settings` || !lastPathname) {
      openPage(`/${local}`, () => router.push(`/${local}`));
    }
  };
  return (
    <div
      style={{
        direction: isRtl ? "rtl" : "ltr",
      }}
      className="flex flex-row w-full min-h-[50px] h-[50px] items-center px-[12px] justify-between"
    >
      <span
        className="cursor-pointer"
        style={{
          transform: isRtl ? "rotate(180deg)" : "rotate(0)",
        }}
        onClick={() => handleBack()}
        data-pw={(DataCy && `${DataCy}-back-button`) || "back-button"}
      >
        <img src="/icons/backIcon.svg" />
      </span>
      {name && (
        <div className="flex flex-row gap-[4px] items-center">
          {Icon && <img src={Icon} className="w-auto h-auto" />}
          <span className={` text-[#1D1D1D] text-[14px] medium`}>{name}</span>
        </div>
      )}
      <span
        className={"cursor-pointer medium text-[#402CDD] text-[14px] flex flex-row items-center"}
        data-pw={DataCy || "save-button"}
        onClick={() => {
          if (validateFunction && !validateFunction()) return;
          if (Save) Save();
        }}
      >
        {Save ? translateFunction("Save", language) : <></>}

        {options && (
          <img
            className=""
            src="/icons/OptionsIcon.svg"
            data-pw="screen-options-button"
            onClick={() => {
              options();
            }}
          />
        )}
      </span>
    </div>
  );
};
export default BackBar;
