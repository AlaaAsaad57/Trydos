import React from "react";
import { useAppStore } from "store";
import { getUserChat } from "utils/functions";
import ChatPhoto from "../../ChatPhoto";
import { DeleteMessage, getMessageStatus, getMessageTime } from "store/chat/chatUtils";
import OptionsMenu from "../../OptionsMenu";
import MessageMarks from "../MessageMarks";
import CancelUploadButton from "../CancelUploadButton";
import AutoSaveVeil from "../AutoSaveVeil";
import { toMediaUrl } from "utils/mediaUrl";

function ImageMessage({
  setOpen,
  setDelete,
  openMenu,
  type,
  is_forward,
  tags = [],
  reminder = null,
  message_content,
  isPrivate,
  message_status,
  created_at,
  mid,
  id,
  DeleteModal,
  parent_message,
  GetMessage,
  parent_message_id,
  setImg,
  message_files,
  channel_id,
  channel_member,
  is_from_sender,
  sender_user_id,
}) {
  const user = getUserChat();
  const { setForwardMessage, setReplyMessage, activeChat } = useAppStore();
  // A file saved as a path loads from the media base; the stored value (which a
  // forward copies) stays as it is (_specs/media-paths-without-host).
  const fileUrl = toMediaUrl(message_files?.[0]?.file_path);
  const showTextAvatar = React.useMemo(() => {
    if (!activeChat) return false;
    const member = activeChat.channel_members.find(
      (a) => parseInt(a.user_id.toString()) === parseInt(user?.id)
    );
    return (
      (!member?.user?.photo_path || member?.user?.photo_path?.includes("eu")) &&
      !!member?.user?.name
    );
  }, [activeChat, user]);
  return (
    <div
      onMouseLeave={() => {
        // Only the menu closes on hover-out. The delete confirm box must not:
        // it closes on its own Cancel, backdrop, Escape, or a chosen answer.
        setOpen(false);
      }}
      className={"message-hold" + " " + `${openMenu && "ac"}`}
    >
      {/* {parent_message && (
            <RepliedMessage
              onClick={() => GetMessage(id, parent_message_id)}
              message_ref={message_ref}
              message={message}
              parent_message={parent_message}
              moving={moving}
            />
          )} */}

      <div
        onClick={() => setOpen(id)}
        className={
          "message-element-body message-body message-img-body " +
          type +
          " " +
          ` ${openMenu && "ac"}`
        }
      >
        <MessageMarks
          is_forward={is_forward}
          tags={tags}
          reminder={reminder}
        />
        {/* <div className="border-element">
          {refmessage.current &&
            showBord(type, refmessage.current.clientHeight).map((ad, i) => (
              <div className="border-child" key={i}></div>
            ))}
        </div> */}
        {/* {type === "first-chat" && <div className="bordse"></div>} */}

        {(type === "first-chat" || type === "lonely") && (
          <div
            className={
              "absolute-avatar " + `${showTextAvatar && "text-avatar"}`
            }
          >
            <ChatPhoto
              user={channel_member}
              width={30}
              className="abs-avva"
              height={30}
            />
          </div>
        )}
        {/* A photo has no play button, so its cancel X goes where a video
            draws one: in the middle of the picture. */}
        <CancelUploadButton mid={mid} className="play-vid-icon" />
        <img
          alt="user"
          onClick={() => setImg(fileUrl)}
          className="message-img"
          src={fileUrl}
        />
        <AutoSaveVeil filePath={fileUrl} />

        {is_from_sender ? (
          <div className="message-date">
            {getMessageStatus({
              mid: mid,
              created_at: created_at,
              message_status: message_status,
            })}
          </div>
        ) : (
          <div className="other-date">{getMessageTime(created_at, true)}</div>
        )}
      </div>

      <OptionsMenu
        isPrivate={isPrivate}
        message={{
          sender_user_id,
          is_forward,
          message_content,
          isPrivate,
          message_status,
          created_at,
          mid,
          id,
          message_files,
          message_type: {
            name: "ImageMessage",
          },
        }}
        DeleteModal={DeleteModal}
        isSender={true}
        setImg={() => {
          setImg(fileUrl);
        }}
        setDelete={(e) => setDelete(e)}
        deleteMessage={(e) => DeleteMessage(channel_id, id, e)}
        copy={() => {}}
        forward={() =>
          setForwardMessage({
            type,
            is_forward,
            message_content,
            isPrivate,
            message_status,
            created_at,
            mid,
            id,
            message_files,
            message_type: {
              name: "ImageMessage",
            },
          })
        }
        click={() =>
          setReplyMessage({
            type,
            is_forward,
            message_content,
            isPrivate,
            message_status,
            created_at,
            mid,
            id,
            message_type: {
              name: "ImageMessage",
            },
            message_files,
          })
        }
      />
    </div>
  );
}

export default ImageMessage;
