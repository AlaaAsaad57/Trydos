// HIDE_SITE_CHROME (components/DemoApp1/demo1Layout.ts) hides the site's
// navbar while a new-design page (/demo, the wallet) is on show.
//
// Seen on staging (owner, 2026-12-20): wallet → back → Settings had no
// navbar. Next.js keeps a page you left in memory, hidden with
// `display: none !important` on its top box, so "back" shows it at once.
// The rule still found the hidden wallet's box and kept the navbar hidden.
import { afterEach, describe, expect, it } from "vitest";
import { HIDE_SITE_CHROME } from "components/DemoApp1/demo1Layout";

/** The rule's selector: the part before the `{`, without `.home-navbar`. */
const bodySelector = HIDE_SITE_CHROME.split("{")[0].replace(".home-navbar", "").trim();

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the rule that hides the site's navbar", () => {
  it("hides the navbar while the new-design page is on show", () => {
    document.body.innerHTML = '<div class="page"><div data-pw="demo1-app"></div></div>';

    expect(document.body.matches(bodySelector), "the navbar shows over the wallet").toBe(true);
  });

  it("shows the navbar again when the page is kept hidden after you leave it", () => {
    document.body.innerHTML =
      '<div class="page" style="display: none !important;"><div data-pw="demo1-app"></div></div>' +
      '<div class="page">settings</div>';

    expect(document.body.matches(bodySelector), "a hidden wallet still hides the navbar of Settings").toBe(false);
  });
});
