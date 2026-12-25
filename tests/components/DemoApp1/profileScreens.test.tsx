import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionValue } from "framer-motion";

// The profile screens on real data (Stage 4 of UI-MIGRATION-PLAN.md). Each
// screen is drawn inside the nav context the screen mount gives, with the
// services stubbed: these cases check what the screens send and show, not
// the backends.

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/sy-en/settings",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => router,
  useParams: () => ({ lang: "sy-en" }),
}));

const auth = vi.hoisted(() => ({
  UpdateName: vi.fn(async (..._a: unknown[]) => {}),
  UpdateProfile: vi.fn(async (..._a: unknown[]) => ({ success: true })),
  UpdateProfileImage: vi.fn(async (..._a: unknown[]) => ({ sub_path: "customers/profile/new.jpg" })),
  SendEmailOtp: vi.fn(async (email: string) => ({
    ok: true,
    email,
    expiresAt: null,
    resendAfterSeconds: 120,
  })),
  VerifyEmailOtp: vi.fn(async (..._a: unknown[]): Promise<any> => ({
    ok: true,
    user: { id: 1012, email: "new@example.com", is_email_verified: 1 },
  })),
}));
vi.mock("services/auth", () => ({ default: auth }));
// jsdom has no canvas: with no cut photo, the screen sends the picked file.
// The stand-in says "ready" at once, as the real cropper does for a picture it cannot read.
vi.mock("components/DemoApp1/screens/PhotoCrop", async () => {
  const { useEffect } = await import("react");
  function PhotoCropStandIn({ onReady }: { onReady?: () => void }) {
    useEffect(() => onReady?.(), []);
    return null;
  }
  return { default: PhotoCropStandIn };
});

const order = vi.hoisted(() => ({
  GetAddressList: vi.fn(async () => {}),
  GetProvinces: vi.fn(async () => {}),
  DeleteAddressList: vi.fn(async (..._a: unknown[]) => {}),
  AddAddressList: vi.fn(async ({ callback }: any) => callback(7)),
  UpdateAddressList: vi.fn(async ({ callback }: any) => callback()),
}));
vi.mock("services/order", () => ({ default: order }));

const ordersCount = vi.hoisted(() => ({ value: 4 as number | null }));
vi.mock("services/orders", () => ({ fetchOrdersCount: async () => ordersCount.value }));

const trackOrder = vi.hoisted(() => vi.fn());
vi.mock("utils/orderFunnel", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  trackOrder: (...a: unknown[]) => trackOrder(...a),
}));

vi.mock("utils/fetchData", () => ({ fetchData: vi.fn(async () => ({ success: false })) }));
vi.mock("components/settings/BecomeSellerModal", () => ({
  default: () => <div data-testid="become-seller-form" />,
}));
vi.mock("components/Cart/MapElement", () => ({ MapElement: () => <div data-testid="live-map" /> }));
vi.mock("components/settings/GoToSellerDashBoard", () => ({
  default: () => <div data-testid="seller-card" />,
}));

import { useAppStore } from "store";
import { NavCtx, type DemoNav } from "components/DemoApp1/screenNav";
import ProfileScreen from "components/DemoApp1/screens/ProfileScreen";
import PersonalInfoScreen from "components/DemoApp1/screens/PersonalInfoScreen";
import BodyScreen, { bodyError } from "components/DemoApp1/screens/BodyScreen";
import AddressListScreen from "components/DemoApp1/screens/AddressListScreen";
import AddressFormScreen from "components/DemoApp1/screens/AddressFormScreen";
import SettingsScreen from "components/DemoApp1/screens/SettingsScreen";
import PhotoScreen from "components/DemoApp1/screens/PhotoScreen";
import { ORDER_EVENTS } from "utils/orderFunnel";
import { fetchData } from "utils/fetchData";
import { toProfileAddress } from "components/DemoApp1/useProfileData";

if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

const SHOPPER = {
  id: 1012,
  name: "Sara Ali",
  phone: "963912345678",
  email: "sara@example.com",
  gender: 2,
  tall: 165,
  weight: 60,
  image: null,
};

/** A saved address in the shape checkout reads (AddressListContainer). */
const HOME = {
  id: 31,
  address: "Home",
  address_detail: "Building 4, flat 2",
  country: "Syria",
  country_iso: "sy",
  region_details: { province: "Damascus", city: "Mazzeh", town: "West", street: "Main" },
  contact_info: { contact_person_name: "Sara Ali", phone: "963912345678" },
  location: { latitude: 33.5, longitude: 36.2 },
  is_default: 1,
};

let nav: DemoNav;

