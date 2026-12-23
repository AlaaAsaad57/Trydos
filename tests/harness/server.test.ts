// @vitest-environment node
//
// The app the browser suite starts must mark its searches in the shared search
// log, and no deployed app may ever do so.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

// The real one copies the staging settings into this worker's environment,
// which other unit files share.
vi.mock("../e2e/harness/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../e2e/harness/env")>()),
  loadLiveEnv: vi.fn(),
}));

import { LIVE_ORIGIN } from "../e2e/harness/env";
import { childEnv } from "../e2e/harness/server";

describe("the environment of the app the suite starts", () => {
  it("marks its searches, with the address it runs on", () => {
    expect(
      childEnv().SEARCH_LOG_TEST_MARK,
      "the app under test would log its searches as real ones",
    ).toBe(new URL(LIVE_ORIGIN).host);
  });
});

describe("the deployed app", () => {
  it("no deploy file sets the test mark", () => {
    // The `deploy` folder is not on every branch.
    const inFolder = (folder: string) =>
      existsSync(folder) ? readdirSync(folder).map((name) => join(folder, name)) : [];
    const files = [
      ...inFolder(".github/workflows"),
      ...inFolder("deploy"),
      "Dockerfile",
      "docker-compose.yml",
      "vercel.json",
      ".env.example",
      ".env.server.example",
    ].filter((file) => existsSync(file));

    expect(
      files.filter((file) => readFileSync(file, "utf8").includes("SEARCH_LOG_TEST_MARK")),
      "a deploy file sets SEARCH_LOG_TEST_MARK; real searches must never be marked",
    ).toEqual([]);
  });
});
