import Image from "next/image";
import { getBrandIconImageUrl } from "utils/server/helpers";

// Compact store logo that lives inside the sticky bar and crossfades in when the
// header is collapsed (visibility is driven purely by CSS via [data-collapsed]).
export default async function BoutiqueMiniLogo({
  boutiquePromise,
}: {
  boutiquePromise: Promise<{ icon?: string; name?: string } | null>;
}) {
  const boutique = await boutiquePromise;
  if (!boutique?.icon) return null;
  return (
    <div data-pw="boutique_mini_logo" className="brand-mini align-center" aria-hidden>
      <Image
        alt={boutique?.name ?? ""}
        width={90}
        height={18}
        className="w-[25px] h-[25px] rounded-[5px]"
        // A small copy from the media server: next.config sets
        // images.unoptimized, so the original was sent. On staging that was a
        // 4,698 KB PNG for this 25 px box; the 50 px copy is under 1 KB.
        src={getBrandIconImageUrl(boutique.icon, { width: 50, height: 50 })}
      />
    </div>
  );
}