/** Draws a screen the way the mount does: inside the nav context. */
const draw = (ui: React.ReactElement, locale = "sy-en") => {
  nav = {
    shown: null,
    navigate: vi.fn(),
    back: vi.fn(),
    locale,
    t: (key) => key,
    barShrink: motionValue(1),
  };
  return render(<NavCtx.Provider value={nav}>{ui}</NavCtx.Provider>);
};

beforeEach(() => {
  vi.clearAllMocks();
  ordersCount.value = 4;
  useAppStore.setState({
    userProfile: { ...SHOPPER },
    addressLists: [{ ...HOME }],
    provinces: [],
    center: null,
    shouldAuthinticated: null,
  } as any);
  useAppStore.getState().initAddressForm();
});

afterEach(() => {
  useAppStore.setState({ userProfile: null, addressLists: [] } as any);
});

describe("the profile tab on real data", () => {
  it("shows the shopper's id, name, phone and default address", async () => {
    draw(<ProfileScreen />);
    const card = document.querySelector('[data-pw="demo-profile-card"]')!;
    expect(card.textContent, "the client card should show the market user id").toContain("1012");
    expect(card.textContent, "the client card should show the shopper's name").toContain("Sara Ali");
    expect(card.textContent, "the client card should show the phone in its international form").toContain("+963");
    expect(card.textContent, "the client card should name the default address (is_default: 1)").toContain("Home");
  });

  it("shows the real orders count and the wallet's mock USD balance (A-17)", async () => {
    draw(<ProfileScreen />);
    await waitFor(() =>
      expect(
        document.querySelector('[data-pw="demo-profile-orders"]')?.textContent,
        "the Orders card should show the count from /customer/order/list",
      ).toContain("4 action"),
    );
    expect(
      document.querySelector('[data-pw="demo-profile-wallet"]')?.textContent,
      "the wallet card should show the USD balance of demoWallet.ts (S4-5)",
    ).toContain("1000 USD");
  });

  it("the Orders row opens the new orders screen", () => {
    draw(<ProfileScreen />);
    fireEvent.click(document.querySelector('[data-pw="demo-profile-orders"]')!);
    expect(nav.navigate, "the Orders card should open the orders list inside the screen mount (Stage 7e part 3)").toHaveBeenCalledWith("settings/orders");
    expect(router.push, "the Orders card should no longer load the old orders page").not.toHaveBeenCalledWith("/sy-en/settings/orders");
  });

  it("shows no orders count before the count is known, not a false 0", () => {
    ordersCount.value = null;
    draw(<ProfileScreen />);
    expect(
      document.querySelector('[data-pw="demo-profile-orders"]')?.textContent,
      "the Orders card should not say '0 action' when the count is not known",
    ).not.toContain("0 action");
  });

  it("shows the verify card again when the chat account is missing", () => {
    useAppStore.setState({ userChat: null, userStories: { id: 7 }, storiesRefreshing: false } as any);
    draw(<ProfileScreen />);
    expect(
      screen.queryByText("Unverified account"),
      "a shopper with no chat account has no way to verify again, because the card is hidden",
    ).not.toBeNull();
  });

  it("hides 'Unverified account' from a shopper whose phone is on record (S4-6)", () => {
    useAppStore.setState({ userChat: { id: 5 }, userStories: { id: 7 } } as any);
    draw(<ProfileScreen />);
    expect(screen.queryByText("Unverified account"), "a verified shopper should not see the unverified card").toBeNull();
    expect(screen.queryByText("Setup your size profile"), "the size card should still show").not.toBeNull();
    expect(screen.queryByText("Get trydos Business"), "the business card should still show").not.toBeNull();
  });

  it("opens become-a-seller from 'Get trydos Business' (D-25)", () => {
    draw(<ProfileScreen />);
    fireEvent.click(screen.getByText("Start Your Business now"));
    expect(screen.queryByTestId("become-seller-form"), "the old become-a-seller form should open").not.toBeNull();
  });

  it("opens the Settings screen, the old pages and 'Soon available' from its menu (D-23)", () => {
    draw(<ProfileScreen />);
    const row = (i: number) => document.querySelector<HTMLElement>(`[data-pw="demo-menu-${i}"]`)!;
    fireEvent.click(row(0));
    expect(nav.navigate, "Settings should open the new Settings screen (S4-2)").toHaveBeenCalledWith("settings/preferences");
    fireEvent.click(row(1));
    expect(router.push, "Terms should open the old terms page").toHaveBeenCalledWith("/sy-en/terms-of-service");
    fireEvent.click(row(2));
    expect(router.push, "Legal should open the old privacy page").toHaveBeenCalledWith("/sy-en/privacy-policy");
    fireEvent.click(row(3));
    expect(router.push, "About should open the old about page").toHaveBeenCalledWith("/sy-en/about");
    fireEvent.click(row(5));
    expect(router.push, "the language row should open the old language page").toHaveBeenCalledWith("/sy-en/settings/languages");
    fireEvent.click(row(6));
    expect(screen.queryByText("Soon available"), "Login history has no backend yet, so it should say Soon available (A-8)").not.toBeNull();
  });
});

