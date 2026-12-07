import { GET_CONTATCS_URL } from "utils/endpointConfig";
import { useAppStore } from "store";
import {
  _isStoreLastJson,
  getUserChat,
  translateFunction as translate,
} from "utils/functions";
import {
  showSuccessNotification,
  showErrorNotification,
} from "@/store/notifications/reducer";
import { fetchData } from "utils/fetchData";
import { REQUESTS_DATA } from "utils/Requests";
import UPDATED_API_DATA from "migration.staging";
import { LogServerError } from "utils/serverErrorReporter";
import { trackPosthog, CHAT_EVENTS } from "utils/posthogEvents";

/** How many calls one page of the call log asks for. */
export const CALLS_PAGE_SIZE = 20;

class ChatService {
  private hasNewIncomingMessage(
    messages: any[] = [],
    myUserId: number | string,
  ) {
    return messages.some((message) => {
      const isIncoming = String(message?.sender_user_id) !== String(myUserId);
      const isCallMessage = message?.message_type?.name?.includes("Call");
      const myStatus = message?.message_status?.find(
        (status) => String(status?.user_id) === String(myUserId),
      );
      const isDeletedForAll = message?.auth_message_status?.delete_for_all;

      return (
        isIncoming &&
        !isCallMessage &&
        myStatus?.is_watched === false &&
        isDeletedForAll === false
      );
    });
  }

  private async sendReceivedForChannelsWithNewMessages(channels: any[] = []) {
    const userChat = await getUserChat();
    if (!userChat?.id) return;

    const channelsToReceive = channels.filter((channel) => {
      if (!channel?.id || channel?.id?.toString()?.includes("ch")) return false;
      return this.hasNewIncomingMessage(channel?.messages, userChat.id);
    });

    if (channelsToReceive.length === 0) return;

    const responses = await Promise.allSettled(
      channelsToReceive.map((channel) =>
        fetchData({
          url: `/api/v1/channels/${channel.id}/received`,
          reqTitle: REQUESTS_DATA.RECIEIVE_CHANNEL,
          method: "GET",
          server: "chat",
        }),
      ),
    );

    responses.forEach((result, index) => {
      if (result.status === "fulfilled" && result.value?.success) return;
      LogServerError({
        error:
          result.status === "rejected"
            ? result.reason
            : new Error(result.value?.message || "Failed to mark as received"),
        scenario: `Error In sendReceivedForChannelsWithNewMessages in services/chat for channel ${channelsToReceive[index]?.id}`,
      });
    });
  }

