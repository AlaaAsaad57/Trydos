// The Stories section of the seller dashboard.
//
// The stories server answers in more than one shape, which is the source of
// most of the care here:
//   - the rows can sit under `data.data` or under `data.stories`
//   - they can come back flat, or grouped with a nested `stories` array
//   - `is_video` is not always sent, so a video is inferred from its path
//   - pages are told either by `meta` or by a bare `next_page_url`
//
// Two permissions gate it: create (Add Story) and delete (the bin on a card
// and the confirm panel behind it).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSellerStories = vi.fn();
const deleteSellerStory = vi.fn();
const getSellerProducts = vi.fn();
const uploadStoryToMediaServer = vi.fn();
const saveSellerStory = vi.fn();

vi.mock("services/sellerDashboard", () => ({
  default: {
    getSellerStories: (...a: unknown[]) => getSellerStories(...a),
    deleteSellerStory: (...a: unknown[]) => deleteSellerStory(...a),
    getSellerProducts: (...a: unknown[]) => getSellerProducts(...a),
    uploadStoryToMediaServer: (...a: unknown[]) => uploadStoryToMediaServer(...a),
    saveSellerStory: (...a: unknown[]) => saveSellerStory(...a),
  },
}));

// The crop widget is only reached after a picture is chosen, and it pulls in
// canvas work jsdom cannot do. The stand-in offers the two ways out the real
// one has: save the (unchanged) picture, or close without saving.
vi.mock("components/global/ImageCropWidget", () => ({
  ImageCropWidget: ({
    image,
    onSave,
    onClose,
  }: {
    image: File;
    onSave: (f: File) => void;
    onClose: () => void;
  }) => (
    <div data-testid="crop">
      <button type="button" onClick={() => onSave(image)}>
        crop-save
      </button>
      <button type="button" onClick={onClose}>
        crop-close
      </button>
    </div>
  ),
}));

import StoriesTab from "components/SellerDashboard/StoriesTab";
import { useNotificationStore } from "store/notifications/reducer";

import { fireEvent, renderWithProviders, screen, userEvent, waitFor } from "../../render";

const SELLER_ID = "77";
const USER_ID = 5;

const story = (over: Record<string, unknown> = {}) => ({
  id: 1,
  photo_path: "https://example.com/stories/one.webp",
  full_video_path: null,
  link: null,
  created_at: "2026-01-05T10:00:00Z",
  viewers_count: 12,
  product_slug: null,
  ...over,
});

/** The flat shape: rows under data.data, pages told by meta. */
const listAnswer = (
  stories: unknown[],
  meta: Record<string, unknown> | null = {
    current_page: 1,
    last_page: 1,
    total: 1,
  },
) => ({ success: true, data: { data: stories, meta } });

async function mount(
  props: { canCreate?: boolean; canDelete?: boolean } = {},
) {
  return renderWithProviders(
    <StoriesTab
      sellerId={SELLER_ID}
      userId={USER_ID}
      canCreate={true}
      canDelete={true}
      {...props}
    />,
    { path: `/sellerProfile/sellerDashboard/${SELLER_ID}` },
  );
}

beforeEach(() => {
  getSellerStories.mockReset();
  deleteSellerStory.mockReset();
  getSellerProducts.mockReset();
  uploadStoryToMediaServer.mockReset();
  saveSellerStory.mockReset();
  getSellerProducts.mockResolvedValue({ success: true, data: { products: [] } });
  // The toast list is its own store, and it is what a refusal is reported on.
  useNotificationStore.getState().clearNotifications();
  getSellerStories.mockResolvedValue(listAnswer([story()]));
});

