import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractMediaRelativeImagePath,
  getMediaHotspotsJsonUrl,
  getMediaImageBaseUrl,
  getMediaOriginalImageUrl,
  getMediaServerBaseUrl,
  getMediaVideoBaseUrl,
  isKnownMediaHost,
  isMediaTransformSegment,
  KNOWN_MEDIA_HOSTS,
  replaceOldMediaHost,
  toMediaPath,
  toMediaUrl,
} from "utils/mediaUrl";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("mediaUrl helpers derive all media bases from NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", () => {
  it("builds image and video upload bases from the bare media server origin", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "https://media_server.ramaaz.dev");

    expect(
      getMediaServerBaseUrl(),
      "getMediaServerBaseUrl should return the bare media server origin",
    ).toBe("https://media_server.ramaaz.dev");
    expect(
      getMediaImageBaseUrl(),
      "getMediaImageBaseUrl should append /image/upload",
    ).toBe("https://media_server.ramaaz.dev/image/upload");
    expect(
      getMediaVideoBaseUrl(),
      "getMediaVideoBaseUrl should append /video/upload",
    ).toBe("https://media_server.ramaaz.dev/video/upload");
  });

  it("strips trailing slashes without producing double slashes", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "https://media.example.com///");

    expect(
      getMediaServerBaseUrl(),
      "trailing slashes must be stripped from the base URL",
    ).toBe("https://media.example.com");
    expect(
      getMediaImageBaseUrl(),
      "image base URL must not contain a double slash",
    ).toBe("https://media.example.com/image/upload");
    expect(
      getMediaVideoBaseUrl(),
      "video base URL must not contain a double slash",
    ).toBe("https://media.example.com/video/upload");
  });

  it("returns empty string instead of 'undefined/image/upload' when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "");

    expect(
      getMediaServerBaseUrl(),
      "empty env should yield empty base URL",
    ).toBe("");
    expect(
      getMediaImageBaseUrl(),
      "empty env should yield empty image base URL",
    ).toBe("");
    expect(
      getMediaVideoBaseUrl(),
      "empty env should yield empty video base URL",
    ).toBe("");
  });
});

// Media paths without the host (_specs/media-paths-without-host).
// Backends store a path such as "/image/upload/stories/1.jpg"; the web adds the
// media base only when it shows the file.
describe("toMediaUrl — the media base is added only when a file is shown", () => {
  const BASE = "https://new-media.example.com";

  it("AC-8: adds the plain media base to a path, once, and keeps the query", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", `${BASE}/`);

    expect(
      toMediaUrl("/image/upload/stories/1.jpg"),
      "a story picture path should load from the plain media base",
    ).toBe(`${BASE}/image/upload/stories/1.jpg`);
    expect(
      toMediaUrl("/image/upload/stories/1.jpg"),
      "a story path must never get /image/upload a second time",
    ).not.toContain("/image/upload/image/upload");
    expect(
      toMediaUrl("/video/upload/stories/1.mp4?target=story"),
      "the ?target=story query of a story video must stay at the end",
    ).toBe(`${BASE}/video/upload/stories/1.mp4?target=story`);
    expect(
      toMediaUrl("/chat/file/9f2c.jpg"),
      "a chat file path should load from the plain media base",
    ).toBe(`${BASE}/chat/file/9f2c.jpg`);
    expect(
      toMediaUrl("chat/file/9f2c.jpg"),
      "a path with no leading slash should get exactly one slash",
    ).toBe(`${BASE}/chat/file/9f2c.jpg`);
  });

  it("loads an old record from the media base when its media server is switched off", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      toMediaUrl("https://media_server.ramaaz.dev/chat/file/a.jpg"),
      "a file on the stopped host media_server.ramaaz.dev must load from the media base",
    ).toBe(`${BASE}/chat/file/a.jpg`);
  });

  it("AC-9: leaves a full URL unchanged on a working media host and on any other host", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      toMediaUrl("https://new-media.ramaaz.dev/chat/file/a.jpg"),
      "a record on a media host that still works must be shown as it is stored",
    ).toBe("https://new-media.ramaaz.dev/chat/file/a.jpg");
    expect(
      toMediaUrl("https://res.cloudinary.com/x/image/upload/a.jpg"),
      "a full URL on another host must be shown as it is stored (owner decision, OQ-9)",
    ).toBe("https://res.cloudinary.com/x/image/upload/a.jpg");
    expect(
      toMediaUrl("http://media.example.org/a.jpg"),
      "an http URL must be shown as it is stored",
    ).toBe("http://media.example.org/a.jpg");
  });

  it("AC-10: leaves empty, null, undefined, 'false', data: and blob: values unchanged", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(toMediaUrl(""), "an empty value must stay empty").toBe("");
    expect(toMediaUrl(null), "null must stay null").toBeNull();
    expect(toMediaUrl(undefined), "undefined must stay undefined").toBeUndefined();
    expect(
      toMediaUrl("false"),
      "the voice message marker 'false' must not become a URL",
    ).toBe("false");
    expect(
      toMediaUrl("data:image/png;base64,AAAA"),
      "the base64 preview of a chat file that is still uploading must not change",
    ).toBe("data:image/png;base64,AAAA");
    expect(
      toMediaUrl("blob:https://trydos.example/1234"),
      "a blob: URL must not change",
    ).toBe("blob:https://trydos.example/1234");
  });

  it("AC-20: with no media base it returns the path, never 'undefined' or 'null'", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "");

    const shown = toMediaUrl("/image/upload/stories/1.jpg");
    expect(shown, "with no media base the path itself should be returned").toBe(
      "/image/upload/stories/1.jpg",
    );
    expect(shown, "the result must not contain the text 'undefined'").not.toContain("undefined");
    expect(shown, "the result must not contain the text 'null'").not.toContain("null");
  });
});

