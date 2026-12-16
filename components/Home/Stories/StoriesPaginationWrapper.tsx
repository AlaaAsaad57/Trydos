"use client";
import Spinner from "components/global/Spinner";
import { InView } from "react-intersection-observer";
import { useState } from "react";
import { useAppStore } from "store";

import { fetchData } from "utils/fetchData";
import { UserData } from "utils/cookies/cookie-manager";
import { REQUESTS_DATA } from "utils/Requests";
import { dropQaStories } from "utils/qaStoryFilter";
import { LogError } from "utils/functions";

interface StoriesPaginationWrapperProps {
  next_page_url: string | number;

  userData: UserData | null;
}

function StoriesPaginationWrapper({
  next_page_url,

  userData,
}: StoriesPaginationWrapperProps) {
  const setStoryData = useAppStore((s) => s.setStoryData);
  const [loading, setLoading] = useState(false);
  const [next_page, setNextPage] = useState(next_page_url ? 2 : 1);
  const [additionalStories, setAdditionalStories] = useState<any[]>([]);

  if (!next_page_url) return <></>;

  const getNextStories = async () => {
    setLoading(true);

    try {
      // Get user token from localStorage if available
      let userToken: string | undefined;
      if (typeof window !== "undefined") {
        const userStoriesData = useAppStore.getState().userStories;
        if (userStoriesData) {
          try {
            userToken = userStoriesData?.access_token;
          } catch (e) {
            // Invalid JSON, ignore
          }
        }
      }
      const response = await fetchData({
        url: `/api/v1/stories/users_stories?page=${next_page}`,
        method: "GET",
        server: "stories",
        reqTitle: REQUESTS_DATA.GET_USER_STORIES,
      });
      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      // Filter before **both** sinks. This page of the feed is written to two
      // places, and a QA story reaching either one puts it on screen.
      //
      // Reading the viewer from the store is safe here: this runs when the
      // shopper scrolls the bar, long after sign-in has filled it.
      const viewer = useAppStore.getState();
      const newStories = dropQaStories(
        response.data?.data,
        viewer.userProfile?.phone ?? viewer.user?.phone,
      );
      // Add new stories to the existing ones
      setAdditionalStories((prev) => [...(prev || []), ...newStories]);
      // Read the list NOW, not from the render that started this request. The
      // list can change while the stories service answers (a watched ring, page
      // 1 filtered again), and the old copy would overwrite that change.
      setStoryData([...(viewer.storiesData ?? []), ...newStories]);

      if (response.data?.next_page_url) {
        setNextPage(next_page + 1);
      } else {
        setNextPage(null);
      }
    } catch (error) {
      LogError({
        error: error,
        scenario: "Get Next Stories",
      });
      setNextPage(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* {additionalStories.map((story, index) => (
        <StoryElement
          key={story.id || `additional-${index}`}
          index={storiesData.length - additionalStories.length + index}
          story={story}
          userData={userData}
        />
      ))} */}
      {loading && (
        <div className="flex justify-center items-center h-full w-[100px]">
          <Spinner />
        </div>
      )}
      {next_page && (
        <div className="flex justify-center items-center w-[100px]">
          <InView
            className="spinner-container min-w-[80px]"
            as="div"
            onChange={(inView) => {
              if (inView && !loading) {
                getNextStories();
              }
            }}
          />
        </div>
      )}
    </>
  );
}

export default StoriesPaginationWrapper;
