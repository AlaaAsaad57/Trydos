/**
 * This browser's trusted-device key for the wallet.
 *
 * The phone apps keep their key in the Secure Enclave or the Android
 * Keystore. A browser has neither, so the key is a WebCrypto ECDSA P-256 key
 * (the backend's ES256). The private half is made non-extractable: no script
 * can read it out, it can only sign. The key and this install's `device_id`
 * live in IndexedDB, which keeps a CryptoKey as it is.
 *
 * Known limit: clearing the site's data deletes the key, and Safari may delete
 * IndexedDB after 7 days with no visit. Then the browser is a new device: it
 * registers again, and the 72 h cash-out wait starts again.
 */

/** What the browser keeps. */
export type DeviceKey = {
  /** This install's stable id, sent as `device_id`. */
  deviceId: string;
  privateKey: CryptoKey;
  /** The public key as base64 of its SPKI DER, sent as `public_key`. */
  publicKey: string;
};

/** Where the key is kept; the tests give their own. */
export type KeyStore = {
  get: () => Promise<DeviceKey | null>;
  put: (key: DeviceKey) => Promise<void>;
};

/** The platform the backend gets for a browser. */
export const WEB_PLATFORM = "web";

const DB_NAME = "trydos-wallet";
const STORE = "device";
const RECORD = "key";

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** IndexedDB, the store a real browser uses. */
export const indexedDbStore: KeyStore = {
  async get() {
    const db = await openDb();
    try {
      return await new Promise<DeviceKey | null>((resolve, reject) => {
        const request = db
          .transaction(STORE, "readonly")
          .objectStore(STORE)
          .get(RECORD);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  },
  async put(key) {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(key, RECORD);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  },
};

const toBase64 = (bytes: ArrayBuffer) => {
  let text = "";
  new Uint8Array(bytes).forEach((b) => {
    text += String.fromCharCode(b);
  });
  return btoa(text);
};

/** The key kept in this browser, or null when it has none. */
export async function readDeviceKey(
  store: KeyStore = indexedDbStore,
): Promise<DeviceKey | null> {
  try {
    return await store.get();
  } catch {
    // A private window, or storage the browser refuses: no key.
    return null;
  }
}

/**
 * The key kept in this browser; a new one is made and kept when there is
 * none. The same key is used again until it is lost, so a registration that
 * failed half-way registers the same device next time.
 */
export async function ensureDeviceKey(
  store: KeyStore = indexedDbStore,
): Promise<DeviceKey> {
  const kept = await readDeviceKey(store);
  if (kept) return kept;
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const key: DeviceKey = {
    deviceId: crypto.randomUUID(),
    privateKey: pair.privateKey,
    // A public key can always be exported, even when the pair cannot.
    publicKey: toBase64(await crypto.subtle.exportKey("spki", pair.publicKey)),
  };
  await store.put(key);
  return key;
}

/**
 * Signs a step-up: the UTF-8 bytes of `challenge + "." + payload_hash`, with
 * ECDSA P-256 and SHA-256. WebCrypto gives the raw 64-byte `r||s`, which the
 * backend accepts; it goes out as base64.
 */
export async function signStepUp(
  key: CryptoKey,
  challenge: string,
  payloadHash: string,
): Promise<string> {
  const message = new TextEncoder().encode(`${challenge}.${payloadHash}`);
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    message,
  );
  return toBase64(signature);
}

/** A short name for this browser in the devices list: "Chrome on Windows". */
export function deviceLabel(userAgent: string): string {
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
  const system = /iPhone|iPad/.test(userAgent)
    ? "iOS"
    : /Android/.test(userAgent)
      ? "Android"
      : /Mac OS X/.test(userAgent)
        ? "macOS"
        : /Windows/.test(userAgent)
          ? "Windows"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return system ? `${browser} on ${system}` : browser;
}
