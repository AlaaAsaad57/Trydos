// The frame round every settings page (app/(client)/[lang]/settings/template.tsx).
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const path = vi.hoisted(() => ({ now: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
vi.mock("components/global/InitialNavigation", () => ({ default: () => null }));

import Template from "app/(client)/[lang]/settings/template";

const frame = (pathname: string) => {
  path.now = pathname;
  return render(<Template>page</Template>).container.firstElementChild as HTMLElement;
};

describe("the frame of a settings page", () => {
  it("lets the wallet page grow, so its list can scroll to the end", () => {
    const { className } = frame("/sy-en/settings/wallet");
    expect(className, "the wallet page is cut at the window's height").not.toContain("overflow-hidden");
    expect(className, "the wallet page has a fixed height").not.toContain("h-[calc(100dvh-102px)]");
  });

  it("keeps the fixed frame of the other settings pages", () => {
    expect(frame("/sy-en/settings/orders").className, "the orders page lost its frame").toContain("overflow-hidden");
  });
});