describe("Stories section — loading the list", () => {
  it("asks the stories server for this shop's first page", async () => {
    await mount();
    await waitFor(() => expect(getSellerStories).toHaveBeenCalled());
    expect(
      getSellerStories,
      "the stories request should name the shop, the user and the page",
    ).toHaveBeenCalledWith(SELLER_ID, USER_ID, 1);
  });

  it("shows a photo story with its view count", async () => {
    await mount();
    expect(
      await screen.findByAltText("Story thumbnail"),
      "a photo story should be drawn as a picture",
    ).toBeInTheDocument();
    expect(
      screen.getByText("12"),
      "the seller should see how many people watched the story",
    ).toBeInTheDocument();
  });

  it("treats a story with a video path as a video, with no is_video flag", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([
        story({
          photo_path: null,
          full_video_path: "https://example.com/stories/one.mp4",
        }),
      ]),
    );
    await mount();
    expect(
      await screen.findByText("Video"),
      "the stories server does not always send is_video, so a video path must be enough",
    ).toBeInTheDocument();
  });

  it("reads rows that came back under data.stories", async () => {
    getSellerStories.mockResolvedValue({
      success: true,
      data: { stories: [story()], meta: null },
    });
    await mount();
    expect(
      await screen.findByAltText("Story thumbnail"),
      "rows under data.stories should be read the same as rows under data.data",
    ).toBeInTheDocument();
  });

  it("flattens rows that came back grouped", async () => {
    getSellerStories.mockResolvedValue({
      success: true,
      data: {
        data: [
          { stories: [story({ id: 1, link: "https://a.example" })] },
          { stories: [story({ id: 2, link: "https://b.example" })] },
        ],
        meta: null,
      },
    });
    await mount();
    expect(
      await screen.findByText("https://a.example"),
      "the first group's story should be shown",
    ).toBeInTheDocument();
    expect(
      screen.getByText("https://b.example"),
      "a grouped answer must not hide every group after the first",
    ).toBeInTheDocument();
  });

  it("shows the story's link and linked product on the card", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([
        story({ link: "https://shop.example/sale", product_slug: "blue-shoe" }),
      ]),
    );
    await mount();
    expect(
      await screen.findByText("https://shop.example/sale"),
      "a story with a link should show where it points",
    ).toBeInTheDocument();
    expect(
      screen.getByText("blue-shoe"),
      "a story attached to a product should name that product",
    ).toBeInTheDocument();
  });

  it("says when the shop has no stories", async () => {
    getSellerStories.mockResolvedValue(listAnswer([]));
    await mount();
    expect(
      await screen.findByText("No Stories Yet"),
      "an empty section should say so rather than show an empty grid",
    ).toBeInTheDocument();
  });

  it("shows the stories server's own reason for refusing", async () => {
    getSellerStories.mockResolvedValue({
      success: false,
      message: "The stories server is unavailable.",
    });
    await mount();
    expect(
      await screen.findByText("The stories server is unavailable."),
      "the seller should read what the stories server said, not a generic error",
    ).toBeInTheDocument();
  });

  it("loads the same page again on Retry", async () => {
    getSellerStories.mockResolvedValue({ success: false, message: "Boom" });
    await mount();
    await screen.findByText("Boom");

    getSellerStories.mockResolvedValue(listAnswer([story()]));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByAltText("Story thumbnail"),
      "Retry should ask the stories server again and show what comes back",
    ).toBeInTheDocument();
  });
});

/** The shape staging really sends (seen 2026-10-29): a Laravel paginator.
 *  `total`, `current_page` and `last_page` sit on `data` itself; there is no
 *  `meta`. */
const paginatorAnswer = (stories: unknown[], total: number) => ({
  success: true,
  data: {
    data: stories,
    current_page: 1,
    last_page: Math.max(1, Math.ceil(total / 20)),
    per_page: 20,
    total,
    next_page_url: total > 20 ? "https://stories.example/?page=2" : null,
  },
});

/** The text next to the "Stories" title. The count lives on the dashboard
 *  home tile and in the side menu, not here. */
const headerText = () =>
  screen.getByRole("heading", { name: "Stories" }).parentElement?.textContent ?? "";

