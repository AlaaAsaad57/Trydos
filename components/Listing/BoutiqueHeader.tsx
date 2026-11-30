import Image from "next/image";
import React from "react";
import BoutiquePhotoSliderWrapper from "components/clientWrapper/filtersPage/BoutiquePhotoSliderWrapper";
import BorderImage from "components/ListingPage/BorderImage";
import {
  getBrandIconImageUrl,
  getConfiguredImage,
  GetImageUrl,
} from "utils/server/helpers";

/**
 * The top of a boutique's store page: logo, name and banner slider.
 *
 * Two places draw it, and they must draw the very same thing:
 *  - the store page (ListingBoutiqueSlider), from the boutique it loads;
 *  - the loader shown after a tap (BoutiqueSlidersSkeleton), from the boutique
 *    data the tap carries.
 * The loader is swapped for the page in one frame. A picture with another
 * address loads again, and a part in another place jumps, so the shopper sees
 * a flash. One component gives both the same markup and the same addresses.
 *
 * No "use client": the store page draws it on the server, the loader on the
 * client. So it imports utils/server/helpers, never utils/server.
 */
export default function BoutiqueHeader({ boutique }) {
  return (
    <>
      {boutique?.banners && (
        <div
          data-pw="boutique_top_icons"
          className="boutique-top-info flex-col items-center"
        >
          <div className="boutique-logo-container flex-row align-center gap-[8px]">
            {/* The app does not resize images (images.unoptimized), so this
                asks the media server for a copy twice the box size. The
                original Marvel Shop logo is several MB for a 20px box. */}
            {boutique?.icon && (
              <Image
                alt={boutique?.name}
                width={130}
                height={20}
                src={getBrandIconImageUrl(boutique.icon, {
                  width: 260,
                  height: 40,
                })}
              />
            )}
            <img src="/icons/VerificationIcon.svg" />
            <img src="/icons/TopStar.svg" />
          </div>
          <div className="boutique-text">{boutique?.name}</div>
        </div>
      )}
      {boutique?.banners && <BoutiquePhotoSlider banners={boutique.banners} />}
    </>
  );
}

const BoutiquePhotoSlider = ({ banners }) => {
  return (
    <div
      data-pw="boutique_photo_holder"
      className="boutique-photo-holder w-full"
      style={{
        minWidth: "min(100vw, 1365px)",
        maxWidth: "1365px",
      }}
    >
      <div
        data-pw="banners_length-1"
        className={`${
          banners?.length > 1 && "justify-start"
        } offer-slider-container`}
        style={
          {
            "--slide-size": banners?.length > 1 ? "85%" : "100%",
          } as React.CSSProperties
        }
      >
        <BoutiquePhotoSliderWrapper>
          {banners &&
            banners?.map((banner, index) => (
              <div
                data-pw="embla__slide_embla"
                className="embla__slide"
                key={index}
              >
                <div
                  data-pw="offer_slide_item_embla"
                  className="offer-slide-item"
                  style={{ width: "100%" }}
                  key={index}
                >
                  <div data-pw="image_offer_image" className="image-offer">
                    <div
                      data-pw="image_inner_shadow_image"
                      className="image-inner-shadow"
                      style={{ height: "100%" }}
                    />

                    <img
                      data-pw="image_image"
                      loading={"eager"}
                      fetchPriority={"high"}
                      style={{ borderRadius: "15px", height: "auto" }}
                      className="OfferImage object-cover max-h-full"
                      src={getConfiguredImage({
                        src: GetImageUrl(banner.file_path),
                        height: 320,
                        width: 800,
                        c_pad: true,
                      })}
                      width={380}
                      height={135}
                      alt="offer"
                    />

                    <BorderImage />
                  </div>
                </div>
              </div>
            ))}
        </BoutiquePhotoSliderWrapper>
      </div>
    </div>
  );
};
