import { useAppStore } from "store";

import { SendMessage } from "store/chat/actions";
import { getUserChat, LogError, translateFunction } from "utils/functions";
import { GetTicket } from "utils/UploadUtils";
import { toMediaPath } from "utils/mediaUrl";

export const getUser: any = () => {
  return useAppStore.getState().userChat;
};

/** The other person in a chat: the member who is not me. */
export const getChatPeer = (chat) =>
  chat?.channel_members?.find(
    (member) => String(member?.user_id) !== String(getUser()?.id),
  );

/**
 * The name a chat shows. The mobile app uses the same rule, so one chat has one
 * name on both: the channel's own name, else the other person's name.
 *
 * Only for a chat this user read from the chat backend. In a push, the
 * channel's `channel_name` is the receiver's own name (see the real push in
 * tests/public/firebaseMessagingSwTags.test.ts), so a push keeps the sender's name.
 */
export const getChatName = (chat) => {
  const name = chat?.channel_name || getChatPeer(chat)?.user?.name;
  // "Delivery Worker" is a stored marker shared with the mobile app (the
  // order chats and `chatSearch` read the raw value), so it is translated only
  // here, where it is shown.
  return name === "Delivery Worker" ? translateFunction("Delivery Worker") : name;
};

/**
 * The name the contacts tab shows for a contact. A contact whose user already
 * has a chat is drawn as that chat: the chat's name, else the other person's
 * phone. Any other contact shows its user's name, its saved name, or its phone.
 * The add-contact warning uses it too, so the warning names the row it means.
 */
export const contactRowName = (contact, chats) => {
  const chat = (chats ?? []).find((c) =>
    c?.channel_members?.some(
      (mem) => parseInt(mem.user_id) === parseInt(contact?.contact_user?.id),
    ),
  );
  if (!chat) {
    return (
      contact?.contact_user?.name || contact?.name || contact?.mobile_phone
    );
  }
  return (
    getChatName(chat) ||
    chat.channel_members.filter(
      (member) => parseInt(member?.user_id) !== parseInt(getUserChat()?.id),
    )[0]?.user?.mobile_phone ||
    translateFunction("User")
  );
};

/** The picture a chat shows: the other person's own picture, never the channel's. */
export const getChatPhoto = (chat) => getChatPeer(chat)?.user?.photo_path;

