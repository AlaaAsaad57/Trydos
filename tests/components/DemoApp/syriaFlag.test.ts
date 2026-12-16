// The flag on the Syrian pound card (public/assets/demo/xd/flagSy.svg). The XD
// file drew the flag of Palestine there (owner, 2026-12-16).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const GREEN = "rgb(0,153,0)";
const WHITE = "rgb(255,255,255)";
const BLACK = "rgb(0,0,0)";
const RED = "rgb(255,0,0)";

describe("the flag of the Syrian pound card", () => {
  const svg = readFileSync("public/assets/demo/xd/flagSy.svg", "utf8");
  const stripes = [...svg.matchAll(/<rect[^>]*\by="([\d.]+)"[^>]*fill="([^"]+)"/g)]
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => m[2]);

  it("is green, white and black from the top", () => {
    expect(stripes, "the stripes are not Syria's: green, white, black").toEqual([GREEN, WHITE, BLACK]);
  });

  it("has red stars and no red triangle", () => {
    const red = [...svg.matchAll(/<path d="([^"]+)"[^>]*fill="([^"]+)"/g)].filter((m) => m[2] === RED);
    expect(red.length, "the flag has no red stars").toBeGreaterThan(0);
    for (const [, d] of red)
      expect(d.match(/L/g)?.length, "a red shape is not a five-pointed star").toBe(9);
  });
});
