// @vitest-environment node
// WebCrypto's ECDSA lives in Node's own `crypto.subtle`; jsdom's has no `sign`.
import { describe, expect, it } from "vitest";
import {
  deviceLabel,
  ensureDeviceKey,
  readDeviceKey,
  signStepUp,
  type DeviceKey,
  type KeyStore,
} from "services/wallet/core/deviceKey";

/** A key store in memory, in place of IndexedDB. */
const memoryStore = (): KeyStore & { kept: DeviceKey | null } => {
  const box = {
    kept: null as DeviceKey | null,
    get: async () => box.kept,
    put: async (key: DeviceKey) => {
      box.kept = key;
    },
  };
  return box;
};

const fromBase64 = (text: string) =>
  Uint8Array.from(Buffer.from(text, "base64"));

describe("this browser's device key", () => {
  it("makes a P-256 key once and keeps it", async () => {
    const store = memoryStore();

    const first = await ensureDeviceKey(store);
    const second = await ensureDeviceKey(store);

    expect(first.deviceId, "the new key got no device id").toMatch(/^[0-9a-f-]{36}$/);
    expect(second.deviceId, "a second call made a new device instead of using the kept one").toBe(
      first.deviceId,
    );
    expect(first.privateKey.extractable, "the private key can be read out of the browser").toBe(
      false,
    );
    const imported = await crypto.subtle.importKey(
      "spki",
      fromBase64(first.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["verify"],
    );
    expect(
      (imported.algorithm as EcKeyAlgorithm).namedCurve,
      "the public key sent to the backend is not a P-256 SPKI key",
    ).toBe("P-256");
  });

  it("has no key when the store has none or cannot be read", async () => {
    expect(await readDeviceKey(memoryStore()), "an empty store gave a key").toBeNull();
    const broken: KeyStore = {
      get: async () => {
        throw new Error("blocked");
      },
      put: async () => undefined,
    };
    expect(await readDeviceKey(broken), "a store that fails gave a key").toBeNull();
  });

  it("signs challenge.payload_hash so the public key verifies it", async () => {
    const key = await ensureDeviceKey(memoryStore());

    const signature = await signStepUp(key.privateKey, "ch4llenge", "abc123");

    const raw = fromBase64(signature);
    expect(raw.length, "the signature is not the raw 64-byte r||s").toBe(64);
    const publicKey = await crypto.subtle.importKey(
      "spki",
      fromBase64(key.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["verify"],
    );
    const good = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      raw,
      new TextEncoder().encode("ch4llenge.abc123"),
    );
    expect(good, "the backend could not verify the step-up signature").toBe(true);
  });

  it("names the browser for the devices list", () => {
    const chromeWindows =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    const safariIphone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    const edge = `${chromeWindows} Edg/131.0`;

    expect(deviceLabel(chromeWindows), "Chrome on Windows was misnamed").toBe("Chrome on Windows");
    expect(deviceLabel(safariIphone), "Safari on an iPhone was misnamed").toBe("Safari on iOS");
    expect(deviceLabel(edge), "Edge was named after Chrome").toBe("Edge on Windows");
    expect(deviceLabel("curl/8"), "an unknown agent got no name").toBe("Browser");
  });
});