// The old media servers are switched off. Each request to them fails only after
// about 20 seconds. Ten such story pictures held back the script files of the
// next page, so a tap on Home took 12 to 15 seconds (measured 2026-12-16).
describe("replaceOldMediaHost — a saved link on a stopped media server", () => {
  const BASE = "https://new-media.example.com";

  it("moves both stopped hosts to the media base and keeps the path and the query", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      replaceOldMediaHost("https://media_server.ramaaz.dev/video/upload/stories/1.mp4?target=snapshot"),
      "media_server.ramaaz.dev is switched off, so the link must use the media base",
    ).toBe(`${BASE}/video/upload/stories/1.mp4?target=snapshot`);
    expect(
      replaceOldMediaHost("https://media.ramaaz.dev/image/upload/a.jpg"),
      "media.ramaaz.dev is switched off, so the link must use the media base",
    ).toBe(`${BASE}/image/upload/a.jpg`);
    expect(
      replaceOldMediaHost("http://MEDIA_SERVER.ramaaz.dev:8080/image/upload/a.jpg"),
      "http, a port or capital letters must not hide a stopped host",
    ).toBe(`${BASE}/image/upload/a.jpg`);
  });

  it("puts one slash after the host when the saved link has two", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      replaceOldMediaHost("https://media_server.ramaaz.dev//image/upload/stories/1.jpg"),
      "some story records have two slashes after the host",
    ).toBe(`${BASE}/image/upload/stories/1.jpg`);
  });

  it("does not touch a link that only contains the old name", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    const other = "https://cdn.example.org/a.jpg?from=media_server.ramaaz.dev";
    expect(replaceOldMediaHost(other), "only the host of the link may decide").toBe(other);
    const longer = "https://media.ramaaz.dev.example.org/a.jpg";
    expect(replaceOldMediaHost(longer), "a longer host name is another server").toBe(longer);
  });

  it("keeps the link when no media base is set", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "");

    const old = "https://media_server.ramaaz.dev/image/upload/a.jpg";
    expect(replaceOldMediaHost(old), "with no media base there is no new host to use").toBe(old);
  });
});

describe("known media hosts", () => {
  it("AC-19: include the four media hosts and the configured host", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "https://cdn-media.example.net");

    for (const host of ["media_server.ramaaz.dev", "media.ramaaz.dev", "new-media.ramaaz.dev", "new-mediav3.ramaaz.dev"]) {
      expect(KNOWN_MEDIA_HOSTS, `${host} should be in the fixed list of media hosts`).toContain(host);
      expect(isKnownMediaHost(host), `${host} should count as a media host`).toBe(true);
    }
    expect(
      isKnownMediaHost("cdn-media.example.net"),
      "the host of the configured media base should count as a media host",
    ).toBe(true);
    expect(
      isKnownMediaHost("NEW-MEDIA.RAMAAZ.DEV"),
      "the host check should not depend on letter case",
    ).toBe(true);
    expect(isKnownMediaHost("evil.example"), "another host must not count as a media host").toBe(false);
  });
});

