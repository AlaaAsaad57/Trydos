"use client";
import {
  useParams,
  useRouter,
  usePathname,
  useSearchParams,
} from "next/navigation";
import Link from "next/link";
import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useAppStore } from "store";
import { useSellerProfile } from "../../SellerProfileContext";
import Spinner from "components/global/Spinner";
import SellerDashboardService from "services/sellerDashboard";
import type { ProductsCartFilter } from "services/sellerDashboard";
import sellerCommentsService from "services/sellerDashboard/comments";
import auth from "services/auth";
import { translateFunction, getConfiguredImage, LogError } from "utils/functions";
import { GetImageUrl } from "utils/tinyUtils";
import RenderOrders from "components/SellerDashboard/orders";
import GalleryTab from "components/SellerDashboard/GalleryTab";
import StoriesTab from "components/SellerDashboard/StoriesTab";
import CommentsTab from "components/SellerDashboard/CommentsTab";
import ExcelUploadTab from "components/SellerDashboard/ExcelUploadTab";
import LocationsTab from "components/SellerDashboard/locations/LocationsTab";
import BackBar from "components/setting/BackBar";
import ShopInfo from "components/SellerDashboard/ShopInfo";
import CartsTab from "components/SellerDashboard/carts/CartsTab";
import ProductCartsModal from "components/SellerDashboard/carts/ProductCartsModal";
import ProductOrdersModal from "components/SellerDashboard/productOrders/ProductOrdersModal";
import AiAutofillDialog from "components/SellerDashboard/productEdit/AiAutofillDialog";
import { ConfirmModal } from "components/global/ConfirmModal";
import { unsubscribeShopOrderTopics } from "utils/shopOrderTopics";
import { DashIcon, IconName } from "components/SellerDashboard/ui/icons";
import {
  DashCard,
  SectionHeader,
  DashButton,
  EmptyState,
  ErrorState,
  AccessDenied,
  InlineAlert,
  Pagination,
  DashField,
  dashInputClass,
  Monogram,
  Segmented,
} from "components/SellerDashboard/ui";
import {
  ProductGridSkeleton,
  BoutiqueGridSkeleton,
  ListRowsSkeleton,
  InlineSkeleton,
  DashSkeletonBlock,
} from "components/skeleton/loaders/SellerDashboardLoader";

type TabType =
  | "products"
  | "boutiques"
  | "locations"
  | "permissions"
  | "users"
  | "orders"
  | "gallery"
  | "stories"
  | "comments"
  | "excel"
  | "shopInfo"
  | "carts"
  | "none";

const PERMISSION_GROUPS = {
  PRODUCTS: [
    "READ_PRODUCTS",
    "CREATE_PRODUCT",
    "UPDATE_PRODUCT",
    "CHANGE_PRODUCT_STATUS",
  ],
  BOUTIQUES: [
    "READ_BUTIKS",
    "CREATE_BUTIKS",
    "UPDATE_BUTIKS",
    "DELETE_BUTIKS",
    "CHANGE_BOUTIQUE_STATUS",
  ],
  LOCATIONS: [
    "READ_LOCATIONS",
    "CREATE_LOCATION",
    "UPDATE_LOCATION",
    "CHANGE_LOCATION_STATUS",
  ],
  CATEGORIES: [
    "READ_CATEGORIES",
    "CREATE_CATEGORIES",
    "UPDATE_CATEGORIES",
    "DELETE_CATEGORIES",
    "CHANGE_CATEGORY_STATUS",
  ],
  BRANDS: [
    "READ_BRANDS",
    "CREATE_BRANDS",
    "UPDATE_BRANDS",
    "DELETE_BRANDS",
    "CHANGE_BRAND_STATUS",
  ],
  ORDERS: [
    "READ_ORDERS",
    "UPDATE_ORDER_INFO",
    "CHANGE_ORDER_STATUS",
    "READ_ORDER_PAYMENTS",
    "CONFIRM_ORDER_PAYMENT",
    "REFUND_ORDER_PAYMENT",
    "CANCEL_ORDER",
    "ASSIGN_SHIPPING",
    "UPDATE_TRACKING",
    "CHANGE_ORDER_STATUS_PACKAGED",
    "CHANGE_ORDER_STATUS_CANCELED",
  ],
  EMPLOYEES: [
    "READ_EMPLOYEES",
    "CREATE_EMPLOYEES",
    "UPDATE_EMPLOYEES",
    "DELETE_EMPLOYEES",
  ],
  ROLES: ["READ_ROLES", "CREATE_ROLES", "UPDATE_ROLES", "DELETE_ROLES"],
  JOBTITLES: [
    "READ_JOBTITLES",
    "CREATE_JOBTITLES",
    "UPDATE_JOBTITLES",
    "DELETE_JOBTITLES",
  ],
  OFFICES: [
    "READ_OFFICES",
    "CREATE_OFFICES",
    "UPDATE_OFFICES",
    "DELETE_OFFICES",
  ],
  DEPARTMENTS: [
    "READ_DEPARTMENTS",
    "CREATE_DEPARTMENTS",
    "UPDATE_DEPARTMENTS",
    "DELETE_DEPARTMENTS",
  ],
  WORKFORMS: [
    "READ_WORKFORMS",
    "CREATE_WORKFORMS",
    "UPDATE_WORKFORMS",
    "DELETE_WORKFORMS",
  ],
  LANGUAGES: [
    "READ_LANGUAGES",
    "CREATE_LANGUAGES",
    "UPDATE_LANGUAGES",
    "DELETE_LANGUAGES",
  ],
  CURRENCIES: [
    "READ_CURRENCIES",
    "CREATE_CURRENCIES",
    "UPDATE_CURRENCIES",
    "DELETE_CURRENCIES",
  ],
  SHIPPING: [
    "READ_SHIPPING",
    "CREATE_SHIPPING",
    "UPDATE_SHIPPING",
    "DELETE_SHIPPING",
  ],
  COUNTRIES: [
    "READ_COUNTRIES",
    "CREATE_COUNTRIES",
    "UPDATE_COUNTRIES",
    "DELETE_COUNTRIES",
  ],
  SHOP_INFO: ["READ_SHOP_INFO", "UPDATE_SHOP_INFO"],
  PRODUCT_IMAGES: [
    "READ_PRODUCT_IMAGES",
    "UPLOAD_PRODUCT_IMAGES",
    "DELETE_PRODUCT_IMAGES",
  ],
  STORIES: ["READ_STORY", "CREATE_STORY", "DELETE_STORY"],
  COMMENTS: ["READ_COMMENTS", "REPLY_COMMENT", "EDIT_REPLY", "DELETE_REPLY"],
  CARTS: ["READ_CARTS"],
  ADMIN: ["SUPER_ADMIN", "USER_MANAGEMENT_ACCESS"],
};

const getPermissionGroup = (permission: string): string => {
  for (const [group, permissions] of Object.entries(PERMISSION_GROUPS)) {
    if (permissions.includes(permission)) {
      return group;
    }
  }
  return "OTHER";
};

const formatPermissionName = (permission: string): string => {
  return translateFunction(
    permission
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (l) => l.toUpperCase()),
  );
};

// Every key of PERMISSION_GROUPS needs an entry here, plus OTHER. A group left
// out used to fall back to its own key with the underscores removed, which put
// "PRODUCTS" on screen in shouting capitals. Most of those raw keys do have
// translations (written unquoted, `ORDERS: "الطلبات"`), so it read correctly in
// ar/tr/ku and only English showed the key — except COMMENTS, which had no
// entry in any of the three files and so leaked the English word everywhere.
const PERMISSION_GROUP_LABELS: Record<string, string> = {
  PRODUCTS: "Products",
  BOUTIQUES: "Boutiques",
  LOCATIONS: "Locations",
  CATEGORIES: "Categories",
  BRANDS: "Brands",
  ORDERS: "Orders",
  EMPLOYEES: "Employees",
  ROLES: "Roles",
  JOBTITLES: "Job Titles",
  OFFICES: "Offices",
  DEPARTMENTS: "Departments",
  WORKFORMS: "Work Forms",
  LANGUAGES: "Languages",
  CURRENCIES: "Currencies",
  SHIPPING: "Shipping",
  COUNTRIES: "Countries",
  SHOP_INFO: "Shop Info",
  PRODUCT_IMAGES: "Product Images",
  STORIES: "Stories",
  COMMENTS: "Comments",
  CARTS: "Carts",
  ADMIN: "Admin",
  OTHER: "Other",
};

const getPermissionGroupLabel = (group: string): string => {
  return PERMISSION_GROUP_LABELS[group] || group.replace(/_/g, " ");
};

// What the product carts / product orders modals need from a product card.
const productModalTarget = (product: any) => ({
  productId: product.product_id || product.id,
  productName: product.name,
  productImage:
    typeof product.images?.[0] === "string"
      ? product.images[0]
      : product.images?.[0]?.file_path,
});