describe("personal info on real data", () => {
  const edit = () => fireEvent.click(screen.getByText("Edit"));
  const type = (testId: string, value: string) =>
    fireEvent.change(document.querySelector(`[data-pw="${testId}"]`)!, { target: { value } });

  it("starts from the profile and sends only the changed name", async () => {
    draw(<PersonalInfoScreen />);
    expect(
      (document.querySelector('[data-pw="demo-personal-name"]') as HTMLInputElement).value,
      "the name field should start from the profile",
    ).toBe("Sara Ali");
    edit();
    type("demo-personal-name", "Sara A.");
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-personal-save"]')!));
    expect(auth.UpdateProfile, "only the changed name should be sent").toHaveBeenCalledWith(
      { name: "Sara A." },
      expect.objectContaining({ id: 1012 }),
    );
  });

  it("sends the gender as the backend's number", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    fireEvent.click(document.querySelector('[data-pw="demo-gender-man"]')!);
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-personal-save"]')!));
    expect(auth.UpdateProfile, "Man should be sent as gender 1").toHaveBeenCalledWith(
      { gender: 1 },
      expect.anything(),
    );
  });

  it("asks a shopper with no gender to pick one, as the old form did", async () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, gender: null } } as any);
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-personal-save"]')!));
    expect(
      document.querySelector('[data-pw="demo-personal-gender-error"]')?.textContent,
      "the shopper has no gender and tapped save: the gender line must ask for one",
    ).toBe("Please select your gender");
    expect(auth.UpdateProfile, "a profile with no gender was sent to the core backend").not.toHaveBeenCalled();

    fireEvent.click(document.querySelector('[data-pw="demo-gender-women"]')!);
    expect(
      document.querySelector('[data-pw="demo-personal-gender-error"]')?.textContent ?? "",
      "a gender was picked, so the gender line must be empty again",
    ).toBe("");
  });

  /** The core backend's answer to a new e-mail with no code yet (PR #699). */
  const wantsCode = async () => {
    const { EmailVerificationRequiredError } = await import("services/customerEmail");
    auth.UpdateProfile.mockRejectedValueOnce(new EmailVerificationRequiredError());
  };
  const typeCode = async (code: string) => {
    // The boxes wait while the code request is out.
    const input = await waitFor(() => {
      const el = document.querySelector(
        '[data-pw="demo-email-code-boxes"] [data-pw="input-otp-field"]',
      ) as HTMLInputElement | null;
      if (!el || el.disabled) throw new Error("the code boxes are not ready");
      return el;
    });
    await act(async () => fireEvent.change(input, { target: { value: code } }));
  };

  const save = async () => {
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-personal-save"]')!));
  };
  const sheetOpen = () => screen.queryByText("verification Email !") !== null;

  // b48a3e999 on development, ported (Stage 7e, Step 3): the screen asks for
  // the code itself, before any save. Backend PR #699 (the 400 that asks for
  // the code) is not live, so without this a new e-mail was saved unproved.
  it("a new e-mail opens the code sheet before any save, and the save never carries it", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-email", " New@Example.com");
    await save();
    expect(sheetOpen(), "a new e-mail should open the code sheet at once").toBe(true);
    expect(auth.UpdateProfile, "no profile save may go out before the new e-mail is proved").not.toHaveBeenCalled();
    await waitFor(() =>
      expect(auth.SendEmailOtp, "the code sheet should ask the core backend for a code for the new e-mail").toHaveBeenCalledWith(
        "new@example.com",
      ),
    );
  });

  it("after a right code, only the other changed fields are saved", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    type("demo-personal-email", "new@example.com");
    await save();
    await typeCode("048213");
    expect(auth.VerifyEmailOtp, "the code should be checked for the new e-mail, as a string").toHaveBeenCalledWith(
      "new@example.com",
      "048213",
    );
    await waitFor(() =>
      expect(auth.UpdateProfile, "after a right code the waiting save should go out once").toHaveBeenCalledTimes(1),
    );
    expect(auth.UpdateProfile.mock.calls[0][0], "the save should carry the name and leave the proved e-mail out").toEqual({
      name: "Sara A.",
    });
  });

  it("after a right code, nothing more is sent when only the e-mail changed", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-email", "new@example.com");
    await save();
    await typeCode("048213");
    // jsdom never finishes the sheet's exit animation, so the edit's end is the sign.
    await waitFor(() => expect(screen.queryByText("Edit"), "a right code should end the edit").not.toBeNull());
    expect(auth.UpdateProfile, "verify-otp already saved the e-mail; no profile save is needed").not.toHaveBeenCalled();
  });

  it("a later save asks no second code for the e-mail a right code proved", async () => {
    // The first save after the code is refused for another field.
    auth.UpdateProfile.mockRejectedValueOnce(new Error("name refused"));
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    type("demo-personal-email", "new@example.com");
    await save();
    await typeCode("048213");
    await waitFor(() => expect(auth.UpdateProfile, "the waiting save should go out after the code").toHaveBeenCalledTimes(1));
    auth.SendEmailOtp.mockClear();
    type("demo-personal-name", "Sara B.");
    await save();
    expect(auth.SendEmailOtp, "a proved e-mail must not ask for a second code").not.toHaveBeenCalled();
    expect(auth.UpdateProfile, "the second save should go out").toHaveBeenCalledTimes(2);
    expect(auth.UpdateProfile.mock.calls[1][0], "the second save must not carry the proved e-mail").toEqual({ name: "Sara B." });
  });

  it("the same e-mail in other capitals opens no sheet and asks no code", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    type("demo-personal-email", "SARA@Example.com");
    await save();
    expect(sheetOpen(), "the saved e-mail in other capitals is not a new e-mail").toBe(false);
    expect(auth.SendEmailOtp, "the saved e-mail in other capitals must not ask for a code").not.toHaveBeenCalled();
    expect(auth.UpdateProfile, "the other change should be saved at once").toHaveBeenCalledTimes(1);
  });

  it("a cleared e-mail opens no sheet and asks no code", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    type("demo-personal-email", "");
    await save();
    expect(sheetOpen(), "a cleared e-mail is not a new e-mail").toBe(false);
    expect(auth.SendEmailOtp, "a cleared e-mail must not ask for a code").not.toHaveBeenCalled();
    expect(auth.UpdateProfile.mock.calls[0]?.[0], "the name should be saved, and the e-mail removed").toEqual({ name: "Sara A.", email: "" });
  });

  it("the core backend's 'verify the new email' answer still opens the sheet", async () => {
    // A save the screen sent with no new e-mail, refused for the code anyway
    // (the second net, backend PR #699).
    await wantsCode();
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-name", "Sara A.");
    await save();
    expect(auth.UpdateProfile, "the name save should go out").toHaveBeenCalledTimes(1);
    expect(sheetOpen(), "the 'verify the new email' answer should open the code sheet").toBe(true);
  });

  it("closing the sheet without a right code saves nothing and keeps what was typed", async () => {
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-email", "new@example.com");
    await save();
    expect(sheetOpen(), "a new e-mail should open the code sheet").toBe(true);
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-sheet-backdrop"]')!));
    await waitFor(() => expect(sheetOpen(), "a tap on the dimmed page should close the code sheet").toBe(false));
    expect(auth.UpdateProfile, "closing the sheet must save nothing").not.toHaveBeenCalled();
    expect(
      (document.querySelector('[data-pw="demo-personal-email"]') as HTMLInputElement).value,
      "closing the sheet must keep the typed e-mail",
    ).toBe("new@example.com");
  });

  it("shows a wrong code with the tries left, and saves nothing", async () => {
    auth.VerifyEmailOtp.mockResolvedValueOnce({ ok: false, problem: "wrong-code", attemptsLeft: 4 });
    draw(<PersonalInfoScreen />);
    edit();
    type("demo-personal-email", "new@example.com");
    await save();
    await typeCode("111111");
    await waitFor(() =>
      expect(
        document.querySelector('[data-pw="demo-email-code-boxes"]')?.textContent,
        "a wrong code should say so, with the tries left",
      ).toContain("Wrong Code. Tries left: 4"),
    );
    expect(auth.UpdateProfile, "a wrong code must not save anything").not.toHaveBeenCalled();
  });
});