describe("Stories section — the story total", () => {
  it("shows no count next to the Stories title (the dashboard home and side menu show it)", async () => {
    getSellerStories.mockResolvedValue(paginatorAnswer([story()], 6));
    await mount();
    await screen.findByAltText("Story thumbnail");
    expect(
      headerText(),
      "the Stories header shows a count; the count belongs on the dashboard home tile and the side menu",
    ).toBe("Stories");
  });

  it("reads the total from the paginator the stories server sends, which has no meta", async () => {
    getSellerStories.mockResolvedValue(paginatorAnswer([story()], 45));
    await mount();
    await screen.findByAltText("Story thumbnail");
    expect(
      screen.getByText(/of 3/i),
      "the pager does not show 'of 3', so last_page on data (no meta) was not read",
    ).toBeInTheDocument();
  });

  it("hands the total to the page, so the side-menu badge can show it", async () => {
    getSellerStories.mockResolvedValue(paginatorAnswer([story()], 6));
    const onTotalChange = vi.fn();
    await renderWithProviders(
      <StoriesTab sellerId={SELLER_ID} userId={USER_ID} onTotalChange={onTotalChange} />,
      { path: `/sellerProfile/sellerDashboard/${SELLER_ID}` },
    );
    await screen.findByAltText("Story thumbnail");
    expect(
      onTotalChange,
      "the Stories tab loaded total: 6 from the stories server but did not pass it to the page",
    ).toHaveBeenLastCalledWith(6);
  });

  it("lowers the count by one after a delete, for the page", async () => {
    getSellerStories.mockResolvedValue(paginatorAnswer([story()], 6));
    deleteSellerStory.mockResolvedValue({ success: true });
    const onTotalChange = vi.fn();
    await renderWithProviders(
      <StoriesTab
        sellerId={SELLER_ID}
        userId={USER_ID}
        canDelete={true}
        onTotalChange={onTotalChange}
      />,
      { path: `/sellerProfile/sellerDashboard/${SELLER_ID}` },
    );
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");
    await userEvent.click(screen.getAllByRole("button", { name: /Delete/ }).at(-1)!);

    await waitFor(() =>
      expect(
        onTotalChange,
        "after the stories server deleted a story, the page was not told the new total (5)",
      ).toHaveBeenLastCalledWith(5),
    );
    expect(
      getSellerStories.mock.calls.length,
      "a delete should lower the count without asking the stories server for the list again",
    ).toBe(1);
  });

  it("does not lower the count when the stories server refuses the delete", async () => {
    getSellerStories.mockResolvedValue(paginatorAnswer([story()], 6));
    deleteSellerStory.mockResolvedValue({ success: false, message: "Refused." });
    const onTotalChange = vi.fn();
    await renderWithProviders(
      <StoriesTab sellerId={SELLER_ID} userId={USER_ID} canDelete={true} onTotalChange={onTotalChange} />,
      { path: `/sellerProfile/sellerDashboard/${SELLER_ID}` },
    );
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");
    await userEvent.click(screen.getAllByRole("button", { name: /Delete/ }).at(-1)!);
    await waitFor(() => expect(notificationMessages()).toContain("Refused."));

    expect(
      onTotalChange,
      "a delete the stories server refused still changed the total sent to the page",
    ).toHaveBeenLastCalledWith(6);
  });
});

describe("Stories section — more pages", () => {
  it("shows no page controls for a single page", async () => {
    await mount();
    await screen.findByAltText("Story thumbnail");
    expect(
      screen.queryByRole("button", { name: /Next/ }),
      "one page of stories needs no page controls",
    ).not.toBeInTheDocument();
  });

  it("offers Next when meta says there is another page", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([story()], { current_page: 1, last_page: 3, total: 30 }),
    );
    await mount();
    await screen.findByAltText("Story thumbnail");

    await userEvent.click(screen.getByRole("button", { name: /Next/ }));

    await waitFor(() => {
      expect(
        getSellerStories.mock.calls.at(-1),
        "Next should ask the stories server for page 2",
      ).toEqual([SELLER_ID, USER_ID, 2]);
    });
  });

  it("offers Next when the answer carries only a next_page_url", async () => {
    getSellerStories.mockResolvedValue({
      success: true,
      data: {
        data: [story()],
        meta: null,
        next_page_url: "https://stories.example/?page=2",
      },
    });
    await mount();
    await screen.findByAltText("Story thumbnail");
    expect(
      screen.getByRole("button", { name: /Next/ }),
      "a bare next_page_url is the stories server saying there is another page",
    ).toBeEnabled();
  });
});

describe("Stories section — deleting a story", () => {
  it("asks before deleting", async () => {
    await mount();
    await screen.findByAltText("Story thumbnail");

    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));

    expect(
      await screen.findByText("Delete Story"),
      "deleting a story should be confirmed first — it cannot be undone",
    ).toBeInTheDocument();
    expect(
      deleteSellerStory,
      "nothing should be deleted before the seller confirms",
    ).not.toHaveBeenCalled();
  });

  it("deletes nothing when the seller backs out", async () => {
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      deleteSellerStory,
      "a cancelled delete must never reach the stories server",
    ).not.toHaveBeenCalled();
    expect(
      screen.getByAltText("Story thumbnail"),
      "the story should still be on screen after a cancelled delete",
    ).toBeInTheDocument();
  });

  it("names the story, the shop and the user in the delete request", async () => {
    deleteSellerStory.mockResolvedValue({ success: true });
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");

    await userEvent.click(
      screen.getAllByRole("button", { name: /Delete/ }).at(-1)!,
    );

    await waitFor(() => {
      expect(
        deleteSellerStory,
        "the stories server needs the story id, the shop and the user",
      ).toHaveBeenCalledWith(1, SELLER_ID, USER_ID);
    });
  });

  it("takes the story off the grid once it is gone", async () => {
    deleteSellerStory.mockResolvedValue({ success: true });
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");
    await userEvent.click(
      screen.getAllByRole("button", { name: /Delete/ }).at(-1)!,
    );

    await waitFor(() => {
      expect(
        screen.queryByAltText("Story thumbnail"),
        "a deleted story must not stay on the grid",
      ).not.toBeInTheDocument();
    });
  });

  it("keeps the story and reports why the stories server refused", async () => {
    deleteSellerStory.mockResolvedValue({
      success: false,
      message: "This story is still publishing.",
    });
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Delete/ }));
    await screen.findByText("Delete Story");
    await userEvent.click(
      screen.getAllByRole("button", { name: /Delete/ }).at(-1)!,
    );

    await waitFor(() => {
      expect(
        useNotificationStore
          .getState()
          .notifications.map((n) => n.message),
        "a refused delete should be reported in the stories server's own words",
      ).toContain("This story is still publishing.");
    });
    expect(
      screen.getByAltText("Story thumbnail"),
      "a refused delete must not remove the story from the grid",
    ).toBeInTheDocument();
  });
});

