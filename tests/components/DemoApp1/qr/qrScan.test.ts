// The rules of the QR screens of the new design (item 8.10): which code a
// screen may use, the words for a refused call, when the waiting ends, what
// the approve sheet draws of the other device, and what the login's QR sheet
// shows for each status answer. No drawing and no network here.
import { describe, expect, it } from "vitest";

import { QrLoginError } from "services/qrLogin";
import {
  WRONG_SCREEN_KEY,
  codeFitsScreen,
  deviceParts,
  scanFailKey,
  waitingIsOver,
} from "components/DemoApp1/qr/qrScan";
import { messageKeyFor, needsNewCode, stepForStatus } from "NewLoginDesign/useQrLoginCode";

describe("which code a screen may use", () => {
  it("lets a signed-in phone use a browser's code, and not a device's code", () => {
    expect(
      codeFitsScreen({ kind: "web", requestId: "a" }, true),
      "a signed-in phone must be able to approve a browser's (web) code",
    ).toBe(true);
    expect(
      codeFitsScreen({ kind: "app", requestId: "a" }, true),
      "a signed-in phone must not claim a device's (app) code: it is already signed in",
    ).toBe(false);
  });

  it("lets a signed-out phone use a device's code, and not a browser's code", () => {
    expect(
      codeFitsScreen({ kind: "app", requestId: "a" }, false),
      "a signed-out phone must be able to claim a device's (app) code",
    ).toBe(true);
    expect(
      codeFitsScreen({ kind: "web", requestId: "a" }, false),
      "a signed-out phone must not approve a browser's (web) code: it has no account",
    ).toBe(false);
  });

  it("names the wrong-screen words with a key that the translation files hold", () => {
    expect(WRONG_SCREEN_KEY, "the words for a code of the wrong kind changed").toBe(
      "This code is not for this screen",
    );
  });
});

describe("the words for a refused call", () => {
  it("says the code was used elsewhere for a 409 from the core backend's route", () => {
    expect(
      scanFailKey(new QrLoginError(409, "conflict")),
      "a 409 (already used) must say the code was used on another device",
    ).toBe("This code was used on another device");
  });

  it("says the code expired for a 410 and for a 404", () => {
    expect(scanFailKey(new QrLoginError(410, "expired")), "a 410 must say the code expired").toBe(
      "This code expired",
    );
    expect(scanFailKey(new QrLoginError(404, "not_found")), "a 404 must say the code expired").toBe(
      "This code expired",
    );
  });

  it("never shows the backend's own message", () => {
    expect(
      scanFailKey(new QrLoginError(500, "the backend's own text")),
      "a 500 must show our own general words, not the backend's text",
    ).toBe("Something went wrong");
    expect(
      scanFailKey(new Error("a network cut")),
      "an error that is not a route refusal must show our own general words",
    ).toBe("Something went wrong");
  });
});

describe("when the waiting for the other device ends", () => {
  it("ends on 403 (the secret is gone) and on 409 (already decided)", () => {
    expect(waitingIsOver(new QrLoginError(403, "forbidden")), "a 403 can never change: stop asking").toBe(true);
    expect(waitingIsOver(new QrLoginError(409, "conflict")), "a 409 can never change: stop asking").toBe(true);
  });

  it("goes on after a network cut or a server error", () => {
    expect(waitingIsOver(new QrLoginError(0, "network")), "a network cut must keep asking").toBe(false);
    expect(waitingIsOver(new QrLoginError(500, "server_error")), "a 500 must keep asking").toBe(false);
  });
});

describe("what the approve sheet draws of the other device", () => {
  it("keeps the browser and the system that the route answered", () => {
    const parts = deviceParts({ browser: "Chrome", os: "Windows", city: "Damascus", country: "SY" });
    expect(parts.browser, "the browser's name is lost").toBe("Chrome");
    expect(parts.os, "the system's name is lost").toBe("Windows");
    expect(parts.town, "the town is lost").toBe("Damascus");
    expect(parts.country, "the country code must be lower case, for the flag's file name").toBe("sy");
    expect(parts.name, "a device with a browser must not also draw a device name").toBeNull();
  });

  it("splits the name of a web claim into the browser and the system", () => {
    const parts = deviceParts({ name: "Mobile Safari, iOS", platform: "web" });
    expect(parts.browser, "the first part of a web claim's name is the browser").toBe("Mobile Safari");
    expect(parts.os, "the second part of a web claim's name is the system").toBe("iOS");
    expect(parts.name, "a split name must not be drawn a second time").toBeNull();
  });

  it("keeps the name of an app claim whole", () => {
    const parts = deviceParts({ name: "Alaa's iPhone", platform: "ios" });
    expect(parts.name, "an app claim shows its device name").toBe("Alaa's iPhone");
    expect(parts.browser, "an app claim has no browser").toBeNull();
  });

  it("falls back to the region, and drops a country that is not a 2-letter code", () => {
    const parts = deviceParts({ region: "Rif Dimashq", country: "Syria" });
    expect(parts.town, "with no city, the region is the town").toBe("Rif Dimashq");
    expect(parts.country, "a country that is not a 2-letter code has no flag file").toBeNull();
  });
});

describe("what the login's QR sheet shows for a status answer", () => {
  it("moves to 'scanned' once, when the app scanned the code", () => {
    expect(stepForStatus("scanned", "pending"), "a scan must dim the code and ask to confirm").toBe("scanned");
    expect(stepForStatus("scanned", "scanned"), "a second 'scanned' answer must change nothing").toBeNull();
  });

  it("moves to 'rejected' when the shopper said no in the app", () => {
    expect(stepForStatus("denied", "scanned"), "a denied sign-in must show the declined message").toBe("rejected");
  });

  it("changes nothing while the code still waits", () => {
    expect(stepForStatus("pending", "pending"), "a pending answer must leave the code as it is").toBeNull();
  });

  it("gives each step its own words, and none to a code that only waits", () => {
    expect(messageKeyFor("rejected"), "the declined words changed").toBe("Login was declined on your phone");
    expect(messageKeyFor("error"), "the error words changed").toBe("Something went wrong");
    expect(messageKeyFor("scanned"), "the confirm words changed").toBe(
      "Scanned — confirm on your phone to continue",
    );
    expect(messageKeyFor("pending"), "a waiting code must show no message over it").toBe("");
    expect(messageKeyFor("stopped"), "a stopped sheet shows only 'Show a new code'").toBe("");
  });

  it("offers a new code only when this one is of no more use", () => {
    expect(needsNewCode("rejected"), "a declined code needs 'Show a new code'").toBe(true);
    expect(needsNewCode("stopped"), "a stopped sheet needs 'Show a new code'").toBe(true);
    expect(needsNewCode("error"), "a failed call needs 'Show a new code'").toBe(true);
    expect(needsNewCode("scanned"), "a scanned code is still in use").toBe(false);
    expect(needsNewCode("completing"), "a code that signs in is still in use").toBe(false);
  });
});