export const getMessageStatusIcon = (status_array, mid) => {
  if (mid) {
    return (
      <svg
        className="message-type-icon"
        fill="#3C3C3C"
        version="1.1"
        id="Capa_1"
        xmlns="http://www.w3.org/2000/svg"
        xmlnsXlink="http://www.w3.org/1999/xlink"
        width="10px"
        height="10px"
        viewBox="0 0 473.068 473.068"
      >
        <g>
          <g id="Layer_2_31_">
            <g>
              <path d="M355.507,181.955c8.793-6.139,29.39-20.519,29.39-55.351v-71.77h9.814c4.49,0,8.17-3.679,8.17-8.169v-38.5       c0-4.49-3.681-8.165-8.17-8.165H78.351c-4.495,0-8.165,3.675-8.165,8.165v38.5c0,4.491,3.67,8.169,8.165,8.169h9.82v73.071       c0,34.499,10.502,42.576,29.074,53.89l80.745,49.203v20.984c-20.346,12.23-73.465,44.242-80.434,49.107       c-8.793,6.135-29.384,20.51-29.384,55.352v61.793h-9.82c-4.495,0-8.165,3.676-8.165,8.166v38.498c0,4.49,3.67,8.17,8.165,8.17       h316.361c4.49,0,8.17-3.68,8.17-8.17V426.4c0-4.49-3.681-8.166-8.17-8.166h-9.814v-63.104c0-34.493-10.508-42.572-29.069-53.885       l-80.745-49.202v-20.987C295.417,218.831,348.537,186.822,355.507,181.955z M252.726,272.859l87.802,53.5       c6.734,4.109,10.333,6.373,12.001,9.002c1.991,3.164,2.963,9.627,2.963,19.768v63.104H117.574v-61.793       c0-19.507,9.718-26.289,16.81-31.242c5.551-3.865,54.402-33.389,85.878-52.289c4.428-2.658,7.135-7.441,7.135-12.611v-37.563       c0-5.123-2.671-9.883-7.053-12.55l-87.54-53.339l-0.265-0.165c-6.741-4.105-10.336-6.369-11.998-9.009       c-1.992-3.156-2.968-9.626-2.968-19.767V54.835h237.918v71.77c0,19.5-9.718,26.288-16.814,31.235       c-5.546,3.872-54.391,33.395-85.869,52.295c-4.427,2.658-7.134,7.442-7.134,12.601v37.563       C245.675,265.431,248.346,270.188,252.726,272.859z"></path>
              <path d="M331.065,154.234c0,0,5.291-4.619-2.801-3.299c-19.178,3.115-53.079,15.133-92.079,15.133s-57-11-82.507-11.303       c-5.569-0.066-5.456,3.629,0.937,7.391c6.386,3.758,63.772,35.681,71.671,40.08c7.896,4.389,12.417,4.05,20.786,0       C259.246,196.334,331.065,154.234,331.065,154.234z"></path>
              <path d="M154.311,397.564c-6.748,6.209-9.978,10.713,5.536,10.713c12.656,0,139.332,0,155.442,0       c16.099,0,9.856-5.453,2.311-12.643c-14.576-13.883-45.416-23.566-82.414-23.566       C196.432,372.068,169.342,383.723,154.311,397.564z"></path>
            </g>
          </g>
        </g>
      </svg>
    );
  }
  if (
    status_array.filter(
      (a) => parseInt(a.user_id) !== parseInt(getUserChat()?.id),
    )[0]?.is_watched === true ||
    status_array.filter(
      (a) => parseInt(a.user_id) !== parseInt(getUserChat()?.id),
    )[0]?.watched_at
  )
    return (
      <>
        <img
          src="/icons/chat/read.svg"
          className="status-icon w-[10px] h-[10px]"
        />
      </>
    );
  else if (
    status_array.filter(
      (a) => parseInt(a.user_id) !== parseInt(getUserChat()?.id),
    )[0]?.is_received === 1 ||
    status_array.filter(
      (a) => parseInt(a.user_id) !== parseInt(getUserChat()?.id),
    )[0]?.received_at
  )
    return (
      <img
        src="/icons/chat/recieved.svg"
        className="status-icon w-[10px] h-[10px]"
      />
    );
  else {
    return (
      <img
        src="/icons/chat/sent.svg"
        className="status-icon w-[10px] h-[10px]"
      />
    );
  }
};
export const isNew = (ch) => {
  let a = ch?.filter(
    (mes) =>
      !mes.message_type.name.includes("Call") &&
      String(mes.sender_user_id) !== String(getUserChat()?.id) &&
      mes.message_status.filter(
        (st) => String(st.user_id) === String(getUserChat()?.id),
      )[0]?.is_watched === false &&
      mes.auth_message_status.delete_for_all === false,
  ).length;
  return a;
};
/**
 * The unread number a chat row shows: its unread messages, or 1 when I
 * marked the chat unread by hand and no message is unread (`marked_unread`,
 * see store/chat/reducer.ts).
 */
export const unreadCount = (chat) =>
  Math.max(isNew(chat?.messages) || 0, chat?.marked_unread ? 1 : 0);
/**
 * Which way a call went, from the point of view of the signed-in chat user.
 *
 * `duration_in_seconds` is 0 for every call that never connected — one this
 * user started and nobody picked up, and one that came in and nobody picked
 * up. So duration alone cannot tell the two apart; `sender_user_id` does.
 * Only a call somebody else started, that nobody answered, is missed.
 *
 * `isLive` is true while the call is still ringing or still running. Its
 * duration is 0 then too, but nobody has missed it yet, so it is incoming.
 *
 * Returns the modifier the stylesheet colours: chatcomponent.css styles the
 * row through `.missed`, `.incoming` and `.outgoing`.
 */