describe("Stories section — the link on a new story", () => {
  /** Open Add Story and hand back its link field. */
  async function openUploadAndGetLinkField() {
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Add Story/ }));
    return (await screen.findAllByRole("textbox"))[0];
  }

  /** "pass" / "fail" of one rule under the link field, or null when no rule is shown. */
  const linkRule = (rule: "url" | "length") =>
    document.querySelector(`[data-pw="story-link-check-${rule}"]`)?.getAttribute("data-state") ?? null;
  /** The refusal the live suite looks for (`seller-story-link-error`). */
  const refusalShown = () => !!document.querySelector('[data-pw="seller-story-link-error"]');

  it("accepts a bare domain, which is how sellers usually type one", async () => {
    const field = await openUploadAndGetLinkField();
    await userEvent.type(field, "example.com");
    expect(linkRule("url"), "example.com is a link a seller may reasonably type").toBe("pass");
    expect(linkRule("length"), "example.com failed the length rule").toBe("pass");
    expect(refusalShown(), "example.com was marked as refused").toBe(false);
  });

  it("accepts a full address", async () => {
    const field = await openUploadAndGetLinkField();
    await userEvent.type(field, "https://shop.example.com/sale");
    expect(linkRule("url"), "a full https address should pass the link rule").toBe("pass");
    expect(refusalShown(), "a full https address was marked as refused").toBe(false);
  });

  it("refuses a word with no dot in it", async () => {
    const field = await openUploadAndGetLinkField();
    await userEvent.type(field, "notalink");
    expect(linkRule("url"), "a single word is not an address and the seller should be told while typing").toBe("fail");
    expect(linkRule("length"), "a short bad link failed the length rule").toBe("pass");
    expect(refusalShown(), "a single word was not marked as refused").toBe(true);
  });

  it("keeps a link's query, #part and %-codes as typed, and drops only < and >", async () => {
    const field = (await openUploadAndGetLinkField()) as HTMLInputElement;
    const typed = "shop.example.com/p/%D8%A7(1)?a=1&b=2,3*#top";
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.blur(field);
    expect(field.value, "the link field removed characters a link needs").toBe(typed);
    expect(linkRule("url"), "a link with a query and a #part failed the link rule").toBe("pass");
    fireEvent.change(field, { target: { value: "shop.example.com/<b>" } });
    fireEvent.blur(field);
    expect(field.value, "the link field kept < or >").toBe("shop.example.com/b");
  });

  it("treats an empty link as fine, because the link is optional", async () => {
    const field = await openUploadAndGetLinkField();
    await userEvent.type(field, "x");
    await userEvent.clear(field);
    expect(linkRule("url"), "the link rules stayed after the link was cleared").toBeNull();
    expect(refusalShown(), "a story does not need a link, so an empty field is not an error").toBe(false);
  });

  it("marks a correct link over 200 characters as too long only, and shows the count", async () => {
    // "https://shop.example.com/" is 25 characters; the rest pads to the length.
    const linkOf = (length: number) => `https://shop.example.com/${"a".repeat(length - 25)}`;
    const field = await openUploadAndGetLinkField();
    fireEvent.change(field, { target: { value: linkOf(201) } });
    expect((field as HTMLInputElement).value, "the link field cut a long link without saying so").toBe(linkOf(201));
    expect(linkRule("length"), "a 201-character link passed the length rule").toBe("fail");
    expect(linkRule("url"), "a correct but long link failed the link rule").toBe("pass");
    expect(screen.getByText("201/200"), "the seller was not shown how long the link is").toBeInTheDocument();
    fireEvent.change(field, { target: { value: linkOf(200) } });
    expect(linkRule("length"), "a 200-character link failed the length rule").toBe("pass");
    expect(refusalShown(), "a 200-character link was marked as refused").toBe(false);
  });

  it("marks a link that is both bad and too long as failing both rules", async () => {
    const field = await openUploadAndGetLinkField();
    fireEvent.change(field, { target: { value: `https://a b.com/${"a".repeat(200)}` } });
    expect(linkRule("url"), "a bad long link passed the link rule").toBe("fail");
    expect(linkRule("length"), "a bad long link hid that it is also too long").toBe("fail");
    expect(refusalShown(), "a bad long link was not marked as refused").toBe(true);
  });
});

