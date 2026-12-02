"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppStore } from "store";
import {
  isInterceptedPath,
  rememberBaseScroll,
} from "components/ModalRoute/overlayScroll";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import { GAevent } from "utils/gtag";

export interface INextLinkProps {
  href: string;
  target?: string;
  ariaLabel?: string;
  data?: any;
  exportparts?: string;
  ignoreConditionCase?: boolean;
  sameHref?: boolean;
  className?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
  id?: string;
  onClick?: any;
  isFromSetting?: boolean;
  fromRecomended?: any;
  disableScroll?: boolean;
}
export default function NextLink({
  sameHref,
  href,
  target,
  className,
  children,
  ariaLabel,
  style,
  exportparts,
  data,
  ignoreConditionCase = false,
  onClick,
  isFromSetting,
  fromRecomended = null,
  disableScroll = true,
  ...props
}: INextLinkProps) {
  const pathname = usePathname();
  // A finished prefetch of a product or listing address with a query turns the
  // next tap on it into a full page reload (measured on Next 16.3.8). These
  // routes share one shell, so the prefetch adds nothing here.
  const prefetch = isInterceptedPath(href) && href.includes("?") ? false : "auto";
  // The store is read inside the handlers below, not subscribed to here. A page
  // draws dozens of these links (every product card is one); a subscription to
  // the whole store re-rendered all of them on every store write.
  const store = () => useAppStore.getState();
  if (ignoreConditionCase) {
    return (
      <Link
        suppressHydrationWarning
        className={className}
        data-pw={props["data-pw"] ?? ""}
        style={style}
        prefetch={prefetch}
        href={href}
        target={target}
        // Only when the caller asked for one. An aria-label REPLACES the link's
        // own content in its accessible name, so an empty or default label
        // would leave a link that reads "Blue Shirt, £80, Nike" announced as
        // nothing. Pass one only for a link that has no text of its own.
        aria-label={ariaLabel}
        onNavigate={(e) => {
          if (isFromSetting) {
            let element = document.querySelector(".setting-screen");

            if (element) {
              element.classList.add("loading-page-class");
              return;
            }
          }
          store().setColorBottomSheet(null);

          store().setLastPathname(pathname);
        }}
        onClick={() => {
          if (fromRecomended) {
            GAevent({
              action: GA_EVENT_NAMES.RECOMENDED,
              params: fromRecomended,
            });
          }
          if (isFromSetting) {
            let element = document.querySelector(".setting-screen");

            if (element) {
              element.classList.add("loading-page-class");
              return;
            }
          }
          if (onClick) {
            onClick();
          }

          // Before `setIsNavigating`, and that order matters. Setting it is what
          // hides the page body, and a hidden body makes the browser drop the
          // scroll position — so this is the last moment the page's real
          // position, and its own history entry, are still available. See
          // components/ModalRoute/overlayScroll.ts.
          rememberBaseScroll(href);

          store().setColorBottomSheet(null);
          store().setLastPathname(pathname);
          store().setIsNavigating(data);
        }}
      >
        {children}
      </Link>
    );
  }
  if (sameHref) {
    return (
      <div
        suppressHydrationWarning
        onClick={() => {
          if (onClick) {
            onClick();
          }
        }}
        className={className}
        style={style}
        data-pw={props["data-pw"] ?? ""}
        data-id={props["data-id"] ?? ""}
        data-name={props["data-name"] ?? ""}
        data-type={props["data-type"] ?? ""}
        data-image={props["data-image"] ?? ""}
      >
        {children}
      </div>
    );
  }
  return (
    <Link
      suppressHydrationWarning
      className={className}
      style={style}
      target={target}
      data-pw={props["data-pw"] ?? ""}
      // Only when the caller passes one — the category bar puts the slug here,
      // and the browser tests find an entry by it. Left undefined, React draws
      // no attribute at all.
      data-id={props["data-id"]}
      prefetch={prefetch}
      // See the note on the same attribute above.
      aria-label={ariaLabel}
      onNavigate={(e) => {
        if (isFromSetting) {
          let element = document.querySelector(".setting-screen");

          if (element) {
            element.classList.add("loading-page-class");
            return;
          }
        }

        store().setColorBottomSheet(null);

        store().setLastPathname(pathname);
      }}
      onClick={() => {
        if (fromRecomended) {
          GAevent({
            action: GA_EVENT_NAMES.RECOMENDED,
            params: fromRecomended,
          });
        }
        if (isFromSetting) {
          let element = document.querySelector(".setting-screen");

          if (element) {
            element.classList.add("loading-page-class");
            return;
          }
        }
        if (onClick) {
          onClick();
        }

        // See the note on the same call above.
        rememberBaseScroll(href);

        store().setColorBottomSheet(null);

        store().setLastPathname(pathname);
        store().setIsNavigating(data);
      }}
      href={href}
    >
      {children}
    </Link>
  );
}