describe("body measurements on real data", () => {
  it("keeps the old size form's limits (D-28)", () => {
    expect(bodyError("", "70"), "an empty height should be refused").toBe("Height is required");
    expect(bodyError("100", "70"), "a height under 110 cm should be refused").toBe("Height must be between 110 and 250 cm");
    expect(bodyError("170", "200"), "a weight over 180 kg should be refused").toBe("Weight must be between 40 and 180 kg");
    expect(bodyError("170", "70"), "a height and weight inside the limits should pass").toBeNull();
    expect(bodyError("170", "70", "42.5"), "a half foot size should pass").toBeNull();
    expect(bodyError("170", "70", ""), "the foot size is optional").toBeNull();
    expect(bodyError("170", "70", "20"), "EU 20 is the smallest foot size allowed").toBeNull();
    expect(bodyError("170", "70", "55"), "EU 55 is the largest foot size allowed").toBeNull();
    expect(bodyError("170", "70", "19.5"), "a foot size under 20 should be refused").toBe("Foot size must be between 20 and 55");
    expect(bodyError("170", "70", "55.5"), "a foot size over 55 should be refused").toBe("Foot size must be between 20 and 55");
    expect(bodyError("170", "70", "."), "a lone dot is not a foot size").toBe("Foot size must be between 20 and 55");
  });

  const foot = () => document.querySelector<HTMLInputElement>('[data-pw="demo-body-foot"]')!;
  const type = (testId: string, value: string) =>
    fireEvent.change(document.querySelector(`[data-pw="${testId}"]`)!, { target: { value } });
  const save = () => document.querySelector('[data-pw="demo-body-save"]');

  it("sends the height and the weight, and no foot size when the foot size did not change", async () => {
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    type("demo-body-height", "170");
    await act(async () => fireEvent.click(save()!));
    expect(auth.UpdateProfile, "an untouched foot size must not be sent, so a customer with null keeps null").toHaveBeenCalledWith(
      { tall: 170, weight: 60 },
      expect.anything(),
    );
  });

  it("starts the foot size from the profile's foot_size", () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, foot_size: 38 } } as any);
    draw(<BodyScreen />);
    expect(foot().value, "the foot size field should show foot_size from /customer/info").toBe("38");
  });

  it("shows an empty foot size for a customer whose foot_size is null", () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, foot_size: null } } as any);
    draw(<BodyScreen />);
    expect(foot().value, "a null foot_size should be an empty field, not the word null").toBe("");
  });

  it("offers Add & save when only the foot size changed, and sends foot_size", async () => {
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    expect(save(), "no change yet, so there is nothing to save").toBeNull();
    type("demo-body-foot", "42.5");
    expect(save(), "a change to the foot size alone should offer Add & save").not.toBeNull();
    await act(async () => fireEvent.click(save()!));
    expect(auth.UpdateProfile, "the core backend should get foot_size as a number").toHaveBeenCalledWith(
      { tall: 165, weight: 60, foot_size: 42.5 },
      expect.anything(),
    );
  });

  it("sends a cleared foot size as null, since the column is nullable", async () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, foot_size: 38 } } as any);
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    type("demo-body-foot", "");
    await act(async () => fireEvent.click(save()!));
    expect(auth.UpdateProfile, "clearing the field should send foot_size: null").toHaveBeenCalledWith(
      { tall: 165, weight: 60, foot_size: null },
      expect.anything(),
    );
  });

  it("refuses a foot size outside 20 to 55 and sends nothing", async () => {
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    type("demo-body-foot", "99");
    await act(async () => fireEvent.click(save()!));
    expect(screen.queryByText("Foot size must be between 20 and 55"), "the refusal should be said in a toast").not.toBeNull();
    expect(auth.UpdateProfile, "a foot size outside 20 to 55 must not be sent").not.toHaveBeenCalled();
  });

  it("puts the foot size back on Cancel", () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, foot_size: 38 } } as any);
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    type("demo-body-foot", "40");
    fireEvent.click(screen.getByText("Cancel"));
    expect(foot().value, "Cancel should put back the saved foot size").toBe("38");
  });

  it("says why a value is refused and sends nothing", async () => {
    draw(<BodyScreen />);
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(document.querySelector('[data-pw="demo-body-height"]')!, { target: { value: "90" } });
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-body-save"]')!));
    expect(screen.queryByText("Height must be between 110 and 250 cm"), "the refusal should be said in a toast").not.toBeNull();
    expect(auth.UpdateProfile, "a refused height must not be sent").not.toHaveBeenCalled();
  });
});