describe("Stories section — the permission gates", () => {
  it("hides Add Story without the create permission", async () => {
    await mount({ canCreate: false });
    await screen.findByAltText("Story thumbnail");
    expect(
      screen.queryByRole("button", { name: /Add Story/ }),
      "a seller who cannot create a story must not be offered Add Story",
    ).not.toBeInTheDocument();
  });

  it("hides the bin without the delete permission", async () => {
    await mount({ canDelete: false });
    await screen.findByAltText("Story thumbnail");
    expect(
      screen.queryByRole("button", { name: /Delete/ }),
      "a seller who cannot delete must not be offered a bin on a card",
    ).not.toBeInTheDocument();
  });

  it("still lets a seller with neither permission look at the stories", async () => {
    await mount({ canCreate: false, canDelete: false });
    expect(
      await screen.findByAltText("Story thumbnail"),
      "reading the stories needs neither permission",
    ).toBeInTheDocument();
  });
});

const notificationMessages = () =>
  useNotificationStore.getState().notifications.map((n) => n.message);

describe("Stories section — viewing a story", () => {
  it("opens a photo story large, with its link, product and date, and closes it", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([story({ link: "https://a.example", product_slug: "red-shoe" })]),
    );
    await mount();
    await userEvent.click(await screen.findByAltText("Story thumbnail"));

    expect(screen.getByAltText("Story"), "a photo story should open as a large picture").toBeInTheDocument();
    expect(screen.getByText(/Linked To Product/), "the linked product should be named").toBeInTheDocument();
    const viewer = screen.getByAltText("Story").closest("[class*='bg-black/90']") as HTMLElement;
    expect(viewer.textContent, "the story's day should be shown in the viewer").toContain("2026-01-05");

    const link = screen.getAllByText("https://a.example").at(-1)!.closest("a") as HTMLAnchorElement;
    fireEvent.click(link);
    expect(screen.getByAltText("Story"), "a click on the link must not close the viewer").toBeInTheDocument();
    await userEvent.click(screen.getByAltText("Story"));
    expect(screen.getByAltText("Story"), "a click on the picture must not close the viewer").toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByAltText("Story"), "Close should end the viewer").not.toBeInTheDocument();

    await userEvent.click(screen.getByAltText("Story thumbnail"));
    await userEvent.click(screen.getByAltText("Story").closest("[class*='bg-black/90']") as HTMLElement);
    expect(screen.queryByAltText("Story"), "a click on the dark background should end the viewer").not.toBeInTheDocument();
  });

  it("plays a video story and shows a blank frame for a story with no media", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([
        story({ id: 1, is_video: 1, photo_path: null, full_video_path: "https://example.com/v.mp4" }),
        story({ id: 2, photo_path: null, full_video_path: null, created_at: undefined, viewers_count: undefined }),
      ]),
    );
    await mount();
    await screen.findByText("Video");
    const cards = document.querySelectorAll('[data-pw="seller-story-card"] > button');

    await userEvent.click(cards[0] as HTMLElement);
    expect(
      document.body.querySelector('video[autoplay]')?.getAttribute("src"),
      "a video story should open as a playing video",
    ).toBe("https://example.com/v.mp4");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    await userEvent.click(cards[1] as HTMLElement);
    expect(screen.queryByAltText("Story"), "a story with no media has no picture to show").not.toBeInTheDocument();
    expect(screen.getByText(/Viewers/).textContent, "a story with no view count should show 0").toContain("0");
  });
});

// AC-14: stories saved as a path (no host) load from the media base, in the list
// and in the preview; an old full URL is shown as it is stored.
describe("Stories section — stories saved as a path", () => {
  it("AC-14: the story list and the preview load a path story from the media base", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([
        story({ id: 1, photo_path: "/image/upload/stories/one.webp" }),
        story({ id: 2, is_video: 1, photo_path: null, full_video_path: "/video/upload/stories/two.mp4" }),
      ]),
    );
    await mount();
    const thumb = await screen.findByAltText("Story thumbnail");
    expect(thumb.getAttribute("src"), "the picture thumbnail of a path story did not load from the media base").toBe(
      "https://example.com/image/upload/stories/one.webp",
    );
    const cards = document.querySelectorAll('[data-pw="seller-story-card"] > button');
    expect(
      cards[1].querySelector("video")?.getAttribute("src"),
      "the video thumbnail of a path story did not load from the media base",
    ).toBe("https://example.com/video/upload/stories/two.mp4");

    await userEvent.click(cards[0] as HTMLElement);
    expect(
      screen.getByAltText("Story").getAttribute("src"),
      "the picture preview of a path story did not load from the media base",
    ).toBe("https://example.com/image/upload/stories/one.webp");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    await userEvent.click(cards[1] as HTMLElement);
    expect(
      document.body.querySelector("video[autoplay]")?.getAttribute("src"),
      "the video preview of a path story did not load from the media base",
    ).toBe("https://example.com/video/upload/stories/two.mp4");
  });

  it("AC-14: an old story saved with a full URL is shown as it is stored", async () => {
    getSellerStories.mockResolvedValue(
      listAnswer([story({ id: 1, photo_path: "https://old-media.example.org/stories/one.webp" })]),
    );
    await mount();
    expect(
      (await screen.findByAltText("Story thumbnail")).getAttribute("src"),
      "the host of an old full-URL story was changed",
    ).toBe("https://old-media.example.org/stories/one.webp");
  });
});

