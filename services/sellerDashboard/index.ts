import { fetchData } from "utils/fetchData";
import { toServiceToken } from "utils/serviceTokens";
import { REQUESTS_DATA } from "utils/Requests";
import { GetTicket } from "utils/UploadUtils";
import type {
  CartsListResponse,
  CartDetailsResponse,
  ProductCartsResponse,
  OldCartsListResponse,
  OldCartDetailsResponse,
} from "components/SellerDashboard/carts/types";
import type {
  ProductOrdersResponse,
  ProductOrdersStatus,
} from "components/SellerDashboard/productOrders/types";

const MEDIA_SERVER_BASE_URL =
  process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL?.replace(/\/$/, "") ?? "";
// The media store authorises every `/gated/*` call by the upload ticket alone
// (`X-Upload-Ticket`, minted through `/api/ticket` with the shopper's session).
// Its auth hook never reads `x-api-key` under `/gated/*`, so the app sends no
// static key and needs none set.

// Download a binary file the shop backend streams (an .xlsx), not a URL.
// fetchData always parses JSON, so this hits the proxy directly — the proxy
// injects the auth token server-side and passes binary answers through — and
// returns the blob plus a file name the caller can save it under.
async function downloadShopFile(
  sellerId: string,
  targetUrl: string,
  fallbackName: string,
  errorText: string,
): Promise<{ blob: Blob; filename: string }> {
  const [country, lang] = (
    window.location.pathname.split("/")[1] || ""
  ).split("-");

  const request = () =>
    fetch("/api/proxy", {
      method: "POST",
      headers: {
        "x-proxy-server": toServiceToken("market-dashboard"),
        "x-proxy-url": encodeURI(targetUrl),
        "x-proxy-method": "GET",
        "x-country": country || "sy",
        "x-language": lang || "en",
        "x-need-decode": "true",
        "x-seller-id": sellerId,
      },
      credentials: "include",
    });

  const sentAt = Date.now();
  let res = await request();

  // fetchData renews the session on a 401; this call bypasses it, so do the
  // same here: one exchange, then the same request once more.
  if (res.status === 401) {
    const authService = await import("services/auth");
    const refresh = await authService.default.RefreshSession(
      targetUrl,
      "market-dashboard",
      sentAt,
    );
    if (refresh.eligible) res = await request();
  }

  const contentType = res.headers.get("content-type") || "";

  // On an error the backend/proxy returns JSON, not a file.
  if (!res.ok || contentType.includes("application/json")) {
    let message = `${errorText} (${res.status})`;
    try {
      const data = await res.json();
      message = data?.message || data?.error || message;
    } catch {}
    throw new Error(message);
  }

  const blob = await res.blob();

  // The proxy doesn't forward Content-Disposition, so fall back to the name the
  // caller built (still try the header in case it's present).
  const disposition = res.headers.get("content-disposition") || "";
  const match = disposition.match(
    /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i,
  );
  const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackName;

  return { blob, filename };
}