describe("an address row, as the profile screens read it", () => {
  it("reads the place from region_details, street first, as the design writes it", () => {
    const address = toProfileAddress(HOME);
    expect(address.area, "the area should run street, town, city, province").toEqual(["Main", "West", "Mazzeh", "Damascus"]);
    expect(address.countryIso, "the country code should be kept to name the country in the page's language").toBe("sy");
    expect(address.isDefault, "is_default: 1 should mark the default address (D-29)").toBe(true);
  });

  it("builds the nested parts from a flat row, so the edit form gets what checkout's form gets", () => {
    const address = toProfileAddress({
      id: 9,
      address: "Flat",
      province: "Homs",
      city: "Not Entered",
      street: "null",
      contact_person_name: "Ali",
      phone: "963900000002",
      is_default: 0,
    });
    expect(address.area, "unset parts ('Not Entered', 'null') should be left out").toEqual(["Homs"]);
    expect(address.raw.region_details.province, "the edit form needs region_details").toBe("Homs");
    expect(address.raw.contact_info.contact_person_name, "the edit form needs contact_info").toBe("Ali");
    expect(address.raw.location, "the edit form needs a location, even an empty one").toEqual({ latitude: null, longitude: null });
  });
});

describe("the address list on real data", () => {
  it("shows 'empty' only after the list has answered, not while it loads", async () => {
    useAppStore.setState({ addressLists: [] } as any);
    let answer: () => void = () => {};
    order.GetAddressList.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)));
    draw(<AddressListScreen />);
    expect(
      screen.queryByText("Your address list is empty"),
      "the empty state must not show while the address list is still loading",
    ).toBeNull();
    await act(async () => answer());
    expect(
      screen.queryByText("Your address list is empty"),
      "the empty state should show once the list answered with no address",
    ).not.toBeNull();
  });

  it("deletes an address the way checkout does", async () => {
    draw(<AddressListScreen />);
    fireEvent.click(document.querySelector('[data-pw="demo-address-delete-0"]')!);
    fireEvent.click(await screen.findByText("Sure, Delete"));
    expect(trackOrder, "address_deleted should fire with the address id").toHaveBeenCalledWith(
      ORDER_EVENTS.ADDRESS_DELETED,
      { address_id: 31 },
    );
    expect(order.DeleteAddressList, "the core backend should be asked to delete address 31").toHaveBeenCalledWith({ address: 31 });
    expect(
      useAppStore.getState().addressLists.some((a: any) => a.id === 31),
      "the address should leave the store's list",
    ).toBe(false);
  });

  it("opens the form on the address to edit it", () => {
    draw(<AddressListScreen />);
    fireEvent.click(screen.getByLabelText("Edit"));
    expect(useAppStore.getState().addressDetails.id, "the form should hold the address to edit").toBe(31);
    expect(nav.navigate, "Edit should open the address form").toHaveBeenCalledWith("settings/profile/address/new");
  });
});

