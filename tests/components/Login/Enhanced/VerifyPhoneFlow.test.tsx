// The fullscreen phone → method → code journey, driven the way a shopper drives
// it: typing into the number field, tapping a method, typing six digits.
//
// The hook underneath is proven separately (usePhoneVerifyFlow.test.tsx). What
// this file proves is the wiring the hook cannot see — that each screen is
// handed the state it needs, that a step change puts the right screen up, and
// that a number the account already owns cannot be swapped for another one.
//
// Real: the three screens, both input primitives, `utils/otpLocks`, the store,
// the translations. Stood in: `services/auth` (the network), `utils/gtag`,
// `LogError`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("services/auth", () => ({
  default: {
    SendOtp: vi.fn(),
  },
}));

vi.mock("utils/gtag", () => ({
  GAevent: vi.fn(),
  pageview: vi.fn(),
}));

vi.mock("utils/functions", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  LogError: vi.fn(),
}));

import AuthService from "services/auth";
import { lockNumber, recordSessionNumber } from "utils/otpLocks";
import VerifyPhoneFlow from "components/Login/Enhanced/VerifyPhoneFlow";

import { resetDevice, setDevice } from "../../../mocks/device";
import {
  renderWithProviders,
  screen,
  userEvent,
  waitFor,
  within,
} from "../../../render";

const sendOtp = AuthService.SendOtp as unknown as ReturnType<typeof vi.fn>;

const PHONE = "963991234567";

/**
 * The number as the method step shows it. The new screens (A-19 in
 * UI-MIGRATION-PLAN.md) print it in groups ("+963 991 234 567"), so the check
 * reads the digits, not the spacing.
 */
const dialled = (number: string) => (_text: string, el: Element | null) =>
  el?.getAttribute("data-pw") === "method-phone" &&
  (el.textContent ?? "").replace(/\s/g, "") === number;
const VERIFICATION_ID = "verification-id-from-the-send";

type FlowProps = Partial<React.ComponentProps<typeof VerifyPhoneFlow>>;

async function renderFlow(props: FlowProps = {}) {
  const verify = props.verify ?? vi.fn(async () => ({ ok: true }));
  const onSuccess = props.onSuccess ?? vi.fn();
  const onClose = props.onClose ?? vi.fn();

  const user = userEvent.setup();
  const rendered = await renderWithProviders(
    <VerifyPhoneFlow
      verify={verify}
      onSuccess={onSuccess}
      onClose={onClose}
      {...props}
    />,
    { store: { verficationID: VERIFICATION_ID } },
  );

  return { ...rendered, user, verify, onSuccess, onClose };
}

/** The number field is visually hidden, so it has no accessible name to ask
 *  for. It is the field the screen types into, and the send arrow only appears
 *  once what is in it is a whole number. */
const phoneField = () =>
  document.querySelector<HTMLInputElement>(
    '[data-pw="input-phone-number-field"]',
  )!;

/** Same for the code field: six boxes are drawn, one hidden field is typed into. */
const codeField = () =>
  document.querySelector<HTMLInputElement>('[data-pw="input-otp-field"]')!;

beforeEach(() => {
  // These cases are the desk interface: a real field, typed into with a real
  // keyboard. The phone interface is a different set of controls and gets its
  // own block at the end of this file.
  setDevice("pointer");
  window.sessionStorage.clear();
  sendOtp.mockReset();
  sendOtp.mockResolvedValue(undefined);
});

afterEach(() => {
  resetDevice();
  vi.clearAllMocks();
});

// A-19 in UI-MIGRATION-PLAN.md: the verify overlays are built from the new
// login screens, on the same stage as the login page.
describe("the new design", () => {
  it("shows the number step on the new login stage, with a place for the one logo", async () => {
    await renderFlow();

    expect(
      document.querySelector('[data-auth-step="enter-phone"]'),
      "the number step is not on the new login stage (AuthStage)",
    ).not.toBeNull();
    expect(
      document.querySelector("[data-auth-logo-slot]"),
      "the number step keeps no place for the logo, so it is not the new design's screen",
    ).not.toBeNull();
  });
});

