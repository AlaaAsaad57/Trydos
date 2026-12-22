import { describe, expect, it } from "vitest";
import {
  findHitRegion,
  isRtlLanguage,
  normalizeLanguage,
  pointInPolygon,
  regionCenter,
  resolveRegionText,
} from "components/products/tactile/geometry";
import type { HotspotRegion } from "components/products/tactile/types";

describe("tactile language normalization and RTL detection", () => {
  it("normalizes plain and country-prefixed locales to supported languages", () => {
    expect(normalizeLanguage("en"), "en should stay en").toBe("en");
    expect(normalizeLanguage("sy-ar"), "sy-ar should normalize to ar").toBe("ar");
    expect(normalizeLanguage("tr-TR"), "tr-TR should normalize to tr").toBe("tr");
    expect(normalizeLanguage("iq-ku"), "iq-ku should normalize to ku").toBe("ku");
    expect(normalizeLanguage("fr"), "unsupported locales should fall back to en").toBe("en");
  });

  it("identifies Arabic and Sorani Kurdish as RTL and English and Turkish as LTR", () => {
    expect(isRtlLanguage("ar"), "Arabic must be RTL").toBe(true);
    expect(isRtlLanguage("ku"), "Kurdish must be RTL").toBe(true);
    expect(isRtlLanguage("en"), "English must be LTR").toBe(false);
    expect(isRtlLanguage("tr"), "Turkish must be LTR").toBe(false);
  });
});

describe("tactile geometry hit detection", () => {
  // Concave U-shaped polygon: (0.1,0.1) -> (0.9,0.1) -> (0.9,0.9) -> (0.7,0.9) -> (0.7,0.3) -> (0.3,0.3) -> (0.3,0.9) -> (0.1,0.9)
  const concaveU: [number, number][] = [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.7, 0.9],
    [0.7, 0.3],
    [0.3, 0.3],
    [0.3, 0.9],
    [0.1, 0.9],
  ];

  it("ray-casts concave polygons accurately for interior and notch points", () => {
    expect(
      pointInPolygon(0.2, 0.5, concaveU),
      "a point on the left arm of the U polygon should be inside",
    ).toBe(true);
    expect(
      pointInPolygon(0.5, 0.2, concaveU),
      "a point on the top bar of the U polygon should be inside",
    ).toBe(true);
    expect(
      pointInPolygon(0.5, 0.6, concaveU),
      "a point inside the hollow notch of the concave U polygon must be outside",
    ).toBe(false);
  });

  it("prefers the smallest overlapping region and scales circle radius by min(width, height)", () => {
    const outerPolygon: HotspotRegion = {
      id: "outer",
      shape: "polygon",
      points: [
        [0.1, 0.1],
        [0.9, 0.1],
        [0.9, 0.9],
        [0.1, 0.9],
      ],
    };
    const innerCircle: HotspotRegion = {
      id: "stitching",
      shape: "circle",
      x: 0.5,
      y: 0.5,
      radius: 0.08,
    };

    const hitCenter = findHitRegion(0.5, 0.5, [outerPolygon, innerCircle], 400, 800);
    expect(
      hitCenter?.id,
      "overlapping point should pick the smaller inner circle instead of the larger outer polygon",
    ).toBe("stitching");

    // Distance along X is 0.09 * 400 = 36px; circle radius is 0.08 * min(400, 800) = 32px -> outside circle, inside outer polygon.
    const hitOuterOnly = findHitRegion(0.59, 0.5, [outerPolygon, innerCircle], 400, 800);
    expect(
      hitOuterOnly?.id,
      "a point outside the pixel-scaled circle radius should fall through to the enclosing polygon",
    ).toBe("outer");

    const miss = findHitRegion(0.02, 0.02, [outerPolygon, innerCircle], 400, 800);
    expect(miss, "a point outside all regions should return null").toBeNull();
  });

  it("computes centers for circles and centroids for polygons", () => {
    expect(
      regionCenter({ id: "c", shape: "circle", x: 0.3, y: 0.7 }),
      "circle center should return its (x, y) coordinates",
    ).toEqual([0.3, 0.7]);

    const [cx, cy] = regionCenter({
      id: "p",
      shape: "polygon",
      points: [
        [0.2, 0.2],
        [0.6, 0.2],
        [0.6, 0.6],
        [0.2, 0.6],
      ],
    });
    expect(cx, "square polygon centroid x should be 0.4").toBeCloseTo(0.4, 5);
    expect(cy, "square polygon centroid y should be 0.4").toBeCloseTo(0.4, 5);
  });
});

describe("tactile 4-language descriptor resolution", () => {
  const fullRegion: HotspotRegion = {
    id: "fabric",
    shape: "circle",
    x: 0.5,
    y: 0.5,
    i18n: {
      en: {
        title: "Outer Fabric",
        material: "100% Cotton",
        feel: "Soft",
        description: "Breathable matte weave.",
      },
      ar: {
        title: "الخامة الخارجية",
        material: "قطن 100%",
        feel: "ناعم",
        description: "نسيج قطني مسامي.",
      },
      tr: {
        title: "Dış Kumaş",
        material: "%100 Pamuk",
        feel: "Yumuşak",
        description: "Nefes alabilir mat dokuma.",
      },
      ku: {
        title: "قوماشی دەرەوە",
        material: "١٠٠٪ لۆکە",
        feel: "نەرم",
        description: "قوماشی لۆکەی هەواگۆڕکێ.",
      },
    },
  };

  it("returns exact text for all 4 Trydos languages without marking fallback", () => {
    for (const [lang, expectedTitle] of [
      ["en", "Outer Fabric"],
      ["ar", "الخامة الخارجية"],
      ["tr", "Dış Kumaş"],
      ["ku", "قوماشی دەرەوە"],
    ] as const) {
      const resolved = resolveRegionText(fullRegion, lang);
      expect(resolved.lang, `resolved language for ${lang} should match`).toBe(lang);
      expect(resolved.entry.title, `title for ${lang} should match`).toBe(expectedTitle);
      expect(resolved.isFallback, `${lang} has direct copy so isFallback must be false`).toBe(false);
    }
  });

  it("falls back cleanly in order preferred -> en -> ar -> tr -> ku when a language is missing", () => {
    const arOnly: HotspotRegion = {
      id: "collar",
      shape: "circle",
      x: 0.5,
      y: 0.2,
      i18n: {
        ar: { title: "الياقة", material: "", feel: "", description: "" },
      },
    };

    const resolved = resolveRegionText(arOnly, "ku");
    expect(resolved.lang, "when ku and en are empty, resolution should fall back to ar").toBe("ar");
    expect(resolved.entry.title, "fallback should return the Arabic title").toBe("الياقة");
    expect(resolved.isFallback, "cross-language fallback must set isFallback=true").toBe(true);
  });

  it("supports legacy v1 flat descriptor fields", () => {
    const legacyV1: HotspotRegion = {
      id: "sole",
      shape: "circle",
      x: 0.5,
      y: 0.85,
      title: "النعل المطاطي",
      material: "مطاط مرن",
      feel: "مضاد للانزلاق",
      description: "ثبات ممتاز على الأسطح.",
    };

    const resolved = resolveRegionText(legacyV1, "ar");
    expect(resolved.lang, "Arabic v1 text should be detected as ar").toBe("ar");
    expect(resolved.entry.title, "v1 flat title should be readable").toBe("النعل المطاطي");
    expect(resolved.entry.material, "v1 flat material should be readable").toBe("مطاط مرن");
  });
});