describe("the address form on real data", () => {
  const fill = () => {
    useAppStore.getState().setAddressDetails({
      region_details: { province: "Damascus", city: "Mazzeh", town: "West", street: "Main" },
      address_detail: "Building 4",
      address: "Office",
    });
  };

  it("lists only the page's country (S4-7)", () => {
    draw(<AddressFormScreen />);
    fireEvent.click(document.querySelector('[data-pw="demo-address-country"]')!);
    expect(document.querySelector('[data-pw="demo-country-sy"]'), "the page's country (sy) should be listed").not.toBeNull();
    expect(document.querySelector('[data-pw="demo-country-tr"]'), "no other country should be listed").toBeNull();
  });

  // OQ-5 of Stage 7e: the design's row flag for its four countries, else the standard flag.
  it("the page's country row shows the design's Syria flag", () => {
    draw(<AddressFormScreen />);
    fireEvent.click(document.querySelector('[data-pw="demo-address-country"]')!);
    const flag = document.querySelector('[data-pw="demo-country-sy"] img') as HTMLImageElement | null;
    expect(flag?.getAttribute("src"), "Syria's row should show the design's Syria row flag (flagSyRow)").toContain("flagSyRow.svg");
  });

  it("a country with no design flag shows its standard flag", () => {
    draw(<AddressFormScreen />, "jo-en");
    fireEvent.click(document.querySelector('[data-pw="demo-address-country"]')!);
    const flag = document.querySelector('[data-pw="demo-country-jo"] img') as HTMLImageElement | null;
    expect(flag?.getAttribute("src"), "Jordan has no design flag, so its row should show the standard flag").toBe("/icons/flag/jo.svg");
  });

  it("saves a new address with the shopper's name and phone as the contact (D-29)", async () => {
    draw(<AddressFormScreen />);
    act(() => fill());
    await act(async () => fireEvent.click(document.querySelector('[data-pw="demo-address-save"]')!));
    expect(order.AddAddressList, "the new address should be sent with the profile's contact").toHaveBeenCalledWith(
      expect.objectContaining({
        address: expect.objectContaining({
          address: "Office",
          address_detail: "Building 4",
          contact_info: expect.objectContaining({ contact_person_name: "Sara Ali", phone: "963912345678" }),
        }),
      }),
    );
    expect(nav.back, "the form should go back to the list once the address is added").toHaveBeenCalled();
  });

  it("waits for a recipient name when the profile has none, then sends the typed one", async () => {
    useAppStore.setState({ userProfile: { ...SHOPPER, name: "" } } as any);
    draw(<AddressFormScreen />);
    act(() => fill());
    const save = () => act(async () => fireEvent.click(document.querySelector('[data-pw="demo-address-save"]')!));
    await save();
    expect(order.AddAddressList, "an address with no contact name must not be sent").not.toHaveBeenCalled();
    const recipient = document.querySelector<HTMLInputElement>('[data-pw="demo-address-recipient"]');
    expect(recipient, "the form has no field for the recipient's name").not.toBeNull();
    await act(async () => fireEvent.change(recipient!, { target: { value: "Sara Aziz" } }));
    await save();
    expect(
      vi.mocked(order.AddAddressList).mock.calls[0]?.[0]?.address?.contact_info?.contact_person_name,
      "the address was not sent with the typed recipient name",
    ).toBe("Sara Aziz");
  });
});

