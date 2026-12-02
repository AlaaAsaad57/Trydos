"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAppStore } from "store";
import { rememberBaseScroll } from "components/ModalRoute/overlayScroll";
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

/**
 * How a link is prefetched.
 *
 * Next keeps one prefetch entry per address. Measured on 2026-12-02: when an
 * address WITH a query (`/products/x?color=Black`) has finished prefetching,
 * the tap on it runs two navigations and downloads the base page again (three
 * server requests, one of them the whole home payload). An address with no
 * query, or one that was not prefetched, sends one request.
 *
 * So an address with a query is never handed to Next's own prefetch. Its bare
 * route is prefetched instead, once the link is on screen: every product
 * shares one route shell, so that is what readies the page's code for the tap.
 */
function useLinkPrefetch(href: string) {
  const router = useRouter();
  const hasQuery = href.includes("?");
  const ref = useRef<HTMLAnchorElement | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (!hasQuery || done.current) return;
    const path = href.split("?")[0];
    const warm = () => {
      if (done.current) return;
      done.current = true;
      router.prefetch(path);
    };
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      warm();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        warm();
        observer.disconnect();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [href, hasQuery, router]);

  return { ref, prefetch: hasQuery ? (false as const) : ("auto" as const) };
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
  const { ref, prefetch } = useLinkPrefetch(href);

  // The store is read inside the handlers, not subscribed to here. A page draws
  // dozens of these links (every product card is one); a subscription to the
  // whole store re-rendered all of them on every store write.
  const onNavigateHandler = () => {
    if (isFromSetting) {
      let element = document.querySelector(".setting-screen");

      if (element) {
        element.classList.add("loading-page-class");
        return;
      }
    }
    const { setColorBottomSheet, setLastPathname } = useAppStore.getState();
    setColorBottomSheet(null);

    setLastPathname(pathname);
  };
  const onClickHandler = () => {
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

    const { setColorBottomSheet, setLastPathname, setIsNavigating } =
      useAppStore.getState();
    setColorBottomSheet(null);
    setLastPathname(pathname);
    setIsNavigating(data);
  };

  if (ignoreConditionCase) {
    return (
      <Link
        ref={ref}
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
        onNavigate={onNavigateHandler}
        onClick={onClickHandler}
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
      ref={ref}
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
      onNavigate={onNavigateHandler}
      onClick={onClickHandler}
      href={href}
    >
      {children}
    </Link>
  );
}
