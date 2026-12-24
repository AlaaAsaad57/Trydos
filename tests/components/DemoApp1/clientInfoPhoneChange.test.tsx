import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionValue } from "framer-motion";

// The phone change of the client Information screen (item 8.7 of
// UI-MIGRATION-MISSING-FEATURES.md). The screen is drawn inside the nav
// context the screen mount gives. Stood in: `services/auth` (the stories, chat
// and core backends), and the code screens (ChangePhoneFlow), which have
// their own cases in tests/components/Login/Enhanced/VerifyPhoneFlow.test.tsx.

vi.mock("next/navigation", () => ({
  usePathname: () => "/sy-en/settings/profile/client-info",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ lang: "sy-en" }),
}));

const auth = vi.hoisted(() => ({
  UpdateProfile: vi.fn(async (..._a: unknown[]): Promise<any> => ({ success: true })),
}));
vi.mock("services/auth", () => ({ default: auth }));

vi.mock("services/order", () => ({
  default: { GetAddressList: vi.fn(async () => {}), GetProvinces: vi.fn(async () => {}) },
}));
vi.mock("services/orders", () => ({ fetchOrdersCount: async () => 0 }));

vi.mock("utils/functions", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  LogError: vi.fn(),
}));

/** The number and the token the stand-in "proves" with a right code. */
const NEW_PHONE = "963944000111";
const ID_TOKEN = "id-token-from-the-code-check";

// The code screens: what the screen gives them, and two buttons for what they
// can answer (a right code, or a close).
vi.mock("components/DemoApp1/screens/ChangePhoneFlow", () => ({
  default: ({
    currentPhone,
    onVerified,
    onClose,
  }: {
    currentPhone: string;
    onVerified: (idToken: string, phone: string) => void;
    onClose: () => void;
  }) => (
    <div data-testid="change-phone-flow" data-current={currentPhone}>
      <button type="button" data-testid="flow-right-code" onClick={() => onVerified(ID_TOKEN, NEW_PHONE)} />
      <button type="button" data-testid="flow-close" onClick={onClose} />
    </div>
  ),
}));

import { useAppStore } from "store";
import { NavCtx, type DemoNav } from "components/DemoApp1/screenNav";
import ClientInfoScreen from "components/DemoApp1/screens/ClientInfoScreen";
import { isSamePhone, phoneDigits, phoneForSave } from "components/DemoApp1/changePhone";

if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

const SHOPPER = { id: 1012, name: "Sara Ali", phone: "+963912345678", email: "sara@example.com" };

const draw = () => {
  const nav: DemoNav = {
    shown: null,
    navigate: vi.fn(),
    back: vi.fn(),
    locale: "sy-en",
    t: (key) => key,
    barShrink: motionValue(1),
  };
  return render(
    <NavCtx.Provider value={nav}>
      <ClientInfoScreen />
    </NavCtx.Provider>,
  );
};

const pw = (id: string) => document.querySelector<HTMLElement>(`[data-pw="${id}"]`);

/** Opens the phone change and waits for the code screens (a lazy part). */
const openChange = async () => {
  fireEvent.click(pw("demo-client-info-change-phone")!);
  return screen.findByTestId("change-phone-flow");
};

beforeEach(() => {
  vi.clearAllMocks();
  auth.UpdateProfile.mockResolvedValue({ success: true });
  useAppStore.setState({
    userProfile: { ...SHOPPER },
    addressLists: [],
    loginOpen: false,
    shouldAuthinticated: null,
  } as any);
});

afterEach(() => {
  useAppStore.setState({ userProfile: null, shouldAuthinticated: null } as any);
});

