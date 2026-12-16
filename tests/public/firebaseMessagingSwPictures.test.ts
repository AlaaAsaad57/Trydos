// The caller's photo in a "… is calling you" notification.
//
// The worker cannot read the app's env, so it carries its own media address.
// That address pointed at media_server.ramaaz.dev, which is switched off, so no
// caller's photo could load. The worker is a classic script that nothing
// imports, so this test takes the picture block out of the file and runs it.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function loadGetImageUrl(): (url: unknown) => unknown {
  const source = readFileSync(join(process.cwd(), "public/firebase-messaging-sw.js"), "utf8");
  const start = source.indexOf("const MEDIA_SERVER");
  const end = source.indexOf("// Skip waiting");
  expect(start, "the worker no longer declares MEDIA_SERVER").toBeGreaterThan(-1);
  expect(end, "the end of the worker's picture block was not found").toBeGreaterThan(start);
  return new Function(`${source.slice(start, end)}\nreturn GetImageUrl;`)();
}

describe("the caller's photo in a push notification", () => {
  const GetImageUrl = loadGetImageUrl();
  const photo = "https://new-mediav3.ramaaz.dev/image/upload/customers/profile/a.jpg";

  it("loads a photo saved as a path from the working media server", () => {
    expect(GetImageUrl("/customers/profile/a.jpg"), "the photo path got a stopped media server").toBe(photo);
  });

  it.each(["media_server.ramaaz.dev", "media.ramaaz.dev"])(
    "moves a photo saved on the stopped host %s to the working media server",
    (host) => {
      const old = `https://${host}/image/upload/customers/profile/a.jpg`;
      expect(GetImageUrl(old), `a photo link kept ${host}`).toBe(photo);
      expect(GetImageUrl({ file_path: old }), `a photo record kept ${host}`).toBe(photo);
    },
  );

  it("keeps a photo on another server as it is", () => {
    const other = "https://res.cloudinary.com/x/image/upload/a.jpg";
    expect(GetImageUrl(other), "a photo on another server must not change").toBe(other);
  });
});