  async ShareProduct({ userId, product, callback }) {
    const { language } = useAppStore.getState();
    try {
      let res = await fetchData({
        url: "/api/v1/messages/share_product",
        body: JSON.stringify({
          receiver_ids: userId,
          content: [
            { ...product, product_image_width: 400, product_image_height: 400 },
          ],
        }),
        method: "POST",
        server: "chat",
        reqTitle: REQUESTS_DATA.SHARE_PRODUCT,
      });
      if (!res.success) {
        throw new Error(res.message);
      }
      // Count the chat share the same way the app shares count it
      // (ShareOptions.tsx). The count call does not block the share.
      this.countChatShare(product?.product_id);
      await this.getChats("share");
      trackPosthog(CHAT_EVENTS.CHAT_PRODUCT_SHARED, {
        product_id: product?.id,
        product_slug: product?.slug,
        receiver_user_id: userId,
      });
      showSuccessNotification(
        translate("Product is Shared Successfully", language),
      );
      callback();
    } catch (e) {
      LogServerError({
        error: e,
        scenario: "Error In ShareProduct in services/chat",
      });
      showErrorNotification(translate("Product Share error", language));
      throw new Error(e);
    }
  }
  // Adds one share to the product's share count, however many people got
  // the product. A failure is logged only: the product message is already sent.
  async countChatShare(productId) {
    try {
      const res = await fetchData({
        url: "/api/v1/elasticsearch/share_product_on_apps",
        reqTitle: REQUESTS_DATA.SHARE_SOCIAL,
        method: "POST",
        server: "chat",
        body: JSON.stringify({
          app_name: "chat",
          product_id: productId,
          shared_count: 1,
        }),
      });
      if (!res.success) {
        throw new Error(res.message);
      }
    } catch (e) {
      LogServerError({
        error: e,
        scenario: "Error In countChatShare in services/chat",
      });
    }
  }
  // Answers whether the chat backend kept the token, so the caller can try
  // again when it did not.
  async StoreToken(payload: {
    id?: string | number;

    token: string;
  }): Promise<boolean> {
    try {
      const { setFirebaseToken } = useAppStore.getState();
      const response = await fetchData({
        url: "/api/v1/firebase_tokens",
        method: "POST",
        server: "chat",
        reqTitle: REQUESTS_DATA.STORE_TOKEN,
        body: JSON.stringify({
          token: payload.token,
        }),
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      setFirebaseToken(payload.token);
      localStorage.setItem("firebase_id", response.data.id);
      return true;
    } catch (error) {
      LogServerError({
        error: error,
        scenario: "Error In StoreToken in services/chat",
      });
      return false;
    }
  }
  async getChats(payload, limit = 10, messages_limit = 10, timestamp = null) {
    const {
      setChatLoading,
      setChatDone,
      setChats,
      setIsTyping,
      setLastNotificationDate,
      setContacts,
      userChat
    } = useAppStore.getState();
    // TODO: check if userChat is null or undefined before accessing its properties
    if(!userChat?.id){
     return;
    }
    try {
      // Inside the try on purpose. This import used to sit outside it, so a
      // chunk that failed to load — a stale hash after a deploy, a network
      // that blocks firebase — rejected `getChats` before anything ran, and
      // `chat_loading` stayed at its initial `true` with no chats on screen.
      const { onValue, ref } = await import("firebase/database");
      if (!payload) {
        setChatLoading();
      }
      let body: any = {};
      body = { limit, messages_limit, role_id: 16 };
      let params = new URLSearchParams();
      params.set("limit", limit.toString());
      params.set("messages_limit", messages_limit.toString());
      if (timestamp) {
        params.set("timestamp", timestamp);
        body = { ...body, timestamp };
      }
      let response = await fetchData({
        url: UPDATED_API_DATA.MOD_CHAT_URL + `?${params.toString()}`,
        body: JSON.stringify(body),
        reqTitle: REQUESTS_DATA.GET_CHATS,
        method: "POST",
        server: "chat",
      });

      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      const allChannels = [
        ...(response?.data?.channels ?? []),
        ...(response?.data?.pinned_channels ?? []),
      ];
      await this.sendReceivedForChannelsWithNewMessages(allChannels);
      setChats(response.data.channels, response.data.pinned_channels);
      const { getDb } = await import("../utils/firebaseInitv1");
      const db = await getDb();
      let chats = allChannels;
      const userChat = await getUserChat();
      chats.map((chat) => {
        let friendID = chat.channel_members.filter(
          (member) =>
            parseInt(member.user_id) !== parseInt(userChat.id?.toString()),
        )[0]?.user_id;
        let MyId = userChat.id;
        //wew

        const dbRef = ref(db, `Transaction/${friendID}/${MyId}`);
        onValue(dbRef, (snapshot) => {
          const desc = snapshot.val();

          if (!!desc) {
            if (typeof desc === "string") {
              setIsTyping({ id: chat.id, desc: desc });
            } else {
              setIsTyping({
                id: chat.id,
                desc:
                  Object.keys(desc).length > 0
                    ? desc[Object.keys(desc)[0]]
                    : null,
              });
            }
          } else {
            setIsTyping({ id: chat.id, desc: null });
          }
        });
      });

      setLastNotificationDate(new Date().toLocaleString());
      return [...response.data.channels, ...response.data.pinned_channels];
    } catch (e) {
      LogServerError({
        error: e,
        scenario: "Error In getChats in services/chat",
      });
    } finally {
      // Always lower the loading flag. It used to be lowered only on the happy
      // path, and two awaits sit between `setChats` and this line — the
      // firebase import and `getDb()`. If either threw, the chats were already
      // in the store but ChatLists kept showing skeletons for ever.
      setChatDone();
    }
  }
  async getContacts() {
    const { setContacts,userChat } = useAppStore.getState();
        // TODO: check if userChat is null or undefined before accessing its properties
        
    if(!userChat?.id){
     return;
    }
    try {
      let response = await fetchData({
        url: GET_CONTATCS_URL,
        reqTitle: REQUESTS_DATA.GET_CONTACTS,
        server: "chat",
        method: UPDATED_API_DATA.MOD_CONTACTS_METHOD as any,
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      setContacts(response.data);
    } catch (err) {
      LogServerError({
        error: err,
        scenario: "Error In getContacts in services/chat",
      });
    }
  }
  /**
   * One page of the call log: the newest calls, or the ones before call `id`.
   * Returns the page, or null when the chat backend refuses.
   */
  async getCalls(id?: number | string) {
    const { setCallLoadingState, setCalls } = useAppStore.getState();
    try {
      setCallLoadingState(true);
      // The chat backend reads these from the query string only. In the body
      // it ignores them and answers with the newest calls every time.
      const query = `limit=${CALLS_PAGE_SIZE}${id ? `&last_message_id=${id}` : ""}`;
      let response = await fetchData({
        url: `/api/v1/channels/my_calls?${query}`,
        method: "POST",
        reqTitle: REQUESTS_DATA.GET_CALLS,
        server: "chat",
      });
      if (!response.success) {
        throw new Error(response.message);
      }
      setCalls(response.data);
      setCallLoadingState(false);
      return response.data;
    } catch (err) {
      LogServerError({
        error: err,
        scenario: "Error In getCalls in services/chat",
      });
      setCallLoadingState(false);
      return null;
    }
  }
}
export default new ChatService();
