import { useId } from "react";
import { translateFunction } from "utils/functions";

/** The small AI mark on a product that search by meaning found
 *  (`found_by_meaning` on the product, set in services/elastic). */
export default function MeaningBadge({
  size = 12,
  className = "",
  language,
}: {
  size?: number;
  className?: string;
  /** Needed where the server draws the badge: it cannot read the page address. */
  language?: string;
}) {
  const label = translateFunction("Found by meaning", language);
  // One gradient id per badge: a list of cards draws many badges.
  const fill = `meaning-badge-${useId()}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-pw="found-by-meaning"
      className={`inline-flex shrink-0 align-center justify-center ${className}`}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#388CFF" />
            <stop offset="1" stopColor="#A259FF" />
          </linearGradient>
        </defs>
        <path
          fill={`url(#${fill})`}
          d="M10 2.5c.4 0 .7.3.8.6l1.1 3.6a5 5 0 0 0 3.4 3.4l3.6 1.1a.8.8 0 0 1 0 1.6l-3.6 1.1a5 5 0 0 0-3.4 3.4l-1.1 3.6a.8.8 0 0 1-1.6 0l-1.1-3.6a5 5 0 0 0-3.4-3.4l-3.6-1.1a.8.8 0 0 1 0-1.6l3.6-1.1a5 5 0 0 0 3.4-3.4l1.1-3.6c.1-.3.4-.6.8-.6Z"
        />
        <path
          fill={`url(#${fill})`}
          d="M19 1.5c.2 0 .4.1.4.3l.4 1.2a1.6 1.6 0 0 0 1 1l1.2.4a.4.4 0 0 1 0 .8l-1.2.4a1.6 1.6 0 0 0-1 1l-.4 1.2a.4.4 0 0 1-.8 0l-.4-1.2a1.6 1.6 0 0 0-1-1l-1.2-.4a.4.4 0 0 1 0-.8l1.2-.4a1.6 1.6 0 0 0 1-1l.4-1.2c0-.2.2-.3.4-.3Z"
        />
      </svg>
    </span>
  );
}