describe("toMediaPath — what a writer may save", () => {
  it("keeps a path, strips a known media host, and refuses an unknown host", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "https://new-media.ramaaz.dev");

    expect(toMediaPath("/chat/file/a.jpg"), "a path must be saved as it is").toBe("/chat/file/a.jpg");
    expect(
      toMediaPath("https://new-media.ramaaz.dev/chat/file/a.jpg"),
      "the host of a known media URL must be removed",
    ).toBe("/chat/file/a.jpg");
    expect(
      toMediaPath("http://media_server.ramaaz.dev:8080/video/upload/s/1.mp4?target=story"),
      "an old media host with http and a port must be removed, and the query kept",
    ).toBe("/video/upload/s/1.mp4?target=story");
    expect(
      toMediaPath("https://evil.example/chat/file/a.jpg"),
      "a URL on an unknown host must not be saved",
    ).toBeNull();
    expect(
      toMediaPath("//evil.example/a.jpg"),
      "a protocol-relative URL must not be saved as a path",
    ).toBeNull();
    expect(toMediaPath(""), "an empty value must not be saved").toBeNull();
    expect(toMediaPath(undefined), "a missing value must not be saved").toBeNull();
  });
});

describe("tactile original image & hotspot JSON URL resolvers", () => {
  const BASE = "https://new-media.ramaaz.dev";

  it("recognizes MediaServing transformation segments without misclassifying folders", () => {
    expect(
      isMediaTransformSegment("h_700,w_500,c_lpad,b_auto"),
      "composite resize/crop transform segment should be recognized",
    ).toBe(true);
    expect(
      isMediaTransformSegment("f_auto"),
      "format transform segment should be recognized",
    ).toBe(true);
    expect(
      isMediaTransformSegment("q_auto:good"),
      "quality preset transform segment should be recognized",
    ).toBe(true);
    expect(
      isMediaTransformSegment("fl_lossy"),
      "lossy flag transform segment should be recognized",
    ).toBe(true);
    expect(
      isMediaTransformSegment("so_0"),
      "start-offset transform segment should be recognized",
    ).toBe(true);
    expect(
      isMediaTransformSegment("product"),
      "a normal folder name must not be treated as a transform segment",
    ).toBe(false);
    expect(
      isMediaTransformSegment("shoe_photo.jpg"),
      "a filename containing an underscore must not be treated as a transform segment",
    ).toBe(false);
  });

  it("strips chained transforms and stopped media hosts to return the crisp original image URL", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      getMediaOriginalImageUrl({ file_path: "product/be5c9980.jpg" }),
      "a relative file_path object should resolve directly to the untransformed original image",
    ).toBe(`${BASE}/image/upload/product/be5c9980.jpg`);

    expect(
      getMediaOriginalImageUrl(
        `${BASE}/image/upload/h_700,w_500,c_lpad,b_auto/f_auto/q_auto:good/fl_lossy/so_0/product/be5c9980.jpg`,
      ),
      "all chained transform segments must be stripped so the magnifier loads full resolution",
    ).toBe(`${BASE}/image/upload/product/be5c9980.jpg`);

    expect(
      getMediaOriginalImageUrl(
        "https://media_server.ramaaz.dev/image/upload/w_500,h_700/product/legacy.png",
      ),
      "a stopped media host with transforms should migrate to the active media base without transforms",
    ).toBe(`${BASE}/image/upload/product/legacy.png`);

    expect(
      getMediaOriginalImageUrl("https://cdn.external.test/photo.jpg"),
      "an external host URL should be preserved unchanged",
    ).toBe("https://cdn.external.test/photo.jpg");
  });

  it("resolves the public MediaServing sidecar JSON URL and rejects chat or external paths", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", BASE);

    expect(
      getMediaHotspotsJsonUrl({ file_path: "product/shoe-1.jpg" }),
      "a relative product file_path should resolve to /hotspots/json/product/shoe-1.json",
    ).toBe(`${BASE}/hotspots/json/product/shoe-1.json`);

    expect(
      getMediaHotspotsJsonUrl(
        "https://media_server.ramaaz.dev/image/upload/w_500,h_700/f_auto/product/shoe-2.webp",
      ),
      "a transformed legacy media URL should resolve to the matching sidecar JSON",
    ).toBe(`${BASE}/hotspots/json/product/shoe-2.json`);

    expect(
      getMediaHotspotsJsonUrl({ file_path: "chat/private-photo.jpg" }),
      "chat images are private and must never request public hotspot JSON",
    ).toBeNull();

    expect(
      getMediaHotspotsJsonUrl("https://cdn.external.test/product/shoe.jpg"),
      "external host URLs must not request hotspot JSON from our media server",
    ).toBeNull();

    expect(
      extractMediaRelativeImagePath("../secret/file.jpg"),
      "path traversal attempts must be rejected",
    ).toBeNull();
  });

  it("returns null for hotspots JSON when NEXT_PUBLIC_MEDIA_SERVER_BASE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_SERVER_BASE_URL", "");

    expect(
      getMediaHotspotsJsonUrl({ file_path: "product/a.jpg" }),
      "without a media server base URL, hotspot JSON resolution must return null",
    ).toBeNull();
  });
});
