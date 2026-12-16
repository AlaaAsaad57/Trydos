"use client";
import { _isStoreLastJson, LogError, translateFunction } from "utils/functions";
import profilePicture from "public/images/profileNo.png";
import { useAppStore } from "store";

import { formatTime, GetImageUrl } from "utils/tinyUtils";
import { fetchData } from "utils/fetchData";

import { REQUESTS_DATA } from "utils/Requests";
import { GetTicket } from "utils/UploadUtils";
import { dropQaStories } from "utils/qaStoryFilter";
import { toMediaPath, toMediaUrl } from "utils/mediaUrl";

const MEDIA_SERVER_BASE_URL =
  process.env.NEXT_PUBLIC_MEDIA_SERVER_BASE_URL?.replace(/\/$/, "") ?? "";
// The media store authorises every `/gated/*` call by the upload ticket alone
// (`X-Upload-Ticket`, minted through `/api/ticket` with the shopper's session).
// Its auth hook never reads `x-api-key` under `/gated/*`, so the app sends no
// static key and needs none set.

class StoryService {
  /* get stories */

  async getStories(page: number = 1) {
    const { setStoryData, storiesData, userProfile, user } = useAppStore.getState();

    try {
      const response = await fetchData({
        url: `/api/v1/stories/users_stories?page=${page}`,
        server: "stories",
        reqTitle: REQUESTS_DATA.GET_USER_STORIES,
        method: "GET",
      });
      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      let repo: any = response;
      // Filter once, here, before either branch writes to the store and before
      // the value is returned. A QA story must not reach a shopper's feed
      // through any of the three.
      //
      // The viewer's phone comes from the store, which is safe **here**: the
      // only caller of this method is the sign-in flow (`services/auth.ts`),
      // which runs after the store has been filled. The stories bar cannot rely
      // on that and does not — see `StoriesBarClient`.
      let data = dropQaStories(repo.data.data, userProfile?.phone ?? user?.phone);
      if (page == 1) {
        setStoryData(data);
      } else {
        setStoryData([...storiesData, ...data]);
      }
      return { data, next_page_url: repo.data.next_page_url };
    } catch (error) {
      LogError({
        error,
        scenario: "Error in getStories in services/story",
      });
      throw new Error("get stories error");
    }
    // @ts-ignore
  }
  async WatchStory(pid: number | string, id: number | string) {
    const { watchStory, userStories } = useAppStore.getState();
    // Marking the item seen is local and visual, so it runs for every viewer.
    // A guest has no stories account, and the ring still has to grey out.
    watchStory({ pid: pid, id: id });
    // Only a viewer with a stories account can report the view: a guest has no
    // stories token, so the stories backend would refuse the request.
    if (!userStories?.id) {
      return;
    }
    try {
      const res = await fetchData({
        url: "/api/v1/stories/increase_viewers/" + pid,
        server: "stories",
        reqTitle: REQUESTS_DATA.INCREASE_VIEWERS,
        method: "GET",
      });
      if (!res.success) {
        throw new Error(res?.message);
      }
    } catch (error) {
      LogError({
        error,
        scenario: "Error in WatchStory in services/story",
      });
    }
  }
  async uploadToMediaServer(file: File) {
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

    return {
      url: data.url as string,
      durationSeconds: data?.durationSeconds as number | undefined,
    };
  }
  async upload(
    file: File,
    callback: Function,
    is_video: any,
    endUpload: Function,
    link,
  ) {
    try {
      const response = await this.uploadToMediaServer(file);
      // Saved as a path with no host; the clients add the media base when they
      // show it (_specs/media-paths-without-host).
      const filePath = toMediaPath(response.url);
      if (!filePath) throw new Error("Media server upload failed");
      const add_story_response: any = await fetchData({
        url: `/api/v1/stories/add_story`,
        body: JSON.stringify({
          file_path: filePath,
          video_duration_in_second: parseInt(response.durationSeconds as any),
          is_video: is_video,
          link: link,
        }),
        method: "POST",
        reqTitle: REQUESTS_DATA.UPLOAD_STORY,
        server: "stories",
      });

      // @ts-ignore
      if (!add_story_response.success) {
        // @ts-ignore
        throw new Error(add_story_response.message);
      }
      endUpload();

      if (add_story_response.data) {
        return add_story_response.data;
      } else throw new Error("Failed");
    } catch (error) {
      LogError({
        error,
        scenario: "Error in upload in services/story",
      });
      throw new Error(error?.message);
    }
  }
  async deleteStory(storyId: string | number) {
    try {
      const response = await fetchData({
        url: "/api/v1/stories/delete_story",
        method: "POST",
        body: JSON.stringify({ story_id: storyId }),
        reqTitle: REQUESTS_DATA.DELETE_STORY,
        server: "stories",
        noMessage: true,
      });
      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      return response.data;
    } catch (error) {
      LogError({
        error,
        scenario: "Error in deleteStory in services/story",
      });
      // Propagate the failure so callers don't mistake a failed delete for a
      // success (otherwise the UI shows "deleted" while the story remains).
      throw error;
    }
  }
  async reportStory(
    storyId: string | number,
    userId:string,
    reasons: string[],
    content: string,
    
  ) {
    try {
      const response = await fetchData({
        url: "/api/v1/stories/report",
        method: "POST",
        body: JSON.stringify({
          story_id: storyId,
          reasons,
          notes:content,
          reporter_user_id:userId

        }),
        reqTitle: REQUESTS_DATA.REPORT_STORY,
        server: "stories",
      });
      // @ts-ignore
      if (!response.success) {
        throw new Error(response.message);
      }
      return response.data;
    } catch (error) {
      LogError({
        error,
        scenario: "Error in reportStory in services/story",
      });
      // Propagate the failure so the report UI can surface a real error instead
      // of a false "reported successfully" (the previous `return null` swallowed
      // errors, hiding failed reports from the user).
      throw error;
    }
  }
  getUserStories() {
    return useAppStore.getState().userStories;
  }
  /** The name shown on a story. Never the phone number: it is private, and a
   *  story is seen by every shopper. */
  authorName(story) {
    return story?.name || translateFunction("Unknown");
  }
  configureStory(story) {
    // A story saved as a path loads from the media base; an old full URL is kept,
    // unless its media server is switched off.
    const withMediaBase = (url?: string): string =>
      url ? String(toMediaUrl(url)) : "";

    let returnedData = [];
    story?.stories?.map((storyItem) => {
      if (storyItem.full_video_path) {
        const vid = withMediaBase(storyItem.full_video_path);
        returnedData.push({
          url: vid,
          link: storyItem.link,
          FixedUrl: vid,
          is_seen: storyItem.is_seen,
          id: storyItem.id,
          header: {
            heading: this.authorName(story),
            subheading: formatTime(storyItem.created_at),
            profileImage: story.photo_path
              ? GetImageUrl(story.photo_path)
              : profilePicture.src,
          },
          product_id: storyItem.product_id,
          product_slug: storyItem.product_slug,
          duration: storyItem.video_duration_in_second,
          preloadResource: true,
          type: "video",
        });
      } else if (storyItem.photo_path) {
        const sourceImage = withMediaBase(storyItem.photo_path);
        let img = sourceImage.replace(
          "/upload",
          "/upload/w_720,c_lpad/f_auto/q_auto:good",
        );
        returnedData.push({
          url: img,
          link: storyItem.link,
          placeholderUrl: sourceImage.replace(
            "/upload",
            "/upload/w_50,h_90,c_limit/f_auto/q_auto:low",
          ),
          FixedUrl: img,
          is_seen: storyItem.is_seen,
          duration: 5000,
          id: storyItem.id,
          header: {
            heading: this.authorName(story),
            subheading: formatTime(storyItem.created_at),
            profileImage: story.photo_path
              ? GetImageUrl(story.photo_path)
              : profilePicture.src,
          },
          product_id: storyItem.product_id,
          product_slug: storyItem.product_slug,
          preloadResource: true,
          type: "image",
        });
      }
    });

    return { ...story, stories: returnedData };
  }
  getThumb(url, isVideo) {
    if (url) {
      url = toMediaUrl(url);
      if (isVideo) {
        return url + "?target=snapshot";
      } else return url.replace("/upload", "/upload/h_194/f_webp/q_auto:good");
    }
  }
  async getStoriesForProducts({ id, page }) {
    try {
      let data = await fetchData({
        url: `/api/v1/stories/product_stories/${id}?page=${page}`,
        reqTitle: REQUESTS_DATA.GET_STORIES_FOR_PRODUCTS,
        method: "GET",
        server: "stories",
      });

      if (data.success) {
        return data.data;
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      LogError({
        error,
        scenario: "Error in getStoriesForProducts in services/story",
      });
      return [];
    }
  }
}

const StoryServiceClass = new StoryService();
export default StoryServiceClass;
