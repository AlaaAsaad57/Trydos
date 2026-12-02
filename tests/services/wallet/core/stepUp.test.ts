// @vitest-environment node
// WebCrypto's ECDSA lives in Node's own `crypto.subtle`; jsdom's has no `sign`.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("services/wallet/core/api", () => ({
  registerDevice: vi.fn(),
  verifyStepUp: vi.fn(),
  startStepUp: vi.fn(),
  setPin: vi.fn(),
  changePin: vi.fn(),
  resetPin: vi.fn(),
}));

import * as api from "services/wallet/core/api";
import {
  ensureDeviceKey,
  type DeviceKey,
  type KeyStore,
} from "services/wallet/core/deviceKey";
import {
  registerThisDevice,
  resetPin,
  setFirstPin,
  verifyStepUp,
} from "services/wallet/core/stepUp";
import { isRefusal } from "services/wallet/core/types";

const memoryStore = (): KeyStore => {
  let kept: DeviceKey | null = null;
  return {
    get: async () => kept,
    put: async (key) => {
      kept = key;
    },
  };
};

const STEP_UP = {
  step_up_id: "su-1",
  challenge: "c1",
  payload_hash: "h1",
  requires: ["device", "biometric_or_pin"] as any,
  expires_at: "2026-12-02T10:05:00Z",
};

const verifies = async (key: DeviceKey, signature: string, text: string) => {
  const publicKey = await crypto.subtle.importKey(
    "spki",
    Buffer.from(key.publicKey, "base64"),
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    Buffer.from(signature, "base64"),
    new TextEncoder().encode(text),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36" });
});

describe("registering this browser", () => {
  it("sends the code, this install's id, its public key and the web platform", async () => {
    const store = memoryStore();
    (api.registerDevice as any).mockResolvedValue({ ok: true, status: 201, data: {} });

    await registerThisDevice({ step_up_id: "reg-1" }, "123456", store);

    const key = await ensureDeviceKey(store);
    const body = (api.registerDevice as any).mock.calls[0][0];
    expect(body.step_up_id, "the registration lost its step-up").toBe("reg-1");
    expect(body.otp_code, "the registration lost the WhatsApp code").toBe("123456");
    expect(body.device_id, "the registration sent another id than the kept key's").toBe(
      key.deviceId,
    );
    expect(body.public_key, "the registration sent another public key than the kept one").toBe(
      key.publicKey,
    );
    expect(body.platform, "a browser registered as a phone platform").toBe("web");
    expect(body.label, "the browser's name was not sent").toBe("Chrome on Windows");
  });
});

describe("verifying a step-up", () => {
  it("signs challenge.payload_hash with the kept key and sends the PIN", async () => {
    const store = memoryStore();
    const key = await ensureDeviceKey(store);
    (api.verifyStepUp as any).mockResolvedValue({ ok: true, status: 200, data: {} });

    await verifyStepUp(STEP_UP, { pin: "482915", otp: "777000" }, store);

    const [id, body] = (api.verifyStepUp as any).mock.calls[0];
    expect(id, "another step-up was verified").toBe("su-1");
    expect(body.device_id, "the verify named another device").toBe(key.deviceId);
    expect(body.pin, "the PIN was not sent").toBe("482915");
    expect(body.otp_code, "the WhatsApp code was not sent").toBe("777000");
    expect(body.biometric, "a PIN verify also claimed a biometric").toBeUndefined();
    expect(
      await verifies(key, body.signature, "c1.h1"),
      "the backend could not verify the signature with the registered key",
    ).toBe(true);
  });

  it("answers device_not_trusted, and calls nothing, when this browser has no key", async () => {
    const result = await verifyStepUp(STEP_UP, { pin: "482915" }, memoryStore());

    expect(isRefusal(result) && result.reason, "a browser with no key was not told to register").toBe(
      "device_not_trusted",
    );
    expect(api.verifyStepUp, "a verify went out with no key to sign it").not.toHaveBeenCalled();
  });
});

describe("setting the first PIN", () => {
  it("starts set_pin, verifies it with biometric, then sets the PIN", async () => {
    const store = memoryStore();
    await ensureDeviceKey(store);
    (api.startStepUp as any).mockResolvedValue({ ok: true, status: 200, data: STEP_UP });
    (api.verifyStepUp as any).mockResolvedValue({ ok: true, status: 200, data: {} });
    (api.setPin as any).mockResolvedValue({ ok: true, status: 200, data: { pin_set: true } });

    const result = await setFirstPin("482915", store);

    expect((api.startStepUp as any).mock.calls[0], "the step-up was not set_pin").toEqual([
      "set_pin",
    ]);
    expect(
      (api.verifyStepUp as any).mock.calls[0][1].biometric,
      "set_pin was not verified with biometric (there is no PIN yet)",
    ).toBe(true);
    expect((api.setPin as any).mock.calls[0], "the PIN went out with another step-up").toEqual([
      "su-1",
      "482915",
    ]);
    expect(result.ok, "setting the PIN did not end in success").toBe(true);
  });

  it("stops at the refused step and does not set the PIN", async () => {
    const store = memoryStore();
    await ensureDeviceKey(store);
    (api.startStepUp as any).mockResolvedValue({ ok: true, status: 200, data: STEP_UP });
    (api.verifyStepUp as any).mockResolvedValue({
      ok: false,
      status: 403,
      reason: "device_not_trusted",
      message: "",
      extra: {},
    });

    const result = await setFirstPin("482915", store);

    expect(isRefusal(result) && result.reason, "the verify's refusal was not passed on").toBe(
      "device_not_trusted",
    );
    expect(api.setPin, "the PIN was set after a refused step-up").not.toHaveBeenCalled();
  });
});

describe("resetting the PIN", () => {
  it("signs the reset's step-up and sends the code with the new PIN", async () => {
    const store = memoryStore();
    const key = await ensureDeviceKey(store);
    (api.resetPin as any).mockResolvedValue({ ok: true, status: 200, data: { pin_set: true } });

    await resetPin(STEP_UP, "555111", "918273", store);

    const body = (api.resetPin as any).mock.calls[0][0];
    expect(body.otp_code, "the reset lost the WhatsApp code").toBe("555111");
    expect(body.new_pin, "the reset lost the new PIN").toBe("918273");
    expect(
      await verifies(key, body.signature, "c1.h1"),
      "the reset's signature does not verify",
    ).toBe(true);
  });
});