export const getCallDirection = (
  senderId,
  currentUserId,
  durationInSeconds,
  isLive = false,
): "missed" | "incoming" | "outgoing" => {
  const isOutgoing =
    parseInt(String(senderId)) === parseInt(String(currentUserId));
  if (isOutgoing) return "outgoing";
  return isLive || Number(durationInSeconds) > 0 ? "incoming" : "missed";
};

/**
 * The English copy for one call log row — the key, not the translation.
 *
 * The row says two things: the direction, and whether it was voice or video.
 * `message_type.name` from /api/v1/channels/my_calls is "VoiceCall" or
 * "VideoCall".
 */
export const getCallLabelKey = (direction, messageTypeName) => {
  const media = messageTypeName === "VideoCall" ? "video" : "voice";
  return CALL_LABEL_KEY[media][direction];
};

/**
 * Every label is written out in full, one literal per cell. The keys have to
 * stay whole strings: the i18n lint step greps for the literal key in the
 * three translation files, and a key glued together at runtime is invisible
 * to it.
 */
const CALL_LABEL_KEY = {
  voice: {
    missed: "Missed Voice Call",
    incoming: "Incoming Voice Call",
    outgoing: "Outgoing Voice Call",
  },
  video: {
    missed: "Missed Video Call",
    incoming: "Incoming Video Call",
    outgoing: "Outgoing Video Call",
  },
};

/**
 * The 15x15 mark in front of the label. One per direction per media, so the
 * row says voice or video at a glance and not only in words.
 *
 * All six share one design: the body (a handset or a camera) plus the wave
 * mark that carries the direction — blue waves in, orange waves out, and a
 * red body on its own for missed.
 */
const CALL_ICON = {
  voice: {
    missed: "/icons/chat/missedCall.svg",
    incoming: "/icons/chat/IncomingCall.svg",
    outgoing: "/icons/chat/outgoingCall.svg",
  },
  video: {
    missed: "/icons/chat/missedVideoCall.svg",
    incoming: "/icons/chat/IncomingVideoCall.svg",
    outgoing: "/icons/chat/outgoingVideoCall.svg",
  },
};

