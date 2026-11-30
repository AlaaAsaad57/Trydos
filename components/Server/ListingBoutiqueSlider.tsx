import React, { Suspense } from "react";
import BoutiqueHeader from "components/Listing/BoutiqueHeader";
import BoutiqueSlidersSkeleton from "components/skeleton/loaders/BoutiqueSlidersSkeleton";

async function ListingBoutiqueSlider({ boutiquePromise }) {
  let boutique = await boutiquePromise;
  return (
    <Suspense fallback={<BoutiqueSlidersSkeleton />}>
      <BoutiqueHeader boutique={boutique} />
    </Suspense>
  );
}

export default ListingBoutiqueSlider;
