"use client";
import InfoTooltip from "components/global/InfoTooltip";
import { translateFunction } from "utils/functions";
import { useState } from "react";
import Image from "next/image";
import AuthNavSection from "./AuthNavSection";
import { useParams } from "next/navigation";
import Menu from "./Menu";
import { useAppStore } from "store";
import { UserData } from "utils/cookies/cookie-manager";
import { useUserData } from "hooks/useUserData";

function UserNavTopSection({
  initialUserData,
}: {
  initialUserData: {
    userData: UserData | null;
    userChat: UserData | null;
    userStories: UserData | null;
    userWallet: {
      firstName: string;
      lastName: string;
      phone: string;
    } | null;
  };
}) {
  // State to track if component is mounted (client-side)

  const { userData, userChat, userStories } = useUserData({ initialUserData });
  // Handle mounting and cookie access
  const UserActiveIcon = () => {
    if (getUserType() === "NEW_USER") {
      return (
        <div
          data-pw="login-icon"
          className="nav-question-item"
          onClick={() => {
            openLogin(true);
          }}
        >
          <img src="/icons/login.svg" width={15} height={15} alt="login" />
          <span
            className={`regular`}
            style={{
              display: "flex",
              color: "#707070",
              fontSize: "14px",
              marginLeft: "5px",
              cursor: "pointer",
              left: "-8px",
            }}
          >
            {translate("Login", language)}
          </span>
        </div>
      );
    } else if (getUserType() === "Verified User") {
      if (userData?.phone)
        return (
          <div
            data-pw="login-icon"
            className="nav-question-item"
            onClick={() => {
              setShouldAuthinticated(true);
            }}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16.413"
              height="16.412"
              viewBox="0 0 16.413 16.412"
            >
              <g
                id="Group_3290"
                data-name="Group 3290"
                transform="translate(-37.223 -62.334)"
              >
                <g
                  id="Group_3166"
                  data-name="Group 3166"
                  transform="translate(42.657 68.141)"
                >
                  <g
                    id="Group_3165"
                    data-name="Group 3165"
                    transform="translate(0 0)"
                  >
                    <path
                      id="Path_15412"
                      data-name="Path 15412"
                      d="M34.744,30.414a.684.684,0,0,0-.968,0l-2.939,2.939-1.228-1.228a.685.685,0,1,0-.968.968l1.71,1.712a.684.684,0,0,0,.968,0l3.425-3.423a.684.684,0,0,0,0-.968Z"
                      transform="translate(-28.418 -30.213)"
                      fill="#707070"
                      stroke="#3c3c3c"
                      strokeWidth="0.111"
                    />
                  </g>
                </g>
                <path
                  id="Path_15413"
                  data-name="Path 15413"
                  d="M15.332,7.332A.667.667,0,0,0,14.665,8a6.668,6.668,0,1,1-1.936-4.7.667.667,0,1,0,.945-.94A8,8,0,1,0,16,8a.667.667,0,0,0-.667-.667Z"
                  transform="translate(37.438 62.538)"
                  fill={"none"}
                  stroke="#707070"
                  strokeWidth="0.4"
                />
              </g>
            </svg>
            <span
              className={`regular`}
              style={{
                display: "flex",
                color: "#707070",
                fontSize: "14px",
                marginLeft: "5px",
                cursor: "pointer",
                left: "-8px",
              }}
            >
              {translate("Verify", language)}
            </span>
          </div>
        );
    } else {
      return <></>;
    }
  };

  // Per-field selectors: mounted in the navbar on every page.
  const enableCart = useAppStore((s) => s.enableCart);
  const disableAddToCartOption = useAppStore((s) => s.disableAddToCartOption);
  const language = useAppStore((s) => s.language);
  const localCart = useAppStore((s) => s.localCart);
  const loginOpen = useAppStore((s) => s.loginOpen);
  const openLogin = useAppStore((s) => s.setLoginOpen);
  const setShouldAuthinticated = useAppStore((s) => s.setShouldAuthinticated);
  let { lang } = useParams();
  // @ts-ignore
  let languageVariable = lang.split("-")[1];

  const isRtl=languageVariable==="ar"||languageVariable==="ku";
  const translate = (key, lang?) => {
    return translateFunction(key, languageVariable);
  };

  const [menuOpen, setMenuOpen] = useState(false);

  const enableCartAction = (s) => {
    disableAddToCartOption();
    enableCart(s);
  };

  // Guest  = no id, or phone is explicitly "0" (anonymous account)
  // authed  = phone verified + chat account exists
  // Verified User = logged in but still needs to complete phone verification
  const getUserType = () => {
    if (!userData?.id || userData.phone === "0") return "NEW_USER";
    if (userStories?.id && userChat?.id) return "authed-user";
    return "Verified User";
  };
  return (
    <div
      className={`user-nav-container`}
      data-pw="Nav_CartIcon_LogIn"
    >
      <div
        className="nav-question-item cart-icon-selector cursor-pointer relative"
        data-pw="cart_icon_button"
        style={{ marginRight: "30px", marginLeft: "0px" }}
        onClick={() => enableCartAction(true)}
      >
        {localCart?.length > 0 && (
          <div
            data-pw="cart-item-counts"
            className="bg-green-500 top-[-4px] left-[13px] text-[10px] font-bold text-white rounded-full   absolute px-[5px] justify-center flex items-center "
          >
            {localCart.length}
          </div>
        )}
        <img src="/icons/CartIcon.svg" data-pw="cartIcon_mainPage" />
      </div>

      {(!userData || getUserType() === "NEW_USER") && (
        <>
          <div className={`welcome-user ${language + "-medium"}`}>
            <span className={`${language + "-medium"}`}>
              {" "}
              {translate("Hello", language)}{" "}
            </span>
            <span className={`${language + "-medium"}`}>,</span>{" "}
            <span className={`${language + "-light"}`}>
              {translate("Welcome", language)}
            </span>
          </div>
          <div className="nav-question-item">
            <InfoTooltip
              message={translate("We ask for your details to personalize your experience and secure your orders", language)}
              isRtl={isRtl}
            >
              <img
                src="/icons/questionIcon.svg"
                width={15}
                height={15}
                alt="info icon"
              />
            </InfoTooltip>
            {/* The span is the hover label: globals.css hides
                `.nav-question-item span` until hover. */}
            <span
              className={`${language + "-light"}`}
              style={{
                display: "flex",
                color: "rgba(248, 85, 85, 1)",
                fontSize: "14px",
                marginLeft: "5px",
                cursor: "pointer",
              }}
            >
              <a
                href={`/${lang || languageVariable}/privacy-policy#why-we-know-you`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "inherit" }}
              >
                {translate(
                  `${loginOpen ? "Can We Know You ?" : "Why We Know You ?"}`,
                  language,
                )}
              </a>
            </span>
          </div>
        </>
      )}
      {<UserActiveIcon />}
      <div
        className="flex flex-row"
        style={{ marginLeft: "10px", cursor: "pointer" }}
      >
        {getUserType() !== "NEW_USER" ? (
          <AuthNavSection
            userData={userData}
            onClick={() => setMenuOpen(!menuOpen)}
          />
        ) : (
          <div className="nav-question-item">
            <Image
              src="/icons/userIcon.svg"
              quality={90}
              width={30}
              data-pw="avatar-options"
              className="avatar-user-image object-cover object-center"
              onClick={() => setMenuOpen(!menuOpen)}
              height={30}
              alt="user-icon"
            />
          </div>
        )}
      </div>
      {menuOpen && <Menu isRtl={isRtl} user={userData} setMenuOpen={setMenuOpen} />}
    </div>
  );
}

export default UserNavTopSection;