// A-27 in UI-MIGRATION-PLAN.md: checkout's verify asks a shopper with no number
// who they are first, as the old cart panel did, on the new screens.
describe("checkout's first steps (withIntro)", () => {
  const pw = (id: string) => document.querySelector<HTMLElement>(`[data-pw="${id}"]`);
  const stepOnShow = (id: string) =>
    waitFor(() => expect(document.querySelector(`[data-auth-step="${id}"]`), `the ${id} step is not on show`).not.toBeNull());

  it("an existing customer goes from Get Started straight to the number", async () => {
    const { user } = await renderFlow({ withIntro: true });
    await stepOnShow("get-started");
    await user.click(pw("have-account-button")!);
    await stepOnShow("enter-phone");
    expect(document.querySelector('[data-auth-step="terms"]'), "an existing customer was shown the terms").toBeNull();
  });

  it("a new customer accepts the terms first, then gives the number", async () => {
    const { user } = await renderFlow({ withIntro: true });
    await stepOnShow("get-started");
    await user.click(pw("create-account")!);
    await stepOnShow("terms");
    await user.click(pw("agree-continue")!);
    await stepOnShow("enter-phone");
  });

  it("\"Later\" on Get Started leaves the verify", async () => {
    const { user, onClose } = await renderFlow({ withIntro: true });
    await stepOnShow("get-started");
    await user.click(pw("take-look")!);
    expect(onClose, "\"Later\" did not leave the checkout verify").toHaveBeenCalledTimes(1);
  });

  it("Get Started keeps its QR button, which opens the sheet with \"Soon available\"", async () => {
    const { user } = await renderFlow({ withIntro: true });
    await stepOnShow("get-started");
    const qr = pw("scan-qr-code");
    expect(qr, "the checkout Get Started has no QR button").not.toBeNull();
    await user.click(qr!);
    await waitFor(() =>
      expect(pw("qr-soon-available")?.textContent, "the QR sheet did not open with \"Soon available\"").toContain("Soon Available"),
    );
  });

  it("a shopper whose account owns its number skips Get Started and opens on the method step", async () => {
    await renderFlow({ withIntro: true, initialPhone: PHONE, phoneLocked: true });
    await stepOnShow("select-method");
    expect(document.querySelector('[data-auth-step="get-started"]'), "a known number was asked who they are").toBeNull();
  });
});

