import { useAppStore } from "store";

import { GetCartOreview } from "utils/functions";
import { getCurrency } from "utils/tinyUtils";
import { fetchData } from "utils/fetchData";
import auth from "./auth";
import { REQUESTS_DATA } from "utils/Requests";
import { COOKIE_NAMES, getCookie } from "utils/cookies/cookie-manager";
import { returnDetails } from "utils/types/OrderInterface";
import { LogServerError } from "utils/serverErrorReporter";
import { readRdbLock } from "./rdbPayment";
import { GetWalletBalanceForCountryCurrency } from "./wallet";
import { WALLET_REAUTH_ON_401 } from "./wallet/reauthFlag";
import { ORDER_EVENTS, trackOrder } from "utils/orderFunnel";
import type { ReportPointSelection } from "utils/orderReportOptions";
import { GetTicket } from "utils/UploadUtils";

const MEDIA_SERVER_BASE_URL =
  process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL?.replace(/\/$/, "") ?? "";


class OrderService {
  async uploadToMediaServer(file: File, folder: string) {
    if (!MEDIA_SERVER_BASE_URL) {
      throw new Error("Media server upload is not configured");
    }
    let ticket=await GetTicket(folder,false,1);
    const form = new FormData();
    form.append("file", file);
    form.append("folder", folder);

    const response = await fetch(`${MEDIA_SERVER_BASE_URL}/gated/upload`, {
      method: "POST",
      // Ticket only: the media store never reads `x-api-key` under `/gated/*`.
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

    return data.url as string;
  }

  getUploadSubPath(url: string) {
    const cleanUrl = url.split("?")[0];
    return cleanUrl.split("/").filter(Boolean).pop() ?? "";
  }

  async PlaceOrder({ payment_method }: { payment_method?: string }) {
    const {
      addressLists,
      setOrderLoading,
      setOrderSuccess,
      setOrderData,
      setCryptoCardPayment,
    } = useAppStore.getState();
    let addressId = addressLists.filter((s) => s.is_default === 1)[0]?.id;
    try {
      setOrderLoading(true);
      const checkoutPath = payment_method
        ? `/customer/order/checkout/${payment_method}`
        : `/customer/order/checkout`;
      // `pay_by_wallet` is gone. No payment method takes a share from the
      // Trydos wallet any more, and the core backend ignores the field.
      let response: any = await fetchData({
        url: `${checkoutPath}?order_note=order note&address_id=${addressId}`,
        reqTitle: REQUESTS_DATA.PAY_ORDER,
        body: "",
        method: "POST",
        server: "market",
      });
      const lock = readRdbLock(response);
      if (lock) {
        useAppStore.getState().setRdbLock(lock);
        trackOrder(ORDER_EVENTS.RDB_CART_LOCK_HIT, { at: "checkout" });
        setOrderLoading(false);
        return;
      }
      // @ts-ignore
      if (!response.success) {
        // @ts-ignore
        throw new Error(response.message);
      }
      if (!response.data[0]?.url) {
        setOrderSuccess({ data: response.data });
        setOrderData({ data: response.data, success: true });
      } else {
        // External payment gateway (crypto / card): user leaves the app — a
        // major drop point worth isolating in the funnel.
        trackOrder(ORDER_EVENTS.PAYMENT_REDIRECT_OPENED, { payment_method });
        setCryptoCardPayment(response.data[0]);
      }

      setOrderLoading(false);
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In PlaceOrder in services/order",
      });
      trackOrder(ORDER_EVENTS.ORDER_PLACE_FAILED, {
        payment_method,
        reason: error instanceof Error ? error.message : String(error),
        stage: "PlaceOrder_service",
      });
      setOrderLoading(false);
    }
  }
  async GetWallet() {
    const { setOrderLoading, setWalletUser, setCurrency } =
      useAppStore.getState();
    try {
      setOrderLoading(true);
      getCurrency({
        callback: (data) => {
          setCurrency(data.currency);
        },
      });
      // let response: any = await fetchData({
      //   url: "/customer/wallet/list?limit=10&offset=1",
      //   reqTitle: REQUESTS_DATA.GET_WALLET,
      //   method: "GET",
      //   server: "market",
      // });
      let country = getCookie(COOKIE_NAMES.COUNTRY);
      let response = await this.GetWalletBalanceToShow({ country });

      // @ts-ignore
      if (!response.success) {
        // @ts-ignore
        throw new Error(response.message);
      }

      setWalletUser({
        ...response,
        wallet_balance: response?.totalAvailable,
      });
      setOrderLoading(false);
      return response.data;
    } catch (error) {
      setOrderLoading(false);
      LogServerError({
        error: error,
        scenario: "Error In GetWallet in services/order",
      });
    }
  }
  async GetWalletBalanceToShow({ country }) {
    const { setShouldAuthinticated } = useAppStore.getState();
    let walletBalance = null;
    try {
      walletBalance = await GetWalletBalanceForCountryCurrency({
        country,
      });
    } catch (error) {}

    if (walletBalance && "status" in walletBalance) {
      // Temporarily disabled: don't prompt phone re-verification on wallet 401.
      if (walletBalance.status === 401 && WALLET_REAUTH_ON_401) {
        setShouldAuthinticated(true);
      }
    }
    return { ...walletBalance, success: walletBalance ? true : false };
  }
  async GetWalletTransactions(limit: number = 10, offset: number = 1) {
    try {
      let response: any = await fetchData({
        url: `/customer/wallet/list?limit=${limit}&offset=${offset}`,
        reqTitle: REQUESTS_DATA.GET_WALLET,
        method: "GET",
        server: "market",
      });
      // @ts-ignore
      if (!response.success) {
        // @ts-ignore
        throw new Error(response.message);
      }
      return response.data;
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In GetWalletTransactions in services/order",
      });
      throw error;
    }
  }
  // How many address writes the core backend has accepted. A list read that
  // was in flight while one landed may carry the rows from before it.
  private addressWrites = 0;

  async GetAddressList() {
    const { setOrderLoading, setAddressList } = useAppStore.getState();
    this.GetProvinces();
    const writesAtStart = this.addressWrites;
    try {
      setOrderLoading(true);
      let response: any = await fetchData({
        url: "/customer/address/list",
        reqTitle: REQUESTS_DATA.GET_ADDRESS_LIST,
        method: "GET",
        server: "market",
      });
      // @ts-ignore
      if (!response.success) {
        // @ts-ignore
        throw new Error(response.message);
      }
      // A write landed while this read was in flight, so this answer may be
      // older than the store. Storing it put an edited title back to the old
      // one on the checkout. Read again instead.
      if (writesAtStart !== this.addressWrites) {
        return await this.GetAddressList();
      }
      setAddressList(response.data);
      setOrderLoading(false);
    } catch (error) {
      setOrderLoading(false);
      LogServerError({
        error: error,
        scenario: "Error In GetAddressList in services/order",
      });
    }
  }
  async SetDefault({ id }) {
    const { setOrderLoading } = useAppStore.getState();

    let details = {
      address_id: id,
    };

    try {
      setOrderLoading(true);
      const response = await fetchData({
        url: "/customer/address/set-default",
        reqTitle: REQUESTS_DATA.SET_DEFAULT_ADDRESS,
        body: JSON.stringify(details),
        method: "POST",
        server: "market",
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      this.addressWrites += 1;
      await GetCartOreview();
      setOrderLoading(false);
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In SetDefault Address in services/order",
      });
      setOrderLoading(false);
    }
  }
  async AddAddressList({ address, callback }) {
    const { setOrderLoading } = useAppStore.getState();

    let body = {
      latitude: address.location?.latitude,
      longitude: address.location?.longitude,
      address: address?.address,
      address_detail: address?.address_detail,
      country: address?.Country?.name,
      iso: address?.Country?.code,
      city: address.region_details?.city ?? "Not Entered",
      province: address.region_details?.province ?? "Not Entered",
      town: address.region_details?.town ?? "Not Entered",
      street: address.region_details?.street ?? "Not Entered",
      building: address.region_details?.building ?? "Not Entered",
      zip: "123123",
      contact_person_name: address.contact_info?.contact_person_name,
      phone: address.contact_info?.phone,
      alternative_phone: address.contact_info?.alternative_phone,
    };

    try {
      setOrderLoading(true);
      const response = await fetchData({
        url: "/customer/address/add",
        reqTitle: REQUESTS_DATA.ADD_ADDRESS,
        body: JSON.stringify(body),
        method: "POST",
        server: "market",
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      this.addressWrites += 1;
      await this.GetAddressList();
      await GetCartOreview();

      callback(response?.data?.id);
      trackOrder(ORDER_EVENTS.ADDRESS_SAVED, {
        country: body.country,
        city: body.city,
      });
      setOrderLoading(false);
    } catch (error) {
      setOrderLoading(false);
      LogServerError({
        error: error,
        scenario: "Error In AddAddressList in services/order",
      });
      trackOrder(ORDER_EVENTS.ADDRESS_SAVE_FAILED, {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  async UpdateAddressList({ address, callback }) {
    const { setOrderLoading } = useAppStore.getState();

    let body = {
      id: address.id,
      latitude: address.location?.latitude,
      longitude: address.location?.longitude,
      address: address?.address,
      address_detail: address.address_detail,
      country: address?.Country?.name,
      iso: address?.Country?.code,
      city: address.region_details?.city ?? "Not Entered",
      province: address.region_details?.province ?? "Not Entered",
      town: address.region_details?.town ?? "Not Entered",
      street: address.region_details?.street ?? "Not Entered",
      building: address.region_details?.building ?? "Not Entered",
      zip: "123123",
      contact_person_name:
        address.contact_info?.contact_person_name ?? address.contact_info?.name,
      phone: address.contact_info?.phone,
      alternative_phone: address.contact_info?.alternative_phone,
    };

    try {
      setOrderLoading(true);
      let data = await fetchData({
        url: "/customer/address/update",
        reqTitle: REQUESTS_DATA.UPDATE_ADDRESS,
        body: JSON.stringify(body),
        method: "POST",
        server: "market",
      });
      callback();
      if (!data.success) {
        throw new Error(data.message);
      }
      this.addressWrites += 1;
      setOrderLoading(false);
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In UpdateAddressList in services/order",
      });
      setOrderLoading(false);
    }
  }
  async DeleteAddressList({ address }) {
    const { setOrderLoading } = useAppStore.getState();

    try {
      setOrderLoading(true);
      let data = await fetchData({
        url: `/customer/address/delete?address_id=${address}`,
        reqTitle: REQUESTS_DATA.DELETE_ADDRESS,
        body: "",
        method: "POST",
        server: "market",
      });
      if (!data.success) {
        throw new Error(data.message);
      }
      this.addressWrites += 1;
      setOrderLoading(false);
    } catch (error) {
      setOrderLoading(false);
      LogServerError({
        error: error,
        scenario: "Error In DeleteAddressList in services/order",
      });
    }
  }
  async GetProvinces() {
    const { setOrderLoading, setProvinces } = useAppStore.getState();
    try {
      setOrderLoading(true);
      let response = await fetchData({
        url: "/api/addresses/get-provinces-by-iso",
        reqTitle: REQUESTS_DATA.GET_PROVINCES,
        method: "GET",
        server: "elastic",
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      setProvinces(response.data);
      setOrderLoading(false);
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In GetProvinces in services/order",
      });
      setOrderLoading(false);
    }
  }
  async getOrderDetails(id, signal?: AbortSignal) {
    try {
      let response = await fetchData({
        // The id comes from the address bar, so it is encoded: `&`, `?` or `#`
        // in it can never add a key to this request.
        url: `/customer/order/getOrdersByOrderGroupID?order_group_id=${encodeURIComponent(id)}`,
        reqTitle: REQUESTS_DATA.GETORDERBYORDERGROUPID_REQUEST,
        method: "GET",
        server: "market",
        signal,
      });
      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      return response.data;
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In getOrderDetails in services/order",
      });
      return null;
    }
  }
  async CancelOrder({ order_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/cancel`,
        reqTitle: REQUESTS_DATA.CANCEL_ORDER,
        method: "POST",
        server: "market",
        body: JSON.stringify({ order_id }),
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In CancelOrder in services/order",
      });
      throw error;
    }
  }
  // Toggles an order pack's visibility. `is_hidden` defaults to true so existing
  // "Hide This Pack" callers are unchanged; the Hidden-Orders view passes false
  // to restore a hidden pack (same endpoint, opposite flag).
  async HideOrder({ order_id, is_hidden = true }) {
    try {
      let response = await fetchData({
        url: `/customer/order/${order_id}/visibility`,
        reqTitle: REQUESTS_DATA.HIDE_ORDER,
        method: "PATCH",
        server: "market",
        body: JSON.stringify({ is_hidden }),
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In HideOrder in services/order",
      });
      throw error;
    }
  }
  // Toggles a single product line's visibility. `is_hidden` defaults to true so
  // existing "Hide This Product" callers are unchanged; the Hidden-Orders view
  // passes false to restore a hidden product (same endpoint, opposite flag).
  async HideOrderDetail({ detail_id, is_hidden = true }) {
    try {
      let response = await fetchData({
        url: `/customer/order/detail/${detail_id}/visibility`,
        reqTitle: REQUESTS_DATA.HIDE_ORDER_DETAIL,
        method: "PATCH",
        server: "market",
        body: JSON.stringify({ is_hidden }),
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In HideOrderDetail in services/order",
      });
      throw error;
    }
  }
  async ReportOrderItem({
    order_id,
    order_detail_id,
    product_id,
    order_group_id,
    points,
    note,
    image,
  }: {
    order_id: number;
    order_detail_id: number;
    product_id: number;
    order_group_id: string;
    points: ReportPointSelection[];
    note: string;
    image?: File | null;
  }) {
    try {
      // With a photo we submit multipart/form-data (the backend added an
      // optional `image` field, see api-changelog §1); without one we keep the
      // original JSON body so the no-image path is unchanged. `fetchData`
      // detects a FormData body and lets the browser set the multipart
      // boundary. Points use Laravel bracket notation to match the JSON shape.
      let body: FormData | string;
      if (image) {
        const form = new FormData();
        form.append("order_id", String(order_id));
        form.append("order_detail_id", String(order_detail_id));
        form.append("product_id", String(product_id));
        form.append("order_group_id", order_group_id);
        form.append("note", note);
        points.forEach((p, i) => {
          form.append(`points[${i}][point]`, p.point);
          p.values.forEach((v) => form.append(`points[${i}][values][]`, v));
        });
        form.append("image", image);
        body = form;
      } else {
        body = JSON.stringify({
          order_id,
          order_detail_id,
          product_id,
          order_group_id,
          points,
          note,
        });
      }
      let response = await fetchData({
        url: `/customer/order/report`,
        reqTitle: REQUESTS_DATA.REPORT_ORDER_ITEM,
        method: "POST",
        server: "market",
        body,
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In ReportOrderItem in services/order",
      });
      throw error;
    }
  }
  async CancelOrderItem({ order_id, qty, item_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/cancel-item`,
        reqTitle: REQUESTS_DATA.CANCEL_ORDER_ITEM,
        method: "POST",
        server: "market",
        body: JSON.stringify({ order_id, detail_id: item_id, qty }),
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In CancelOrderItem in services/order",
      });
      throw error;
    }
  }
  async changeOrderAddress({ order_id, address_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/change-address`,
        reqTitle: REQUESTS_DATA.CHANGE_ORDER_ADDRESS,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          order_group_id: order_id,
          new_shipping_address_id: address_id,
        }),
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In changeOrderAddress in services/order",
      });
      throw error;
    }
  }
  async changeOrderItemVariant({
    color,
    choice_1,
    order_detail_id,
    image,
  }) {
    try {
      let response = await fetchData({
        url: `/customer/order/change-item-variant`,
        reqTitle: REQUESTS_DATA.CHANGE_ORDER_VARIANT,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          color,
          size: choice_1 ?? "",
          order_detail_id,
          image,
        }),
      });

      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In changeOrderItemVariant in services/order",
      });
    }
  }
  async RateOrderWithhComment({
    star_rating,
    comment,
    order_detail_id,
    productId,
    id = null,
    variant,
    seller_id = null,
    owner_id,
    owner_type,
    images = [],
  }) {
    try {
      let userData: any = useAppStore.getState().userProfile;
      // if (userData.need_auth) {
      //   showErrorNotification(
      //     translateFunction("Please Verify Your Phone Number")
      //   );
      //   return null;
      // }
      let res;
      if (id) {
        res = await fetchData({
          url: `/public_comment/comments/${id}/update`,
          method: "PUT",
          body: JSON.stringify({
            text: comment,
            rating: star_rating,
            owner_id: String(owner_id),
            owner_type: owner_type,
            comments_images_customer: images,
          }),
          reqTitle: REQUESTS_DATA.UPDATE_COMMENT,
          server: "comments",
        });
      } else {
        res = await fetchData({
          url: "/public_comment/comments/create",
          method: "POST",
          body: JSON.stringify({
            text: comment,
            //   @ts-ignore
            product_id: String(productId),
            user_id: String(auth.UserID()),
            user_name: auth.User()?.name,
            user_avatar: auth.User().image,
            user_type: "customer",
            rating: star_rating,
            owner_id: String(owner_id),
            owner_type: owner_type,
            variant,
            order_details_id: String(order_detail_id),
            phone: auth?.User()?.phone,
            comments_images_customer: images,
          }),
          reqTitle: REQUESTS_DATA.ADD_COMMENT_FOR_PRODUCT,
          server: "comments",
        });
      }
      if (!res.success) {
        throw new Error(res?.message);
      }
    } catch (e) {
      LogServerError({
        error: e,
        scenario: "Error In RateOrderWithhComment in services/order",
      });
      throw new Error(e?.message);
    }
  }
  async getReturnReasons() {
    try {
      let response = await fetchData({
        url: `/customer/order/return_requests/reasons`,
        reqTitle: REQUESTS_DATA.RETURN_REASONS,
        method: "GET",
        server: "market",
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In getReturnReasons in services/order",
      });
    }
  }
  async CreateReturnRequest({ order_id }) {
    try {
      let resp = await fetchData({
        url: `/customer/order/return_requests/store?order_id=${order_id}&is_for_exchange=0&is_draft=1`,
        reqTitle: REQUESTS_DATA.CREAT_RETURN_REQ,
        method: "GET",
        server: "market",
      });
      return resp?.data?.return_request_id;
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In CreateReturnRequest in services/order",
      });
    }
  }
  async UploadImageForOrderReturn({ image }) {
    try {
      const uploadedUrl = await this.uploadToMediaServer(
        image,
        "return_request_products",
      );
      const subPath = this.getUploadSubPath(uploadedUrl);

      if (!subPath) {
        throw new Error("Invalid upload response");
      }

      return { sub_path: subPath };
    } catch (err) {
      LogServerError({
        error: err,
        scenario: "Error In UploadImageForOrderReturn in services/order",
      });
      return null;
    }
  }
  async UploadImageForRating({ image }) {
    try {
      const uploadedUrl = await this.uploadToMediaServer(
        image,
        "rating_orders",
      );
      const subPath = this.getUploadSubPath(uploadedUrl);

      if (!subPath) {
        throw new Error("Invalid upload response");
      }

      return { sub_path: subPath };
    } catch (err) {
      LogServerError({
        error: err,
        scenario: "Error In UploadImageForRating in services/order",
      });
      return null;
    }
  }
  async UpdateReturnedProduct({ reason_id, quantity, images, id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/return_request_products/update`,
        reqTitle: REQUESTS_DATA.RETURN_PRODUCT,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          id,
          quantity,
          images,
          return_request_reason_id: reason_id?.id,
        }),
      });
      if (response.success || response.isSuccessful) {
        return true;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In UpdateReturnedProduct in services/order",
      });
    }
  }
  async ReturnProduct({
    product_id,
    order_detail_id,
    reason_id,
    quantity,
    images,
    order_id,
    return_request_id,
  }) {
    let return_req = return_request_id;
    if (!return_request_id) {
      return_req = await this.CreateReturnRequest({ order_id: order_id });
    }

    try {
      let response = await fetchData({
        url: `/customer/order/return_request_products/store`,
        reqTitle: REQUESTS_DATA.RETURN_PRODUCT,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          product_id,
          order_detail_id,
          quantity,
          return_request_id: return_req,
          images,
          return_request_reason_id: reason_id?.id,
          is_for_exchange: 0,
          details: "",
        }),
      });
      if (response.success || response.isSuccessful) {
        return return_req;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In ReturnProduct in services/order",
      });
      throw new Error(error);
    }
  }
  async CancelReturn({ return_request_product_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/return_request_products/cancel?return_request_product_id=${return_request_product_id}`,
        reqTitle: REQUESTS_DATA.CANCEL_RETURN_PRODUCT,
        method: "GET",
        server: "market",
      });
      if (response.success || response.isSuccessful) {
        return response;
      } else {
        throw new Error(response.message);
      }
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In CancelReturn in services/order",
      });
    }
  }
  async getReturnRequestDetails({ order_id = null, return_request_id = null }) {
    try {
      let req;
      if (!return_request_id) {
        req = await this.CreateReturnRequest({ order_id: order_id });
      } else {
        req = return_request_id;
      }
      let response = await fetchData({
        url: `/customer/order/return_requests/order_details?return_request_id=${req}`,
        reqTitle: REQUESTS_DATA.DETAILS_RETURN_PRODUCT,
        method: "GET",
        server: "market",
      });
      if (response?.success) return response.data;
      else throw new Error();
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In getReturnRequestDetails in services/order",
      });
      throw error;
    }
  }
  async ConfirmReturnRequest({ return_request_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/return_requests/confirm_return_request`,
        reqTitle: REQUESTS_DATA.CONFIRM_RETURN_PRODUCT,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          return_request_ids: return_request_id,
        }),
      });
      if (response?.success) return response.data;
      else throw new Error();
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In ConfirmReturnRequest in services/order",
      });
      throw error;
    }
  }

  async CancelReturnRequest({ return_request_id }) {
    try {
      let response = await fetchData({
        url: `/customer/order/return_requests/bulk_cancel`,
        reqTitle: REQUESTS_DATA.CANCEL_RETURN_REQ,
        method: "POST",
        server: "market",
        body: JSON.stringify({
          return_request_ids: return_request_id,
        }),
      });
      if (response?.success) return response.data;
      else throw new Error();
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In CancelReturnRequest in services/order",
      });
      throw error;
    }
  }
  async removeImage({ return_request_product_id, img }) {
    let res = await fetchData({
      url: `/customer/order/return_request_products/remove_image?return_request_product_id=${return_request_product_id}&image=${img}`,
      server: "market",
      method: "GET",
      reqTitle: REQUESTS_DATA.REMOVE_IMAGE,
    });
    if (!res.success) {
      throw new Error(res?.message);
    }
  }
  async GetReturnDetailsForOrderGroup({
    order_group_id,
  }): Promise<returnDetails> {
    let resp = await fetchData({
      url: `/customer/order/return_requests/order_details_by_group?order_group_id=${order_group_id}`,
      server: "market",
      method: "GET",
      reqTitle: REQUESTS_DATA.DETAILS_RETURN_PRODUCT,
      noMessage: true,
    });

    return resp.data;
  }
}
export default new OrderService();
