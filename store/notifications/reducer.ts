import { create } from "zustand";
// sad
interface Notification {
  id: string;
  type: "success" | "error" | "chat";
  message: string;
  duration?: number;
  href?: string;
  href_type?: any;
  image?: string;
  error_code?: number;
  // Chat-specific fields
  chatData?: {
    senderName: string;
    senderPhoto?: string;
    channelId: string;
    channel?: any;
    messagePreview?: string;
    messageImage?: string;
    messageType?: string;
    isPrivate?: any;
  };
}

/**
 * A cart product the seller switched off. It shows in a sheet that stays
 * (components/global/CartNoticeSheet.tsx), not in a toast that fades. Several
 * pushes can come at once, so they collect here and show together.
 */
export interface CartNotice {
  id: string;
  message: string;
  image?: string;
}

interface NotificationState {
  notifications: Notification[];
  cartNotices: CartNotice[];
}

interface NotificationActions {
  addNotification: (notification: Omit<Notification, "id">) => void;
  removeNotification: (id: string) => void;
  clearNotifications: () => void;
  addCartNotice: (notice: Omit<CartNotice, "id">) => void;
  clearCartNotices: () => void;
}

type NotificationStore = NotificationState & NotificationActions;

export const useNotificationStore = create<NotificationStore>((set) => ({
  notifications: [],

  addNotification: (notification) =>
    set((state) => ({
      notifications: [
        ...state.notifications.filter(
          (n) =>
            !notification?.chatData?.channelId ||
            n?.chatData?.channelId !== notification.chatData.channelId,
        ),
        {
          ...notification,
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          duration: notification?.duration || 10000,
        },
      ],
    })),

  removeNotification: (id) =>
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),

  clearNotifications: () => set({ notifications: [] }),

  cartNotices: [],

  addCartNotice: (notice) =>
    set((state) => ({
      cartNotices: [
        ...state.cartNotices,
        {
          ...notice,
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        },
      ],
    })),

  clearCartNotices: () => set({ cartNotices: [] }),
}));

/** Shows a cart product that is no longer available in the cart notice sheet. */
export const showCartNotice = (message: string, image?: string) => {
  useNotificationStore.getState().addCartNotice({ message, image });
};

// Helper functions to show notifications
export const showSuccessNotification = (
  message: string,
  duration?: number,
  href?: string,
  href_type?: any,
  image?: string,
) => {
  const { addNotification } = useNotificationStore.getState();
  addNotification({
    type: "success",
    message,
    duration,
    href,
    href_type,
    image,
  });
};

export const showErrorNotification = (
  message: string,
  duration?: number,
  href?: string,
  href_type?: any,
  error_code?: number,
) => {
  const { addNotification } = useNotificationStore.getState();
  if (message?.toLowerCase()?.includes("authorized")) {
    return;
  }
  addNotification({
    type: "error",
    message,
    duration,
    href,
    error_code: error_code,
  });
};

// Helper function to show chat notifications
export const showChatNotification = (
  senderName: string,
  messagePreview: string,
  channelId: string,
  channel?: any,
  senderPhoto?: string,
  messageImage?: string,
  messageType?: string,
  duration?: number,
  isPrivate?: any,
) => {
  const { addNotification } = useNotificationStore.getState();
  addNotification({
    type: "chat",
    message: messagePreview,
    duration: 5000,
    chatData: {
      senderName,
      senderPhoto,
      channelId,
      channel,
      messagePreview,
      messageImage,
      messageType,
      isPrivate: isPrivate,
    },
  });
};
