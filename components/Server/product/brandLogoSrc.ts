import { getBrandIconImageUrl } from "utils/server/helpers";

/**
 * The address of the brand logo on the product page. The page
 * (ProductNameAndBrand) and the tap's loader (ProductLoader) both use it, so
 * the browser downloads the logo once and the loader's logo stays on screen
 * when the page comes.
 *
 * The logo draws 18px high. The media server sends a copy that fits
 * 360x54 (three times that height, for sharp phone screens), not the original
 * file: one original logo was 4.7 MB.
 */
export function brandLogoSrc(icon: unknown): string {
  return getBrandIconImageUrl(icon as any, { width: 360, height: 54 });
}