export const getCallType = (type) => {
  const { language } = useAppStore.getState();
  const direction = getCallDirection(
    type.sender,
    getUserChat()?.id,
    type.duration,
  );
  const media = type.type === "VideoCall" ? "video" : "voice";
  const labelKey = getCallLabelKey(direction, type.type);
  return (
    <>
      <img
        src={CALL_ICON[media][direction]}
        className="w-[15px] h-[15px]"
        alt=""
      />{" "}
      {translateFunction(labelKey, language)}
    </>
  );
};
export const getTwoLetters = (name) => {
  if (name && name !== "UnKnown User") {
    if (name?.includes(" ")) {
      let words = name.split(" ");
      if (words.length > 1) return `${words[0][0]}${words[1][0]}`;
    } else {
      return name.slice(0, 2);
    }
  } else {
    return "";
  }
};
export const getNew = (chatData, activeChat = null) => {
  let a = [];
  chatData.forEach((c) => {
    if (c && isNew(c?.messages) > 0)
      if (!activeChat || c.id !== activeChat?.id) a.push(c);
  });
  return a;
};
export const getNewCalls = (calls) => {
  let a = 0;
  return isNew(calls);
};
export const forwardMessage = async (m, activeChat) => {
  const { sendMessage, setForwardMessage, setMain } = useAppStore.getState();
  const user = await getUser();
  let i = Math.random();

  if (
    m.message_type.name === "TextMessage" ||
    m.message_type === "TextMessage"
  ) {
    SendMessage(
      {
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: m.message_content?.content,
        parent_message_id: null,
        is_forward: 1,
        message_type: "TextMessage",
        mid: i,
        cid: activeChat?.id,
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "TextMessage" },
        message_content: { content: m.message_content?.content },
        created_at: new Date(),
        mid: i,
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        type: "pending",
        is_forward: 1,
        cid: activeChat?.id,
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
  if (
    m.message_type.name === "ImageMessage" ||
    m.message_type === "ImageMessage"
  ) {
    SendMessage(
      {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: [{ file_path: m.message_files[0]?.file_path, caption: "" }],
        parent_message_id: null,
        message_type: "ImageMessage",
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        mid: i,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "ImageMessage" },
        type: "pending",
        created_at: new Date(),
        is_forward: 1,
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        message_files: [
          { file_path: m.message_files[0]?.file_path, caption: "" },
        ],
        cid: activeChat?.id,
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
  if (
    m.message_type.name === "VoiceMessage" ||
    m.message_type === "VoiceMessage"
  ) {
    SendMessage(
      {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: [{ file_path: m.message_files[0]?.file_path, caption: "" }],
        parent_message_id: null,
        message_type: "VoiceMessage",
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "VoiceMessage" },
        type: "pending",

        created_at: new Date(),
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        message_files: [
          { file_path: m.message_files[0]?.file_path, caption: "" },
        ],
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
  if (
    m.message_type.name === "VideoMessage" ||
    m.message_type === "VideoMessage"
  ) {
    SendMessage(
      {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: [{ file_path: m.message_files[0]?.file_path, caption: "" }],
        parent_message_id: null,
        message_type: "VideoMessage",
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        is_forward: 1,
        mid: i,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "VideoMessage" },
        type: "pending",

        created_at: new Date(),
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        message_files: [
          { file_path: m.message_files?.[0]?.file_path, caption: "" },
        ],
        cid: activeChat?.id,
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
  if (
    m.message_type.name === "FileMessage" ||
    m.message_type === "FileMessage"
  ) {
    SendMessage(
      {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: [{ file_path: m.message_files[0]?.file_path, caption: "" }],
        parent_message_id: null,
        message_type: "FileMessage",
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        mid: i,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "FileMessage" },
        type: "pending",
        is_forward: 1,
        created_at: new Date(),
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        message_files: [
          { file_path: m.message_files[0]?.file_path, caption: "" },
        ],
        cid: activeChat?.id,
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
  if (
    m.message_type.name === "ShareProduct" ||
    m.message_type === "ShareProduct"
  ) {
    SendMessage(
      {
        mid: i,
        cid: activeChat?.id,
        is_forward: 1,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        content: { ...m.message_content.content },
        parent_message_id: null,
        message_type: "ShareProduct",
      },
      false,
    );
    sendMessage({
      act: activeChat,
      message: {
        mid: i,
        receiver_user_id: activeChat.channel_members.filter(
          (a) => parseInt(a.user_id) !== parseInt(user.id),
        )[0]?.user_id,
        // receiver_role_id: activeChat.channel_members.filter(
        //   (a) => parseInt(a.user_id) !== parseInt(user.id)
        // )[0]?.role_id,
        // sender_role_id: user.role_id,
        sender_user_id: user.id,
        message_type: { name: "ShareProduct" },
        type: "pending",
        is_forward: 1,
        created_at: new Date(),
        message_status: [
          {
            is_watched: false,
            is_received: 0,
            user_id: user.id,
          },
          {
            is_received: 0,
            is_watched: false,
            user_id: activeChat.channel_members.filter(
              (a) => parseInt(a.user_id) !== parseInt(user.id),
            )[0]?.user_id,
          },
        ],
        message_content: { ...m.message_content.content },
        cid: activeChat?.id,
      },
      isNew: false,
    });
    setForwardMessage(null);
    setMain("chat");
  }
};

const uploadFile = async (file_name, file, signal?: AbortSignal) => {
  let formData = new FormData();
  formData.append("file", file);
  formData.append("file_name", file_name);
  let ticket=await GetTicket("chat",false,1);
  try {
    let response = await fetch( process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL+"/gated/chat/upload_file",{
     headers:{"X-Upload-Ticket":ticket},
      method: "POST",
      body: formData,
      signal,
    });

    if (!response.ok) {
      let JsonResponse=await response.json();
      throw new Error(JsonResponse?.message);
    }
     let JsonResponse=await response.json();
     if(!JsonResponse?.isSuccessful) throw new Error(JsonResponse?.message??translateFunction("Failed to Upload file"));
    return JsonResponse;
  } catch (err) {
    // The sender cancelled. That is not an error.
    if (signal?.aborted) throw err;
    LogError({
      error: err,
      scenario: "Upload file for chat",
      file_name: file,
    });
    return null;
  }
};

/** The largest chat attachment we send, in MB. */
const MAX_CHAT_FILE_SIZE_MB = 25;
/** The same cap in bytes, which is the only unit `File.size` speaks. */
const MAX_CHAT_FILE_SIZE_BYTES = MAX_CHAT_FILE_SIZE_MB * 1024 * 1024;

export const upload = async (file, signal?: AbortSignal) => {
  // Checked here, not at each screen, because every chat attachment comes
  // through this one function — the file picker, the camera, the cropped image
  // and the voice recorder all call it. Without this the only cap was the media
  // server's own, which sits higher than 25 MB, so a 25.9 MB file was accepted.
  if (file?.size > MAX_CHAT_FILE_SIZE_BYTES) {
    throw new Error(
      translateFunction(
        `File size should not exceed ${MAX_CHAT_FILE_SIZE_MB} MB`,
      ),
    );
  }

  let currentFile = file;
  let a = "",
    b = "";
  let response = await uploadFile(
    currentFile.name?.split(".")[0] || "image",
    file,
    signal,
  );
  // The chat backend gets a path with no host (_specs/media-paths-without-host):
  // the media server's `path`, or the path of `file_path` on a known media host.
  // A file_path on any other host is not sent at all.
  const storedPath =
    toMediaPath(response?.data?.path) ?? toMediaPath(response?.data?.file_path);
  if (response && response.code === 200 && storedPath) {
    a = storedPath;
    b = currentFile.name;
    return { path: a, name: b };
  } else {
    throw new Error(response?.message || translateFunction("Failed to Upload file"));
  }
};
export function dataURLtoFile(dataurl, filename) {
  var arr = dataurl.split(","),
    mime = arr[0]?.match(/:(.*?);/)[1],
    bstr = atob(arr[arr.length - 1]),
    n = bstr.length,
    u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}
export const showDate = (d) => {
  const { language } = useAppStore.getState();

  var days = [
    translateFunction("Sunday", language),
    translateFunction("Monday", language),
    translateFunction("Tuesday", language),
    translateFunction("Wednesday", language),
    translateFunction("Thursday", language),
    translateFunction("Friday", language),
    translateFunction("Saturday", language),
  ];
  let now = new Date();
  let nowString = `${now.getFullYear()}-${
    now.getMonth() + 1 > 9
      ? (now.getMonth() + 1).toString()
      : "0" + (now.getMonth() + 1).toString()
  }-${
    now.getDate() > 9
      ? now.getDate()
      : "0" + parseInt(now.getDate().toString()).toString()
  }`;
  d = new Date(d);
  let date_mes = new Date(d);
  d = `${d.getFullYear()}-${
    d.getMonth() + 1 > 9
      ? (d.getMonth() + 1).toString()
      : "0" + (d.getMonth() + 1).toString()
  }-${d.getDate() > 9 ? d.getDate() : "0" + parseInt(d.getDate()).toString()}`;

  const day = days[new Date(d).getDay()];
  if (d === nowString)
    return `${
      date_mes.getHours() > 9 ? date_mes.getHours() : "0" + date_mes.getHours()
    }:${
      date_mes.getMinutes() > 9
        ? date_mes.getMinutes()
        : "0" + date_mes.getMinutes()
    }`;
  else if (new Date(nowString).getTime() - new Date(d).getTime() === 86400000) {
    return translateFunction("Yesterday", language);
  } else if (
    new Date(nowString).getTime() - new Date(d).getTime() <
    86400000 * 6
  )
    return day;
  // `d` is a "YYYY-MM-DD" string here, so toLocaleString() would return it
  // unchanged. Swap each digit for its Arabic-Indic form instead.
  else
    return language === "ar"
      ? d.replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)])
      : d;
};