describe("a shopper confirming a number they typed", () => {
  it("opens on the number step", async () => {
    await renderFlow();

    expect(
      screen.getByRole("heading", { name: "Verify Your Number !" }),
      "a flow opened to confirm a number must say so — the login heading here " +
        "tells an already signed-in shopper they are signed out",
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter Your Phone Number Registered With Us"),
      "the number step must be the one on screen",
    ).toBeInTheDocument();
  });

  it("offers no way to send until the number is whole", async () => {
    const { user } = await renderFlow();

    await user.type(phoneField(), "96399");

    expect(
      screen.queryByRole("button", { name: "Send Phone Number" }),
      "half a number must not be sendable — the backend refuses it and the " +
        "shopper spends an attempt finding out",
    ).not.toBeInTheDocument();
  });

  it("takes a whole number to the method step", async () => {
    const { user } = await renderFlow();

    await user.type(phoneField(), PHONE);
    await user.click(screen.getByRole("button", { name: "Send Phone Number" }));

    expect(
      await screen.findByText("Choose Verification Method"),
      "a whole number must move the shopper on to choosing how the code arrives",
    ).toBeInTheDocument();
    expect(
      sendOtp,
      "the number step must send nothing — the code goes out only once a " +
        "method is chosen",
    ).not.toHaveBeenCalled();
  });

  it("carries the number it was given on to the method step", async () => {
    const { user } = await renderFlow();

    await user.type(phoneField(), PHONE);
    await user.click(screen.getByRole("button", { name: "Send Phone Number" }));

    expect(
      await screen.findByText(dialled(`+${PHONE}`)),
      "the shopper must see which number the code is going to before they " +
        "send it, or a typo costs a full cooldown to find",
    ).toBeInTheDocument();
  });

  // Item 8.7 of UI-MIGRATION-MISSING-FEATURES.md: the phone change refuses
  // the number the account already has, before any code is sent.
  it("stays on the number step and says why when the host refuses the number", async () => {
    const { user } = await renderFlow({
      authType: "changePhone",
      refusePhone: (typed) => (typed === PHONE ? "This is already your phone number." : ""),
    });

    await user.type(phoneField(), PHONE);
    await user.click(screen.getByRole("button", { name: "Send Phone Number" }));

    expect(
      await screen.findByText("This is already your phone number."),
      "the shopper typed the number they already have and must be told so on the number step",
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Choose Verification Method"),
      "a refused number must not reach the method step, where a code could be sent to it",
    ).not.toBeInTheDocument();
    expect(
      sendOtp,
      "a refused number must send no code: a code spends one of the shopper's sends",
    ).not.toHaveBeenCalled();
  });

  it("asks for a NEW number in the phone change, not for the registered one", async () => {
    await renderFlow({ authType: "changePhone" });

    expect(
      screen.getByRole("heading", { name: "Change Your Number !" }),
      "the phone change must be named on its number step",
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter Your New Phone Number"),
      "the phone change must ask for the new number on its number step",
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Enter Your Phone Number Registered With Us"),
      "the phone change asks for a number we do not have yet, so it must not ask for the registered one",
    ).not.toBeInTheDocument();
  });

  it("lets the shopper change the number from the code step", async () => {
    const { user } = await renderFlow();

    await user.type(phoneField(), PHONE);
    await user.click(screen.getByRole("button", { name: "Send Phone Number" }));
    await user.click(await screen.findByRole("button", { name: /Send SMS/i }));
    await screen.findByText(/Enter Verification Code Sent To Your/);
    await user.click(await screen.findByRole("button", { name: "Change Number" }));

    expect(
      await screen.findByText("Enter Your Phone Number Registered With Us"),
      "Change Number on the code step did not return to the number step",
    ).toBeInTheDocument();
  });

  it("lets the shopper go back and correct the number", async () => {
    const { user } = await renderFlow();

    await user.type(phoneField(), PHONE);
    await user.click(screen.getByRole("button", { name: "Send Phone Number" }));
    await user.click(await screen.findByRole("button", { name: "Edit" }));

    expect(
      await screen.findByText("Enter Your Phone Number Registered With Us"),
      "Edit must return the shopper to the number step",
    ).toBeInTheDocument();
    expect(
      phoneField(),
      "the number must still be there to correct, not cleared to blank",
    ).toHaveValue(PHONE);
  });
});

describe("a shopper confirming a number the account already owns", () => {
  it("opens straight on the method step", async () => {
    await renderFlow({ initialPhone: `+${PHONE}`, phoneLocked: true });

    expect(
      screen.getByText("Choose Verification Method"),
      "there is nothing to type — a locked number goes straight to choosing " +
        "how the code arrives",
    ).toBeInTheDocument();
    expect(
      screen.getByText(dialled(`+${PHONE}`)),
      "the stored number must be shown as bare digits behind one plus, not " +
        "as the '++963…' a raw stored value would print",
    ).toBeInTheDocument();
  });

  it("offers no way to swap the number", async () => {
    await renderFlow({ initialPhone: PHONE, phoneLocked: true });

    expect(
      screen.queryByRole("button", { name: "Edit" }),
      "the shopper must confirm the number the account owns — an Edit here " +
        "lets them verify somebody else's number instead",
    ).not.toBeInTheDocument();
  });

  it("offers no way to swap the number from the code step either", async () => {
    const { user } = await renderFlow({ initialPhone: PHONE, phoneLocked: true });

    await user.click(screen.getByRole("button", { name: /Send SMS/i }));
    await screen.findByText(/Enter Verification Code Sent To Your/);

    expect(
      screen.queryByRole("button", { name: "Change Number" }),
      "the same rule holds one step later — the code step must not offer a " +
        "way back to a different number",
    ).not.toBeInTheDocument();
  });
});

