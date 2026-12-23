"use client";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { translateFunction } from "utils/functions";
import Spinner from "components/global/Spinner";
import { useAppStore } from "store";
import HortiznalScrollBar from "components/global/HortiznalScrollBar";
import { useProductAlerts } from "./useProductAlerts";
import { useProductMarks } from "./useProductMarks";

function MoreOptionsSection({ product }) {
  const language = useAppStore((s) => s.language);
  const { lang } = useParams() as { lang: string };
  const translate = (key, _language?) => translateFunction(key, lang.split("-")[1]);
  const { types, loading, isOn, toggle, load } = useProductAlerts(product);
  const { inWishlist: isInWishlist, wishlistLoading, toggleWishlist, inCompare, toggleCompare } =
    useProductMarks(product, lang);
  const isRtl = language === "ar" || language === "ku";
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="extended-section" data-pw="ExtendThreePointsSection">
      <div className="extended-bar-top share-bar-top">
        <span className="flex">
          {translate("More Options", language)}

          {loading && (
            <span className="ml-1">
              <Spinner />
            </span>
          )}
        </span>
      </div>
      <div
        className="content-extended"
        style={{
          direction: isRtl ? "rtl" : "ltr",
        }}
      >
        <div className="Notify-button-container px-[20px]">
          <div className="notify-row">
            <svg
              id="_25x25_Back"
              data-name="25x25 Back"
              xmlns="http://www.w3.org/2000/svg"
              xmlnsXlink="http://www.w3.org/1999/xlink"
              width="25"
              height="25"
              viewBox="0 0 25 25"
            >
              <g
                id="Mask_Group_361"
                data-name="Mask Group 361"
                clipPath="url(#clipPath)"
              >
                <g id="ringing">
                  <g id="Group_11156" data-name="Group 11156">
                    <path
                      id="Path_21464"
                      data-name="Path 21464"
                      d="M23.438,10.938a.521.521,0,0,1-.521-.521,11.381,11.381,0,0,0-3.356-8.1.521.521,0,1,1,.736-.736,12.414,12.414,0,0,1,3.661,8.839A.521.521,0,0,1,23.438,10.938Z"
                      fill="#8d8d8d"
                    />
                  </g>
                  <g id="Group_11157" data-name="Group 11157">
                    <path
                      id="Path_21465"
                      data-name="Path 21465"
                      d="M1.563,10.938a.521.521,0,0,1-.521-.521A12.414,12.414,0,0,1,4.7,1.578a.521.521,0,1,1,.736.736,11.381,11.381,0,0,0-3.356,8.1.521.521,0,0,1-.521.521Z"
                      fill="#8d8d8d"
                    />
                  </g>
                  <g id="Group_11158" data-name="Group 11158">
                    <path
                      id="Path_21466"
                      data-name="Path 21466"
                      d="M14.062,4.354a.521.521,0,0,1-.521-.521V2.083a1.042,1.042,0,1,0-2.083,0v1.75a.521.521,0,1,1-1.042,0V2.083a2.083,2.083,0,0,1,4.167,0v1.75A.52.52,0,0,1,14.062,4.354Z"
                      fill="#8d8d8d"
                    />
                  </g>
                  <g id="Group_11159" data-name="Group 11159">
                    <path
                      id="Path_21467"
                      data-name="Path 21467"
                      d="M12.5,25a3.65,3.65,0,0,1-3.646-3.646.521.521,0,1,1,1.042,0,2.6,2.6,0,0,0,5.208,0,.521.521,0,1,1,1.042,0A3.65,3.65,0,0,1,12.5,25Z"
                      fill="#8d8d8d"
                    />
                  </g>
                  <g id="Group_11160" data-name="Group 11160">
                    <path
                      id="Path_21468"
                      data-name="Path 21468"
                      d="M21.354,21.875H3.646a1.563,1.563,0,0,1-1.016-2.75,7.242,7.242,0,0,0,2.578-5.544V10.417a7.292,7.292,0,0,1,14.583,0v3.165a7.234,7.234,0,0,0,2.57,5.536,1.563,1.563,0,0,1-1.007,2.757ZM12.5,4.167a6.256,6.256,0,0,0-6.25,6.25v3.165a8.276,8.276,0,0,1-2.939,6.332.521.521,0,0,0,.334.92H21.354a.521.521,0,0,0,.339-.917,8.282,8.282,0,0,1-2.943-6.335V10.417a6.256,6.256,0,0,0-6.25-6.25Z"
                      fill="#8d8d8d"
                    />
                  </g>
                </g>
              </g>
            </svg>
            <span>
              {translate("Notify Me About The Product When", language)}
            </span>
          </div>
          <HortiznalScrollBar id="slider-options" className="notify-row">
            {types.length === 0 ? (
              <div className="flex items-center w-full h-full justify-center">
                <Spinner />
              </div>
            ) : (
              types.map((type) => (
                <div
                  key={type.topic}
                  className={`button-option  ${
                    isOn(type) &&
                    "bg-green-300 px-[16px]"
                  }`}
                  onClick={() => void toggle(type)}
                  data-pw={`notify-type`}
                >
                  {isOn(type) && (
                    <img src="/icons/CheckIcon.svg" className="mx-1" />
                  )}
                  {type.showed_name}
                </div>
              ))
            )}
          </HortiznalScrollBar>
        </div>
        <div
          className={`px-[20px] more-options-button ${
            isInWishlist ? "bg-green-300" : ""
          } ${wishlistLoading ? "opacity-60 cursor-wait" : ""}`}
          data-pw="add-checkList"
          aria-busy={wishlistLoading}
          onClick={toggleWishlist}
        >
          {wishlistLoading ? (
            <span
              data-pw="add-checkList-spinner"
              className="w-[25px] h-[25px] flex-row items-center justify-center"
            >
              <Spinner />
            </span>
          ) : (
          <svg
            data-pw="add-checkList-svg"
            xmlns="http://www.w3.org/2000/svg"
            xmlnsXlink="http://www.w3.org/1999/xlink"
            width="25"
            height="25"
            viewBox="0 0 25 25"
          >
            <g id="Mask_Group_363" data-name="Mask Group 363">
              <g
                id="Group_3487"
                data-name="Group 3487"
                transform="translate(3.75 0)"
              >
                <g
                  id="Rectangle_4147"
                  data-name="Rectangle 4147"
                  fill="none"
                  stroke="#404040"
                  strokeWidth="0.625"
                >
                  <rect width="17.5" height="25" rx="2.5" stroke="none" />
                  <rect
                    x="0.313"
                    y="0.313"
                    width="16.875"
                    height="24.375"
                    rx="2.188"
                    fill="none"
                  />
                </g>
                <g
                  id="Group_3484"
                  data-name="Group 3484"
                  transform="translate(1.247 4.546)"
                >
                  <line
                    id="Line_872"
                    data-name="Line 872"
                    x2="10"
                    transform="translate(4.375 5)"
                    fill="none"
                    stroke="#404040"
                    strokeLinecap="round"
                    strokeWidth="0.625"
                  />
                  <line
                    id="Line_873"
                    data-name="Line 873"
                    x2="10"
                    transform="translate(4.375 8.75)"
                    fill="none"
                    stroke="#404040"
                    strokeLinecap="round"
                    strokeWidth="0.625"
                  />
                  <line
                    id="Line_874"
                    data-name="Line 874"
                    x2="10"
                    transform="translate(4.375 12.5)"
                    fill="none"
                    stroke="#404040"
                    strokeLinecap="round"
                    strokeWidth="0.625"
                  />
                  <line
                    id="Line_875"
                    data-name="Line 875"
                    x2="10"
                    transform="translate(4.375 16.25)"
                    fill="none"
                    stroke="#404040"
                    strokeLinecap="round"
                    strokeWidth="0.625"
                  />
                  <line
                    id="Line_871"
                    data-name="Line 871"
                    x2="10"
                    transform="translate(4.375 1.25)"
                    fill="none"
                    stroke="#404040"
                    strokeLinecap="round"
                    strokeWidth="0.625"
                  />
                  <circle
                    id="Ellipse_261"
                    data-name="Ellipse 261"
                    cx="1.25"
                    cy="1.25"
                    r="1.25"
                    fill="#404040"
                  />
                  <circle
                    id="Ellipse_262"
                    data-name="Ellipse 262"
                    cx="1.25"
                    cy="1.25"
                    r="1.25"
                    transform="translate(0 3.75)"
                    fill="#404040"
                  />
                  <circle
                    id="Ellipse_263"
                    data-name="Ellipse 263"
                    cx="1.25"
                    cy="1.25"
                    r="1.25"
                    transform="translate(0 7.5)"
                    fill="#404040"
                  />
                  <circle
                    id="Ellipse_264"
                    data-name="Ellipse 264"
                    cx="1.25"
                    cy="1.25"
                    r="1.25"
                    transform="translate(0 11.25)"
                    fill="#404040"
                  />
                  <circle
                    id="Ellipse_265"
                    data-name="Ellipse 265"
                    cx="1.25"
                    cy="1.25"
                    r="1.25"
                    transform="translate(0 15)"
                    fill="#404040"
                  />
                </g>
              </g>
            </g>
          </svg>
          )}

          <span data-pw="add-checkList-text">
            {translate("Add To My Checklist", language)}
          </span>
        </div>
        <div
          className={`more-options-button px-[20px] ${
            inCompare ? "bg-green-300" : ""
          }`}
          data-pw="add-compare"
          onClick={toggleCompare}
        >
          <svg
            data-pw="add-compare-svg"
            xmlns="http://www.w3.org/2000/svg"
            xmlnsXlink="http://www.w3.org/1999/xlink"
            width="25"
            height="25"
            viewBox="0 0 25 25"
          >
            <g
              id="Mask_Group_364"
              data-name="Mask Group 364"
              clipPath="url(#clipPath)"
            >
              <g
                id="Group_3489"
                data-name="Group 3489"
                transform="translate(3.75 0)"
              >
                <g id="Group_3488" data-name="Group 3488">
                  <g
                    id="Rectangle_4149"
                    data-name="Rectangle 4149"
                    fill="none"
                    stroke="#404040"
                    strokeWidth="0.625"
                  >
                    <rect width="17.5" height="12.5" rx="2.5" stroke="none" />
                    <rect
                      x="0.313"
                      y="0.313"
                      width="16.875"
                      height="11.875"
                      rx="2.188"
                      fill="none"
                    />
                  </g>
                  <rect
                    id="Rectangle_4150"
                    data-name="Rectangle 4150"
                    width="5"
                    height="7.5"
                    rx="1.25"
                    transform="translate(6.25 2.5)"
                    fill="#8e8e8e"
                  />
                </g>
                <g
                  id="Group_3486"
                  data-name="Group 3486"
                  transform="translate(0 12.5)"
                >
                  <g
                    id="Rectangle_4148"
                    data-name="Rectangle 4148"
                    fill="none"
                    stroke="#404040"
                    strokeWidth="0.625"
                  >
                    <rect width="17.5" height="12.5" rx="2.5" stroke="none" />
                    <rect
                      x="0.313"
                      y="0.313"
                      width="16.875"
                      height="11.875"
                      rx="2.188"
                      fill="none"
                    />
                  </g>
                  <rect
                    id="Rectangle_4151"
                    data-name="Rectangle 4151"
                    width="5"
                    height="7.5"
                    rx="1.25"
                    transform="translate(6.25 2.5)"
                    fill="#8e8e8e"
                  />
                </g>
              </g>
            </g>
          </svg>
          <span data-pw="add-compare-text">
            {inCompare ? (
              <>{translate("Added To Compare", language)}</>
            ) : (
              translate("Add To Compare", language)
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export default MoreOptionsSection;