class SellerDashboardService {
  async getShopes(noMessage = false) {
    try {
      let res = await fetchData({
        url: `/shop/auth/permissions`,
        method: "GET",
        server: "market",
        reqTitle: REQUESTS_DATA.GET_SHOPES_FOR_SELLER,
        noMessage,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }

  // GET /shop/products — optional `in_cart` filter (any | old_price). Contract:
  // docs/api-requirements/shop-products-in-carts.md R3.
  async getSellerProducts(
    sellerId: string,
    page: number = 1,
    inCart: ProductsCartFilter = "all",
  ) {
    const query = new URLSearchParams();
    if (inCart !== "all") query.set("in_cart", inCart);
    if (page > 1) query.set("page", String(page));
    const qs = query.toString();
    try {
      let res = await fetchData({
        url: `/shop/products${qs ? `?${qs}` : ""}`,
        method: "GET",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.GET_SELLER_PRODUCTS,
        sellerId,
      });
      
      return res;
    } catch (error) {
      throw error;
    }
  }
  async getSellerBoutiques(sellerId: string) {
    try {
      let res = await fetchData({
        url: `/shop/boutiques`,
        method: "GET",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.GET_SELLER_BOUTIQUES,
        sellerId,
      });
      if(!res.success){
        throw new Error(res.message || "Failed to fetch seller boutiques");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async getSellerPermissions(sellerId: string) {
    try {
      let res = await fetchData({
        url: `/shop/auth/permissions`,
        method: "GET",
        server: "market",
        reqTitle: REQUESTS_DATA.GET_SELLER_PERMISSIONS,
        sellerId,
      });
      if(!res.success){
        throw new Error(res.message || "Failed to fetch seller permissions");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async getSellerOrders(sellerId: string, page: number = 1, status?: string) {
    try {
      const params: string[] = [];
      if (page > 1) params.push(`page=${page}`);
      if (status) params.push(`status=${encodeURIComponent(status)}`);
      const queryString = params.length ? `?${params.join("&")}` : "";

      let res = await fetchData({
        url: `/shop/orders${queryString}`,
        method: "GET",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.GET_SELLER_ORDERS,
        sellerId,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }
  async updateOrderStatus(
    sellerId: string,
    data: { id: number | string; status: string },
  ) {
    try {
      let res = await fetchData({
        url: `/shop/orders/status`,
        method: "PATCH",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.UPDATE_SELLER_ORDER_STATUS,
        body: JSON.stringify(data),
        sellerId,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }
  async confirmOrderDetailStatus(
    sellerId: string,
    data: { order_detail_id: number },
  ) {
    try {
      let res = await fetchData({
        url: `/shop/orders/details/status/confirmed`,
        method: "PUT",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.UPDATE_SELLER_ORDER_DETAIL_STATUS,
        body: JSON.stringify(data),
        sellerId,
      });
      if(!res.success){
        throw new Error(res.message || "Failed to confirm order detail status");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async packOrderDetailStatus(
    sellerId: string,
    data: { order_detail_id: number },
  ) {
    try {
      let res = await fetchData({
        url: `/shop/orders/details/status/packed`,
        method: "PUT",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.UPDATE_SELLER_ORDER_DETAIL_STATUS,
        body: JSON.stringify(data),
        sellerId,
      });
            if(!res.success){
        throw new Error(res.message || "Failed to pack order detail");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async cancelOrderDetail(
    sellerId: string,
    data: { detail_id: number; order_id: number; qty: number },
  ) {
    try {
      let res = await fetchData({
        url: `/shop/orders/details/cancel`,
        method: "PUT",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.CANCEL_SELLER_ORDER_DETAIL,
        body: JSON.stringify(data),
        sellerId,
      });
            if(!res.success){
        throw new Error(res.message || "Failed to cancel order detail");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async getRoles(sellerId: string, page: number = 1, search: string = "") {
    try {
      const params: string[] = [];
      if (page > 1) params.push(`page=${page}`);
      if (search) params.push(`search=${encodeURIComponent(search)}`);
      const queryString = params.length ? `?${params.join("&")}` : "";

      let res = await fetchData({
        url: `/shop/users/roles${queryString}`,
        method: "GET",
        server: "market-dashboard",

        reqTitle: REQUESTS_DATA.GET_SHOP_ROLES,
        sellerId,
      });
            if(!res.success){
        throw new Error(res.message || "Failed to fetch roles");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }
  async addUserToShop(data: {
    phone: string;
    role_id: number;
    seller_id: string;
  }) {
    try {
      let res = await fetchData({
        url: `/shop/users/add`,
        method: "POST",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.ADD_USER_TO_SHOP,
        body: JSON.stringify(data),
        sellerId: data.seller_id,
      });
            if(!res.success){
        throw new Error(res.message || "Failed to add user to shop");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }

  async getUsers(sellerId: string, page: number = 1, lang?: string) {
    try {
      const pageQuery = page > 1 ? `?page=${page}` : "";
      const langQuery = lang ? `${pageQuery ? "&" : "?"}lang=${lang}` : "";
      let res = await fetchData({
        url: `/shop/users${pageQuery}${langQuery}`,
        method: "GET",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.GET_SHOP_USERS,
        sellerId,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }

  async deleteUser(userId: number | string, sellerId: string) {
    try {
      let res = await fetchData({
        url: `/shop/users/${userId}/delete`,
        method: "DELETE",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.DELETE_SHOP_USER,
        sellerId,
      });
            if(!res.success){
        throw new Error(res.message || "Failed to delete user");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }

  async updateUserRole(
    data: { user_id: number; role_id: number },
    sellerId: string,
  ) {
    try {
      let res = await fetchData({
        url: `/shop/users/role/update`,
        method: "PUT",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.UPDATE_USER_ROLE,
        body: JSON.stringify(data),
        sellerId,
      });
      if(!res.success){
        throw new Error(res.message || "Failed to update user role");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }

  async leaveShop(sellerId: string) {
    try {
      let res = await fetchData({
        url: `/shop/users/leave`,
        method: "DELETE",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.LEAVE_SHOP,
        sellerId,
      });
      if(!res.success){
        throw new Error(res.message || "Failed to leave shop");
      }
      return res;
    } catch (error) {
      throw error;
    }
  }

  async uploadStoryToMediaServer(
    file: File,
  ): Promise<{ url: string; durationSeconds?: number }> {
    if (!MEDIA_SERVER_BASE_URL) {
      throw new Error("Media server upload is not configured");
    }
    let IsVideo=file.type.startsWith("video/");
     let ticket=await GetTicket("stories",IsVideo,1);
    const form = new FormData();
    form.append("file", file);
    form.append("folder", "stories");
    const uploadUrl = IsVideo
      ? `${MEDIA_SERVER_BASE_URL}/gated/upload?story=true`
      : `${MEDIA_SERVER_BASE_URL}/gated/upload`;
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: { "X-Upload-Ticket": ticket },
      body: form,

    });
    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok || !data?.url) {
      throw new Error("Media server upload failed");
    }
    return { url: data.url as string, durationSeconds: data?.durationSeconds as number | undefined };
  }

  // ---------- Seller Stories (READ_STORY / CREATE_STORY / DELETE_STORY) ----------
  // These hit the dedicated stories server (`server: "stories"`), mirroring the
  // user-stories flow in `services/story.ts`. `userId` is the original/inventory
  // user id (AuthService.UserID()); `sellerId` is the shop id being managed.

  // GET /api/v1/stories/seller_stories?user_id=&seller_id=&page=&perPage= (like users_stories)
  async getSellerStories(
    sellerId: string,
    userId: number | string,
    page: number = 1,
    perPage: number = 20,
  ) {
    const params = new URLSearchParams({
      user_id: String(userId ?? ""),
      seller_id: String(sellerId),
      page: String(page),
      perPage: String(perPage),
    });
    return fetchData({
      url: `/api/v1/stories/seller-stories?${params.toString()}`,
      method: "GET",
      server: "stories",
      reqTitle: REQUESTS_DATA.GET_SELLER_STORIES,
    });
  }

  // POST /api/v1/stories/add-seller-story (like add_story for a user)
  async saveSellerStory(
    sellerId: string,
    userId: number | string,
    data: {
      file_path: string;
      is_video: 0 | 1;
      link: string | null;
      product_id: number | null;
      product_slug: string | null;
      video_duration_in_seconds: number | null;
    },
  ) {
    return fetchData({
      url: `/api/v1/stories/add-seller-story`,
      method: "POST",
      server: "stories",
      reqTitle: REQUESTS_DATA.SAVE_SELLER_STORY,
      body: JSON.stringify({
        user_id: userId,
        seller_id: Number(sellerId),
        file_path: data.file_path,
        is_video: data.is_video,
        link: data.link,
        product_id: data.product_id,
        product_slug: data.product_slug,
        video_duration_in_second: Math.round(data.video_duration_in_seconds),
        order_detail_id: null,
      }),
    });
  }

  // POST /api/v1/stories/delete-seller-story
  async deleteSellerStory(
    storyId: string | number,
    sellerId: string,
    userId: number | string,
  ) {
    return fetchData({
      url: `/api/v1/stories/delete-seller-story`,
      method: "POST",
      server: "stories",
      reqTitle: REQUESTS_DATA.DELETE_SELLER_STORY,
      noMessage: true,
      body: JSON.stringify({
        user_id: userId,
        seller_id: sellerId,
        story_id: storyId,
      }),
    });
  }

  async bulkUploadImages(files: File[], folder: string = "product") {
    if (!MEDIA_SERVER_BASE_URL) {
      throw new Error("Media server is not configured");
    }
    let ticket=await GetTicket(folder,false,files.length);
    const form = new FormData();
    form.append("folder", folder);
    files.forEach((file) => form.append("files", file));

    const response = await fetch(`${MEDIA_SERVER_BASE_URL}/gated/upload/bulk`, {
      method: "POST",
      headers: { "X-Upload-Ticket": ticket },
      body: form,
    
    });

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new Error(data?.message || "Bulk upload failed");
    }
    return data;
  }

  // ---------- Product Images Gallery ----------
  // (READ_PRODUCT_IMAGES / UPLOAD_PRODUCT_IMAGES / DELETE_PRODUCT_IMAGES)

  // GET /shop/products/images — protected by READ_PRODUCT_IMAGES
  async getProductImages(
    sellerId: string,
    page: number = 1,
    perPage: number = 60,
    search: string = "",
  ) {
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
    });
    if (search) params.set("search", search);
    return fetchData({
      url: `/shop/products/images?${params.toString()}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_PRODUCT_IMAGES,
      sellerId,
    });
  }

  // POST /shop/products/images — protected by UPLOAD_PRODUCT_IMAGES
  // Persists already-uploaded media URLs as product images.
  async saveProductImages(
    sellerId: string,
    images: { url: string; name: string }[],
  ) {
    return fetchData({
      url: `/shop/products/images`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.UPLOAD_PRODUCT_IMAGES,
      body: JSON.stringify({ images }),
      sellerId,
    });
  }

  // DELETE /shop/products/images — protected by DELETE_PRODUCT_IMAGES
  // Same endpoint for single and bulk deletes: the id(s) are always sent as an
  // `ids` array in the body, so deleting one image and deleting a selection
  // share one code path.
  async deleteProductImages(
    imageIds: number | string | (number | string)[],
    sellerId: string,
  ) {
    const ids = Array.isArray(imageIds) ? imageIds : [imageIds];
    let normalizeId=Array.isArray
    return fetchData({
      url: `/shop/products/images`,
      method: "DELETE",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.DELETE_PRODUCT_IMAGE,
      body: JSON.stringify({ ids }),
      sellerId,
    });
  }

  // Normalize the media server bulk-upload response into { url, name }[].
  // The bulk endpoint returns only the stored file name (e.g. "1781080470388204.png"),
  // not a full URL — so we prefix it with the folder to build the "/folder/file" path
  // the backend expects (matching the full URLs returned by getProductImages).
  private normalizeBulkUpload(
    data: any,
    files: File[],
    folder: string,
  ): { url: string; name: string }[] {
    const arr: any[] =
      data?.urls ??( data?.url&&[data?.url]);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((item: any, i: number) => {
        const raw =
          typeof item === "string"
            ? item
            : item?.url ?? item?.path ?? item?.file_name ?? item?.name ?? "";
        if (!raw) return { url: "", name: "" };
        // Keep absolute URLs as-is; otherwise build "/folder/filename".
        const isAbsolute = /^https?:\/\//i.test(raw) || raw.startsWith("/");
        const fileName = raw.replace(/^\/+/, "").split("/").pop() || raw;
        const url = isAbsolute ? raw : `/${folder}/${fileName}`;
        const name =
          (typeof item === "object" &&
            (item?.originalName ?? item?.name ?? item?.file_name)) ||
          files[i]?.name ||
          fileName ||
          `image-${i + 1}`;
        return { url, name };
      })
      .filter((x) => x.url);
  }

  // Full upload flow: media server (bulk) -> persist URLs to the backend.
  async uploadProductImages(files: File[], sellerId: string) {
    const folder = "product";
    const uploadRes = await this.bulkUploadImages(files, folder);
    const images = this.normalizeBulkUpload(uploadRes, files, folder);
    if (images.length === 0) {
      throw new Error("No images were uploaded to the media server");
    }
    return this.saveProductImages(sellerId, images);
  }

  // ---------- Shop Info (READ_SHOP_INFO / UPDATE_SHOP_INFO) ----------

  // Upload a single shop image (logo/banner) to the media server.
  // Returns the stored file URL/key the backend expects in `image` / `banner`.
  async uploadShopImage(
    file: File,
    folder: string = "shops",
  ): Promise<string> {
    if (!MEDIA_SERVER_BASE_URL) {
      throw new Error("Media server upload is not configured");
    }
    let ticket=await GetTicket(folder,false,1);
    const form = new FormData();
    form.append("file", file);
    form.append("folder", folder);

    const response = await fetch(`${MEDIA_SERVER_BASE_URL}/gated/upload`, {
      method: "POST",
      headers: { "X-Upload-Ticket": ticket },
      body: form,
      
    });

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data?.url) {
      throw new Error(data?.error || data?.message || "Media server upload failed");
    }
    return data.url as string;
  }

  // GET /shop/info — protected by READ_SHOP_INFO
  async getShopInfo(sellerId: string) {
    try {
      const res = await fetchData({
        url: `/shop/info`,
        method: "GET",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.GET_SHOP_INFO,
        sellerId,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }

  // PUT /shop/info — protected by UPDATE_SHOP_INFO
  /** Save the shop's own record.
   *
   *  **A picture the shop does not have is left out, never sent as `null`.**
   *  The core backend validates both media fields as strings and answers
   *  `422 The image field must be a string` for a null — and it refuses the
   *  whole call with it, so the name, address and contact in the same body
   *  never land either. A seller who had never uploaded a logo simply could not
   *  save their address, and the form told them "Failed to update" without
   *  saying why.
   *
   *  Leaving the key out is the right shape rather than a way round the
   *  validator: `PUT /shop/info` rewrites every field it is **given**, so an
   *  absent picture means "do not touch it". Sending `""` would be the
   *  opposite — an instruction to blank it.
   *
   *  A picture the shop **does** have is still sent, for that same reason: drop
   *  it and the save would delete the seller's logo while putting their address
   *  right.
   */
  async updateShopInfo(
    sellerId: string,
    data: {
      name: string;
      address: string;
      contact: string;
      image: string | null;
      banner: string | null;
    },
  ) {
    try {
      const { image, banner, ...rest } = data;
      const body = {
        ...rest,
        // null = leave the picture as it is; "" = the seller removed it.
        ...(image !== null ? { image } : {}),
        ...(banner !== null ? { banner } : {}),
      };

      const res = await fetchData({
        url: `/shop/info`,
        method: "PUT",
        server: "market-dashboard",
        reqTitle: REQUESTS_DATA.UPDATE_SHOP_INFO,
        body: JSON.stringify(body),
        sellerId,
      });
      return res;
    } catch (error) {
      throw error;
    }
  }

  // ---------- Excel Bulk Upload ----------
  // Flow: pick category -> download its template -> fill it ->
  //       upload file to media server -> processExcel(url) on the backend.

  // GET /shop/excel/categories — categories that expose an excel template.
  async getExcelCategories(sellerId: string) {
    return fetchData({
      url: `/shop/excel/categories`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_EXCEL_CATEGORIES,
      sellerId,
    });
  }

  // GET /shop/excel/downloadExcel/{category_id}?mode=template|products.
  // `template` is the empty sheet for new products; `products` is the seller's
  // own products of that category, for updating them. The backend treats a
  // missing mode as `products`, so a mode is always sent.
  async downloadExcelTemplate(
    sellerId: string,
    categoryId: string | number,
    mode: "template" | "products",
    fallbackName: string,
  ): Promise<{ blob: Blob; filename: string }> {
    return downloadShopFile(
      sellerId,
      `/shop/excel/downloadExcel/${categoryId}?mode=${mode}`,
      fallbackName,
      "Failed to download template",
    );
  }

  // GET /shop/excel/failedRows/{uploadedFileId} — the rows of one upload that
  // were not imported, with a Reason column, as an .xlsx file.
  async downloadFailedRows(
    sellerId: string,
    uploadedFileId: string | number,
    fallbackName: string,
  ): Promise<{ blob: Blob; filename: string }> {
    return downloadShopFile(
      sellerId,
      `/shop/excel/failedRows/${uploadedFileId}`,
      fallbackName,
      "Failed to download the failed rows",
    );
  }

  // POST /shop/excel/processExcel — process a filled excel by its media url.
  // `expectedCategoryId` is the category picked in the tab: the backend answers
  // 409 with `data.category_mismatch` when the sheet was made for another one.
  // `confirmCategory` is sent after the seller confirmed that question.
  async processExcel(
    sellerId: string,
    url: string,
    options: { expectedCategoryId?: number | string; confirmCategory?: boolean } = {},
  ) {
    return fetchData({
      url: `/shop/excel/processExcel`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.PROCESS_EXCEL,
      body: JSON.stringify({
        // `url` is the media key (e.g. "excel/1781.xlsx"). The core backend should
        // build the download address from its own config (check C1 in
        // docs/media-paths-backend-checks.md); `file_url` stays until it does.
        file_key: url,
        file_url: process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL + "/file/upload/" + url,
        ...(options.expectedCategoryId ? { expected_category_id: options.expectedCategoryId } : {}),
        ...(options.confirmCategory ? { confirm_category: true } : {}),
      }),
      sellerId,
    });
  }

  // Upload a filled excel file to the media server.
  // POST /upload/excel?folder=<folder> — multipart field "file", X-API-Key header.
  // Accepted: .xlsx, .xls, .xlsm, .xlsb (max 512 MB).
  // Success 201 → { url, key, filename, originalName, contentType }.
  async uploadExcelFile(
    file: File,
    folder: string = "excel",
  ): Promise<{
    url: string;
    key?: string;
    filename?: string;
    originalName?: string;
    contentType?: string;
  }> {
    if (!MEDIA_SERVER_BASE_URL) {
      throw new Error("Media server upload is not configured");
    }
    let ticket=await GetTicket(folder,false,1);
    // folder must be in the query string — it's read before the file streams.
    const form = new FormData();
    form.append("file", file);

    const response = await fetch(
      `${MEDIA_SERVER_BASE_URL}/gated/upload/excel?folder=${encodeURIComponent(folder)}`,
      {
        method: "POST",
        headers: { "X-Upload-Ticket": ticket },
        body: form,
    
      },
    );

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data?.key) {
      throw new Error(
        data?.error || data?.message || "Excel upload to media server failed",
      );
    }

    return data;
  }

   async getExcelFiles(sellerId: string) {
    return fetchData({
      url: `/shop/excel/getUploadedExcelFiles`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.PROCESS_EXCEL,
      sellerId,
    });
  }

  // ---------- Product Edit / Update / Change-status ----------
  // The three seller-product endpoints (see docs/product-edit.md). They reuse
  // the website seller-edit service + validation, so a product edited here
  // behaves exactly like one edited on the website (incl. the admin-approval
  // flow). All are scoped to `X-Seller-ID` (attached by fetchData via sellerId).

  // GET /shop/products/{id}/edit — UPDATE_PRODUCT | SUPER_ADMIN
  // Returns the product's editable columns + precomputed selections + `lookups`
  // (every dataset needed to render the form).
  async getProductForEdit(sellerId: string, productId: string | number) {
    const res = await fetchData({
      url: `/shop/products/${productId}/edit`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_PRODUCT_FOR_EDIT,
      sellerId,
    });
    if (!res?.success) {
      throw new Error(res?.message || "Failed to load product for edit");
    }
    return res;
  }

  // POST /shop/products/{id}/update — UPDATE_PRODUCT | SUPER_ADMIN
  // Sends the same field set as the website edit form (multipart FormData:
  // flat variant keys, indexed custom_data, JSON sync_color_images, etc.).
  // Prices are sent in the display currency (driven by the `country` header)
  // and converted server-side. Resolves to the standard envelope; on a
  // requires-approval seller the change is stored pending until admin approval.
  async updateProduct(
    sellerId: string,
    productId: string | number,
    formData: FormData,
  ) {
    return fetchData({
      url: `/shop/products/${productId}/update`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.UPDATE_PRODUCT,
      body: formData,
      sellerId,
      noMessage: true,
    });
  }

  // GET /shop/products/lookups — CREATE_PRODUCT | SUPER_ADMIN
  // Returns the lookups needed to render a BLANK product form (no product yet).
  // Datasets sit directly under `data` here, NOT nested under `data.lookups` like
  // the edit endpoint — both are built from the same helper, only nesting differs.
  async getProductCreateForm(sellerId: string) {
    const res = await fetchData({
      url: `/shop/products/lookups`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_PRODUCT_CREATE_FORM,
      sellerId,
    });
    if (!res?.success) {
      throw new Error(res?.message || "Failed to load product form");
    }
    return res;
  }

  // GET /shop/products/categories/{categoryId}/lookups — UPDATE_PRODUCT | SUPER_ADMIN
  // Cascading lookups for a category branch: its sub_categories, the branch's
  // sub_sub_categories, and the branch's descriptor_groups (deduped server-side).
  // Empty arrays are a valid result (a leaf category with no children / groups).
  async getCategoryLookups(sellerId: string, categoryId: string | number) {
    const res = await fetchData({
      url: `/shop/products/categories/${categoryId}/lookups`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_CATEGORY_LOOKUPS,
      sellerId,
    });
    if (!res?.success) {
      throw new Error(res?.message || "Failed to load category lookups");
    }
    const d = res.data || {};
    return {
      sub_categories: d.sub_categories || [],
      sub_sub_categories: d.sub_sub_categories || [],
      descriptor_groups: d.descriptor_groups || [],
    };
  }

  // POST /shop/products/{id}/descriptors — UPDATE_PRODUCT | SUPER_ADMIN
  // Full-replace sync (product-descriptors-edit.md): the body's
  // {descriptor_group_id: {descriptor_id: value}} map becomes the product's
  // COMPLETE new descriptor set — anything stored but not sent is deleted, and
  // {} clears all. Validation is all-or-nothing; a 422 lists every problem in
  // detailed_error. Edit flow only — create has no product id to sync against.
  async syncProductDescriptors(
    sellerId: string,
    productId: string | number,
    descriptors: Record<string, Record<string, string>>,
  ) {
    return fetchData({
      url: `/shop/products/${productId}/descriptors`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.SYNC_PRODUCT_DESCRIPTORS,
      body: JSON.stringify({ descriptors }),
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/products — CREATE_PRODUCT | SUPER_ADMIN
  // Same multipart body as update (buildUpdateFormData) — both endpoints feed the
  // same service layer. Returns `data.product_id`; on a requires-approval seller
  // the product is stored pending. The product always starts with status = 0.
  async addProduct(sellerId: string, formData: FormData) {
    return fetchData({
      url: `/shop/products`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.ADD_PRODUCT,
      body: formData,
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/products/{id}/change-status — CHANGE_PRODUCT_STATUS | SUPER_ADMIN
  // Toggles the "allow to purchase" switch. status=0 needs a `reason` from
  // the backend's fixed list, plus `reason_note` (max 255) when it is "other";
  // anything else is a 422. status=1 only succeeds if the product passes activation
  // checks, otherwise a 422 with `detailed_error` listing the blockers.
  async changeProductStatus(
    sellerId: string,
    productId: string | number,
    status: 0 | 1,
    disableReason?: { reason: string; reason_note?: string },
  ) {
    return fetchData({
      url: `/shop/products/${productId}/change-status`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.CHANGE_PRODUCT_STATUS,
      body: JSON.stringify({ status, ...disableReason }),
      sellerId,
      noMessage: true,
    });
  }

  // ---------- Boutique Edit / Update / Change-status ----------
  // Seller-owned boutique management (see shop-seller-product-boutique-apis.md §4).
  // All scoped to X-Seller-ID via the sellerId arg. Laravel backend (/shop/* is
  // not in the Go allow-list).

  // GET /shop/boutiques/{id}/edit — UPDATE_BUTIKS | SUPER_ADMIN
  async getBoutiqueForEdit(sellerId: string, boutiqueId: string | number) {
    const res = await fetchData({
      url: `/shop/boutiques/${boutiqueId}/edit`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_BOUTIQUE_FOR_EDIT,
      sellerId,
    });
    if (!res?.success) {
      throw new Error(res?.message || "Failed to load boutique for edit");
    }
    return res;
  }

  // POST /shop/boutiques/{id}/update — UPDATE_BUTIKS | SUPER_ADMIN
  // Body: { boutique_global_data, custom_data } (see helpers.buildUpdatePayload).
  async updateBoutique(
    sellerId: string,
    boutiqueId: string | number,
    payload: Record<string, unknown>,
  ) {
    return fetchData({
      url: `/shop/boutiques/${boutiqueId}/update`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.UPDATE_BOUTIQUE,
      body: JSON.stringify(payload),
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/boutiques/{id}/change-status — CHANGE_BOUTIQUE_STATUS | SUPER_ADMIN
  // status=0 always succeeds; status=1 may 422 with detailed_error blockers.
  async changeBoutiqueStatus(
    sellerId: string,
    boutiqueId: string | number,
    status: 0 | 1,
  ) {
    return fetchData({
      url: `/shop/boutiques/${boutiqueId}/change-status`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.CHANGE_BOUTIQUE_STATUS,
      body: JSON.stringify({ status }),
      sellerId,
      noMessage: true,
    });
  }

  // GET /shop/boutiques/lookups — CREATE_BUTIKS | SUPER_ADMIN
  // Returns the reference datasets to render the BLANK "add boutique" form
  // (Boutique-Create-Delete-Create-Lookups §3). The lookups object
  // ({ categories, colors, sizes, countries, languages, availabilities }) is
  // returned directly under `data` — NOT nested under `data.lookups` like the
  // edit endpoint.
  async getBoutiqueCreateForm(sellerId: string) {
    const res = await fetchData({
      url: `/shop/boutiques/lookups`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_BOUTIQUE_CREATE_FORM,
      sellerId,
    });
    if (!res?.success) {
      throw new Error(res?.message || "Failed to load boutique form");
    }
    return res;
  }

  // POST /shop/boutiques — CREATE_BUTIKS | SUPER_ADMIN
  // Nested body: { boutique_global_data, boutique_custom_data } (§4). NOTE the
  // per-language key is `boutique_custom_data` on create — NOT `custom_data`
  // (which is the update key); sending `custom_data` here silently drops every
  // translation. Success `data` = { boutique_id }.
  async addBoutique(sellerId: string, payload: Record<string, unknown>) {
    return fetchData({
      url: `/shop/boutiques`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.ADD_BOUTIQUE,
      body: JSON.stringify(payload),
      sellerId,
      noMessage: true,
    });
  }

  // DELETE /shop/boutiques/{id}/delete — DELETE_BUTIKS | SUPER_ADMIN
  // Soft-deletes a boutique owned by X-Seller-ID (§5). A boutique that belongs
  // to another seller (or is already deleted) returns 404 "Boutique not found."
  // so existence is never leaked across sellers. Success `data` = [].
  async deleteBoutique(sellerId: string, boutiqueId: string | number) {
    return fetchData({
      url: `/shop/boutiques/${boutiqueId}/delete`,
      method: "DELETE",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.DELETE_BOUTIQUE,
      sellerId,
      noMessage: true,
    });
  }

  // ---------- Shop Locations ----------
  // Seller-owned warehouses / pickup points (see the Shop Locations contract).
  // All scoped to X-Seller-ID via the sellerId arg — another shop's location id
  // behaves exactly like a nonexistent one (404), so existence never leaks.
  // There is NO delete endpoint: a location can only be deactivated.

  // GET /shop/locations — READ_LOCATIONS | SUPER_ADMIN
  // Newest first, page size from the business `pagination_limit` setting.
  // `status` (1 = active, 0 = inactive) and `country_id` are optional filters;
  // status is checked against null/undefined rather than falsiness so that the
  // legitimate `status=0` filter isn't silently dropped.
  async getShopLocations(
    sellerId: string,
    filters: {
      status?: 0 | 1 | null;
      countryId?: string | number | null;
      page?: number;
    } = {},
  ) {
    const params = new URLSearchParams();
    if (filters.status !== undefined && filters.status !== null)
      params.set("status", String(filters.status));
    if (filters.countryId) params.set("country_id", String(filters.countryId));
    if (filters.page && filters.page > 1) params.set("page", String(filters.page));
    const qs = params.toString();
    return fetchData({
      url: `/shop/locations${qs ? `?${qs}` : ""}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SHOP_LOCATIONS,
      sellerId,
    });
  }

  // GET /shop/locations/lookups — CREATE_LOCATION | SUPER_ADMIN
  // Reference data for the create form: the active countries that have an active
  // shipping method (same source as the boutique lookups). NOTE the permission —
  // a READ-only user gets 403 here, so never use this to build a *filter* list.
  async getShopLocationLookups(sellerId: string) {
    return fetchData({
      url: `/shop/locations/lookups`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SHOP_LOCATION_LOOKUPS,
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/locations — CREATE_LOCATION | SUPER_ADMIN
  // The owning shop always comes from X-Seller-ID; any owner field in the body is
  // ignored. New locations start active (status: 1). `name` is unique per shop
  // per country — a duplicate returns 422 with detailed_error[].code = "name".
  async addShopLocation(sellerId: string, payload: Record<string, unknown>) {
    return fetchData({
      url: `/shop/locations`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.ADD_SHOP_LOCATION,
      body: JSON.stringify(payload),
      sellerId,
      noMessage: true,
    });
  }

  // GET /shop/locations/{id}/edit — READ_LOCATIONS | UPDATE_LOCATION | SUPER_ADMIN
  // One call renders the edit form: { location, lookups: { countries } }.
  async getShopLocationForEdit(sellerId: string, locationId: string | number) {
    return fetchData({
      url: `/shop/locations/${locationId}/edit`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SHOP_LOCATION_FOR_EDIT,
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/locations/{id}/update — UPDATE_LOCATION | SUPER_ADMIN
  // Same payload/rules as create (the unique-name rule ignores this location).
  // `status` CANNOT be changed here — use changeShopLocationStatus.
  async updateShopLocation(
    sellerId: string,
    locationId: string | number,
    payload: Record<string, unknown>,
  ) {
    return fetchData({
      url: `/shop/locations/${locationId}/update`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.UPDATE_SHOP_LOCATION,
      body: JSON.stringify(payload),
      sellerId,
      noMessage: true,
    });
  }

  // POST /shop/locations/{id}/change-status — CHANGE_LOCATION_STATUS | SUPER_ADMIN
  // Success `data` = { status }. Deactivating does NOT detach the location from
  // products that reference it.
  async changeShopLocationStatus(
    sellerId: string,
    locationId: string | number,
    status: 0 | 1,
  ) {
    return fetchData({
      url: `/shop/locations/${locationId}/change-status`,
      method: "POST",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.CHANGE_SHOP_LOCATION_STATUS,
      body: JSON.stringify({ status }),
      sellerId,
      noMessage: true,
    });
  }

  // GET /languages — public language list (drives the boutique translation tabs).
  // Response shape is normalized client-side via helpers.mapLanguages. Cached.
  async getLanguages() {
    return fetchData({
      url: `/languages`,
      method: "GET",
      server: "market",
      reqTitle: REQUESTS_DATA.GET_LANGUAGES,
      useCached: true,
    });
  }

  // --- Seller Carts Endpoints (Contract: shop-seller-carts-apis.md) ---

  // GET /shop/carts — Active open carts list (paginated)
  async getSellerCarts(
    sellerId: string,
    page: number = 1,
  ): Promise<CartsListResponse> {
    return fetchData({
      url: `/shop/carts${page > 1 ? `?page=${page}` : ""}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_CARTS,
      sellerId,
    });
  }

  // GET /shop/carts/{cartGroupId} — Active cart details
  async getSellerCartDetails(
    sellerId: string,
    cartGroupId: string,
  ): Promise<CartDetailsResponse> {
    return fetchData({
      url: `/shop/carts/${encodeURIComponent(cartGroupId)}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_CART_DETAILS,
      sellerId,
    });
  }

  // GET /shop/products/{productId}/carts — All open cart lines for this product
  async getSellerProductCarts(
    sellerId: string,
    productId: number | string,
    page: number = 1,
  ): Promise<ProductCartsResponse> {
    return fetchData({
      url: `/shop/products/${encodeURIComponent(String(productId))}/carts${page > 1 ? `?page=${page}` : ""}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_PRODUCT_CARTS,
      sellerId,
    });
  }

  // GET /shop/products/{productId}/orders — This seller's orders holding the
  // product (paginated). Contract: shop-seller-orders-apis.md §4.1.
  async getSellerProductOrders(
    sellerId: string,
    productId: number | string,
    page: number = 1,
    status: ProductOrdersStatus = "all",
  ): Promise<ProductOrdersResponse> {
    const query = new URLSearchParams();
    if (status !== "all") query.set("status", status);
    if (page > 1) query.set("page", String(page));
    const qs = query.toString();
    return fetchData({
      url: `/shop/products/${encodeURIComponent(String(productId))}/orders${qs ? `?${qs}` : ""}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_PRODUCT_ORDERS,
      sellerId,
    });
  }

  // GET /shop/old-carts — Old carts list (paginated, optional ?search=product_or_customer_id)
  async getSellerOldCarts(
    sellerId: string,
    params?: { search?: number | string; page?: number },
  ): Promise<OldCartsListResponse> {
    const query = new URLSearchParams();
    if (params?.page && params.page > 1) {
      query.set("page", String(params.page));
    }
    if (params?.search !== undefined && params?.search !== null && String(params.search).trim() !== "") {
      query.set("search", String(params.search).trim());
    }
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchData({
      url: `/shop/old-carts${qs}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_OLD_CARTS,
      sellerId,
    });
  }

  // GET /shop/old-carts/{customerId} — One customer's old cart lines
  async getSellerOldCartDetails(
    sellerId: string,
    customerId: number | string,
    page: number = 1,
  ): Promise<OldCartDetailsResponse> {
    return fetchData({
      url: `/shop/old-carts/${encodeURIComponent(String(customerId))}${page > 1 ? `?page=${page}` : ""}`,
      method: "GET",
      server: "market-dashboard",
      reqTitle: REQUESTS_DATA.GET_SELLER_OLD_CART_DETAILS,
      sellerId,
    });
  }
}
/** The product list filter: all products, products in any open cart, or
 *  products some open cart holds at the old price. */
export type ProductsCartFilter = "all" | "any" | "old_price";

export default new SellerDashboardService();