describe("choosing how the code arrives", () => {
  it("sends on WhatsApp and shows the code step", async () => {
    const { user } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
    });

    await user.click(screen.getByRole("button", { name: /Send WhatsApp/ }));

    expect(
      sendOtp,
      "tapping WhatsApp must send on WhatsApp (flag 1), not on SMS",
    ).toHaveBeenCalledWith(PHONE, 1, expect.any(Function));
    expect(
      await screen.findByText("Enter Verification Code Sent To Your Whatsapp"),
      "the code step must name the way the code was actually sent, so a " +
        "shopper watching the wrong app knows to look elsewhere",
    ).toBeInTheDocument();
  });

  it("sends by SMS and says so", async () => {
    const { user } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
    });

    await user.click(screen.getByRole("button", { name: /Send SMS/i }));

    expect(
      sendOtp,
      "tapping SMS must send by SMS (flag 0)",
    ).toHaveBeenCalledWith(PHONE, 0, expect.any(Function));
    expect(
      await screen.findByText("Enter Verification Code Sent To Your SMS"),
      "the code step must name SMS as the way the code was sent",
    ).toBeInTheDocument();
  });

  it("says why nothing happened when the send is refused", async () => {
    sendOtp.mockRejectedValue(new Error("This number is not registered"));
    const { user } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
    });

    await user.click(screen.getByRole("button", { name: /Send SMS/i }));

    expect(
      await screen.findByRole("alert"),
      "a refused send must put the reason on screen — a tap that does nothing " +
        "and says nothing reads as a broken button",
    ).toHaveTextContent("This number is not registered");
    expect(
      screen.getByText("Choose Verification Method"),
      "a refused send must leave the shopper on the method step, not on a " +
        "code step with no code sent",
    ).toBeInTheDocument();
  });

  it("shows a countdown and stops both methods while the number is on cooldown", async () => {
    lockNumber(PHONE, 90);
    await renderFlow({ initialPhone: PHONE, phoneLocked: true });

    expect(
      await screen.findByText(/Before Trying Again/),
      "a shopper inside the cooldown must be told how long is left, not left " +
        "tapping a button that will be refused",
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Send SMS/i }),
      "the SMS button must be unusable while the cooldown runs",
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Send WhatsApp/ }),
      "the WhatsApp button must be unusable too — the cooldown is per number, " +
        "not per method",
    ).toBeDisabled();
  });

  it("says the session ran out of numbers once the allowance is used", async () => {
    recordSessionNumber("963991111111");
    recordSessionNumber("963992222222");
    await renderFlow({ initialPhone: PHONE, phoneLocked: true });

    expect(
      await screen.findByText("Session Limit Reached. Try Again Later."),
      "a shopper stopped by the per-session number cap must be told that is " +
        "why, not shown an empty countdown",
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Send SMS/i }),
      "the cap must stop the send, not only describe it",
    ).toBeDisabled();
  });
});

