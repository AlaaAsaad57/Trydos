// @vitest-environment node
//
// The Docker image does not copy the whole repo. The runtime stage copies
// server.mjs and each local module it loads, one COPY line per file. A module
// that server.mjs imports but the Dockerfile does not copy makes the container
// crash at start with "module not found", and no build step catches it.
//
// So this test follows every relative import from server.mjs, through the
// modules it loads, and checks that the Dockerfile copies each file.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const RELATIVE_IMPORT_RE =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g;

/** Every local file server.mjs loads, directly or through another module,
 *  as a path from the repo root with forward slashes. */
const localModulesOf = (entry: string): string[] => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    const source = readFileSync(path.join(ROOT, file), "utf8");
    for (const match of source.matchAll(RELATIVE_IMPORT_RE)) {
      const target = path.posix.normalize(
        path.posix.join(path.posix.dirname(file), match[1]),
      );
      if (seen.has(target)) continue;
      seen.add(target);
      visit(target);
    }
  };
  visit(entry);
  return [...seen];
};

describe("the Docker image", () => {
  const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");

  it("copies server.mjs itself", () => {
    expect(
      dockerfile.includes("/app/server.mjs ./server.mjs"),
      "the Dockerfile has no COPY line for server.mjs",
    ).toBe(true);
  });

  it("copies every local module server.mjs loads, so the container can start", () => {
    const missing = localModulesOf("server.mjs").filter(
      (file) => !dockerfile.includes(`/app/${file} ./${file}`),
    );
    expect(
      missing,
      `server.mjs loads these files, but the Dockerfile does not copy them: ${missing.join(", ")}`,
    ).toEqual([]);
  });
});