describe("Stories section — Previous page", () => {
  it("asks for the page before after moving forward", async () => {
    getSellerStories.mockResolvedValue(listAnswer([story()], { current_page: 1, last_page: 2, total: 30 }));
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(getSellerStories.mock.calls.at(-1)?.[2]).toBe(2));
    await userEvent.click(screen.getByRole("button", { name: /Previous/ }));
    await waitFor(() =>
      expect(getSellerStories.mock.calls.at(-1), "Previous should ask the stories server for page 1").toEqual([
        SELLER_ID,
        USER_ID,
        1,
      ]),
    );
  });
});

describe("Stories section — adding a story", () => {
  const realCreateObjectURL = URL.createObjectURL;
  const realRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:video");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    URL.createObjectURL = realCreateObjectURL;
    URL.revokeObjectURL = realRevokeObjectURL;
    vi.restoreAllMocks();
  });

  async function openUpload() {
    await mount();
    await screen.findByAltText("Story thumbnail");
    await userEvent.click(screen.getByRole("button", { name: /Add Story/ }));
    return document.querySelector('[data-pw="seller-story-file"]') as HTMLInputElement;
  }

  const pick = (input: HTMLInputElement, file: File | null) =>
    fireEvent.change(input, { target: { files: file ? [file] : [] } });

  const png = () => new File(["png"], "story.png", { type: "image/png" });

  it("opens the file picker from both upload buttons", async () => {
    const input = await openUpload();
    const click = vi.spyOn(input, "click");
    await userEvent.click(screen.getByRole("button", { name: /No Media Selected/ }));
    await userEvent.click(screen.getByRole("button", { name: /Upload Photo\/Video/ }));
    expect(click.mock.calls.length, "each upload button should open the picker").toBe(2);
  });

  it("closes from the Close button and from Cancel", async () => {
    await openUpload();
    await userEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(screen.queryByText("No Media Selected"), "Close should end the upload window").not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Add Story/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("No Media Selected"), "Cancel should end the upload window").not.toBeInTheDocument();
  });

  it("refuses an SVG and a file above 10 MB, and ignores an empty or unknown pick", async () => {
    const input = await openUpload();
    pick(input, new File(["<svg/>"], "x.svg", { type: "image/svg+xml" }));
    expect(notificationMessages(), "an SVG must be refused").toContain("SVG Images Not Allowed");

    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    pick(input, big);
    expect(notificationMessages(), "a file above the limit must be refused").toContain(
      "File Size Should Not Exceed 10 MB",
    );

    pick(input, null);
    pick(input, new File(["t"], "notes.txt", { type: "text/plain" }));
    expect(screen.queryByTestId("crop"), "nothing usable was picked, so no editor opens").not.toBeInTheDocument();
    expect(screen.getByText("No Media Selected"), "the preview should still be empty").toBeInTheDocument();
  });

  it("sends a picture through the editor, and the editor can be closed without saving", async () => {
    const input = await openUpload();
    pick(input, png());
    await userEvent.click(await screen.findByRole("button", { name: "crop-close" }));
    expect(screen.queryByTestId("crop"), "closing the editor should take it away").not.toBeInTheDocument();
    expect(screen.getByText("No Media Selected"), "a closed editor leaves no preview").toBeInTheDocument();

    pick(input, png());
    await userEvent.click(await screen.findByRole("button", { name: "crop-save" }));
    expect(await screen.findByAltText("Preview"), "the saved picture should be previewed").toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Change Media/ }), "the picker button should now offer a change").toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText("No Media Selected"), "Remove should clear the preview").toBeInTheDocument();
  });

  it("previews a short video and refuses one over a minute", async () => {
    const created: HTMLVideoElement[] = [];
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string, opts?: any) => {
      const el = realCreate(tag, opts);
      if (tag === "video") created.push(el as HTMLVideoElement);
      return el;
    }) as any);

    const input = await openUpload();
    pick(input, new File(["v"], "long.mp4", { type: "video/mp4" }));
    const long = created.at(-1)!;
    Object.defineProperty(long, "duration", { value: 61 });
    long.onloadedmetadata!(new Event("loadedmetadata"));
    expect(notificationMessages(), "a video over a minute must be refused").toContain("1 Minutes Video Only");

    pick(input, new File(["v"], "short.mp4", { type: "video/mp4" }));
    const short = created.at(-1)!;
    Object.defineProperty(short, "duration", { value: 20 });
    short.onloadedmetadata!(new Event("loadedmetadata"));
    await waitFor(() =>
      expect(
        document.querySelector('[data-pw="seller-story-upload"] video[controls]'),
        "a short video should be previewed as a video",
      ).toBeTruthy(),
    );
  });

  it("links a product, changes it and removes it", async () => {
    getSellerProducts
      .mockResolvedValueOnce({
        success: true,
        data: {
          products: [
            { id: 1, name: "Red Shoe", slug: "red-shoe", images: ["https://example.com/r.webp"] },
            { product_id: 2, name: "", images: [{ file_path: "https://example.com/b.webp" }] },
            { id: 3, name: "Hat", slug: "hat" },
          ],
          meta: { current_page: 1, last_page: 2 },
        },
      })
      .mockResolvedValueOnce({ success: true, data: [{ id: 4, name: "Scarf", slug: "scarf" }] });
    await openUpload();

    await userEvent.click(screen.getByRole("button", { name: /Link To Product/ }));
    expect(await screen.findByText("Red Shoe"), "the shop's products should be offered").toBeInTheDocument();
    expect(screen.getByText("Unnamed Product"), "a product with no name should still be pickable").toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Load More" }));
    expect(await screen.findByText("Scarf"), "Load more should add the next page").toBeInTheDocument();
    expect(getSellerProducts.mock.calls.at(-1), "Load more should ask for page 2").toEqual([SELLER_ID, 2]);
    expect(screen.getByText("Red Shoe"), "the first page must stay after Load more").toBeInTheDocument();

    await userEvent.click(screen.getByText("Red Shoe"));
    const chosen = document.querySelector('[data-pw="seller-story-product-chosen"]') as HTMLElement;
    expect(chosen?.textContent, "the picked product should be shown as linked").toContain("Red Shoe");
    expect(chosen.querySelector("img")?.getAttribute("src"), "its picture should be shown").toBe("https://example.com/r.webp");

    getSellerProducts.mockResolvedValue({
      success: true,
      data: { products: [{ id: 3, name: "Hat", slug: "hat" }] },
    });
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    await userEvent.click(await screen.findByText("Hat"));
    expect(
      (document.querySelector('[data-pw="seller-story-product-chosen"]') as HTMLElement).textContent,
      "Change should replace the linked product",
    ).toContain("Hat");

    await userEvent.click(screen.getAllByRole("button", { name: "Remove" }).at(-1)!);
    expect(
      document.querySelector('[data-pw="seller-story-product-chosen"]'),
      "Remove should unlink the product",
    ).toBeNull();
  });

  it("closes the product picker from its Close button and its backdrop, and survives a failed load", async () => {
    getSellerProducts.mockResolvedValue({ success: false });
    await openUpload();
    await userEvent.click(screen.getByRole("button", { name: /Link To Product/ }));
    expect(await screen.findByText("No Products Found"), "a failed product load should show an empty list").toBeInTheDocument();
    await userEvent.click(screen.getByText("Select Product"));
    expect(screen.getByText("Select Product"), "a click inside must not close the picker").toBeInTheDocument();

    const pickerHeader = screen.getByText("Select Product").closest("div") as HTMLElement;
    await userEvent.click(pickerHeader.querySelector('button[aria-label="Close"]') as HTMLElement);
    expect(screen.queryByText("Select Product"), "Close should end the picker").not.toBeInTheDocument();

    getSellerProducts.mockRejectedValue("offline");
    await userEvent.click(screen.getByRole("button", { name: /Link To Product/ }));
    await screen.findByText("No Products Found");
    await userEvent.click(screen.getByText("Select Product").closest("[class*='bg-black/50']") as HTMLElement);
    expect(screen.queryByText("Select Product"), "the backdrop should end the picker").not.toBeInTheDocument();
  });

  it("uploads the picture, saves the story with its link and product, and reloads the list", async () => {
    getSellerProducts.mockResolvedValue({
      success: true,
      data: { products: [{ id: 1, name: "Red Shoe", slug: "red-shoe" }] },
    });
    uploadStoryToMediaServer.mockResolvedValue({ url: "/stories/new.png" });
    saveSellerStory.mockResolvedValue({ success: true });
    const input = await openUpload();

    pick(input, png());
    await userEvent.click(await screen.findByRole("button", { name: "crop-save" }));
    await screen.findByAltText("Preview");
    const link = document.querySelector('[data-pw="seller-story-link"]') as HTMLInputElement;
    await userEvent.type(link, "shop.example.com");
    fireEvent.blur(link);
    await userEvent.click(screen.getByRole("button", { name: /Link To Product/ }));
    await userEvent.click(await screen.findByText("Red Shoe"));
    const callsBefore = getSellerStories.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: /Share Story/ }));

    await waitFor(() =>
      expect(notificationMessages(), "a saved story should be confirmed").toContain("Story Uploaded Successfully"),
    );
    expect(uploadStoryToMediaServer, "the picked file should go to the media server").toHaveBeenCalled();
    expect(saveSellerStory.mock.calls[0], "the stories server should get the media address, the link and the product").toEqual([
      SELLER_ID,
      USER_ID,
      {
        // AC-2: the media server's path, with no host.
        file_path: "/stories/new.png",
        is_video: 0,
        link: "https://shop.example.com",
        product_id: 1,
        product_slug: "red-shoe",
        video_duration_in_seconds: null,
      },
    ]);
    expect(getSellerStories.mock.calls.length, "the list should be loaded again").toBeGreaterThan(callsBefore);
    expect(document.querySelector('[data-pw="seller-story-upload"]'), "the upload window should close").toBeNull();
  });

  it("AC-2: sharing a video story saves the media server path, with no host", async () => {
    const created: HTMLVideoElement[] = [];
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string, opts?: any) => {
      const el = realCreate(tag, opts);
      if (tag === "video") created.push(el as HTMLVideoElement);
      return el;
    }) as any);
    uploadStoryToMediaServer.mockResolvedValue({ url: "/video/upload/stories/new.mp4", durationSeconds: 20 });
    saveSellerStory.mockResolvedValue({ success: true });

    const input = await openUpload();
    pick(input, new File(["v"], "short.mp4", { type: "video/mp4" }));
    const clip = created.at(-1)!;
    Object.defineProperty(clip, "duration", { value: 20 });
    clip.onloadedmetadata!(new Event("loadedmetadata"));
    await waitFor(() =>
      expect(
        document.querySelector('[data-pw="seller-story-upload"] video[controls]'),
        "the short video was not previewed, so Share Story cannot be pressed",
      ).toBeTruthy(),
    );
    await userEvent.click(screen.getByRole("button", { name: /Share Story/ }));

    await waitFor(() => expect(saveSellerStory, "the video story was not saved on the stories backend").toHaveBeenCalled());
    const saved = saveSellerStory.mock.calls[0][2];
    expect(saved.file_path, "the video story was saved with something other than the media server path").toBe(
      "/video/upload/stories/new.mp4",
    );
    expect(saved.file_path, "the video story was saved with a host").not.toContain("://");
  });

  it("refuses to save a story whose media address is on an unknown host", async () => {
    uploadStoryToMediaServer.mockResolvedValue({ url: "https://evil.example/stories/new.png" });
    saveSellerStory.mockResolvedValue({ success: true });
    const input = await openUpload();
    pick(input, png());
    await userEvent.click(await screen.findByRole("button", { name: "crop-save" }));
    await screen.findByAltText("Preview");
    await userEvent.click(screen.getByRole("button", { name: /Share Story/ }));

    await waitFor(() =>
      expect(notificationMessages(), "a story on another site should be reported as a failed upload").toContain(
        "Upload Failed Try Again",
      ),
    );
    expect(saveSellerStory, "a story on another site was sent to the stories backend").not.toHaveBeenCalled();
  });

  it("keeps the window open and reports a refused save", async () => {
    uploadStoryToMediaServer.mockResolvedValue({ url: "/stories/new.png", durationSeconds: 12 });
    saveSellerStory.mockResolvedValue({ success: false });
    const input = await openUpload();
    pick(input, png());
    await userEvent.click(await screen.findByRole("button", { name: "crop-save" }));
    await screen.findByAltText("Preview");
    await userEvent.click(screen.getByRole("button", { name: /Share Story/ }));

    await waitFor(() =>
      expect(notificationMessages(), "a refused save should be reported").toContain("Upload Failed Try Again"),
    );
    expect(saveSellerStory.mock.calls[0][2], "an empty link is sent as null").toMatchObject({ link: null, product_id: null });
    expect(document.querySelector('[data-pw="seller-story-upload"]'), "the window should stay open to try again").toBeTruthy();
  });
});