describe("entering the code", () => {
  beforeEach(() => {
    // What `services/auth.SendOtp` does after a send the backend accepted: it
    // mirrors the server's resend cooldown into the client guard. The screens
    // read that guard, so a stand-in that skips it does not describe a shopper
    // who was actually sent a code — see the note above `atCodeStep`.
    sendOtp.mockImplementation(async () => {
      lockNumber(PHONE, 120);
      recordSessionNumber(PHONE);
    });
  });

  async function atCodeStep(props: FlowProps = {}) {
    const flow = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
      ...props,
    });
    await flow.user.click(screen.getByRole("button", { name: /Send SMS/i }));
    await screen.findByText("Enter Verification Code Sent To Your SMS");
    return flow;
  }

  it("draws one box per digit of the code", async () => {
    await atCodeStep();

    expect(
      document.querySelectorAll('[data-pw^="otp-digit-"]'),
      "the code is six digits and the screen must show six boxes, or the " +
        "shopper stops typing early",
    ).toHaveLength(6);
  });

  it("checks the code as soon as the last digit lands", async () => {
    const verify = vi.fn(async () => ({ ok: true }));
    const { user } = await atCodeStep({ verify });

    await user.type(codeField(), "123456");

    await waitFor(() => {
      expect(
        verify,
        "the code must be checked against the id the send returned — with the " +
          "wrong id a correct code is refused",
      ).toHaveBeenCalledWith("123456", VERIFICATION_ID);
    });
  });

  it("tells the host once the shopper is through", async () => {
    const outcome = { user: { id: 7 } };
    const onSuccess = vi.fn();
    const { user } = await atCodeStep({
      verify: vi.fn(async () => outcome),
      onSuccess,
    });

    await user.type(codeField(), "123456");

    await waitFor(
      () => {
        expect(
          onSuccess,
          "this callback is the only signal the host gets — without it the " +
            "shopper is verified and the app carries on as if they were not",
        ).toHaveBeenCalledWith(outcome, PHONE);
      },
      { timeout: 2000 },
    );
  });

  it("says a wrong code was wrong", async () => {
    const { user } = await atCodeStep({
      verify: vi.fn(async () => {
        throw new Error("Wrong Code");
      }),
    });

    await user.type(codeField(), "000000");

    expect(
      await screen.findByRole("alert"),
      "a refused code must say so in words — the shopper cannot tell a wrong " +
        "code from a dead screen otherwise",
    ).toHaveTextContent("Please Enter The Correct Code Sent To Your Phone");
  });

  it("counts down to the resend rather than offering it at once", async () => {
    await atCodeStep();

    expect(
      await screen.findByText(/Resend After -/),
      "a code has just gone out — the resend must be behind the same cooldown " +
        "the server armed, shown as a countdown",
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Resend Code" }),
      "offering Resend inside the cooldown gives the shopper a button whose " +
        "only outcome is a refusal",
    ).not.toBeInTheDocument();
  });

  it("offers the resend once the cooldown runs out", async () => {
    sendOtp.mockImplementation(async () => {
      lockNumber(PHONE, 1);
      recordSessionNumber(PHONE);
    });
    await atCodeStep();

    expect(
      // The screen re-reads the guard once a second, so this is the real wait a
      // shopper does, shortened to one second.
      await screen.findByRole("button", { name: "Resend Code" }, { timeout: 4000 }),
      "once the cooldown is spent the shopper must be able to ask for another " +
        "code, or a code that never arrived is the end of the road",
    ).toBeInTheDocument();
  });

  it("goes back to the method step to change how the code arrives", async () => {
    // The three ways out of the code step — resend, change number, change
    // method — are all offered together, and only once the cooldown is spent.
    sendOtp.mockImplementation(async () => {
      lockNumber(PHONE, 1);
      recordSessionNumber(PHONE);
    });
    const { user } = await atCodeStep();

    await user.click(
      await screen.findByRole("button", { name: "Method" }, { timeout: 4000 }),
    );

    expect(
      await screen.findByText("Choose Verification Method"),
      "a code that never arrives by SMS must be reachable by WhatsApp without " +
        "starting the flow again",
    ).toBeInTheDocument();
  });
});

describe("a shopper whose send left no cooldown behind", () => {
  // `services/auth.SendOtp` arms the client cooldown from the server's reply —
  // but not for an allow-listed test number, and not at all when the browser
  // will not give `utils/otpLocks` any storage. The code is real either way,
  // and it has to be typeable. This whole journey used to end at a code step
  // that opened saying the code had expired, with the boxes shut.
  it("can type the code and get through", async () => {
    const outcome = { user: { id: 7 } };
    const verify = vi.fn(async () => outcome);
    const onSuccess = vi.fn();
    // The send resolves and arms nothing — the default stand-in in this file.
    const { user } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
      verify,
      onSuccess,
    });

    await user.click(screen.getByRole("button", { name: /Send SMS/i }));
    await screen.findByText("Enter Verification Code Sent To Your SMS");

    expect(
      screen.queryByText("The Code Sent Has Expired"),
      "the code went out a second ago — a screen that calls it expired sends " +
        "the shopper away from a code that works",
    ).not.toBeInTheDocument();

    await user.type(codeField(), "123456");

    await waitFor(
      () => {
        expect(
          onSuccess,
          "the shopper must reach the end of the flow, not be stopped at the " +
            "last step by a clock that was never about their code",
        ).toHaveBeenCalledWith(outcome, PHONE);
      },
      { timeout: 2000 },
    );
  });
});

describe("closing the flow", () => {
  it("can be closed from the number step", async () => {
    const { user, onClose } = await renderFlow();

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(
      onClose,
      "a shopper who opened this by accident must be able to leave the number step",
    ).toHaveBeenCalledTimes(1);
  });

  it("can be closed from the method step", async () => {
    const { user, onClose } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
    });

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(
      onClose,
      "the method step must be closable too — it is where a locked-number " +
        "flow opens",
    ).toHaveBeenCalledTimes(1);
  });

  it("can be closed from the code step", async () => {
    const { user, onClose } = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
    });

    await user.click(screen.getByRole("button", { name: /Send SMS/i }));
    await screen.findByText("Enter Verification Code Sent To Your SMS");
    // The method screen is still on stage while it slides out, with its own
    // Close button, so the press goes to the one on the code step.
    const codeStep = document.querySelector<HTMLElement>('[data-auth-step="enter-pin"]');
    expect(codeStep, "the code step is not on the stage").not.toBeNull();
    await user.click(within(codeStep!).getByRole("button", { name: "Close" }));

    expect(
      onClose,
      "a shopper whose code never arrives must be able to leave the code step",
    ).toHaveBeenCalledTimes(1);
  });
});