describe("the place sheet (XD Home Page – 97): one level after another", () => {
  const STREET = {
    province: "Baghdad",
    city: "Baghdad City",
    town: "Karrada",
    street: "Abu Nuwas Street",
    coordinates: [{ lat: 33.309, lon: 44.417 }],
  };
  /** Our server's answers, by the names picked so far. */
  const STEPS: Record<string, any> = {
    "": { names: ["Baghdad", "Basra"], place: null },
    Baghdad: { names: ["Baghdad City"], place: null },
    "Baghdad/Baghdad City": { names: ["Adhamiyah", "Karrada"], place: null },
    "Baghdad/Baghdad City/Karrada": { names: ["Abu Nuwas Street"], place: null },
    "Baghdad/Baghdad City/Karrada/Abu Nuwas Street": { names: [], place: STREET },
    Basra: { names: [], place: { province: "Basra", coordinates: [] } },
  };
  /** The step our server fails on. */
  let broken: string | null = null;

  beforeEach(() => {
    broken = null;
    vi.mocked(fetchData).mockImplementation(async ({ url, body }: any) => {
      if (url === "/api/addresses/search")
        return { success: true, results: JSON.parse(body).query === "nuwas" ? [STREET] : [] };
      if (!url.startsWith("/api/addresses/places")) return { success: false };
      const path = new URL(url, "https://trydos.test").searchParams.getAll("in").join("/");
      return path === broken ? { success: false, message: "down" } : { success: true, ...STEPS[path] };
    });
  });
  afterEach(() => vi.mocked(fetchData).mockImplementation(async () => ({ success: false }) as any));

  const openSheet = () => {
    draw(<AddressFormScreen />, "iq-en");
    fireEvent.click(document.querySelector('[data-pw="demo-address-place"]')!);
  };
  const names = (level: number) =>
    [...document.querySelectorAll(`[data-kind="level"][data-level="${level}"]`)].map((row) => row.textContent);
  /** Waits for a level's list, then taps one of its names. */
  const tap = async (level: number, name: string) => {
    await waitFor(() => expect(names(level), `level ${level + 1} does not offer "${name}"`).toContain(name));
    const rows = [...document.querySelectorAll(`[data-kind="level"][data-level="${level}"]`)];
    fireEvent.click(rows.find((row) => row.textContent === name)!);
  };
  const region = () => useAppStore.getState().addressDetails.region_details;

  it("walks province, district, town, street, then fills the address", async () => {
    openSheet();
    await tap(0, "Baghdad");
    await tap(1, "Baghdad City");
    await tap(2, "Karrada");
    await tap(3, "Abu Nuwas Street");
    await waitFor(() =>
      expect(region(), "the picked place did not reach the address").toMatchObject({
        province: "Baghdad",
        city: "Baghdad City",
        town: "Karrada",
        street: "Abu Nuwas Street",
      }),
    );
    expect(useAppStore.getState().center, "the map did not move to the picked place").toEqual({ lat: 33.309, lng: 44.417 });
  });

  it("finishes early at a place with nothing below it", async () => {
    openSheet();
    await tap(0, "Basra");
    await waitFor(() => expect(region().province, "Basra has no districts, so it must be the place").toBe("Basra"));
  });

  it("goes back to a level when its picked name is tapped", async () => {
    openSheet();
    await tap(0, "Baghdad");
    await tap(1, "Baghdad City");
    await waitFor(() => expect(names(2), "the towns did not come").toContain("Karrada"));
    fireEvent.click(document.querySelector('[data-pw="demo-place-back-0"]')!);
    await waitFor(() => expect(names(0), "the provinces did not come back").toEqual(["Baghdad", "Basra"]));
  });

  it("stays on the level when the next one cannot be read, so the shopper can tap again", async () => {
    broken = "Baghdad";
    openSheet();
    await tap(0, "Baghdad");
    await waitFor(() => expect(names(0), "the provinces must come back after a failed read").toEqual(["Baghdad", "Basra"]));
    broken = null;
    await tap(0, "Baghdad");
    await waitFor(() => expect(names(1), "the second try did not open the districts").toEqual(["Baghdad City"]));
  });

  it("finds a full address from typed text, at any step", async () => {
    openSheet();
    await tap(0, "Baghdad");
    fireEvent.change(document.querySelector('[data-pw="demo-place-search"]')!, { target: { value: "nuwas" } });
    const row = await waitFor(() => {
      const found = document.querySelector('[data-kind="place"]');
      expect(found, "the typed text found no address").not.toBeNull();
      return found!;
    });
    fireEvent.click(row);
    expect(region().street, "the found address was not picked").toBe("Abu Nuwas Street");
  });

  it("says so when the typed text finds nothing", async () => {
    openSheet();
    fireEvent.change(document.querySelector('[data-pw="demo-place-search"]')!, { target: { value: "zzzz" } });
    await waitFor(() => expect(screen.queryByText("No Results Found"), "an empty list must explain itself").not.toBeNull());
  });
});