function SellerDashBoard() {
  const params = useParams();
  const sellerId = params.sellerId as string;
  const local = params.lang?.toString() || "";
  const language = local.includes("-") ? local.split("-")[1] : local;
  const isRtl = language === "ar" || language === "ku";
  const {
    sellerProducts,
    setSellerProducts,
    sellerBoutiques,
    setSellerBoutiques,
    sellerPermissions,
    setSellerPermissions,
    shopes,
    setShopes,
  } = useSellerProfile();

  // One flag per section, each starting in the loading position. They replace
  // the single shared `loading` this page used to read from SellerProfileContext:
  // that one flag was written by six different fetchers, so whichever finished
  // first cleared it for all of them — and the still-loading section then
  // rendered its "nothing here" state. See spec AC-15 / AC-16.
  const [productsLoading, setProductsLoading] = useState<boolean>(true);
  const [boutiquesLoading, setBoutiquesLoading] = useState<boolean>(true);
  const [rolesLoading, setRolesLoading] = useState<boolean>(true);
  const [rolesForChangeLoading, setRolesForChangeLoading] =
    useState<boolean>(true);
  const [activeCartsCount, setActiveCartsCount] = useState<number | null>(null);
  // `null` means "not known yet" (not loaded, or the load failed). The badge
  // shows a dash for that, never 0.
  const [storiesCount, setStoriesCount] = useState<number | null>(null);
  // "Delete" removes a member from the shop, so it asks first.
  const [deleteUserTarget, setDeleteUserTarget] = useState<any>(null);
  const [deleteUserLoading, setDeleteUserLoading] = useState<boolean>(false);

  // "Are this shop's permissions known yet?" — not "is a request running".
  // Every permission-gated section waits on this before it decides between
  // content and a refusal, because deciding early shows a seller who DOES have
  // the right a "you don't have permission" message.
  //
  // Seeded from the shop list rather than starting false: when the seller came
  // via /sellerProfile the permissions are already in the store, and both
  // writers below sit in effects, which run after the first paint — so a plain
  // `false` would add a placeholder frame to a page that could have painted
  // straight away.
  const [permissionsReady, setPermissionsReady] = useState<boolean>(() => {
    const shop = shopes.find((s) => s.seller_id?.toString() === sellerId);
    return (shop?.permissions?.length ?? 0) > 0;
  });
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { setIsNavigating, setLastPathname } = useAppStore();

  // Shop currency (fetched dashboard-wide by ShopInfoLoader). Only trusted when
  // it belongs to THIS shop — product cards render no label otherwise.
  const dashboardShopInfo = useAppStore((s) => s.dashboardShopInfo);
  const shopCurrency =
    dashboardShopInfo?.sellerId === sellerId
      ? dashboardShopInfo.currency.code
      : "";

  // The active section lives in the URL (`?tab=`) rather than local state so
  // that opening a product/boutique detail and pressing back restores the exact
  // list the seller was on — browser history round-trips the query. Absent /
  // unknown param means the dashboard home ("none").
  const VALID_TABS: TabType[] = [
    "products",
    "boutiques",
    "locations",
    "permissions",
    "users",
    "orders",
    "gallery",
    "stories",
    "comments",
    "excel",
    "shopInfo",
    "carts",
  ];
  const tabParam = searchParams.get("tab") as TabType | null;
  const activeTab: TabType =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : "none";

  const [productCartsTarget, setProductCartsTarget] = useState<{
    productId: number | string;
    productName?: string;
    productImage?: string;
  } | null>(null);
  const [productOrdersTarget, setProductOrdersTarget] = useState<{
    productId: number | string;
    productName?: string;
    productImage?: string;
  } | null>(null);

  // Browser back from a section must return to the dashboard home, so opening a
  // section from the home PUSHES a history entry. Section to section REPLACES
  // it, so one back still reaches the home. This flag says "we pushed the
  // section entry". It lives in sessionStorage, so a trip to an editor and a
  // refresh keep it, and a link opened in a new browser tab starts without it.
  const tabPushedKey = `seller-dashboard-tab-pushed:${sellerId}`;

  const changeTab = (tab: TabType) => {
    if (tab === "none" && sessionStorage.getItem(tabPushedKey)) {
      // The home entry is right behind this one: step back to it instead of
      // writing a second home entry.
      sessionStorage.removeItem(tabPushedKey);
      router.back();
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "none") params.delete("tab");
    else params.set("tab", tab);
    // `?order=` is the open order of the Orders section; a tab change closes it.
    params.delete("order");
    const qs = params.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (activeTab === "none" && tab !== "none") {
      sessionStorage.setItem(tabPushedKey, "1");
      router.push(url, { scroll: false });
    } else {
      router.replace(url, { scroll: false });
    }
  };

  // Back on the home by any route (browser back included): no section entry
  // is pushed any more.
  useEffect(() => {
    if (activeTab === "none") sessionStorage.removeItem(tabPushedKey);
  }, [activeTab, tabPushedKey]);

  // A product/boutique card hands off to a detail route. Show the app's in-flow
  // navigation loader and record the origin so the detail BackBar returns here
  // to the same tab.
  //
  // Left as a bare `true` on purpose. The BACK journey marks itself
  // (useDashboardDetailBack) so it gets the dashboard shape and keeps its scroll
  // position; going FORWARD to an editor wants neither — the dashboard shape
  // would be the page being left, and landing at the top of a fresh editor is
  // right.
  const handleCardNavigate = () => {
    setLastPathname(pathname);
    setIsNavigating(true);
  };

  // Clear the in-flow loader once the dashboard has (re)mounted — e.g. after
  // pressing back from a detail route with the loader still showing.
  useEffect(() => {
    setIsNavigating(null);
  }, [setIsNavigating]);

  const [error, setError] = useState<string | null>(null);
  const [productsMeta, setProductsMeta] = useState<any>(null);
  // Per-product social counts (reactions / FAQ / reviews / shares), keyed by
  // product id. Loaded lazily once the Products tab has products.
  // "Add with AI" dialog on the Products tab.
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [productsSocial, setProductsSocial] = useState<Record<string, any>>({});
  const requestedSocialIds = useRef<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  // The "in customers' carts" filter of the product list (READ_CARTS only).
  const [productsCartFilter, setProductsCartFilter] =
    useState<ProductsCartFilter>("all");
  // Only the newest product list request may fill the list. A seller who
  // switches filters fast must never see an older filter's late answer.
  const productsRequest = useRef(0);
  const [roles, setRoles] = useState<any[]>([]);
  const [rolesMeta, setRolesMeta] = useState<any | null>(null);
  const [rolesPage, setRolesPage] = useState<number>(1);
  const [rolesLoadingMore, setRolesLoadingMore] = useState<boolean>(false);
  const [rolesQuery, setRolesQuery] = useState<string>("");
  const [rolesSearching, setRolesSearching] = useState<boolean>(false);

  // Separate dataset for the per-user change-role control
  const [rolesForChange, setRolesForChange] = useState<any[]>([]);
  const [rolesForChangeMeta, setRolesForChangeMeta] = useState<any | null>(
    null,
  );
  const [rolesForChangePage, setRolesForChangePage] = useState<number>(1);
  const [rolesForChangeLoadingMore, setRolesForChangeLoadingMore] =
    useState<boolean>(false);
  const [rolesForChangeQuery, setRolesForChangeQuery] = useState<string>("");
  const [rolesForChangeSearching, setRolesForChangeSearching] =
    useState<boolean>(false);
  const [rolesForChangeOpenUserId, setRolesForChangeOpenUserId] = useState<
    string | number | null
  >(null);

  const [rolesDropdownOpen, setRolesDropdownOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Users state
  const [users, setUsers] = useState<any[]>([]);
  const [usersMeta, setUsersMeta] = useState<any | null>(null);
  const [usersPage, setUsersPage] = useState<number>(1);
  const [usersLoading, setUsersLoading] = useState<boolean>(false);
  const [usersLoadingMore, setUsersLoadingMore] = useState<boolean>(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [addUserForm, setAddUserForm] = useState({
    phone: "",
    role_id: "",
    seller_id: parseInt(sellerId) || 0,
  });
  const [addUserLoading, setAddUserLoading] = useState(false);
  const [addUserSuccess, setAddUserSuccess] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [sellerOrders, setSellerOrders] = useState<any[]>([]);
  const [selectedOrderStatuses, setSelectedOrderStatuses] = useState<
    Record<string, string>
  >({});
  const [orderActionLoading, setOrderActionLoading] = useState<string | null>(
    null,
  );
  const rolesForChangeRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [shopFromPermissions, setShopFromPermissions] = useState<any>(null);
  const currentShop = useMemo(() => {
    const fromContext = shopes.find((shop) => shop.seller_id?.toString() === sellerId);
    if (!fromContext) return shopFromPermissions;
    if (shopFromPermissions) {
      return { ...fromContext, ...shopFromPermissions };
    }
    return fromContext;
  }, [shopes, sellerId, shopFromPermissions]);

  const handleShopInfoUpdated = useCallback(
    ({ name, image }: { name: string; image?: string | null }) => {
      setShopFromPermissions((prev: any) => ({
        ...(prev || {}),
        shop_name: name,
        ...(image !== undefined ? { shop_image: image } : {}),
      }));

      if (setShopes) {
        setShopes((prev: any[]) =>
          (prev || []).map((s: any) =>
            s.seller_id?.toString() === sellerId?.toString()
              ? {
                  ...s,
                  shop_name: name,
                  ...(image !== undefined ? { shop_image: image } : {}),
                }
              : s,
          ),
        );
      }
    },
    [sellerId, setShopes],
  );

  const hasPermission = (permission: string): boolean => {
    return (
      sellerPermissions.includes(permission) ||
      sellerPermissions.includes("SUPER_ADMIN")
    );
  };
  const canViewProducts = PERMISSION_GROUPS.PRODUCTS.some((p: string) =>
    hasPermission(p),
  );
  const canViewBoutiques = PERMISSION_GROUPS.BOUTIQUES.some((p: string) =>
    hasPermission(p),
  );
  // Locations (warehouses / pickup points). The tab appears when the user holds
  // any location permission; each action is then gated on its own.
  const canReadLocations = hasPermission("READ_LOCATIONS");
  const canCreateLocation = hasPermission("CREATE_LOCATION");
  const canUpdateLocation = hasPermission("UPDATE_LOCATION");
  const canChangeLocationStatus = hasPermission("CHANGE_LOCATION_STATUS");
  const canViewLocations = PERMISSION_GROUPS.LOCATIONS.some((p: string) =>
    hasPermission(p),
  );
  const canViewPermissions = [
    ...PERMISSION_GROUPS.ADMIN,
    ...PERMISSION_GROUPS.ROLES,
    ...PERMISSION_GROUPS.EMPLOYEES,
  ].some((p: string) => hasPermission(p));
  const canManageUsers =
    hasPermission("USER_MANAGEMENT_ACCESS") || hasPermission("SUPER_ADMIN");
  const canViewUsers =
    PERMISSION_GROUPS.EMPLOYEES.some((p: string) => hasPermission(p)) ||
    canManageUsers;
  const canViewUsersList =
    sellerPermissions.includes("READ_EMPLOYEES") ||
    sellerPermissions.includes("SUPER_ADMIN") ||
    sellerPermissions.includes("USER_MANAGEMENT_ACCESS");
  const canViewOrders = PERMISSION_GROUPS.ORDERS.some((p: string) =>
    hasPermission(p),
  );
  const canViewGallery = hasPermission("READ_PRODUCT_IMAGES");
  const canUploadProductImages = hasPermission("UPLOAD_PRODUCT_IMAGES");
  const canDeleteProductImages = hasPermission("DELETE_PRODUCT_IMAGES");
  const canViewStories = hasPermission("READ_STORY");
  const canCreateStory = hasPermission("CREATE_STORY");
  const canDeleteStory = hasPermission("DELETE_STORY");
  const canViewShopInfo = hasPermission("READ_SHOP_INFO");
  const canUpdateShopInfo = hasPermission("UPDATE_SHOP_INFO");
  // Comments tab (direct-Elastic seller comments). Server actions re-enforce
  // these against /shop/auth/permissions — the flags here are UX only.
  const canViewComments = hasPermission("READ_COMMENTS");
  const canReplyComment = hasPermission("REPLY_COMMENT");
  const canEditReply = hasPermission("EDIT_REPLY");
  const canDeleteReply = hasPermission("DELETE_REPLY");
  // Carts tab (gated on READ_CARTS, SUPER_ADMIN included via hasPermission)
  const canViewCarts = hasPermission("READ_CARTS");
  // Product orders (GET /shop/products/{id}/orders) needs READ_ORDERS exactly,
  // not any orders permission (SUPER_ADMIN included via hasPermission).
  const canViewProductOrders = hasPermission("READ_ORDERS");
  // Excel bulk upload is gated on product create/update (SUPER_ADMIN included via hasPermission)
  const canUploadExcel =
    hasPermission("CREATE_PRODUCT") || hasPermission("UPDATE_PRODUCT");
  const isAdmin = hasPermission("SUPER_ADMIN");

  const currentUserId = auth.UserID ? auth.UserID() : null;

  // A direct link to a gated tab must never show an empty white panel: wait
  // while the permissions are unknown, show the load error, or say that the
  // permission is missing.
  const renderGated = (
    allowed: boolean,
    content: React.ReactNode,
    deniedMessage: string,
  ) => {
    if (!permissionsReady) return <ListRowsSkeleton />;
    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;
    if (!allowed) return <AccessDenied message={deniedMessage} />;
    return content;
  };

  // Sections already fetched during THIS mount, keyed `${sellerId}:<section>`.
  //
  // It holds the promise, not just a marker, for two reasons. A second caller
  // that arrives while a fetch is open awaits the same promise instead of
  // resolving past it — which is what keeps the side-menu badge waiting for the
  // list rather than painting 0. And the entry is dropped when the promise
  // answers false, so a failed fetch can be retried on the next arrival.
  //
  // Answering `false` rather than throwing is deliberate: the fetchers here
  // follow this repo's fetchData convention and catch their own errors, so a
  // `catch` around them would never run.
  const fetchedThisMount = useRef<Map<string, Promise<boolean>>>(new Map());

  const fetchOnce = (key: string, fn: () => Promise<boolean>) => {
    const inFlight = fetchedThisMount.current.get(key);
    if (inFlight) return inFlight;
    const promise = fn()
      .then((ok) => {
        if (!ok) fetchedThisMount.current.delete(key);
        return ok;
      })
      .catch((e) => {
        fetchedThisMount.current.delete(key);
        throw e;
      });
    fetchedThisMount.current.set(key, promise);
    return promise;
  };

  /** Answers whether the list was loaded — `fetchOnce` keys on that, not on a throw. */
  const getSellerProducts = async (
    page: number = 1,
    cartFilter: ProductsCartFilter = productsCartFilter,
  ): Promise<boolean> => {
    // Not permitted: clear our own flag and answer "not loaded", so the section
    // can never sit in a placeholder with nothing on the way to replace it.
    if (!canViewProducts) {
      setProductsLoading(false);
      return false;
    }
    const request = ++productsRequest.current;
    // A newer request owns the list and the loading flag from here on.
    const superseded = () => request !== productsRequest.current;
    try {
      setProductsLoading(true);
      setError(null);
      const res = await SellerDashboardService.getSellerProducts(
        sellerId,
        page,
        cartFilter,
      );
      if (superseded()) return true;
      // fetchData returns { success: false } instead of throwing — treat that as
      // a failure so it flows into the catch and gets logged.
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load products"));
      }
      // API returns { data: { products: [...], meta: {...} } }
      const products = res.data?.products || res.data || [];
      setSellerProducts(products);
      setProductsMeta(res.data?.meta || null);
      setCurrentPage(page);
      // The filter shows as picked only with its own list on screen.
      setProductsCartFilter(cartFilter);
      return true;
    } catch (error: any) {
      if (superseded()) return true;
      LogError({
        scenario: "SellerDashboard.getSellerProducts",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(error?.message || translateFunction("Failed to load products"));
      return false;
    } finally {
      if (!superseded()) setProductsLoading(false);
    }
  };

  const getSellerBoutiques = async (): Promise<boolean> => {
    if (!canViewBoutiques) {
      setBoutiquesLoading(false);
      return false;
    }
    try {
      setBoutiquesLoading(true);
      setError(null);
      const res = await SellerDashboardService.getSellerBoutiques(sellerId);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load boutiques"));
      }
      // API returns { data: { boutiques: [...], meta: {...} } }
      const boutiques = res.data?.boutiques || res.data || [];
      setSellerBoutiques(Array.isArray(boutiques) ? boutiques : []);
      return true;
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getSellerBoutiques",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(error?.message || translateFunction("Failed to load boutiques"));
      return false;
    } finally {
      setBoutiquesLoading(false);
    }
  };

  const getActiveCartsCount = async (): Promise<boolean> => {
    if (!canViewCarts) {
      return false;
    }
    try {
      if (typeof SellerDashboardService?.getSellerCarts !== "function") {
        return false;
      }
      const res = await SellerDashboardService.getSellerCarts(sellerId, 1);
      if (res && (res as any).isSuccessful === false) {
        throw new Error(res.message || translateFunction("Failed to load carts"));
      }
      const total =
        res?.data?.meta?.total ??
        (Array.isArray(res?.data?.carts) ? res.data.carts.length : 0);
      setActiveCartsCount(total);
      return true;
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getActiveCartsCount",
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  // The side-menu Stories badge. Asks the stories server for one row only
  // (perPage=1) and reads the paginator's `total`. Never asks without READ_STORY.
  const getStoriesCount = async (): Promise<boolean> => {
    if (!canViewStories) return false;
    try {
      const res = await SellerDashboardService.getSellerStories(
        sellerId,
        currentUserId,
        1,
        1,
      );
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load stories"));
      }
      // Staging sends `total` on `data` (a Laravel paginator); `meta` is kept
      // for the shape StoriesTab also accepts.
      const total = res.data?.meta?.total ?? res.data?.total;
      if (typeof total !== "number") return false;
      setStoriesCount(total);
      return true;
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getStoriesCount",
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  const getRoles = async (page: number = 1, search: string = "") => {
    try {
      if (page === 1) {
        // If searching, use dedicated searching flag to avoid overriding global loading
        if (search) setRolesSearching(true);
        else setRolesLoading(true);
      } else {
        setRolesLoadingMore(true);
      }
      setError(null);
      const res = await SellerDashboardService.getRoles(sellerId, page, search);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load roles"));
      }
      const rolesData = res.data?.shop_roles || res.data || [];
      if (page > 1) {
        setRoles((prev) => [
          ...prev,
          ...(Array.isArray(rolesData) ? rolesData : []),
        ]);
      } else {
        setRoles(Array.isArray(rolesData) ? rolesData : []);
      }
      setRolesMeta(res.data?.meta || null);
      setRolesPage(page);
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getRoles",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(error?.message || translateFunction("Failed to load roles"));
    } finally {
      if (page === 1) {
        if (search) setRolesSearching(false);
        else setRolesLoading(false);
      } else setRolesLoadingMore(false);
    }
  };

  const getRolesForChange = async (page: number = 1, search: string = "") => {
    try {
      if (page === 1) {
        if (search) setRolesForChangeSearching(true);
        else setRolesForChangeLoading(true);
      } else {
        setRolesForChangeLoadingMore(true);
      }
      setError(null);
      const res = await SellerDashboardService.getRoles(sellerId, page, search);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load roles"));
      }
      const rolesData = res.data?.shop_roles || res.data || [];
      if (page > 1) {
        setRolesForChange((prev) => [
          ...prev,
          ...(Array.isArray(rolesData) ? rolesData : []),
        ]);
      } else {
        setRolesForChange(Array.isArray(rolesData) ? rolesData : []);
      }
      setRolesForChangeMeta(res.data?.meta || null);
      setRolesForChangePage(page);
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getRolesForChange",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(error?.message || translateFunction("Failed to load roles"));
    } finally {
      if (page === 1) {
        if (search) setRolesForChangeSearching(false);
        else setRolesForChangeLoading(false);
      } else setRolesForChangeLoadingMore(false);
    }
  };

  const getUsers = async (page: number = 1) => {
    try {
      if (!canViewUsersList) return;
      if (page === 1) setUsersLoading(true);
      else setUsersLoadingMore(true);
      setUsersError(null);
      // extract language from path like `en-us` or `ar` segment
      const langSegment =
        (window.location.pathname.split("/")[1] || "").split("-")[1] ||
        (window.location.pathname.split("/")[1] || "").split("-")[0];
      const res = await SellerDashboardService.getUsers(
        sellerId,
        page,
        langSegment,
      );
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load users"));
      }
      const usersData = res.data?.users || res.data || [];
      if (page > 1) {
        setUsers((prev) => [
          ...prev,
          ...(Array.isArray(usersData) ? usersData : []),
        ]);
      } else {
        setUsers(Array.isArray(usersData) ? usersData : []);
      }
      setUsersMeta(res.data?.meta || null);
      setUsersPage(page);
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getUsers",
        error: error instanceof Error ? error.message : String(error),
      });
      setUsersError(
        error?.message || translateFunction("Failed to load users"),
      );
    } finally {
      if (page === 1) setUsersLoading(false);
      else setUsersLoadingMore(false);
    }
  };

  const handleDeleteUser = async (userId: number | string) => {
    try {
      setDeleteUserLoading(true);
      setUsersError(null);
      const res = await SellerDashboardService.deleteUser(userId, sellerId);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to delete user"));
      }
      setUsers((prev) => prev.filter((u) => String(u.id) !== String(userId)));
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.handleDeleteUser",
        error: error instanceof Error ? error.message : String(error),
      });
      setUsersError(
        error?.message || translateFunction("Failed to delete user"),
      );
    } finally {
      setDeleteUserLoading(false);
      setDeleteUserTarget(null);
    }
  };

  const handleUpdateUserRole = async (
    userId: number | string,
    roleId: number,
  ) => {
    try {
      setUsersError(null);
      const res = await SellerDashboardService.updateUserRole(
        { user_id: Number(userId), role_id: Number(roleId) },
        sellerId,
      );
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to update user role"));
      }
      // Update local users array with new role info (name from roles list)
      const roleObj = roles.find((r) => Number(r.id) === Number(roleId));
      setUsers((prev) =>
        prev.map((u) =>
          String(u.id) === String(userId)
            ? {
                ...u,
                role_id: Number(roleId),
                role: roleObj ? { id: roleObj.id, name: roleObj.name } : u.role,
                role_name: roleObj?.name || u.role?.name || u.role_name,
              }
            : u,
        ),
      );
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.handleUpdateUserRole",
        error: error instanceof Error ? error.message : String(error),
      });
      setUsersError(
        error?.message || translateFunction("Failed to update user role"),
      );
    }
  };

  const handleLeaveShop = async () => {
    try {
      setLeaveLoading(true);
      setUsersError(null);
      const res = await SellerDashboardService.leaveShop(sellerId);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to leave shop"));
      }
      // Left successfully — the shop is no longer accessible, so leave the
      // dashboard and send the user back to their shop picker. The navigation
      // itself is the success signal; keep the spinner up until it unloads.
      // The order pushes for this shop must stop on this device first.
      await unsubscribeShopOrderTopics(sellerId);
      window.location.href = `/${local}/sellerProfile`;
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.handleLeaveShop",
        error: error instanceof Error ? error.message : String(error),
      });
      setUsersError(error?.message || translateFunction("Failed to leave shop"));
      setShowLeaveConfirm(false);
      setLeaveLoading(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUserForm.phone || !addUserForm.role_id) {
      setError(translateFunction("Please fill in all fields"));
      return;
    }

    try {
      setAddUserLoading(true);
      setError(null);
      setAddUserSuccess(false);

      const res = await SellerDashboardService.addUserToShop({
        phone: addUserForm.phone,
        role_id: parseInt(addUserForm.role_id as string),
        seller_id: sellerId,
      });

      if (res.success || res.isSuccessful) {
        setAddUserSuccess(true);
        setAddUserForm({
          phone: "",
          role_id: "",
          seller_id: parseInt(sellerId) || 0,
        });
        getUsers();
        setTimeout(() => setAddUserSuccess(false), 3000);
      } else {
        throw new Error(res.message || translateFunction("Failed to add user"));
      }
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.handleAddUser",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(
        error?.message || translateFunction("Failed to add user to shop"),
      );
    } finally {
      setAddUserLoading(false);
    }
  };

  const getSellerPermissions = async () => {
    try {
      setError(null);
      // First try to use permissions from currentShop (from context)
      if (currentShop?.permissions && currentShop.permissions.length > 0) {
        setSellerPermissions(currentShop.permissions);
        setPermissionsReady(true);
        return;
      }
      // Fallback: fetch from API
      const res = await SellerDashboardService.getSellerPermissions(sellerId);
      if (!res?.success) {
        throw new Error(res?.message || translateFunction("Failed to load permissions"));
      }
      // API returns array of shops: [{ seller_id, shop_name, permissions: [...] }]
      const shopData = Array.isArray(res.data)
        ? res.data.find((shop: any) => shop.seller_id?.toString() === sellerId)
        : null;
      // A 200 that carries no entry for this shop is not "this seller has no
      // permissions" — it is a failure to answer for this shop. Left as an empty
      // list it reads as a refusal in every gated section below, which is the
      // one thing a permission error must never look like.
      if (!shopData && !currentShop?.permissions) {
        throw new Error(
          translateFunction("Failed to load permissions"),
        );
      }
      if (shopData) {
        setShopFromPermissions(shopData);
        if (shopData.shop_role) setCurrentRole(shopData.shop_role);
      }
      if (Array.isArray(res.data) && res.data.length > 0 && shopes.length === 0 && setShopes) {
        setShopes(res.data);
      }
      const permissions =
        shopData?.permissions || currentShop?.permissions || [];
      setSellerPermissions(Array.isArray(permissions) ? permissions : []);
      // The same answer carries the role, so take it here. Otherwise the only
      // writer is `initializeData`, which runs when the side menu opens — and a
      // seller who arrives on this URL directly (a pasted link, or a reload on
      // the Permissions tab) has an empty shop list and never opens the menu.
      // Their role banner then waits for a name that nothing is fetching.
      if (shopData?.shop_role) setCurrentRole(shopData.shop_role);
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.getSellerPermissions",
        error: error instanceof Error ? error.message : String(error),
      });
      setError(
        error?.message || translateFunction("Failed to load permissions"),
      );
      // Fallback to currentShop permissions if available
      if (currentShop?.permissions) {
        setSellerPermissions(currentShop.permissions);
      }
    } finally {
      // Ready either way: the sections must stop waiting. When this failed,
      // `error` is set and they show that instead of a refusal.
      setPermissionsReady(true);
    }
  };

  // Sync permissions from currentShop when available
  useEffect(() => {
    if (currentShop?.permissions && currentShop.permissions.length > 0) {
      setSellerPermissions(currentShop.permissions);
    }
  }, [currentShop]);

  useEffect(() => {
    if (sellerId) {
      // getSellerProducts();
      // getSellerBoutiques();
      // getRoles();
      // getUsers();
      // Only fetch permissions if not already available from currentShop
      if (!currentShop?.permissions || currentShop.permissions.length === 0) {
        getSellerPermissions();
      }
    }
  }, [sellerId]);

  useEffect(() => {
    if (activeTab === "users" && canViewUsersList) {
      // Roles are only needed for the add / change-role forms.
      if (canManageUsers && roles.length === 0) getRoles();
      if (users.length === 0) getUsers();
    }
  }, [activeTab, canViewUsersList, canManageUsers]);

  // A member who lost every order permission must stop getting the shop's
  // order pushes on this device. Permissions that failed to load are unknown,
  // not missing, so they are left alone.
  useEffect(() => {
    if (!permissionsReady || !sellerId || sellerPermissions.length === 0) return;
    if (!canViewOrders) void unsubscribeShopOrderTopics(sellerId);
  }, [permissionsReady, sellerId, sellerPermissions, canViewOrders]);

  // Debounced server-side search for roles (add user)
  useEffect(() => {
    if (activeTab === "users" && canManageUsers) {
      const handler = setTimeout(() => {
        // reset to page 1 whenever search changes
        getRoles(1, rolesQuery);
      }, 400);
      return () => clearTimeout(handler);
    }
  }, [rolesQuery, sellerId]);

  // Debounced server-side search for roles (change role)
  useEffect(() => {
    if (activeTab === "users" && canManageUsers) {
      const handler = setTimeout(() => {
        getRolesForChange(1, rolesForChangeQuery);
      }, 400);
      return () => clearTimeout(handler);
    }
  }, [rolesForChangeQuery, sellerId]);

  // Close per-user roles dropdown on outside click or Escape
  useEffect(() => {
    if (!rolesForChangeOpenUserId) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (!rolesForChangeRef.current) return;
      const target = e.target as Node;
      if (!rolesForChangeRef.current.contains(target)) {
        setRolesForChangeOpenUserId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRolesForChangeOpenUserId(null);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [rolesForChangeOpenUserId]);

  // Close menu on outside click or Escape
  useEffect(() => {

    if (!menuOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (!menuRef.current) return;
      const target = e.target as Node;
      if (!menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  // Fetch once per ARRIVAL, not once per empty list. The old guard here was
  // `sellerProducts.length === 0`, and because the list lives in
  // SellerProfileProvider — mounted in sellerProfile/layout.tsx, which does NOT
  // unmount when a detail route opens — a seller who edited a product came back
  // to the list they left. `fetchedThisMount` is empty on every arrival and
  // survives a tab switch (changeTab uses router.replace), so this asks once per
  // visit per list. See spec AC-1..AC-6.
  useEffect(() => {
    if (activeTab === "products" && canViewProducts) {
      fetchOnce(`${sellerId}:products`, () => getSellerProducts());
    }
  }, [activeTab, canViewProducts, sellerId]);

  // Lazily fetch per-product social counts for any products not yet loaded.
  // Permission-gated server-side (READ_COMMENTS); failures degrade silently to
  // zero-state without blocking the product grid.
  useEffect(() => {
    if (activeTab !== "products" || !canViewProducts || sellerProducts.length === 0)
      return;
    // The server action refuses without READ_COMMENTS; the card says so
    // instead of asking and showing dashes for ever.
    if (!canViewComments) return;
    // Asked-for ids are remembered, not just answered ones. This effect runs
    // twice per arrival — once against the list already held, then again when the
    // refetch swaps the array — and without this the second run repeats the whole
    // batch, which is an Elasticsearch aggregation per id.
    const missing = sellerProducts
      .map((p: any) => String(p.product_id ?? p.id ?? ""))
      .filter(
        (id) =>
          id && !productsSocial[id] && !requestedSocialIds.current.has(id),
      );
    if (missing.length === 0) return;
    missing.forEach((id) => requestedSocialIds.current.add(id));
    sellerCommentsService
      .GetProductsSocial(sellerId, missing)
      .then((res: any) => {
        if (res?.success && res.data) {
          setProductsSocial((prev) => ({ ...prev, ...res.data }));
        } else {
          // This service answers { success: false } instead of rejecting, so the
          // release has to happen here as well as in the catch — otherwise a
          // refused batch leaves those products stuck at zero for the whole mount.
          missing.forEach((id) => requestedSocialIds.current.delete(id));
        }
      })
      .catch((e: any) => {
        missing.forEach((id) => requestedSocialIds.current.delete(id));
        LogError({
          scenario: "SellerDashboard.getProductsSocial",
          error: e instanceof Error ? e.message : String(e),
        });
      });
    // productsSocial intentionally omitted from deps — it's updated here and
    // re-including it would re-trigger after every successful batch.
  }, [activeTab, canViewProducts, canViewComments, sellerProducts, sellerId]);

  useEffect(() => {
    if (activeTab === "boutiques" && canViewBoutiques) {
      fetchOnce(`${sellerId}:boutiques`, () => getSellerBoutiques());
    }
  }, [activeTab, canViewBoutiques, sellerId]);

  // The carts tab has no arrival fetch here. CartsTab loads GET /shop/carts
  // page 1 itself and reports the total through this function. The function
  // also marks the side-menu count as loaded, so opening the menu does not ask
  // for the same page again. `useCallback` keeps the function the same between
  // renders, because CartsTab fetches again when it changes.
  const handleActiveCartsCount = useCallback(
    (count: number) => {
      setActiveCartsCount(count);
      fetchedThisMount.current.set(
        `${sellerId}:carts-count`,
        Promise.resolve(true),
      );
    },
    [sellerId],
  );

  // Same idea for stories: StoriesTab reports the total it loaded (and the new
  // one after an upload or a delete). The side menu then reuses it and does not
  // ask the stories server again.
  const handleStoriesCount = useCallback(
    (count: number) => {
      setStoriesCount(count);
      fetchedThisMount.current.set(
        `${sellerId}:stories-count`,
        Promise.resolve(true),
      );
    },
    [sellerId],
  );

  // The home Stories tile shows the count too, so it is loaded when the home
  // screen opens, not only when the side menu opens. `fetchOnce` shares the
  // call with the side menu.
  useEffect(() => {
    if (activeTab !== "none" || !permissionsReady || !canViewStories) return;
    void fetchOnce(`${sellerId}:stories-count`, () => getStoriesCount());
  }, [activeTab, permissionsReady, canViewStories, sellerId]);

  useEffect(() => {
    if (
      activeTab === "permissions" &&
      canViewPermissions &&
      sellerPermissions.length === 0
    ) {
      getSellerPermissions();
    }
  }, [activeTab, canViewPermissions, sellerId]);
  const [loadingSideBar, setLoadingSideBar] = useState(false);
  // `fetchOnce` answers a boolean, so the shops response itself is kept here for
  // the caller that needs the payload rather than the verdict.
  const shopesRef = useRef<any>(null);
  const initializeData = async () => {
    setLoadingSideBar(true);
    try {
      // All go through `fetchOnce`. This runs on EVERY menu open, so
      // without it the fifth open costs a fifth round of calls — and it could
      // start a second products fetch while the arrival one was still open, with
      // the slower answer overwriting the fresher list.
      //
      // The list calls keep their permission check here as well as inside
      // the fetcher: entering `fetchOnce` unpermitted would store a key for a
      // fetch that never happens, and the section would then wait for a list
      // that is never coming.
      //
      // The results are unused, but the calls are not: they fill
      // `sellerProducts` / `sellerBoutiques` / `activeCartsCount` /
      // `storiesCount`, which the side-menu count badges below read.
      const [, , , , ShopesRes] = await Promise.all([
        canViewProducts
          ? fetchOnce(`${sellerId}:products`, () => getSellerProducts())
          : Promise.resolve(false),
        canViewBoutiques
          ? fetchOnce(`${sellerId}:boutiques`, () => getSellerBoutiques())
          : Promise.resolve(false),
        canViewCarts
          ? fetchOnce(`${sellerId}:carts-count`, () => getActiveCartsCount())
          : Promise.resolve(false),
        canViewStories
          ? fetchOnce(`${sellerId}:stories-count`, () => getStoriesCount())
          : Promise.resolve(false),
        fetchOnce(`${sellerId}:shopes`, async () => {
          const res = await SellerDashboardService.getShopes(true);
          shopesRef.current = res;
          return !!res?.success;
        }).then(() => shopesRef.current),
      ]);
      // getShopes goes through fetchData (returns { success: false } on failure
      // instead of throwing) — surface that so it's logged rather than silently
      // leaving the current role unset.
      if (!ShopesRes?.success) {
        throw new Error(ShopesRes?.message || "Failed to fetch seller shops");
      }
      if (Array.isArray(ShopesRes.data) && ShopesRes.data.length > 0 && setShopes) {
        setShopes(ShopesRes.data);
        const freshShop = ShopesRes.data.find(
          (s: any) => s.seller_id?.toString() === sellerId,
        );
        if (freshShop) {
          setShopFromPermissions((prev: any) => ({ ...prev, ...freshShop }));
        }
      }
      const isSuperAdmin = sellerPermissions.includes("SUPER_ADMIN");
      if (isSuperAdmin) {
        setCurrentRole("Super Admin");
      } else {
        setCurrentRole(
          ShopesRes.data?.find(
            (s: any) => s.seller_id?.toString() === sellerId,
          )?.shop_role,
        );
      }
    } catch (error: any) {
      LogError({
        scenario: "SellerDashboard.initializeData",
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setLoadingSideBar(false);
    }
  };
  useEffect(() => {
    if (menuOpen) initializeData();
  }, [menuOpen]);
  const groupedPermissions = useMemo(() => {
    const groups: Record<string, string[]> = {};
    sellerPermissions.forEach((permission) => {
      const group = getPermissionGroup(permission);
      if (!groups[group]) {
        groups[group] = [];
      }
      groups[group].push(permission);
    });
    return groups;
  }, [sellerPermissions]);

  const renderProducts = () => {
    if (!permissionsReady) return <InlineSkeleton />;

    // Before the refusal, not after it: when the permission list itself failed to
    // load, `sellerPermissions` is empty and every `hasPermission` answers false —
    // so a permitted seller would be told they are not.
    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;

    if (!canViewProducts)
      return (
        <AccessDenied
          message={translateFunction(
            "You don't have permission to view products",
          )}
        />
      );

    if (productsLoading && sellerProducts.length === 0)
      return <ProductGridSkeleton />;

    if (error && sellerProducts.length === 0)
      return <ErrorState message={error} onRetry={() => getSellerProducts(1)} />;

    // The "in customers' carts" filter. Only a seller who may see carts gets
    // it. Picking a filter loads page 1 of the filtered list.
    const cartFilterControl = canViewCarts ? (
      <div data-pw="seller-products-cart-filter" className="flex overflow-x-auto">
        <Segmented<ProductsCartFilter>
          value={productsCartFilter}
          options={[
            { value: "all", label: translateFunction("All") },
            { value: "any", label: translateFunction("In customers' carts") },
            { value: "old_price", label: translateFunction("Old price in carts") },
          ]}
          onChange={(value) => {
            // The filter changes when its list arrives (getSellerProducts).
            getSellerProducts(1, value);
          }}
        />
      </div>
    ) : null;

    // A filter that matches nothing is not an empty shop: keep the filter on
    // screen so the seller can go back to "All", and offer no "add product".
    if (sellerProducts.length === 0 && productsCartFilter !== "all")
      return (
        <div className="space-y-4">
          {cartFilterControl}
          <EmptyState
            icon="carts"
            title={translateFunction("No products in customers' carts")}
          />
        </div>
      );

    if (sellerProducts.length === 0)
      return (
        <div>
          <EmptyState
            icon="products"
            title={translateFunction("No products found")}
            subtitle={translateFunction(
              "Products added to this shop will appear here.",
            )}
          />
          {hasPermission("CREATE_PRODUCT") && (
            <div className="flex justify-center flex-wrap gap-2 mt-4">
              <Link
                href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/products/new`}
                onClick={handleCardNavigate}
                className="inline-flex items-center gap-1.5 h-[40px] px-5 rounded-[12px] bg-[#5d5d5d] text-white text-[14px] medium hover:bg-[#4d4d4d] transition-colors active:scale-[0.98]"
              >
                + {translateFunction("Add your first product")}
              </Link>
              <button
                type="button"
                data-pw="seller-add-with-ai"
                onClick={() => setAiDialogOpen(true)}
                className="inline-flex items-center gap-1.5 h-[40px] px-5 rounded-[12px] bg-white text-[#388CFF] border border-[#388CFF] text-[14px] medium hover:bg-[#388CFF]/[0.06] transition-colors active:scale-[0.98]"
              >
                {translateFunction("Add with AI")}
              </button>
            </div>
          )}
        </div>
      );

    return (
      <>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SectionHeader
            icon="products"
            title={translateFunction("Products")}
            count={productsMeta?.total ?? sellerProducts.length}
          />
          {hasPermission("CREATE_PRODUCT") && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-pw="seller-add-with-ai"
                onClick={() => setAiDialogOpen(true)}
                className="inline-flex items-center gap-1.5 h-[38px] px-4 rounded-[12px] bg-white text-[#388CFF] border border-[#388CFF] text-[13px] medium hover:bg-[#388CFF]/[0.06] transition-colors active:scale-[0.98]"
              >
                {translateFunction("Add with AI")}
              </button>
              <Link
                href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/products/new`}
                onClick={handleCardNavigate}
                className="inline-flex items-center gap-1.5 h-[38px] px-4 rounded-[12px] bg-[#5d5d5d] text-white text-[13px] medium hover:bg-[#4d4d4d] transition-colors active:scale-[0.98]"
              >
                + {translateFunction("Add Product")}
              </Link>
            </div>
          )}
        </div>
        {cartFilterControl}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
          {sellerProducts.map((product: any) => (
            <Link
              key={product.product_id || product.id}
              data-pw="seller-product-card"
              data-product-id={product.product_id || product.id}
              href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/products/${product.product_id || product.id}`}
              onClick={handleCardNavigate}
              className="group block bg-white rounded-[16px] overflow-hidden border border-[#ededed] hover:border-transparent hover:shadow-[0_10px_28px_rgba(0,0,0,0.10)] hover:-translate-y-1 transition-all duration-300"
            >
              <div className="relative w-full aspect-[4/5] bg-[#f0f0f0] overflow-hidden">
                {product.images?.[0] ? (
                  <img
                    src={getConfiguredImage({
                      src: GetImageUrl(
                        typeof product.images[0] === "string"
                          ? product.images[0]
                          : product.images[0]?.file_path || product.images[0],
                      ),
                      width: 240,
                      height: 300,
                      q: 75,
                    })}
                    alt={product.name || "Product"}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#c4c2c2] gap-1.5">
                    <DashIcon name="gallery" size={30} strokeWidth={1.4} />
                    <span className="text-[11px]">
                      {translateFunction("No Image")}
                    </span>
                  </div>
                )}
                {product.status !== undefined && (
                  <span
                    data-pw="seller-product-status"
                    data-status={product.status}
                    className={`absolute top-2.5 ${isRtl ? "right-2.5" : "left-2.5"} inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] semibold backdrop-blur-md ${
                      product.status === 1
                        ? "bg-white/85 text-[#2ea84f]"
                        : "bg-white/85 text-[#8e8e8e]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        product.status === 1 ? "bg-[#2ea84f]" : "bg-[#c4c2c2]"
                      }`}
                    />
                    {product.status === 1
                      ? translateFunction("Active")
                      : translateFunction("Inactive")}
                  </span>
                )}
                {(canViewCarts || canViewProductOrders) && (
                  <div
                    className={`absolute top-2.5 ${
                      isRtl ? "left-2.5 items-start" : "right-2.5 items-end"
                    } flex flex-col gap-1.5 z-10`}
                  >
                    {canViewCarts && (
                      <button
                        type="button"
                        data-pw="seller-product-carts-btn"
                        title={translateFunction("View Carts")}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setProductCartsTarget(productModalTarget(product));
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] semibold backdrop-blur-md bg-white/85 text-[#5d5d5d] hover:bg-white hover:text-[#1d1d1d] shadow-xs transition-colors"
                      >
                        <DashIcon name="carts" size={12} />
                        <span>
                          {translateFunction("Carts")}
                          {/* null = the seller may not see carts; 0 = no cart. */}
                          {typeof product.carts_count === "number" &&
                          product.carts_count > 0
                            ? ` · ${product.carts_count}`
                            : ""}
                        </span>
                      </button>
                    )}
                    {canViewCarts &&
                      typeof product.old_price_carts_count === "number" &&
                      product.old_price_carts_count > 0 && (
                        <span
                          data-pw="seller-product-old-price-carts"
                          className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] semibold backdrop-blur-md bg-[#FFF3E8]/90 text-[#FF6200]"
                        >
                          {translateFunction("{count} at the old price").replace(
                            "{count}",
                            String(product.old_price_carts_count),
                          )}
                        </span>
                      )}
                    {canViewProductOrders && (
                      <button
                        type="button"
                        data-pw="seller-product-orders-btn"
                        title={translateFunction("View Orders")}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setProductOrdersTarget(productModalTarget(product));
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] semibold backdrop-blur-md bg-white/85 text-[#5d5d5d] hover:bg-white hover:text-[#1d1d1d] shadow-xs transition-colors"
                      >
                        <DashIcon name="orders" size={12} />
                        <span>{translateFunction("Orders")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="p-3.5">
                {product.categories?.[0]?.name && (
                  <p className="text-[10px] uppercase tracking-[0.08em] medium text-[#8e8e8e] mb-1 truncate">
                    {product.categories[0].name}
                  </p>
                )}
                <h3 className="text-[13px] semibold text-[#3c3c3c] leading-snug mb-2.5 line-clamp-2 min-h-[34px]">
                  {product.name || translateFunction("Unnamed Product")}
                </h3>
                <div className="flex items-end justify-between gap-2 pt-2.5 border-t border-[#f4f4f4]">
                  {product.unit_price !== undefined &&
                  product.unit_price !== null ? (
                    <p
                      data-pw="seller-product-price"
                      className="text-[16px] bold text-[#3c3c3c] leading-none"
                    >
                      {Number(product.unit_price).toFixed(2)}
                      {shopCurrency && (
                        <span className="text-[10px] text-[#8e8e8e] ms-1 regular">
                          {shopCurrency}
                        </span>
                      )}
                    </p>
                  ) : (
                    <span />
                  )}
                  {product.current_stock !== undefined && (
                    <span
                      data-pw="seller-product-stock"
                      data-stock={product.current_stock}
                      className={`shrink-0 inline-flex items-center px-2 py-1 rounded-full text-[10px] semibold ${
                        product.current_stock === 0
                          ? "bg-[#fff1f1] text-[#f85555]"
                          : product.current_stock <= 5
                            ? "bg-[#fbf6e6] text-[#b8860b]"
                            : "bg-[#f4f4f4] text-[#8e8e8e]"
                      }`}
                    >
                      {product.current_stock === 0
                        ? translateFunction("Out of stock")
                        : `${product.current_stock} ${translateFunction("in stock")}`}
                    </span>
                  )}
                </div>
                {/* Social stats — reactions / questions / reviews / shares.
                    "—" until the permission-gated counts arrive. */}
                {(() => {
                  if (!canViewComments)
                    return (
                      <p
                        data-pw="seller-product-stats-denied"
                        className="mt-2.5 pt-2.5 border-t border-[#f4f4f4] text-[11px] text-[#b8b8b8]"
                      >
                        {translateFunction(
                          "Comment counts need the comments permission",
                        )}
                      </p>
                    );
                  const s =
                    productsSocial[String(product.product_id ?? product.id)];
                  const stats = [
                    {
                      icon: "heart",
                      value: s?.total_reactions,
                      label: translateFunction("Reactions"),
                    },
                    {
                      icon: "comments",
                      value: s?.total_fqa,
                      label: translateFunction("Questions"),
                    },
                    {
                      icon: "star",
                      value: s?.total_reviews,
                      label: translateFunction("Reviews"),
                    },
                    {
                      icon: "share",
                      value: s?.total_shares,
                      label: translateFunction("Shares"),
                    },
                  ];
                  return (
                    <div className="flex items-center justify-between gap-1 mt-2.5 pt-2.5 border-t border-[#f4f4f4]">
                      {stats.map((st) => (
                        <span
                          key={st.icon}
                          title={st.label}
                          data-pw="seller-product-stat"
                          data-stat={st.icon}
                          // Empty until the permission-gated counts arrive. That
                          // is a different thing from a count of zero, and the
                          // card draws both as a dash.
                          data-value={s ? String(st.value ?? 0) : ""}
                          className="inline-flex items-center gap-1 text-[11px] text-[#8e8e8e]"
                        >
                          <DashIcon
                            name={st.icon as IconName}
                            size={14}
                            strokeWidth={1.6}
                          />
                          {s ? (st.value ?? 0) : "—"}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </Link>
          ))}
        </div>
        {productsMeta && productsMeta.last_page > 1 && (
          <Pagination
            current={productsMeta.current_page || currentPage}
            last={productsMeta.last_page}
            disabled={productsLoading}
            isRtl={isRtl}
            onPrev={() => getSellerProducts(currentPage - 1)}
            onNext={() => getSellerProducts(currentPage + 1)}
          />
        )}
      </>
    );
  };

  const renderBoutiques = () => {
    if (!permissionsReady) return <InlineSkeleton />;

    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;

    if (!canViewBoutiques)
      return (
        <AccessDenied
          message={translateFunction(
            "You don't have permission to view boutiques",
          )}
        />
      );

    if (boutiquesLoading && (!sellerBoutiques || sellerBoutiques.length === 0))
      return <BoutiqueGridSkeleton />;

    if (error && (!sellerBoutiques || sellerBoutiques.length === 0))
      return <ErrorState message={error} onRetry={getSellerBoutiques} />;

    if (!sellerBoutiques || sellerBoutiques.length === 0)
      return (
        <div>
          <EmptyState
            icon="boutiques"
            title={translateFunction("No boutiques found")}
            subtitle={translateFunction(
              "Boutiques created for this shop will appear here.",
            )}
          />
          {hasPermission("CREATE_BUTIKS") && (
            <div className="flex justify-center mt-4">
              <Link
                href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/boutiques/new`}
                onClick={handleCardNavigate}
                className="inline-flex items-center gap-1.5 h-[40px] px-5 rounded-[12px] bg-[#5d5d5d] text-white text-[14px] medium hover:bg-[#4d4d4d] transition-colors active:scale-[0.98]"
              >
                + {translateFunction("Add your first boutique")}
              </Link>
            </div>
          )}
        </div>
      );

    return (
      <>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SectionHeader
            icon="boutiques"
            title={translateFunction("Boutiques")}
            count={sellerBoutiques.length}
          />
          {hasPermission("CREATE_BUTIKS") && (
            <Link
              href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/boutiques/new`}
              onClick={handleCardNavigate}
              className="inline-flex items-center gap-1.5 h-[38px] px-4 rounded-[12px] bg-[#5d5d5d] text-white text-[13px] medium hover:bg-[#4d4d4d] transition-colors active:scale-[0.98]"
            >
              + {translateFunction("Add Boutique")}
            </Link>
          )}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4 mt-4">
          {sellerBoutiques.map((boutique: any) => (
            <Link
              key={boutique.id}
              href={`/${local}/sellerProfile/sellerDashboard/${sellerId}/boutiques/${boutique.id}`}
              onClick={handleCardNavigate}
              className="group block bg-white rounded-[16px] overflow-hidden border border-[#ededed] hover:border-transparent hover:shadow-[0_10px_28px_rgba(0,0,0,0.10)] hover:-translate-y-1 transition-all duration-300"
            >
              <div className="relative w-full h-[160px] bg-[#f0f0f0] overflow-hidden">
                {boutique.icon ? (
                  <img
                    src={getConfiguredImage({
                      src: GetImageUrl(boutique.icon),
                      width: 400,
                      height: 160,
                      q: 75,
                    })}
                    alt={boutique.name || "Boutique"}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#c4c2c2] gap-1.5">
                    <DashIcon name="boutiques" size={30} strokeWidth={1.4} />
                    <span className="text-[11px]">
                      {translateFunction("No Image")}
                    </span>
                  </div>
                )}
                {/* Scrim + overlaid title */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent pointer-events-none" />
                {boutique.status !== undefined && (
                  <span
                    className={`absolute top-2.5 ${isRtl ? "right-2.5" : "left-2.5"} inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] semibold backdrop-blur-md ${
                      boutique.status === 1
                        ? "bg-white/85 text-[#2ea84f]"
                        : "bg-white/85 text-[#8e8e8e]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        boutique.status === 1 ? "bg-[#2ea84f]" : "bg-[#c4c2c2]"
                      }`}
                    />
                    {boutique.status === 1
                      ? translateFunction("Active")
                      : translateFunction("Inactive")}
                  </span>
                )}
                <h3 className="absolute inset-x-0 bottom-0 p-3.5 text-[15px] bold text-white line-clamp-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.4)]">
                  {boutique.name || translateFunction("Unnamed Boutique")}
                </h3>
              </div>
              <div className="p-4 space-y-2.5">
                {boutique.description ? (
                  <p className="text-[12px] text-[#8e8e8e] leading-relaxed line-clamp-2 min-h-[34px]">
                    {boutique.description
                      .replace(/<[^>]*>/g, "")
                      .substring(0, 100)}
                    {boutique.description.replace(/<[^>]*>/g, "").length > 100 &&
                      "..."}
                  </p>
                ) : (
                  <p className="text-[12px] text-[#c4c2c2] italic min-h-[34px]">
                    {translateFunction("No description")}
                  </p>
                )}
                {boutique.slug && (
                  <span className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-full bg-[#388CFF]/[0.08] text-[#388CFF] text-[11px] medium">
                    <DashIcon name="link" size={12} />
                    <span className="truncate">/{boutique.slug}</span>
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </>
    );
  };
  
  const [currentRole,setCurrentRole]=useState(shopes.find((s)=>s.seller_id?.toString()===sellerId)?.shop_role);

  const showRoleInfo = () => {
    const isSuperAdmin = sellerPermissions.includes("SUPER_ADMIN");

    if (isSuperAdmin) {
      return (
        <div className="flex items-center gap-3 p-4 rounded-[15px] mb-6 bg-[#5d5d5d] text-white">
          <span className="shrink-0">
            <DashIcon name="star" size={24} />
          </span>
          <div>
            <h3 className="text-[16px] bold">
              {translateFunction("Super Admin")}
            </h3>
            <p className="text-[12px] opacity-90">
              {translateFunction("You have full access to all features")}
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-3 p-4 rounded-[15px] mb-6 bg-[#f8f8f8] border border-[#ededed]">
        <span className="shrink-0 text-[#5d5d5d]">
          <DashIcon name="role" size={22} />
        </span>
        <div>
          <h3 className="text-[16px] semibold text-[#3c3c3c]">
            {currentRole || translateFunction("Member")}
          </h3>
          <p className="text-[12px] text-[#8e8e8e]">
            {translateFunction("Your role in this shop")}
          </p>
        </div>
      </div>
    );
  };
  const renderPermissions = () => {
    if (!permissionsReady) return <ListRowsSkeleton />;

    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;

    if (sellerPermissions.length === 0)
      return (
        <EmptyState
          icon="permissions"
          title={translateFunction("No permissions assigned")}
        />
      );

    return (
      <div className="space-y-5">
        {/* No spinner here. The role arrives in the same answer as the
            permissions, and this whole section already waits on
            `permissionsReady` above — so by now the role is either known or
            nobody is going to send it, and a spinner would simply never
            stop. `showRoleInfo` names the fallback. */}
        {showRoleInfo()}

        {Object.entries(groupedPermissions).map(([group, permissions]) => (
          <DashCard key={group}>
            <h3 className="text-[15px] semibold text-[#3c3c3c] mb-4 pb-3 border-b border-[#ededed] flex items-center gap-2">
              <span className="text-[#5d5d5d]">
                <DashIcon name="permissions" size={18} />
              </span>
              {translateFunction(getPermissionGroupLabel(group))}
            </h3>
            <div className="flex flex-wrap gap-2">
              {permissions.map((permission) => (
                <span
                  key={permission}
                  className="px-3 py-1.5 rounded-full bg-[#388CFF]/[0.08] text-[#388CFF] border border-[#388CFF]/20 text-[12px] medium"
                >
                  {formatPermissionName(permission)}
                </span>
              ))}
            </div>
          </DashCard>
        ))}
      </div>
    );
  };

  const renderUsers = () => {
    if (!permissionsReady) return <InlineSkeleton />;

    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;

    // READ_EMPLOYEES alone opens the list below, read-only. Adding a member
    // needs USER_MANAGEMENT_ACCESS; changing a role or removing a member needs
    // SUPER_ADMIN.
    if (!canViewUsersList)
      return (
        <AccessDenied
          message={translateFunction(
            "You don't have permission to manage users",
          )}
        />
      );

    return (
      <div className="space-y-5">
        {/* Add User Form */}
        {canManageUsers && (
        <DashCard>
          <SectionHeader
            icon="plus"
            title={translateFunction("Add User to Shop")}
          />

          {addUserSuccess && (
            <InlineAlert tone="success">
              {translateFunction("User added successfully!")}
            </InlineAlert>
          )}

          {error && activeTab === "users" && (
            <InlineAlert tone="error">{error}</InlineAlert>
          )}

          <form onSubmit={handleAddUser} className="space-y-4">
            <DashField
              label={translateFunction("Phone Number")}
              hint={translateFunction(
                "Format: +(country_code)XXX (e.g., +9611234567)",
              )}
            >
              <input
                type="text"
                value={addUserForm.phone}
                onChange={(e) =>
                  setAddUserForm({ ...addUserForm, phone: e.target.value })
                }
                placeholder={translateFunction("+(country_code)XXX")}
                className={dashInputClass}
                required
              />
            </DashField>

            <DashField label={translateFunction("Role")}>
              <div className="relative">
                <input
                  type="text"
                  value={rolesQuery}
                  onChange={(e) => {
                    setRolesQuery(e.target.value);
                    // clear selected role id when user types
                    setAddUserForm({ ...addUserForm, role_id: "" });
                    setRolesPage(1);
                  }}
                  onFocus={() => setRolesDropdownOpen(true)}
                  onBlur={() =>
                    setTimeout(() => setRolesDropdownOpen(false), 150)
                  }
                  placeholder={translateFunction("Search roles...")}
                  className={dashInputClass}
                  aria-autocomplete="list"
                />

                {rolesDropdownOpen && (
                  <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-[#ededed] rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.12)] max-h-48 overflow-auto">
                    {rolesSearching && roles.length === 0 ? (
                      <div className="flex items-center gap-2 p-3">
                        <Spinner />
                        <span className="text-[14px] text-[#8D8D8D]">
                          {translateFunction("Searching roles...")}
                        </span>
                      </div>
                    ) : rolesLoading && roles.length === 0 ? (
                      <div className="flex items-center gap-2 p-3">
                        <Spinner />
                        <span className="text-[14px] text-[#8D8D8D]">
                          {translateFunction("Loading roles...")}
                        </span>
                      </div>
                    ) : roles.length === 0 ? (
                      <div className="p-3 text-[14px] text-[#8D8D8D]">
                        {translateFunction("No roles found")}
                      </div>
                    ) : (
                      <>
                        {roles.map((role: any) => (
                          <div
                            key={role.id}
                            onMouseDown={() => {
                              // use onMouseDown to avoid losing click to blur
                              setAddUserForm({
                                ...addUserForm,
                                role_id: String(role.id),
                              });
                              setRolesQuery(role.name);
                              setRolesDropdownOpen(false);
                            }}
                            className="px-4 py-2.5 text-[13px] text-[#3c3c3c] hover:bg-[#f5f5f5] cursor-pointer"
                          >
                            {role.name} : {role.description}
                          </div>
                        ))}

                        {rolesMeta?.has_more_pages && (
                          <div className="flex justify-end p-2 border-t">
                            <button
                              onMouseDown={(e) => {
                                // keep input focused (avoid onBlur closing the
                                // dropdown) and stop the outside-click handler
                                e.preventDefault();
                                e.stopPropagation();
                                getRoles(rolesPage + 1, rolesQuery);
                              }}
                              className="px-3 py-1.5 text-[12px] medium text-[#388CFF] bg-white border border-[#388CFF] rounded-[10px] hover:bg-[#388CFF]/[0.06]"
                              disabled={rolesLoadingMore}
                            >
                              {rolesLoadingMore ? (
                                <Spinner />
                              ) : (
                                translateFunction("Load more roles")
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Hidden select for form validation (keeps required behavior) */}
                <select
                  value={addUserForm.role_id}
                  onChange={(e) =>
                    setAddUserForm({ ...addUserForm, role_id: e.target.value })
                  }
                  className="hidden"
                  required
                >
                  <option value="">{translateFunction("Select a role")}</option>
                  {roles.map((role: any) => (
                    <option key={role.id} value={role.id}>
                      {role.name} : {role.description}
                    </option>
                  ))}
                </select>
              </div>
            </DashField>

            <DashField label={translateFunction("Seller ID")}>
              <input
                type="number"
                value={addUserForm.seller_id}
                onChange={(e) =>
                  setAddUserForm({
                    ...addUserForm,
                    seller_id: parseInt(e.target.value) || 0,
                  })
                }
                className={`${dashInputClass} bg-[#f2f2f2] text-[#8e8e8e]`}
                readOnly
                disabled
              />
            </DashField>

            <DashButton
              type="submit"
              fullWidth
              icon="plus"
              loading={addUserLoading}
              disabled={!addUserForm.phone || !addUserForm.role_id}
            >
              {addUserLoading
                ? translateFunction("Adding User...")
                : translateFunction("Add User")}
            </DashButton>
          </form>
        </DashCard>
        )}

        {/* Available Roles List
        <div className="bg-white rounded-[15px] shadow-md p-6">
          <h2 className="text-[20px] font-bold text-[#1d1d1d] mb-4">
            Available Roles
          </h2>
          {rolesLoading && roles.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <Spinner />
              <span className="ml-3 text-[#3c3c3c]">{translateFunction("Loading roles...")}</span>
            </div>
          ) : roles.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <p className="text-[#8D8D8D]">{translateFunction("No roles available")}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {roles.map((role: any) => (
                  <div
                    key={role.id}
                    className="p-4 border border-gray-200 rounded-lg hover:shadow-md transition-shadow"
                  >
                    <h3 className="text-[16px] font-semibold text-[#1d1d1d] mb-1">
                      {role.name}
                    </h3>
                    <p className="text-[12px] text-[#8D8D8D]">
                      {role.description}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div> */}
        {/* Users list */}
        {canViewUsersList && (
          <DashCard>
            <SectionHeader
              icon="users"
              title={translateFunction("Users")}
              count={usersMeta?.total ?? users.length}
            />

            {usersLoading && users.length === 0 ? (
              <ListRowsSkeleton />
            ) : users.length === 0 ? (
              <EmptyState
                icon="users"
                title={translateFunction("No users found")}
              />
            ) : (
              <div className="overflow-auto mb-[100px]">
                <table className="w-full text-start mb-[300px]">
                  <thead>
                    <tr>
                      <th className="py-3 px-3 text-[12px] semibold text-[#8e8e8e]">
                        {translateFunction("Name")}
                      </th>
                      <th className="py-3 px-3 text-[12px] semibold text-[#8e8e8e]">
                        {translateFunction("Phone Number")}
                      </th>
                      <th className="py-3 px-3 text-[12px] semibold text-[#8e8e8e]">{translateFunction("Role")}</th>
                      <th className="py-3 px-3 text-[12px] semibold text-[#8e8e8e]">
                        {translateFunction("Actions")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="p-2">
                    {users.map((user: any) => (
                      <tr key={user.id} className="border-t border-[#ededed]">
                        <td className="py-3 px-3 text-[14px] text-[#3c3c3c] align-top">{user.name || "-"}</td>
                        <td className="py-3 px-3 text-[14px] text-[#3c3c3c] align-top whitespace-nowrap">
                          <span dir="ltr">{user.phone || "-"}</span>
                        </td>
                        <td className="py-3 px-3 text-[14px] text-[#3c3c3c] align-top">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] text-[#505050]">
                              {user.role?.name ||
                                user.role_name ||
                                (typeof user.role === "string"
                                  ? user.role
                                  : "-")}
                            </span>
                            {hasPermission("SUPER_ADMIN") && (
                              <div className="relative ms-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const uid = String(user.id);
                                    if (rolesForChangeOpenUserId === uid) {
                                      setRolesForChangeOpenUserId(null);
                                      return;
                                    }
                                    setRolesForChangeOpenUserId(uid);
                                    setRolesForChangeQuery("");
                                    if (rolesForChange.length === 0)
                                      getRolesForChange();
                                  }}
                                  className="px-2.5 py-1 text-[12px] medium text-[#388CFF] border border-[#388CFF] rounded-[10px] hover:bg-[#388CFF]/[0.06]"
                                >
                                  {translateFunction("Change Role")}
                                </button>

                                {rolesForChangeOpenUserId ===
                                  String(user.id) && (
                                  <div
                                    ref={rolesForChangeRef}
                                    className={`absolute z-50 ${isRtl ? "left-0" : "right-0"} mt-1 w-56 bg-white border border-[#ededed] rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.12)] max-h-48 overflow-auto`}
                                  >
                                    <input
                                      type="text"
                                      value={rolesForChangeQuery}
                                      onChange={(e) => {
                                        setRolesForChangeQuery(e.target.value);
                                        setRolesForChangePage(1);
                                      }}
                                      onFocus={() => {
                                        if (rolesForChange.length === 0)
                                          getRolesForChange(
                                            1,
                                            rolesForChangeQuery,
                                          );
                                      }}
                                      className="w-full px-3 py-2.5 text-[13px] text-[#3c3c3c] border-b border-[#ededed] outline-none placeholder:text-[#b8b8b8]"
                                      placeholder={translateFunction(
                                        "Search roles...",
                                      )}
                                    />

                                    {rolesForChangeSearching &&
                                    rolesForChange.length === 0 ? (
                                      <div className="flex items-center gap-2 p-3">
                                        <Spinner />
                                        <span className="text-[14px] text-[#8D8D8D]">
                                          {translateFunction(
                                            "Searching roles...",
                                          )}
                                        </span>
                                      </div>
                                    ) : rolesForChangeLoading &&
                                      rolesForChange.length === 0 ? (
                                      <div className="flex items-center gap-2 p-3">
                                        <Spinner />
                                        <span className="text-[14px] text-[#8D8D8D]">
                                          {translateFunction(
                                            "Loading roles...",
                                          )}
                                        </span>
                                      </div>
                                    ) : rolesForChange.length === 0 ? (
                                      <div className="p-3 text-[14px] text-[#8D8D8D]">
                                        {translateFunction("No roles found")}
                                      </div>
                                    ) : (
                                      <>
                                        {rolesForChange.map((r: any) => (
                                          <div
                                            key={r.id}
                                            onMouseDown={() => {
                                              handleUpdateUserRole(
                                                user.id,
                                                Number(r.id),
                                              );
                                              setRolesForChangeOpenUserId(null);
                                            }}
                                            className="px-4 py-2.5 text-[13px] text-[#3c3c3c] hover:bg-[#f5f5f5] cursor-pointer"
                                          >
                                            {r.name} : {r.description}
                                          </div>
                                        ))}

                                        {rolesForChangeMeta?.has_more_pages && (
                                          <div className="flex justify-end p-2 border-t">
                                            <button
                                              onMouseDown={(e) => {
                                                // stop the document outside-click
                                                // handler from closing the dropdown
                                                // when the button re-renders into a
                                                // spinner (detaches the click target)
                                                e.preventDefault();
                                                e.stopPropagation();
                                                getRolesForChange(
                                                  rolesForChangePage + 1,
                                                  rolesForChangeQuery,
                                                );
                                              }}
                                              className="px-3 py-1.5 text-[12px] medium text-[#388CFF] bg-white border border-[#388CFF] rounded-[10px] hover:bg-[#388CFF]/[0.06]"
                                              disabled={
                                                rolesForChangeLoadingMore
                                              }
                                            >
                                              {rolesForChangeLoadingMore ? (
                                                <Spinner />
                                              ) : (
                                                translateFunction("Load more")
                                              )}
                                            </button>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[14px] text-[#3c3c3c] align-top">
                          <div className="flex items-center gap-2">
                            {hasPermission("SUPER_ADMIN") && (
                              <DashButton
                                variant="danger"
                               
                                icon="trash"
                                onClick={() => setDeleteUserTarget(user)}
                              >
                                {translateFunction("Delete")}
                              </DashButton>
                            )}
                            {String(user.id) === String(currentUserId) && (
                              <DashButton
                                variant="ghost"
                                
                                icon="logout"
                                onClick={() => setShowLeaveConfirm(true)}
                              >
                                {translateFunction("Leave Shop")}
                              </DashButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {usersMeta?.has_more_pages && (
                  <div className="flex justify-center mt-4">
                    <DashButton
                      variant="secondary"
                      onClick={() => getUsers(usersPage + 1)}
                      loading={usersLoadingMore}
                    >
                      {translateFunction("Load more")}
                    </DashButton>
                  </div>
                )}
              </div>
            )}

            {usersError && (
              <div className="mt-3">
                <InlineAlert tone="error">{usersError}</InlineAlert>
              </div>
            )}

            {showLeaveConfirm && (
              <ConfirmModal
                showModal={showLeaveConfirm}
                type="Leave"
                loading={leaveLoading}
                confirmTilte="Leave Shop"
                confirmMessage="Are you sure you want to leave this shop? You will lose access to it."
                onCancel={() => setShowLeaveConfirm(false)}
                onConfirm={handleLeaveShop}
              />
            )}
            {deleteUserTarget && (
              <ConfirmModal
                showModal={!!deleteUserTarget}
                type="Delete"
                loading={deleteUserLoading}
                confirmTilte="Remove member"
                confirmMessage="This member will lose access to the shop. Continue?"
                dataCy="seller-user-delete-confirm"
                onCancel={() => setDeleteUserTarget(null)}
                onConfirm={() => handleDeleteUser(deleteUserTarget.id)}
              />
            )}
          </DashCard>
        )}
      </div>
    );
  };

  const sectionTiles: {
    tab: TabType;
    icon: IconName;
    label: string;
    desc: string;
    show: boolean;
    /** A count badge on the tile. `null` = not known yet (shows a dash). */
    count?: number | null;
  }[] = [
    {
      tab: "products",
      icon: "products",
      label: translateFunction("Products"),
      desc: translateFunction("Browse and manage your catalogue"),
      show: canViewProducts,
    },
    {
      tab: "boutiques",
      icon: "boutiques",
      label: translateFunction("Boutiques"),
      desc: translateFunction("Storefronts under this shop"),
      show: canViewBoutiques,
    },
    {
      tab: "locations",
      icon: "location",
      label: translateFunction("Locations"),
      desc: translateFunction("Warehouses and pickup points for this shop"),
      show: canViewLocations,
    },
    {
      tab: "orders",
      icon: "orders",
      label: translateFunction("Orders"),
      desc: translateFunction("Track and fulfil customer orders"),
      show: canViewOrders,
    },
    {
      tab: "carts",
      icon: "carts",
      label: translateFunction("Carts"),
      desc: translateFunction("Customer active and expired carts"),
      show: canViewCarts,
    },
    {
      tab: "gallery",
      icon: "gallery",
      label: translateFunction("Gallery"),
      desc: translateFunction("Upload and reuse product images"),
      show: canViewGallery,
    },
    {
      tab: "stories",
      icon: "stories",
      label: translateFunction("Stories"),
      desc: translateFunction("Share photo & video stories"),
      show: canViewStories,
      count: storiesCount,
    },
    {
      tab: "excel",
      icon: "excel",
      label: translateFunction("Upload Excel File"),
      desc: translateFunction("Bulk-import products by template"),
      show: canUploadExcel,
    },
    {
      tab: "comments",
      icon: "comments",
      label: translateFunction("Customers Comments"),
      desc: translateFunction("Reply to reviews and FAQ"),
      show: canViewComments,
    },
    {
      tab: "users",
      icon: "users",
      label: translateFunction("Users"),
      desc: translateFunction("Manage team members and roles"),
      show: canViewUsers,
    },
    {
      tab: "permissions",
      icon: "permissions",
      label: translateFunction("Permissions"),
      desc: translateFunction("Review your access in this shop"),
      show: true,
    },
    {
      tab: "shopInfo",
      icon: "shopInfo",
      label: translateFunction("Shop Info"),
      desc: translateFunction("Edit shop name, contact & media"),
      show: canViewShopInfo,
    },
  ];

  const renderHome = () => {
    if (!permissionsReady) return <InlineSkeleton />;

    if (error && sellerPermissions.length === 0)
      return <ErrorState message={error} onRetry={getSellerPermissions} />;

    const tiles = sectionTiles.filter((t) => t.show);
    return (
      <div>
        <div className="mb-5">
          <h2 className="text-[18px] bold text-[#1d1d1d]">
            {translateFunction("Welcome back")}
          </h2>
          <p className="text-[14px] text-[#8e8e8e] mt-0.5">
            {translateFunction("Choose a section to get started.")}
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {tiles.map((t) => (
            <button
              key={t.tab}
              data-pw={`seller-dashboard-tab-${t.tab}`}
              onClick={() => changeTab(t.tab)}
              className="group flex items-center gap-3.5 p-4 rounded-[15px] bg-[#f8f8f8] border border-transparent hover:bg-white hover:border-[#ededed] hover:shadow-[0_3px_10px_rgba(0,0,0,0.08)] transition-all active:scale-[0.99] text-start"
            >
              <span className="w-11 h-11 shrink-0 rounded-[12px] bg-[#5d5d5d]/10 text-[#5d5d5d] flex items-center justify-center group-hover:bg-[#5d5d5d] group-hover:text-white transition-colors">
                <DashIcon name={t.icon} size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] semibold text-[#3c3c3c] truncate">
                  {t.label}
                </p>
                <p className="text-[12px] text-[#8e8e8e] truncate">{t.desc}</p>
              </div>
              {t.count !== undefined && (
                // A dash until the count is known: "not loaded" is not 0.
                <span
                  data-pw={`seller-dashboard-tile-${t.tab}-count`}
                  data-value={t.count == null ? "" : String(t.count)}
                  className="rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center shrink-0 text-[11px] semibold bg-[#5d5d5d]/10 text-[#5d5d5d]"
                >
                  {t.count ?? "—"}
                </span>
              )}
              <span className="shrink-0 text-[#c4c2c2] group-hover:text-[#5d5d5d] transition-colors">
                <DashIcon
                  name={isRtl ? "chevronLeft" : "chevronRight"}
                  size={18}
                />
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-[1366px] mx-auto setting-screen" dir={isRtl ? "rtl" : "ltr"}>
      <div className="mb-3 bg-white">
        <BackBar
          key={`seller-dashboard-back-${sellerId}`}
          onBackIntercept={() => {
            if (activeTab === "none") {
              return false;
            } else {
              changeTab("none");
              return true;
            }
          }}
          isRtl={isRtl}
          local={local}
          name={translateFunction("Seller Dashboard", language)}
          preivous_page={`/${local}/sellerProfile`}
          DataCy="seller-dashboard-screen"
        />
      </div>
      {/* Header */}
      <div
        className="bg-white rounded-[15px] p-5 lg:p-6 mb-6"
        style={{ boxShadow: "0 3px 10px rgba(0,0,0,0.1)", direction: isRtl ? "rtl" : "ltr" }}
      >
        {/* Navigation Menu */}
        <div className="relative" ref={menuRef}>
          {/* Hamburger Menu Button */}

          {/* Overlay */}
          {menuOpen && (
            <div
              className="fixed inset-0 bg-[#0000006a] z-[9999999998] transition-opacity duration-300"
              onClick={() => setMenuOpen(false)}
            />
          )}

          {/* Sliding Menu */}
          <div
            className={`fixed ${isRtl ? "right-0" : "left-0"} top-0 h-screen w-64 shadow-2xl z-[9999999999] transition-transform duration-300 ease-in-out overflow-y-auto bg-white ${
              menuOpen
                ? "translate-x-0"
                : isRtl
                ? "translate-x-full"
                : "-translate-x-full"
            }`}
            dir={isRtl ? "rtl" : "ltr"}
          >
            {/* Menu Header — shop image (placeholder if none) + shop name */}
            <div className="px-5 py-5 border-b border-[#ededed] flex items-center gap-2.5">
              <Monogram
                name={currentShop?.shop_name}
                src={currentShop?.shop_image}
                size={40}
              />
              <h2 className="text-[#3c3c3c] text-[16px] semibold truncate">
                {currentShop?.shop_name || translateFunction("Seller Dashboard")}
              </h2>
            </div>

            {/* Menu Items */}
            <div className="py-4">
              {canViewProducts && (
                <button
                  data-pw="seller-dashboard-menu-products"
                  onClick={() => {
                    changeTab("products");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "products"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="products" size={20} />
                  <span>{translateFunction("Products")}</span>
                  <span className="rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center ms-auto text-[11px] semibold bg-[#5d5d5d]/10 text-[#5d5d5d]">
                    {loadingSideBar ? <Spinner /> : productsMeta?.total ?? sellerProducts?.length}
                  </span>
                  {activeTab === "products" && (
                    <span className="text-[#5d5d5d] shrink-0">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewBoutiques && (
                <button
                  data-pw="seller-dashboard-menu-boutiques"
                  onClick={() => {
                    changeTab("boutiques");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "boutiques"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="boutiques" size={20} />
                  <span>{translateFunction("Boutiques")}</span>
                  <span className="rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center ms-auto text-[11px] semibold bg-[#5d5d5d]/10 text-[#5d5d5d]">
                    {loadingSideBar ? <Spinner /> : sellerBoutiques?.length}
                  </span>
                  {activeTab === "boutiques" && (
                    <span className="text-[#5d5d5d] shrink-0">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}

              {canViewLocations && (
                <button
                  data-pw="seller-dashboard-menu-locations"
                  onClick={() => {
                    changeTab("locations");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "locations"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="location" size={20} />
                  <span>{translateFunction("Locations")}</span>
                  {activeTab === "locations" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}

              {canViewOrders && (
                <button
                  data-pw="seller-dashboard-menu-orders"
                  onClick={() => {
                    changeTab("orders");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "orders"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="orders" size={20} />
                  <span>{translateFunction("Orders")}</span>
                  {activeTab === "orders" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewCarts && (
                <button
                  data-pw="seller-dashboard-menu-carts"
                  onClick={() => {
                    changeTab("carts");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "carts"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="carts" size={20} />
                  <span>{translateFunction("Carts")}</span>
                  <span className="rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center ms-auto text-[11px] semibold bg-[#5d5d5d]/10 text-[#5d5d5d]">
                    {loadingSideBar ? <Spinner /> : activeCartsCount ?? 0}
                  </span>
                  {activeTab === "carts" && (
                    <span className="text-[#5d5d5d] shrink-0">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {
                <button
                  data-pw="seller-dashboard-menu-permissions"
                  onClick={() => {
                    changeTab("permissions");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "permissions"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="permissions" size={20} />
                  <span>{translateFunction("Permissions")}</span>
                  {activeTab === "permissions" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              }
              {canViewUsers && (
                <button
                  data-pw="seller-dashboard-menu-users"
                  onClick={() => {
                    changeTab("users");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "users"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="users" size={20} />
                  <span>{translateFunction("Users")}</span>
                  {activeTab === "users" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewGallery && (
                <button
                  data-pw="seller-dashboard-menu-gallery"
                  onClick={() => {
                    changeTab("gallery");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "gallery"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="gallery" size={20} />
                  <span>{translateFunction("Gallery")}</span>
                  {activeTab === "gallery" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewStories && (
                <button
                  data-pw="seller-dashboard-menu-stories"
                  onClick={() => {
                    changeTab("stories");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "stories"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="stories" size={20} />
                  <span>{translateFunction("Stories")}</span>
                  {/* A dash until the count is known: "not loaded" is not 0. */}
                  <span
                    data-pw="seller-dashboard-menu-stories-count"
                    data-value={storiesCount == null ? "" : String(storiesCount)}
                    className="rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center ms-auto text-[11px] semibold bg-[#5d5d5d]/10 text-[#5d5d5d]"
                  >
                    {loadingSideBar ? <Spinner /> : storiesCount ?? "—"}
                  </span>
                  {activeTab === "stories" && (
                    <span className="text-[#5d5d5d] shrink-0">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewComments && (
                <button
                  data-pw="seller-dashboard-menu-comments"
                  onClick={() => {
                    changeTab("comments");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "comments"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="comments" size={20} />
                  <span>{translateFunction("Customers Comments")}</span>
                  {activeTab === "comments" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canUploadExcel && (
                <button
                  data-pw="seller-dashboard-menu-excel"
                  onClick={() => {
                    changeTab("excel");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "excel"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="excel" size={20} />
                  <span>{translateFunction("Upload Excel File")}</span>
                  {activeTab === "excel" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
              {canViewShopInfo && (
                <button
                  data-pw="seller-dashboard-menu-shopInfo"
                  onClick={() => {
                    changeTab("shopInfo");
                    setMenuOpen(false);
                  }}
                  className={`w-full text-start px-5 py-3.5 flex items-center gap-3 transition-colors ${
                    isRtl ? "border-r-[3px]" : "border-l-[3px]"
                  } ${
                    activeTab === "shopInfo"
                      ? "border-[#5d5d5d] bg-[#5d5d5d]/[0.07] text-[#5d5d5d] semibold"
                      : "border-transparent text-[#505050] hover:bg-[#f5f5f5]"
                  }`}
                >
                  <DashIcon name="shopInfo" size={20} />
                  <span>{translateFunction("Shop Info")}</span>
                  {activeTab === "shopInfo" && (
                    <span className="ms-auto text-[#5d5d5d]">
                      <DashIcon name="check" size={16} />
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Menu Footer */}
            <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-[#ededed] bg-[#fafafa]">
              <div className="text-[12px] text-center">
                <p className="text-[#8e8e8e]">{translateFunction("Seller ID")}</p>
                <p className="semibold text-[#3c3c3c] mt-1">{sellerId}</p>
              </div>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 lg:gap-4">
          <button
            data-pw="seller-dashboard-menu-btn"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={translateFunction("Dashboard Menu")}
            className={`shrink-0 flex flex-col gap-1.5 p-3 rounded-[12px] transition-all duration-300 active:scale-[0.96] ${
              menuOpen
                ? "bg-[#5d5d5d] text-white"
                : "bg-[#f4f4f4] text-[#3c3c3c] hover:bg-[#ededed]"
            }`}
          >
            <span
              className={`w-5 h-0.5 bg-current transition-all duration-300 ${
                menuOpen ? "rotate-45 translate-y-2" : ""
              }`}
            ></span>
            <span
              className={`w-5 h-0.5 bg-current transition-all duration-300 ${
                menuOpen ? "opacity-0" : ""
              }`}
            ></span>
            <span
              className={`w-5 h-0.5 bg-current transition-all duration-300 ${
                menuOpen ? "-rotate-45 -translate-y-2" : ""
              }`}
            ></span>
          </button>

          <Monogram
            name={currentShop?.shop_name}
            src={currentShop?.shop_image}
            size={52}
          />

          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] bold text-[#1d1d1d] truncate">
              {currentShop?.shop_name || translateFunction("Seller Dashboard")}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              {/* Until the permissions answer, the role is unknown: an empty
                  list reads as "not admin", so the chip said "Member" and then
                  changed. */}
              {!permissionsReady ? (
                <span aria-hidden="true">
                  <DashSkeletonBlock className="h-[25px] w-[84px] rounded-full" />
                </span>
              ) : (
              <span
                data-pw="seller-dashboard-role"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] semibold ${
                  isAdmin
                    ? "bg-[#5d5d5d]/10 text-[#5d5d5d]"
                    : "bg-[#f4f4f4] text-[#505050]"
                }`}
              >
                <DashIcon name={isAdmin ? "star" : "role"} size={13} />
                {/* `currentRole` as well as the shop list: on an arrival by URL
                    the shop list is empty and only the permissions answer knows
                    the role, so reading the list alone said "Member" to a seller
                    whose role the page had just been told. */}
                {isAdmin
                  ? translateFunction("Super Admin")
                  : currentShop?.shop_role ||
                    currentRole ||
                    translateFunction("Member")}
              </span>
              )}
              <span className="text-[12px] text-[#8e8e8e]">
                {translateFunction("Seller ID:")}{" "}
                <span data-pw="seller-dashboard-seller-id" className="medium text-[#505050]">
                  {sellerId}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div
        data-pw="seller-dashboard-panel"
        
        data-tab={activeTab}
        className="bg-white rounded-[15px] pt-4 px-4 min-h-[400px] pb-[150px]!"
        style={{ boxShadow: "0 3px 10px rgba(0,0,0,0.1)" ,direction: isRtl ? "rtl" : "ltr"}}
      >
        {activeTab === "none" && renderHome()}
        {activeTab === "products" && renderProducts()}
        {activeTab === "boutiques" && renderBoutiques()}
        {activeTab === "locations" && (
          <LocationsTab
            sellerId={sellerId}
            language={language}
            canRead={canReadLocations}
            canCreate={canCreateLocation}
            canUpdate={canUpdateLocation}
            canChangeStatus={canChangeLocationStatus}
          />
        )}
        {activeTab === "permissions" && renderPermissions()}
        {activeTab === "users" && renderUsers()}
        {activeTab === "orders" &&
          renderGated(
            canViewOrders,
            <RenderOrders
              canViewOrders={canViewOrders}
              sellerId={sellerId}
              setActiveTab={(s) => changeTab(s)}
              activeTab={activeTab}
            />,
            translateFunction(
              "You need order viewing permissions to see this section",
            ),
          )}
        {activeTab === "gallery" &&
          renderGated(
            canViewGallery,
            <GalleryTab
              sellerId={sellerId}
              canUpload={canUploadProductImages}
              canDelete={canDeleteProductImages}
              language={language}
              isRtl={isRtl}
            />,
            translateFunction("You don't have permission to view the gallery"),
          )}
        {activeTab === "stories" &&
          renderGated(
            canViewStories,
            <StoriesTab
              sellerId={sellerId}
              userId={currentUserId}
              canCreate={canCreateStory}
              canDelete={canDeleteStory}
              language={language}
              isRtl={isRtl}
              onTotalChange={handleStoriesCount}
            />,
            translateFunction("You don't have permission to view stories"),
          )}
        {activeTab === "comments" &&
          renderGated(
            canViewComments,
            <CommentsTab
              sellerId={sellerId}
              language={language}
              isRtl={isRtl}
              canReply={canReplyComment}
              canEditReply={canEditReply}
              canDelete={canDeleteReply}
            />,
            translateFunction("You don't have permission to view comments"),
          )}
        {activeTab === "excel" &&
          renderGated(
            canUploadExcel,
            <ExcelUploadTab sellerId={sellerId} language={language} />,
            translateFunction("You don't have permission to upload products"),
          )}
        {activeTab === "shopInfo" &&
          renderGated(
            canViewShopInfo,
            <ShopInfo
              sellerId={sellerId}
              language={language}
              canUpdate={canUpdateShopInfo}
              onShopInfoUpdated={handleShopInfoUpdated}
            />,
            translateFunction("You don't have permission to view shop info"),
          )}
        {activeTab === "carts" &&
          (permissionsReady ? (
            <CartsTab
              sellerId={sellerId}
              language={language}
              canRead={canViewCarts}
              shopCurrency={shopCurrency}
              onOpenProductCarts={(target) => setProductCartsTarget(target)}
              onActiveCountChange={handleActiveCartsCount}
            />
          ) : (
            <ListRowsSkeleton />
          ))}
        {productCartsTarget && (
          <ProductCartsModal
            productId={productCartsTarget.productId}
            productName={productCartsTarget.productName}
            productImage={productCartsTarget.productImage}
            sellerId={sellerId}
            language={language}
            shopCurrency={shopCurrency}
            onClose={() => setProductCartsTarget(null)}
          />
        )}
        {aiDialogOpen && (
          <AiAutofillDialog
            sellerId={sellerId}
            local={local}
            onClose={() => setAiDialogOpen(false)}
            onNavigate={handleCardNavigate}
          />
        )}
        {productOrdersTarget && (
          <ProductOrdersModal
            productId={productOrdersTarget.productId}
            productName={productOrdersTarget.productName}
            productImage={productOrdersTarget.productImage}
            sellerId={sellerId}
            language={language}
            onClose={() => setProductOrdersTarget(null)}
          />
        )}
      </div>
    </div>
  );
}

export default SellerDashBoard;