describe("in a right-to-left language", () => {
  it("shows the number step in Arabic", async () => {
    const dictionary = (
      await import("public/translations/translations.ar.js")
    ).default as Record<string, string>;

    const user = userEvent.setup();
    await renderWithProviders(
      <VerifyPhoneFlow
        verify={vi.fn()}
        onSuccess={vi.fn()}
        onClose={vi.fn()}
        lang="ar"
      />,
      { language: "ar", store: { verficationID: VERIFICATION_ID } },
    );

    expect(
      screen.getByRole("heading", {
        name: dictionary["Verify Your Number !"],
      }),
      "the heading must come from the Arabic file — an English heading here is " +
        "the whole screen's first line",
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        dictionary["Enter Your Phone Number Registered With Us"],
      ),
      "the instruction under the heading must be translated too",
    ).toBeInTheDocument();

    // The number itself is never mirrored: it is dialled, not read as prose.
    await user.type(phoneField(), PHONE);
    await user.click(
      screen.getByRole("button", {
        name: dictionary["Send phone number"] ?? "Send Phone Number",
      }),
    );

    const shown = await screen.findByText(dialled(`+${PHONE}`));
    expect(
      within(shown).queryByText(/[٠-٩]/),
      "the dialled number must stay in Western digits — an Arabic-digit " +
        "number is not the number the backend was given",
    ).not.toBeInTheDocument();
  });
});

// Three wrong codes and the boxes go dead. Proved on this surface in its own
// right: the count lives in the shared flow, but the wiring that feeds it to
// the screen is this component's.
describe("the three-try cap on this surface", () => {
  beforeEach(() => {
    sendOtp.mockImplementation(async () => {
      lockNumber(PHONE, 120);
      recordSessionNumber(PHONE);
    });
  });

  async function atCodeStep(props: FlowProps = {}) {
    const flow = await renderFlow({
      initialPhone: PHONE,
      phoneLocked: true,
      ...props,
    });
    await flow.user.click(screen.getByRole("button", { name: /Send SMS/i }));
    await screen.findByText("Enter Verification Code Sent To Your SMS");
    return flow;
  }

  it("locks the boxes after three wrong codes", async () => {
    const verify = vi.fn().mockRejectedValue(new Error("Wrong Code"));
    const { user } = await atCodeStep({ verify });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      // Clearing between codes is not tidiness. The field fires its complete
      // handler on every keystroke once six digits are already in it, so typing
      // a second code over the first spends several tries at once — and the
      // boxes would lock after two codes while this case still went green.
      await user.clear(codeField());
      await user.type(codeField(), "000000");
      await waitFor(() =>
        expect(verify, "each typed code must reach the check").toHaveBeenCalledTimes(
          attempt + 1,
        ),
      );
    }

    expect(
      verify,
      "three typed codes must cost exactly three checks — more than that means " +
        "the boxes locked after fewer codes than the shopper actually typed",
    ).toHaveBeenCalledTimes(3);
    await waitFor(() =>
      expect(
        codeField(),
        "after the third wrong code this screen must stop taking input",
      ).toBeDisabled(),
    );
  });

  it("still counts down to a new code while the boxes are locked", async () => {
    const verify = vi.fn().mockRejectedValue(new Error("Wrong Code"));
    const { user } = await atCodeStep({ verify });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await user.clear(codeField());
      await user.type(codeField(), "000000");
      await waitFor(() => expect(verify).toHaveBeenCalledTimes(attempt + 1));
    }

    await waitFor(() => expect(codeField()).toBeDisabled());
    expect(
      screen.getByText(/Resend After -/),
      "the way out is a new code, so the wait for one must stay on screen — " +
        "dead boxes with no countdown leave the shopper nothing to act on",
    ).toBeInTheDocument();
  });
});