describe("the phone change on the client Information screen (item 8.7)", () => {
  it("opens the code screens with the number the account has now", async () => {
    draw();
    const flow = await openChange();
    expect(
      flow.getAttribute("data-current"),
      "the code screens must know the account's number, to refuse it as the new one",
    ).toBe("+963912345678");
  });

  it("no longer answers the change button with 'Soon available'", async () => {
    draw();
    await openChange();
    expect(
      pw("demo-toast"),
      "the change button really changes the number now, so it must not say Soon available",
    ).toBeNull();
  });

  it("saves the proved number with the code's id_token (stories, chat and core, through auth.UpdateProfile)", async () => {
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    expect(
      auth.UpdateProfile,
      "a right code must save the new number as '+digits' together with the id_token: the core backend refuses a phone with no token",
    ).toHaveBeenCalledWith(
      { phone: `+${NEW_PHONE}`, id_token: ID_TOKEN },
      expect.objectContaining({ id: 1012 }),
    );
  });

  it("closes the code screens after a right code", async () => {
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    expect(
      screen.queryByTestId("change-phone-flow"),
      "the code screens must leave once the code was right, so the shopper sees the page again",
    ).toBeNull();
  });

  it("says the change was saved", async () => {
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    await waitFor(() =>
      expect(
        pw("demo-toast")?.textContent ?? "",
        "a saved number must be confirmed to the shopper with the 'Changes were saved' toast",
      ).toMatch(/changes were saved/i),
    );
  });

  it("holds the change button while the save is out", async () => {
    let finish: (value: unknown) => void = () => {};
    auth.UpdateProfile.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    expect(
      (pw("demo-client-info-change-phone") as HTMLButtonElement).disabled,
      "a second tap while the save is out would start a second change of the same number",
    ).toBe(true);
    await act(async () => {
      finish({ success: true });
    });
    expect(
      (pw("demo-client-info-change-phone") as HTMLButtonElement).disabled,
      "the change button must work again once the save has answered",
    ).toBe(false);
  });

  it("puts the core backend's reason under the phone card when the save is refused", async () => {
    auth.UpdateProfile.mockRejectedValue(
      new Error(JSON.stringify({ phone: ["The phone has already been taken."] })),
    );
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    await waitFor(() =>
      expect(
        pw("demo-client-info-phone-error")?.textContent,
        "a number another account has must be explained with the backend's own sentence under the phone card",
      ).toBe("The phone has already been taken."),
    );
  });

  it("does not say the change was saved when the save is refused", async () => {
    auth.UpdateProfile.mockRejectedValue(
      new Error(JSON.stringify({ phone: ["The phone has already been taken."] })),
    );
    draw();
    await openChange();
    await act(async () => {
      fireEvent.click(screen.getByTestId("flow-right-code"));
    });
    await waitFor(() =>
      expect(pw("demo-client-info-phone-error"), "the refusal should be on screen first").not.toBeNull(),
    );
    expect(
      pw("demo-toast"),
      "a refused save must not be confirmed as saved",
    ).toBeNull();
  });

  it("saves nothing when the shopper closes the code screens", async () => {
    draw();
    await openChange();
    fireEvent.click(screen.getByTestId("flow-close"));
    expect(
      auth.UpdateProfile,
      "closing the code screens proves nothing, so no number may be saved",
    ).not.toHaveBeenCalled();
  });

  it("stands down when the phone re-verify opens over the page", async () => {
    draw();
    await openChange();
    act(() => {
      useAppStore.setState({ shouldAuthinticated: true } as any);
    });
    expect(
      screen.queryByTestId("change-phone-flow"),
      "the re-verify uses the same scaled canvas, which can be on the page only once, so the phone change must close",
    ).toBeNull();
  });

  it("still answers 'Delete my account Request' with 'Soon available'", () => {
    draw();
    fireEvent.click(pw("demo-client-info-delete")!);
    expect(
      pw("demo-toast")?.textContent,
      "the delete request has no service yet (backend C-4), so it should say Soon available",
    ).toBe("Soon available");
  });
});

describe("the phone change's number rules", () => {
  it("reads '+963 912 345 678' and '00963912345678' as the same digits", () => {
    expect(
      phoneDigits("+963 912 345 678"),
      "the profile's '+963 …' form must compare as digits only",
    ).toBe("963912345678");
    expect(
      phoneDigits("00963912345678"),
      "a number typed with the '00' prefix is the same number as with '+'",
    ).toBe("963912345678");
  });

  it("knows the account's own number in the code screens' digits-only form", () => {
    expect(
      isSamePhone("963912345678", "+963912345678"),
      "the typed digits are the account's number, so no code should be sent for it",
    ).toBe(true);
  });

  it("does not take another number for the account's own", () => {
    expect(
      isSamePhone("963944000111", "+963912345678"),
      "a different number is a real change and must go on to the code",
    ).toBe(false);
  });

  it("does not take an empty field for the account's own number", () => {
    expect(
      isSamePhone("", ""),
      "an empty field is not a number, so it is not 'the same number' as a profile with no phone",
    ).toBe(false);
  });

  it("sends the number with one '+' in front, as the old form did", () => {
    expect(
      phoneForSave("963944000111"),
      "the core backend takes the phone as '+digits'",
    ).toBe("+963944000111");
    expect(
      phoneForSave("+963944000111"),
      "a number that already has its '+' must not get a second one",
    ).toBe("+963944000111");
  });
});
