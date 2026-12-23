"use client";

import { useState } from "react";
import auth from "services/auth";
import home from "services/home";
import { getNotificationsTypes } from "services/notifications";
import { useAppStore } from "store";
import { showErrorNotification } from "@/store/notifications/reducer";
import { LogError, translateFunction } from "utils/functions";
import { GA_EVENT_NAMES } from "utils/GAEvents";
import { GAevent } from "utils/gtag";

/** One kind of alert, as the backend names it (a new price, back in stock, …). */
export type AlertType = { topic: string; showed_name: string };

/**
 * The alerts of one product: which kinds there are, which are on, and the
 * switch. The old "More" sheet and the bells of the new product page both use
 * it. A kind is on only after the backend said so.
 */
export function useProductAlerts(product: any) {
  const { disableNotification, enableNotification, firebaseSettings, NotificationsType, setNotificationsType } =
    useAppStore();
  const [loading, setLoading] = useState(false);

  const topicOf = (type: AlertType) => `${type.topic}_${product?.id}`;
  const isOn = (type: AlertType) =>
    Boolean(firebaseSettings?.subscribed_topics?.some((s: any) => s.topic === topicOf(type)));

  /** Reads the kinds and the shopper's switches. False: there is nothing to list (the read failed, or it is empty). */
  const load = async (): Promise<boolean> => {
    setLoading(true);
    try {
      await home.GetFireBaseSettings();
      let kinds = NotificationsType;
      if (!kinds?.length) {
        const response = await getNotificationsTypes();
        kinds = response?.data?.notification_types;
        setNotificationsType(kinds);
      }
      return Boolean(kinds?.length);
    } catch (error) {
      LogError({ error, scenario: "Error In load in useProductAlerts" });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const toggle = async (type: AlertType) => {
    if (loading) return;
    const topic = topicOf(type);
    try {
      setLoading(true);
      // Returns the FCM token, or undefined when this device can't register for
      // push (unsupported browser, no service worker, permission not granted).
      const fbtoken = await home.AllowNotifications();
      if (isOn(type)) {
        const res = await home.UnsubscribeToTopicInventory({ topic });
        // `fetchData` resolves to `{ success: false }` on failure instead of
        // throwing, so check it explicitly. Only reflect the change locally
        // once the backend confirms it — otherwise the UI would show a state
        // the next page load (GetFireBaseSettings) silently undoes.
        if (res?.success === false) throw new Error(res?.message);
        disableNotification(topic);
        return;
      }
      // No usable token → the backend has no device to subscribe, so the
      // topic would fail to persist and reappear as "off" on revisit. Refuse
      // instead of showing a green check that isn't real.
      if (!fbtoken)
        throw new Error(translateFunction("Notification Is Not Enabled! please Allow Notification Access"));
      const res = await home.subscribeToTopicInventory({ topic });
      if (res?.success === false) throw new Error(res?.message);
      // Paint the topic green only after the backend confirms the
      // subscription, so the check mark matches what a revisit will show.
      GAevent({
        action: GA_EVENT_NAMES.ENABLE_PRODUCT_NOTIFICATION,
        params: {
          user_id_custom: auth.UserID(),
          type_notification: type,
          item_id: product?.id,
          item_name: product?.name,
          brand_id: product?.brand?.id,
          category: (product?.categories?.[0] ?? product?.category)?.name,
          category_id: (product?.categories?.[0] ?? product?.category)?.id,
          brand: product?.brand?.name,
          price: product?.offer_price,
        },
      });
      enableNotification(topic);
    } catch (error) {
      LogError({ error, scenario: "Error In toggle in useProductAlerts" });
      showErrorNotification(
        (error as Error)?.message ||
          translateFunction("Notification Is Not Enabled! please Allow Notification Access"),
      );
    } finally {
      setLoading(false);
    }
  };

  return { types: (NotificationsType ?? []) as AlertType[], loading, isOn, toggle, load };
}
