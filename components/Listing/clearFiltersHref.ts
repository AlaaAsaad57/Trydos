/**
 * Whether a "Clear filters" link makes sense for an empty result. A lone
 * boutique does not count as a filter (clearing would keep the boutique and
 * change nothing); only real filter parts do. Returns where clearing goes
 * (a single boutique is kept), or null for no link.
 */
export function getClearFiltersHref({
  parsedFilters,
  lang,
  isFeatured,
  isFlashDeals,
}: {
  parsedFilters: any;
  lang: string;
  isFeatured: boolean;
  isFlashDeals: boolean;
}): string | null {
  const dimensionKeys = [
    "categories",
    "related_categories",
    "brands",
    "colors",
    "sizes",
    "prices",
    "tags_names",
  ];
  const hasDimension = dimensionKeys.some((key) => {
    const value = parsedFilters?.[key];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
  const hasSearch = Boolean(parsedFilters?.search_text);
  const boutiques: string[] = Array.isArray(parsedFilters?.boutiques)
    ? parsedFilters.boutiques
    : [];
  const hasMultiBoutique = boutiques.length > 1;

  if (!hasDimension && !hasSearch && !hasMultiBoutique) return null;

  const base = isFeatured
    ? `/${lang}/featured`
    : isFlashDeals
      ? `/${lang}/flashDeals`
      : `/${lang}/filters`;
  const singleBoutique = boutiques.length === 1 ? boutiques[0] : null;
  return singleBoutique ? `${base}/boutiques/${singleBoutique}` : base;
}