describe("the photo screen on real data", () => {
  const pickFile = async () => {
    // jsdom has no object URLs (memory: unit suite jsdom gaps).
    URL.createObjectURL = vi.fn(() => "blob:photo");
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["x"], "me.jpg", { type: "image/jpeg" });
    await act(async () => fireEvent.change(input, { target: { files: [file] } }));
    return file;
  };

  const tapSave = async () => {
    const save = await waitFor(() => {
      const button = document.querySelector('[data-pw="demo-photo-save"]');
      expect(button, "the picked photo should offer Add & save").not.toBeNull();
      // The button stays off until the cropper has the photo: a tap before that would send it with no cut.
      expect(
        button!.getAttribute("aria-disabled"),
        "Add & save should turn on once the photo can be cut",
      ).toBeNull();
      return button!;
    });
    await act(async () => fireEvent.click(save));
  };

  it("uploads the photo at Add & save, then saves its path on the profile", async () => {
    draw(<PhotoScreen />);
    const file = await pickFile();
    expect(auth.UpdateProfileImage, "nothing should be sent while the shopper still moves the photo").not.toHaveBeenCalled();
    await tapSave();
    expect(auth.UpdateProfileImage, "the photo should go to the media server").toHaveBeenCalledWith(file);
    expect(auth.UpdateProfile, "the uploaded path should be saved on the profile").toHaveBeenCalledWith(
      { image: "customers/profile/new.jpg" },
      expect.anything(),
    );
  });

  it("says a refused upload failed and saves nothing", async () => {
    auth.UpdateProfileImage.mockResolvedValueOnce(null as any);
    draw(<PhotoScreen />);
    await pickFile();
    await tapSave();
    await waitFor(() =>
      expect(screen.queryByText("File upload failed."), "a refused upload should be said").not.toBeNull(),
    );
    expect(document.querySelector('[data-pw="demo-photo-save"]'), "the photo should stay, to be sent again").not.toBeNull();
    expect(auth.UpdateProfile, "nothing should be saved after a refused upload").not.toHaveBeenCalled();
  });
});

describe("the Settings screen (S4-2)", () => {
  it("opens the old pages from its rows", () => {
    draw(<SettingsScreen />);
    const tap = (id: string) => fireEvent.click(document.querySelector(`[data-pw="app-settings-${id}"]`)!);
    tap("notification-settings");
    expect(router.push, "the notification topics should open the old page").toHaveBeenCalledWith("/sy-en/settings/prefferences");
    tap("checklist");
    expect(router.push, "My Checklist should open the old page").toHaveBeenCalledWith("/sy-en/settings/checklist");
    tap("country");
    expect(router.push, "the country row should open the old page").toHaveBeenCalledWith("/sy-en/settings/countries");
    tap("language");
    expect(router.push, "the language row should open the old page").toHaveBeenCalledWith("/sy-en/settings/languages");
    expect(screen.queryByTestId("seller-card"), "the old seller card should sit under the rows").not.toBeNull();
  });
});
