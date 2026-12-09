import { useEffect, useState } from "react";
import { useAppStore } from "store";
import { UserData } from "utils/cookies/cookie-manager";
import { fetchAuthMe } from "utils/authMe";

export const useUserData = ({
  initialUserData,
}: {
  initialUserData: {
    userData: UserData | null;
    userChat: UserData | null;
    userStories: UserData | null;
  };
}) => {
  const userMarketStore = useAppStore((state) => state.userProfile);
  const userChatStore = useAppStore((state) => state.userChat);
  const userStoriesStore = useAppStore((state) => state.userStories);

  const [serverData, setServerData] = useState<{
    userData: UserData | null;
    userChat: UserData | null;
    userStories: UserData | null;
  }>(initialUserData);

  useEffect(() => {
    // Fetch from /api/auth/me if store data is not available
    if (!userMarketStore || !userChatStore || !userStoriesStore) {
      fetchAuthMe().then((data) => {
        if (data) {
          setServerData({
            userData: data.user ?? null,
            userChat: data.chatUser ?? null,
            userStories: data.storiesUser ?? null,
          });
        }
      });
    }
  }, [userMarketStore, userChatStore, userStoriesStore]);

  return {
    userData: userMarketStore ?? serverData.userData,
    userChat: userChatStore ?? serverData.userChat,
    userStories: userStoriesStore ?? serverData.userStories,
  };
};
