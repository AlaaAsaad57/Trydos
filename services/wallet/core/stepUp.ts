import * as api from "./api";
import {
  deviceLabel,
  ensureDeviceKey,
  indexedDbStore,
  readDeviceKey,
  signStepUp,
  WEB_PLATFORM,
  type KeyStore,
} from "./deviceKey";
import type { StepUp, WalletRefusal, WalletResult } from "./types";

/**
 * The security steps of the wallet: register this browser, then approve one
 * exact action with the device key and the PIN (a step-up).
 *
 * A step-up is used once, within 5 minutes:
 *   1. start it for the action (`api.startStepUp`); a WhatsApp code is sent
 *      when its `requires` has `otp`;
 *   2. sign `challenge.payload_hash` with this browser's key and verify it
 *      with the PIN (and the code) — `verifyStepUp` below;
 *   3. send its `step_up_id` with the action.
 */

/** The answer when this browser has no key: register it first. */
const NO_KEY: WalletRefusal = {
  ok: false,
  status: 0,
  reason: "device_not_trusted",
  message: "",
  extra: {},
};

/** Step 2 of the device registration: the code from WhatsApp and the key. */
export async function registerThisDevice(
  codeSent: { step_up_id: string },
  otpCode: string,
  store: KeyStore = indexedDbStore,
) {
  const key = await ensureDeviceKey(store);
  return api.registerDevice({
    step_up_id: codeSent.step_up_id,
    otp_code: otpCode,
    device_id: key.deviceId,
    public_key: key.publicKey,
    platform: WEB_PLATFORM,
    label: deviceLabel(navigator.userAgent),
  });
}

/**
 * Verifies a started step-up with this browser's key and one proof: the PIN,
 * or `biometric` (the backend's only way for `set_pin`, when there is no PIN
 * yet). `otp` is the WhatsApp code, when the step-up asked for one.
 */
export async function verifyStepUp(
  stepUp: StepUp,
  proof: { pin?: string; biometric?: true; otp?: string },
  store: KeyStore = indexedDbStore,
): Promise<WalletResult<{ step_up_id: string }>> {
  const key = await readDeviceKey(store);
  if (!key) return NO_KEY;
  const signature = await signStepUp(
    key.privateKey,
    stepUp.challenge,
    stepUp.payload_hash,
  );
  return api.verifyStepUp(stepUp.step_up_id, {
    device_id: key.deviceId,
    signature,
    ...(proof.pin ? { pin: proof.pin } : {}),
    ...(proof.biometric ? { biometric: true } : {}),
    ...(proof.otp ? { otp_code: proof.otp } : {}),
  });
}

/**
 * Sets the first PIN: a `set_pin` step-up, verified with `biometric: true`
 * (there is no PIN yet to verify with), then the PIN itself.
 */
export async function setFirstPin(
  pin: string,
  store: KeyStore = indexedDbStore,
) {
  const started = await api.startStepUp("set_pin");
  if (!started.ok) return started;
  const verified = await verifyStepUp(started.data, { biometric: true }, store);
  if (!verified.ok) return verified;
  return api.setPin(started.data.step_up_id, pin);
}

/** Changes the PIN: a `change_pin` step-up verified with the old PIN. */
export async function changePin(
  oldPin: string,
  newPin: string,
  store: KeyStore = indexedDbStore,
) {
  const started = await api.startStepUp("change_pin");
  if (!started.ok) return started;
  const verified = await verifyStepUp(started.data, { pin: oldPin }, store);
  if (!verified.ok) return verified;
  return api.changePin(started.data.step_up_id, oldPin, newPin);
}

/** Step 2 of a PIN reset: the step-up from `api.startPinReset`, signed, with the code. */
export async function resetPin(
  stepUp: StepUp,
  otpCode: string,
  newPin: string,
  store: KeyStore = indexedDbStore,
) {
  const key = await readDeviceKey(store);
  if (!key) return NO_KEY;
  const signature = await signStepUp(
    key.privateKey,
    stepUp.challenge,
    stepUp.payload_hash,
  );
  return api.resetPin({
    step_up_id: stepUp.step_up_id,
    device_id: key.deviceId,
    signature,
    otp_code: otpCode,
    new_pin: newPin,
  });
}
